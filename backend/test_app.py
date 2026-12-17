"""Run the web demo with a separate SQLite file and no external calls."""
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
import httpx
from . import app as server

PATIENT = "/api/patients/P001"
OTHER = "/api/patients/P002"
HEADERS = {"X-MediBridge-Cloud": "once"}
GROQ = {"X-MediBridge-Groq": "once"}


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        tmp = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(server, "DB", Path(tmp) / "test.sqlite3"))
        self.config = self.enterContext(patch.object(server, "dotenv_values", return_value={
            "HINDSIGHT_BASE_URL": "https://api.hindsight.ai",
            "HINDSIGHT_API_KEY": "offline-test",
            "HINDSIGHT_BANK_ID": "test-patient",
        }))
        self.cloud = self.enterContext(patch.object(server, "Hindsight"))
        self.fake = self.cloud.return_value
        self.fake.aclose = AsyncMock()
        self.enterContext(patch.dict("os.environ", {
            "GROQ_API_KEY": "gsk_offline", "GROQ_MODEL": "openai/gpt-oss-120b", "GROQ_TIMEOUT_SECONDS": "30",
        }))
        self.post = self.enterContext(patch.object(httpx.AsyncClient, "post", new_callable=AsyncMock))
        self.client = self.enterContext(TestClient(server.app))

    def ask(self, mode, patient=PATIENT, headers=None, **kwargs):
        return self.client.post(patient + "/ask", json={
            "mode": mode, "question": "What follow-ups are still open?", **kwargs
        }, headers=headers)

    def reply(self, ids):
        answer = {"claims": [{"text": "Generated summary", "source_ids": ids}]}
        self.post.return_value = httpx.Response(200, json={"choices": [{
            "finish_reason": "stop", "message": {"content": json.dumps(answer)}
        }]})

    def test_config_and_local_mode_make_no_provider_calls(self):
        config = self.client.get("/api/config")
        self.assertTrue(config.json()["groq_configured"])
        self.assertNotIn("gsk_offline", config.text)
        self.assertEqual(self.ask("memory").json()["engine"], "local")
        with patch.dict("os.environ", {"GROQ_API_KEY": ""}):
            self.assertFalse(self.client.get("/api/config").json()["groq_configured"])
            self.assertEqual(self.ask("cloud", headers=GROQ | HEADERS, engine="groq").status_code, 503)
        self.post.assert_not_awaited()
        self.cloud.assert_not_called()

    def test_each_provider_needs_its_own_confirmation(self):
        for patient, mode, headers in [(PATIENT, "records", {}), (OTHER, "memory", {}),
                                       (OTHER, "cloud", HEADERS), (PATIENT, "cloud", HEADERS), (PATIENT, "cloud", GROQ)]:
            self.assertEqual(self.ask(mode, patient, headers, engine="groq").status_code, 403)
        self.assertEqual(self.ask("cloud", "/api/patients/P999", HEADERS).status_code, 403)
        self.post.assert_not_awaited()
        self.cloud.assert_not_called()

    def test_groq_with_local_memory_resolves_review_sources(self):
        self.reply(["R-01", "R-01"])
        result = self.ask("memory", headers=GROQ, engine="groq").json()
        self.assertEqual(result["engine"], "groq")
        self.assertEqual(result["claims"][0]["review_ids"], ["R-01"])
        self.assertEqual(result["claims"][0]["source_ids"], result["reviews"][0]["source_ids"])
        self.post.assert_awaited_once()
        body = self.post.await_args.kwargs["json"]
        self.assertTrue(body["response_format"]["json_schema"]["strict"])
        evidence = json.loads(body["messages"][1]["content"])
        self.assertEqual(len(evidence["records"]), 14)
        self.assertTrue({"S1-M22", "S1-E26"} <= {r["id"] for r in evidence["records"]})
        self.assertEqual([r["id"] for r in evidence["open_reviews"]], ["R-01"])
        self.assertNotIn("P001", json.dumps(body))
        self.assertNotIn("gsk_offline", json.dumps(body))
        self.cloud.assert_not_called()

    def test_invalid_citations_fall_back_to_evidence(self):
        for ids in (["S1-M22", "X-99"], ["R-01"], []):
            self.reply(ids)
            result = self.ask("records", headers=GROQ, engine="groq").json()
            self.assertEqual(result["engine"], "local")
            self.assertTrue(result["notice"])
            self.assertTrue(result["claims"])
            self.assertNotIn("Generated summary", str(result))
            self.assertFalse(json.loads(self.post.await_args.kwargs["json"]["messages"][1]["content"])["open_reviews"])

    def test_groq_rejection_is_sanitized_and_never_retried(self):
        self.post.return_value = httpx.Response(401, text="provider detail gsk_offline")
        result = self.ask("memory", headers=GROQ, engine="groq")
        self.assertEqual(result.json()["engine"], "local")
        self.assertIn("API key", result.json()["notice"])
        self.assertNotIn("gsk_offline", result.text)
        self.post.assert_awaited_once()

    def test_groq_with_hindsight_and_records_fallback(self):
        self.fake.arecall = AsyncMock(return_value=SimpleNamespace(results=[
            SimpleNamespace(document_id="R-01-v1"), SimpleNamespace(document_id="other"),
        ]))
        self.reply(["R-01"])
        answer = self.ask("cloud", headers=GROQ | HEADERS, engine="groq").json()
        self.assertEqual((answer["engine"], answer["mode"]), ("groq", "cloud"))
        self.assertEqual([r["id"] for r in answer["reviews"]], ["R-01"])
        self.fake.arecall.side_effect = TimeoutError()
        self.reply(["S1-M22"])
        answer = self.ask("cloud", headers=GROQ | HEADERS, engine="groq").json()
        self.assertEqual((answer["engine"], answer["mode"]), ("groq", "records"))
        self.assertIn("Hindsight unavailable", answer["notice"])
        self.assertEqual(answer["reviews"], [])

    def test_timeline_and_sources(self):
        data = self.client.get(PATIENT + "/timeline").json()
        self.assertEqual(data["patient"]["name"], "Willard Vandervort")
        self.assertEqual(data["flag"], ["S1-M22", "S1-E26"])
        self.assertIn("Hydrochlorothiazide", data["flag_detail"])
        self.assertEqual(len(data["events"]), 51)
        self.assertEqual(len({e["hospital"] for e in data["events"]}), 4)
        for e in data["events"][:10]:
            self.assertEqual(e, self.client.get(PATIENT + "/sources/" + e["id"]).json())
        other_data = self.client.get(OTHER + "/timeline").json()
        self.assertEqual(other_data["patient"]["name"], "Julio Patricio Lucio")
        self.assertEqual(len(other_data["events"]), 24)
        self.assertEqual(other_data["flag"], ["S2-M03", "S2-E21"])
        self.assertIn("Meperidine", other_data["flag_detail"])
        self.assertEqual(self.client.get(PATIENT + "/fhir?limit=2").json()["total"], 610)
        self.assertEqual(self.client.get(OTHER + "/fhir?limit=2").json()["total"], 388)
        p3 = self.client.get("/api/patients/P003/timeline").json()
        self.assertEqual(p3["patient"]["name"], "Ravi Kumar")
        self.assertEqual(len(p3["events"]), 8)
        self.assertEqual(p3["flag"], ["S3-M02", "S3-E06"])
        p4 = self.client.get("/api/patients/P004/timeline").json()
        self.assertEqual(p4["patient"]["name"], "Anita Rao")
        self.assertEqual(len(p4["events"]), 8)
        self.assertEqual(p4["flag"], ["S4-M02", "S4-E06"])
        self.assertEqual(self.client.get(OTHER + "/sources/S1-M22").status_code, 404)
        self.assertEqual(self.client.get("/api/patients/P999/timeline").status_code, 403)

    def test_new_visit_persistence_and_closure(self):
        result = self.client.post(PATIENT + "/reviews", json={"note": "Call next week", "source_ids": ["S1-M22"]})
        self.assertEqual(result.status_code, 201)
        rid = result.json()["id"]
        server.setup()
        baseline = self.ask("records").json()
        answer = self.ask("memory").json()
        self.assertEqual(baseline["claims"], answer["claims"])
        self.assertEqual(baseline["reviews"], [])
        self.assertEqual(answer["reviews"][0]["note"], "Call next week")
        self.assertEqual(self.ask("memory", OTHER).json()["reviews"], [])
        self.assertEqual(self.client.post(OTHER + f"/reviews/{rid}/close").status_code, 404)
        self.assertEqual(self.client.post(PATIENT + f"/reviews/{rid}/close").status_code, 200)
        self.assertNotIn(rid, self.ask("memory").text)
        self.assertIn(rid, self.client.get(PATIENT + "/timeline").text)
        self.cloud.assert_not_called()
        self.config.assert_not_called()

    def test_invalid_sources_and_no_unconfirmed_cloud(self):
        body = {"note": "Invalid source", "source_ids": ["S1-E26"]}
        self.assertEqual(self.client.post(OTHER + "/reviews", json=body).status_code, 400)
        self.assertEqual(self.client.post(PATIENT + "/reviews", json={**body, "note":" "}).status_code, 422)
        self.assertEqual(self.ask("cloud").status_code, 403)
        self.assertEqual(self.ask("cloud", OTHER).status_code, 403)
        self.assertEqual(self.client.post(PATIENT + "/reviews/R-01/retain").status_code, 403)
        self.cloud.assert_not_called()

    def test_confirmed_cloud_uses_only_matched_reviews(self):
        self.fake.aretain = AsyncMock(return_value=SimpleNamespace(success=True, items_count=1, var_async=False))
        self.fake.arecall = AsyncMock(return_value=SimpleNamespace(results=[
            SimpleNamespace(document_id="R-01-v1"), SimpleNamespace(document_id="unknown"),
        ]))
        result = self.client.post(PATIENT + "/reviews/R-01/retain", headers=HEADERS)
        self.assertEqual(result.json(), {"synced": True})
        response = self.ask("cloud", headers=HEADERS).json()
        self.assertEqual([r["id"] for r in response["reviews"]], ["R-01"])
        self.fake.arecall.assert_awaited_once()
        self.fake.aretain.assert_awaited_once()
        self.client.post(PATIENT + "/reviews/R-01/close")
        self.assertEqual(self.ask("cloud", headers=HEADERS).json()["reviews"], [])

    def test_outage_preserves_local_workspace(self):
        self.fake.arecall = AsyncMock(side_effect=TimeoutError("provider detail"))
        result = self.ask("cloud", headers=HEADERS)
        self.assertEqual(result.status_code, 503)
        self.assertNotIn("provider detail", result.text)
        self.assertTrue(self.ask("memory").json()["reviews"])
        self.fake.aclose.assert_awaited_once()

    def test_revoked_demo_grant_blocks_routes_and_providers(self):
        revoked = self.client.post(PATIENT + "/access", json={"granted": False})
        self.assertEqual(revoked.status_code, 200)
        self.assertFalse(revoked.json()["granted"])
        listing = {p["id"]: p["granted"] for p in self.client.get("/api/patients").json()}
        self.assertEqual(listing, {"P001": False, "P002": True, "P003": True, "P004": True})

        self.assertEqual(self.client.get(PATIENT + "/timeline").status_code, 403)
        self.assertEqual(self.client.get(PATIENT + "/sources/S1-M22").status_code, 403)
        self.assertEqual(self.client.get(PATIENT + "/fhir").status_code, 403)
        self.assertEqual(self.client.post(PATIENT + "/reviews", json={"note": "Blocked", "source_ids": ["S1-M22"]}).status_code, 403)
        self.assertEqual(self.client.post(PATIENT + "/reviews/R-01/close").status_code, 403)
        self.assertEqual(self.client.post(PATIENT + "/reviews/R-01/retain", headers=HEADERS).status_code, 403)
        self.assertEqual(self.ask("cloud", headers=GROQ | HEADERS, engine="groq").status_code, 403)
        self.assertEqual(self.client.post("/api/patients/P999/access", json={"granted": False}).status_code, 403)
        self.post.assert_not_awaited()
        self.cloud.assert_not_called()

        restored = self.client.post(PATIENT + "/access", json={"granted": True})
        self.assertEqual(restored.status_code, 200)
        self.assertTrue(restored.json()["granted"])
        self.assertEqual(self.client.get(PATIENT + "/timeline").status_code, 200)

    def test_postgres_url_translates_queries_and_never_leaks_url(self):
        executed = []

        class FakeConn:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def execute(self, sql, params=()):
                executed.append((sql, params))
                return []

        with patch.object(server, "DB", server.DEFAULT_DB), patch.dict(
            "os.environ", {"DATABASE_URL": "postgresql://postgres:secret@db.example.supabase.co:5432/postgres"}
        ), patch.object(server.psycopg, "connect", return_value=FakeConn()) as connect:
            config = self.client.get("/api/config").json()
            self.assertEqual(config["database"], "postgres")
            self.assertNotIn("secret", json.dumps(config))
            self.assertEqual(server.reviews("P001", []), [])
            connect.assert_called_once()
            sql, params = executed[0]
            self.assertIn("ORDER BY seq DESC", sql)
            self.assertIn("patient=%s", sql)
            self.assertEqual(params, ("P001",))

    def test_auto_mode_triggers_hindsight_only_for_handoff_questions(self):
        self.fake.arecall = AsyncMock(return_value=SimpleNamespace(results=[
            SimpleNamespace(document_id="S1-E12", text="Patient had viral sinusitis in 2017."),
            SimpleNamespace(document_id="R-01-v1", text="Verify Hydrochlorothiazide status."),
        ]))
        self.post.return_value = httpx.Response(200, json={"choices": [{
            "finish_reason": "stop",
            "message": {"content": json.dumps({
                "summary": "Hello! Ask me about Willard's medical history.",
                "claims": [{"text": "Recent checkup at Berkshire Medical Center Inc.", "source_ids": ["S1-E26"]}],
                "follow_up": "",
            })},
        }]})
        greeting = self.ask(
            "auto", headers=GROQ | HEADERS, engine="groq",
            question="hi",
            history=[],
        ).json()
        self.assertEqual(greeting["engine"], "groq")
        self.assertFalse(greeting["hindsight_used"])
        self.fake.arecall.assert_not_awaited()

        clinical = self.ask(
            "auto", headers=GROQ | HEADERS, engine="groq",
            question="Did he have fever or viral sinusitis before, and what follow-ups are open?",
        ).json()
        self.assertTrue(clinical["hindsight_used"])
        self.assertEqual(clinical["hindsight_action"], "recalled")
        self.assertEqual(clinical["mode"], "cloud")
        self.assertEqual([r["id"] for r in clinical["reviews"]], ["R-01"])
        self.fake.arecall.assert_awaited_once()
        sent = json.loads(self.post.await_args.kwargs["json"]["messages"][1]["content"])
        self.assertIn("S1-E12", [r["id"] for r in sent["records"]])
        self.assertTrue(sent["hindsight_memories"])

    def test_chat_retain_and_review_retain_persist_sql_and_hindsight(self):
        self.fake.aretain = AsyncMock(return_value=SimpleNamespace(success=True, items_count=1, var_async=False))
        chat_res = self.ask(
            "auto", headers=GROQ | HEADERS, engine="groq",
            question="Remember to verify Hydrochlorothiazide with Community Health Programs",
        ).json()
        self.assertEqual(chat_res["hindsight_action"], "retained")
        self.assertTrue(chat_res["hindsight_used"])
        self.fake.aretain.assert_awaited_once()
        self.post.assert_not_awaited()

        form_res = self.client.post(
            PATIENT + "/reviews",
            json={"note": "Confirm Naproxen with Berkshire Medical", "source_ids": ["S1-M09"], "retain": True},
            headers=HEADERS,
        ).json()
        self.assertTrue(form_res["synced"])
        self.assertEqual(self.fake.aretain.await_count, 2)
        timeline_reviews = {r["id"]: r for r in self.client.get(PATIENT + "/timeline").json()["reviews"]}
        self.assertTrue(timeline_reviews[form_res["id"]]["synced"])

    def test_natural_statement_auto_retains_via_groq_new_note(self):
        self.fake.arecall = AsyncMock(return_value=SimpleNamespace(results=[
            SimpleNamespace(document_id="S1-E10", text="Viral sinusitis on 2017-03-27."),
        ]))
        self.fake.aretain = AsyncMock(return_value=SimpleNamespace(success=True, items_count=1, var_async=False))
        self.post.return_value = httpx.Response(200, json={"choices": [{
            "finish_reason": "stop",
            "message": {"content": json.dumps({
                "summary": "Logged that the patient currently reports fever. Prior history includes viral sinusitis in 2017.",
                "claims": [{"text": "Viral sinusitis documented in 2017.", "source_ids": ["S1-E10"]}],
                "follow_up": "Check current temperature and vitals.",
                "new_note": "Patient currently reports fever during visit.",
            })},
        }]})
        res = self.ask(
            "auto", headers=GROQ | HEADERS, engine="groq",
            question="now patient is saying he has fever now",
        ).json()
        self.assertEqual(res["engine"], "groq")
        self.assertEqual(res["hindsight_action"], "retained")
        self.assertTrue(res["hindsight_used"])
        self.fake.aretain.assert_awaited_once()
        self.assertTrue(any(r["note"] == "Patient currently reports fever during visit." and r["synced"]
                            for r in self.client.get(PATIENT + "/timeline").json()["reviews"]))

    def test_health_and_allowed_hosts_parsing(self):
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json(), {"status": "ok"})
        with patch.dict(server.os.environ, {"ALLOWED_HOSTS": "13.232.10.5, example.com "}):
            self.assertEqual(server._allowed_hosts(), ["13.232.10.5", "example.com"])
        with patch.dict(server.os.environ, {"ALLOWED_HOSTS": "*"}):
            self.assertEqual(server._allowed_hosts(), ["*"])
        with patch.dict(server.os.environ, {"ALLOWED_HOSTS": ""}):
            self.assertEqual(server._allowed_hosts(), ["localhost", "127.0.0.1", "testserver"])

    def test_three_bank_hindsight_recall_and_retain(self):
        self.config.return_value = {
            **self.config.return_value,
            "HINDSIGHT_BANK_ID": "Medicine M",
            "HINDSIGHT_EXACT_NOTES_BANK_ID": "medibridge-exact-notes",
            "HINDSIGHT_VISIT_BRIEF_BANK_ID": "medibridge-visit-brief",
        }
        cfg = self.client.get("/api/config").json()
        self.assertEqual(cfg["hindsight_banks"], ["Medicine M", "medibridge-exact-notes", "medibridge-visit-brief"])

        self.fake.arecall = AsyncMock(return_value=SimpleNamespace(results=[
            SimpleNamespace(document_id="R-01-v1", text="Verify Hydrochlorothiazide status."),
        ]))
        self.fake.aretain = AsyncMock(return_value=SimpleNamespace(success=True, items_count=1, var_async=False))
        self.post.return_value = httpx.Response(200, json={"choices": [{
            "finish_reason": "stop",
            "message": {"content": json.dumps({
                "summary": "Patient history summarized across all three banks.",
                "claims": [{"text": "Verify Hydrochlorothiazide status.", "source_ids": ["R-01"]}],
                "follow_up": "",
                "new_note": "",
            })},
        }]})
        res = self.ask("auto", headers=GROQ | HEADERS, engine="groq", question="What is the patient condition and open review?").json()
        self.assertEqual(res["hindsight_banks"], ["Medicine M", "medibridge-exact-notes", "medibridge-visit-brief"])
        self.assertEqual(self.fake.arecall.await_count, 3)
        for call in self.fake.arecall.await_args_list:
            self.assertEqual(call.kwargs["tags"], ["patient:P001"])
            self.assertEqual(call.kwargs["tags_match"], "any_strict")
        brief_call = [c for c in self.fake.arecall.await_args_list if c.kwargs["bank_id"] == "medibridge-visit-brief"][0]
        self.assertTrue(brief_call.kwargs.get("prefer_observations"))

        save = self.client.post(
            PATIENT + "/reviews",
            json={"note": "Confirm blood pressure check next visit", "source_ids": ["S1-M22"], "retain": True},
            headers=HEADERS,
        ).json()
        self.assertTrue(save["synced"])
        self.assertEqual(self.fake.aretain.await_count, 3)

    def test_multi_patient_groq_and_cross_patient_hindsight_isolation(self):
        self.fake.arecall = AsyncMock(return_value=SimpleNamespace(results=[
            SimpleNamespace(document_id="S1-E26", text="Willard Vandervort carried forward list.", tags=["patient:P001"]),
            SimpleNamespace(document_id="R-01-v1", text="P001 secret review note.", tags=[]),
            SimpleNamespace(document_id="S3-E06", text="Ravi Kumar imported Hydrochlorothiazide history.", tags=["patient:P003"]),
        ]))
        self.post.return_value = httpx.Response(200, json={"choices": [{
            "finish_reason": "stop",
            "message": {"content": json.dumps({
                "summary": "Ravi Kumar has an imported medication listing for Hydrochlorothiazide.",
                "claims": [{"text": "Hydrochlorothiazide appears on Deccan Demo Hospital list.", "source_ids": ["S3-E06"]}],
                "follow_up": "",
                "new_note": "",
            })},
        }]})
        res = self.ask("auto", patient="/api/patients/P003", headers=GROQ | HEADERS, engine="groq",
                       question="What medications are in Ravi Kumar's history?").json()
        self.assertEqual(res["engine"], "groq")
        self.assertEqual(res["mode"], "cloud")
        self.assertEqual(self.fake.arecall.await_args.kwargs["tags"], ["patient:P003"])
        self.assertEqual(self.fake.arecall.await_args.kwargs["tags_match"], "any_strict")
        sent = json.dumps(self.post.await_args.kwargs["json"])
        self.assertNotIn("Willard Vandervort", sent)
        self.assertNotIn("P001 secret review note", sent)
        self.assertIn("Ravi Kumar imported Hydrochlorothiazide history.", sent)

    def test_add_sql_patient_auto_retains_and_creates_mental_model(self):
        self.config.return_value = {
            **self.config.return_value,
            "HINDSIGHT_BANK_ID": "Medicine M",
            "HINDSIGHT_EXACT_NOTES_BANK_ID": "medibridge-exact-notes",
            "HINDSIGHT_VISIT_BRIEF_BANK_ID": "medibridge-visit-brief",
        }
        self.fake.alist_documents = AsyncMock(return_value=SimpleNamespace(items=[]))
        self.fake.aretain_batch = AsyncMock(return_value=SimpleNamespace(success=True, items_count=1))
        self.fake.alist_mental_models = AsyncMock(return_value=SimpleNamespace(items=[]))
        self.fake.acreate_mental_model = AsyncMock(return_value=SimpleNamespace(operation_id="op-1"))

        res = self.client.post("/api/patients", headers=HEADERS, json={
            "id": "P005",
            "name": "Meera Nair",
            "age": 48,
            "sex": "Female",
            "site": "Apollo Demo Hospital",
            "events": [
                {
                    "id": "S5-M01",
                    "hospital": "Sunshine Demo Clinic",
                    "date": "2024-05-10",
                    "title": "Completed order: Metformin",
                    "kind": "stopped",
                    "procedure": "MedicationRequest (completed)",
                    "medicine": "Metformin 500 mg",
                    "excerpt": "Metformin 500 mg recorded with FHIR status 'completed' at Sunshine Demo Clinic on 2024-05-10.",
                },
                {
                    "id": "S5-E01",
                    "hospital": "Apollo Demo Hospital",
                    "date": "2026-11-01",
                    "title": "Imported medication history",
                    "kind": "imported_history",
                    "procedure": "Medication reconciliation",
                    "excerpt": "Recorded medication list: Metformin 500 mg — imported list, current use unconfirmed.",
                },
            ],
        })
        self.assertEqual(res.status_code, 201)
        body = res.json()
        self.assertTrue(body["hindsight_synced"])
        self.assertEqual(body["mental_models_created"], ["P005"])
        self.assertEqual(self.fake.aretain_batch.await_count, 3)
        self.fake.acreate_mental_model.assert_awaited_once()
        mm_kwargs = self.fake.acreate_mental_model.await_args.kwargs
        self.assertEqual(mm_kwargs["bank_id"], "medibridge-visit-brief")
        self.assertEqual(mm_kwargs["id"], "p005-brief")
        self.assertEqual(mm_kwargs["tags"], ["patient:P005"])
        self.assertEqual(mm_kwargs["trigger"], {"refresh_after_consolidation": True})

        tl = self.client.get("/api/patients/P005/timeline").json()
        self.assertEqual(tl["patient"]["name"], "Meera Nair")
        self.assertEqual(tl["flag"], ["S5-M01", "S5-E01"])

    def test_long_assistant_history_turn_is_accepted(self):
        long_summary = "Clinical history summary. " * 40  # > 600 chars, within Answer.summary max_length=4000
        self.post.return_value = httpx.Response(200, json={"choices": [{
            "finish_reason": "stop",
            "message": {"content": json.dumps({
                "summary": "Follow-up answered cleanly.",
                "claims": [{"text": "Hydrochlorothiazide order was completed.", "source_ids": ["S1-M22"]}],
                "follow_up": "",
                "new_note": "",
            })},
        }]})
        res = self.client.post(
            PATIENT + "/ask",
            json={
                "question": "What about his fever medication?",
                "mode": "cloud",
                "engine": "groq",
                "history": [
                    {"role": "user", "text": "Summarize the clinical history"},
                    {"role": "assistant", "text": long_summary},
                ],
            },
            headers=GROQ | HEADERS,
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["summary"], "Follow-up answered cleanly.")
