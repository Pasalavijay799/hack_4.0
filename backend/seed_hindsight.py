"""Idempotent structured sync of SQL patients (data + Mental Models) into MediBridge Hindsight banks."""
import asyncio
import re
from typing import Any, Iterable

from . import app
from .memory import ensure_patient_mental_model


def _patient_tag(pid: str) -> list[str]:
    return [f"patient:{pid}"]


def _build_handoff_items(pid: str, patient_meta: dict, events: list[dict], reviews: list) -> list[dict]:
    seen_meds: set[tuple[str, str]] = set()
    selected: list[dict] = []
    flag_ids = set(app.issues(events))
    for ev in reversed(events):  # oldest -> newest
        if ev["id"] in flag_ids:
            selected.append(ev)
            continue
        if ev["kind"] in ("prescribed", "stopped"):
            key = (ev["medicine"] or ev["title"], ev["kind"])
            if key in seen_meds:
                continue
            seen_meds.add(key)
            selected.append(ev)

    items = [
        {
            "document_id": ev["id"],
            "content": f"Patient {patient_meta['name']} ({pid}) | [{ev['date']}] {ev['hospital']} — {ev['title']}. {ev['excerpt']}",
            "timestamp": f"{ev['date']}T12:00:00Z",
            "context": f"Medication reconciliation / clinical handoff record for {patient_meta['name']} ({pid}).",
            "metadata": {"patient": pid, "event_id": ev["id"], "hospital": ev["hospital"], "date": ev["date"], "kind": ev["kind"]},
            "tags": [*_patient_tag(pid), "ehr_history", ev["kind"]],
        }
        for ev in selected
    ]
    for rev in reviews:
        items.append({
            "document_id": rev.document_id,
            "content": rev.note,
            "context": f"Doctor-confirmed follow-up task and medication reconciliation for {patient_meta['name']} ({pid}).",
            "metadata": {"patient": pid, "review_id": rev.id, "version": str(rev.version), "source_ids": ",".join(rev.source_ids)},
            "tags": [*_patient_tag(pid), "review", "open_handoff"],
        })
    return items


def _build_exact_note_items(pid: str, patient_meta: dict, events: list[dict], reviews: list) -> list[dict]:
    items: list[dict] = []
    for ev in reversed(events):
        if ev["kind"] not in ("prescribed", "stopped"):
            items.append({
                "document_id": ev["id"],
                "content": (
                    f"Patient: {patient_meta['name']} ({pid}) | [{ev['date']}] Facility: {ev['hospital']} | "
                    f"Source: {ev['id']} | Record: {ev['title']} | {ev['excerpt']}"
                ),
                "timestamp": f"{ev['date']}T12:00:00Z",
                "context": f"Verbatim clinical encounter documentation for {patient_meta['name']} ({pid}).",
                "metadata": {"patient": pid, "event_id": ev["id"], "hospital": ev["hospital"], "date": ev["date"]},
                "tags": [*_patient_tag(pid), "exact_note", ev["kind"]],
            })
    for rev in reviews:
        items.append({
            "document_id": rev.document_id,
            "content": rev.note,
            "context": f"Verbatim clinician follow-up review note for {patient_meta['name']} ({pid}).",
            "metadata": {"patient": pid, "review_id": rev.id, "version": str(rev.version), "source_ids": ",".join(rev.source_ids)},
            "tags": [*_patient_tag(pid), "exact_note", "review"],
        })
    return items


def _build_visit_brief_items(pid: str, patient_meta: dict, events: list[dict], reviews: list) -> list[dict]:
    hospitals = sorted({e["hospital"] for e in events})
    dates = sorted(e["date"] for e in events if e.get("date"))
    span = f"{dates[0]} to {dates[-1]}" if dates else "N/A"

    conditions: dict[str, tuple[str, str]] = {}
    procedures: list[str] = []
    allergies: list[str] = []
    active_meds: list[str] = []
    stopped_meds: list[str] = []

    for ev in reversed(events):
        ex = ev.get("excerpt") or ""
        m_cond = re.search(r"Conditions:\s*([^.]+\.)", ex)
        if m_cond:
            for item in m_cond.group(1).rstrip(".").split(";"):
                c = item.strip()
                if c:
                    conditions[c] = (conditions.get(c, (ev["date"], ev["date"]))[0], ev["date"])
        m_all = re.search(r"Allergies:\s*([^.]+\.)", ex)
        if m_all:
            a = m_all.group(1).rstrip(".").strip()
            if a and a not in allergies:
                allergies.append(a)
        if ev["kind"] in ("surgery", "followup") and ev.get("procedure"):
            p = f"{ev['date']}: {ev['procedure']} ({ev['hospital']})"
            if p not in procedures:
                procedures.append(p)
        elif ev["kind"] == "prescribed" and ev.get("medicine"):
            label = f"{ev['medicine']} ({ev['date']} at {ev['hospital']}, {ev['id']})"
            if ev["medicine"] not in " ".join(active_meds):
                active_meds.append(label)
        elif ev["kind"] == "stopped" and ev.get("medicine"):
            label = f"{ev['medicine']} (completed {ev['date']} at {ev['hospital']}, {ev['id']})"
            stopped_meds.append(label)

    flag_ids = app.issues(events)
    cond_lines = "; ".join(f"{name} ({d1}..{d2})" for name, (d1, d2) in conditions.items()) or "None explicitly coded; see clinical notes."
    open_lines = "\n".join(f"- {r.id} (sources {', '.join(r.source_ids)}): {r.note}" for r in reviews) or "None open."

    return [
        {
            "document_id": f"{pid}-BRIEF-PROFILE",
            "content": (
                f"Patient condition overview: {patient_meta['name']} (ID {pid}, {patient_meta['age']} yrs, "
                f"{patient_meta['sex']}). Primary latest site: {patient_meta['site']}. "
                f"Longitudinal care across {len(hospitals)} facilities ({', '.join(hospitals) or patient_meta['site']}) "
                f"from {span} covering {len(events)} clinical records."
            ),
            "context": f"Structured demographic and cross-facility overview for {patient_meta['name']} ({pid}).",
            "metadata": {"patient": pid},
            "tags": [*_patient_tag(pid), "visit_brief", "demographics"],
        },
        {
            "document_id": f"{pid}-BRIEF-CONDITIONS",
            "content": (
                f"Longitudinal diagnoses and clinical conditions for {patient_meta['name']} ({pid}): "
                f"{cond_lines}. Allergies documented: {', '.join(allergies) or 'None verified'}."
            ),
            "context": f"Structured longitudinal condition summary for {patient_meta['name']} ({pid}).",
            "metadata": {"patient": pid},
            "tags": [*_patient_tag(pid), "visit_brief", "conditions"],
        },
        {
            "document_id": f"{pid}-BRIEF-MEDICATIONS",
            "content": (
                f"Medication profile for {patient_meta['name']} ({pid}). "
                f"Active prescriptions: {'; '.join(active_meds) or 'None'}. "
                f"Latest completed/stopped orders: {'; '.join(stopped_meds[-5:]) or 'None'}. "
                f"Open medication discrepancy sources: {', '.join(flag_ids) or 'None'}. "
                f"Note: carried-forward medication lists on later encounters do not prove active current consumption."
            ),
            "context": f"Structured active vs completed medication reconciliation for {patient_meta['name']} ({pid}).",
            "metadata": {"patient": pid},
            "tags": [*_patient_tag(pid), "visit_brief", "medications"],
        },
        {
            "document_id": f"{pid}-BRIEF-PROCEDURES",
            "content": (
                f"Major clinical procedures and encounters for {patient_meta['name']} ({pid}): "
                + ("; ".join(procedures[-12:]) if procedures else "See encounter list") + "."
            ),
            "context": f"Structured procedure and encounter summary for {patient_meta['name']} ({pid}).",
            "metadata": {"patient": pid},
            "tags": [*_patient_tag(pid), "visit_brief", "procedures"],
        },
        {
            "document_id": f"{pid}-BRIEF-OPEN-HANDOFF",
            "content": (
                f"Currently open clinician handoff tasks & live visit observations for {patient_meta['name']} ({pid}):\n"
                f"{open_lines}"
            ),
            "context": f"Open clinician follow-ups for {patient_meta['name']} ({pid}).",
            "metadata": {"patient": pid},
            "tags": [*_patient_tag(pid), "visit_brief", "open_handoff"],
        },
    ]


async def _seed_bank(client: Any, bank_id: str, items: list[dict]) -> int:
    if not items:
        return 0
    existing = await client.alist_documents(bank_id)
    existing_ids = {d.id for d in existing.items}
    missing = [it for it in items if it["document_id"] not in existing_ids]
    if not missing:
        print(f"Bank '{bank_id}': already up to date ({len(existing_ids)} docs).")
        return 0
    print(f"Bank '{bank_id}': retaining {len(missing)} new structured docs...")
    res = await client.aretain_batch(bank_id=bank_id, items=missing, retain_async=False)
    print(f"Bank '{bank_id}': retain result -> success={res.success}, items={res.items_count}")
    return len(missing)


async def sync_patients_to_hindsight(patient_ids: Iterable[str] | None = None, *, client: Any = None) -> dict:
    """Idempotently sync SQL patients (structured 3-bank docs + per-patient Mental Models) to Hindsight."""
    config = app.settings()
    key = (config.get("HINDSIGHT_API_KEY") or "").strip()
    url = (config.get("HINDSIGHT_BASE_URL") or "").strip().rstrip("/")
    banks = app._hindsight_banks(config)
    if not key or not banks or not url:
        raise RuntimeError("Configure HINDSIGHT_API_KEY, HINDSIGHT_BASE_URL, and bank IDs in backend/.env.")

    with app.database() as db:
        if patient_ids is None:
            pids = [r["id"] for r in db.execute("SELECT id FROM patients ORDER BY id").fetchall()]
        else:
            pids = list(dict.fromkeys(patient_ids))
        patient_rows = {pid: app._patient_record(db, pid) for pid in pids}

    per_bank: dict[str, list[dict]] = {bank_id: [] for _, bank_id in banks}
    synced_patients: list[tuple[str, str]] = []
    for pid in pids:
        patient_meta = patient_rows.get(pid)
        if not patient_meta:
            continue
        synced_patients.append((pid, patient_meta["name"]))
        events = app.timeline(pid)
        reviews = app.open_reviews(pid, events)
        for role, bank_id in banks:
            if role == "handoff":
                per_bank[bank_id].extend(_build_handoff_items(pid, patient_meta, events, reviews))
            elif role == "exact":
                per_bank[bank_id].extend(_build_exact_note_items(pid, patient_meta, events, reviews))
            else:
                per_bank[bank_id].extend(_build_visit_brief_items(pid, patient_meta, events, reviews))

    owns_client = client is None
    hc = client or app.Hindsight(base_url=url, api_key=key, timeout=60, max_attempts=1)
    retained: dict[str, int] = {}
    mental_models_created: list[str] = []
    try:
        for _, bank_id in banks:
            retained[bank_id] = await _seed_bank(hc, bank_id, per_bank[bank_id])

        brief_bank = next((bid for role, bid in banks if role == "brief"), banks[0][1])
        existing_models = list(getattr(await hc.alist_mental_models(brief_bank), "items", None) or [])
        for pid, pname in synced_patients:
            created = await ensure_patient_mental_model(hc, brief_bank, pid, pname, existing_models=existing_models)
            if created:
                mental_models_created.append(pid)
                existing_models.append(type("_MM", (), {"id": f"{pid.lower()}-brief", "name": f"{pid} · {pname} Brief", "tags": [f"patient:{pid}"]})())
    finally:
        if owns_client:
            await hc.aclose()

    return {
        "patients": [pid for pid, _ in synced_patients],
        "retained": retained,
        "mental_models_created": mental_models_created,
    }


async def seed_all_patients(patient_ids: Iterable[str] | None = None) -> None:
    app.setup()
    await sync_patients_to_hindsight(patient_ids)


if __name__ == "__main__":
    asyncio.run(seed_all_patients())
