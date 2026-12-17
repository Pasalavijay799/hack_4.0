"""Idempotent structured seed of P001 across all configured MediBridge Hindsight banks."""
import asyncio
import re

from hindsight_client import Hindsight

from . import app


def _build_handoff_items(events: list[dict], reviews: list) -> list[dict]:
    seen_meds: set[tuple[str, str]] = set()
    selected: list[dict] = []
    for ev in reversed(events):  # oldest -> newest
        if ev["kind"] in ("prescribed", "stopped"):
            key = (ev["medicine"] or ev["title"], ev["kind"])
            if key in seen_meds and ev["id"] != "S1-M22":
                continue
            seen_meds.add(key)
        selected.append(ev)

    items = [
        {
            "document_id": ev["id"],
            "content": f"[{ev['date']}] {ev['hospital']} — {ev['title']}. {ev['excerpt']}",
            "timestamp": f"{ev['date']}T12:00:00Z",
            "context": f"Historical EHR clinical record for Willard Vandervort (P001) at {ev['hospital']}.",
            "metadata": {"event_id": ev["id"], "hospital": ev["hospital"], "date": ev["date"], "kind": ev["kind"]},
            "tags": ["ehr_history", ev["kind"]],
        }
        for ev in selected
    ]
    for rev in reviews:
        items.append({
            "document_id": rev.document_id,
            "content": rev.note,
            "context": "Doctor-confirmed follow-up task and medication reconciliation for a synthetic patient.",
            "metadata": {"review_id": rev.id, "version": str(rev.version), "source_ids": ",".join(rev.source_ids)},
            "tags": ["review", "open_handoff"],
        })
    return items


def _build_exact_note_items(events: list[dict], reviews: list) -> list[dict]:
    items: list[dict] = []
    for ev in reversed(events):
        if ev["id"].startswith("S1-E"):
            items.append({
                "document_id": ev["id"],
                "content": (
                    f"[{ev['date']}] Facility: {ev['hospital']} | Source: {ev['id']} | "
                    f"Record: {ev['title']} | {ev['excerpt']}"
                ),
                "timestamp": f"{ev['date']}T12:00:00Z",
                "context": "Verbatim clinical encounter documentation preserving dates, facilities, and uncertainty.",
                "metadata": {"event_id": ev["id"], "hospital": ev["hospital"], "date": ev["date"]},
                "tags": ["exact_note", ev["kind"]],
            })
    for rev in reviews:
        items.append({
            "document_id": rev.document_id,
            "content": rev.note,
            "context": "Verbatim clinician follow-up review note preserving original wording and source IDs.",
            "metadata": {"review_id": rev.id, "version": str(rev.version), "source_ids": ",".join(rev.source_ids)},
            "tags": ["exact_note", "review"],
        })
    return items


def _build_visit_brief_items(patient_meta: dict, events: list[dict], reviews: list) -> list[dict]:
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
    cond_lines = "; ".join(f"{name} ({d1}..{d2})" for name, (d1, d2) in conditions.items()) or "None documented."
    open_lines = "\n".join(f"- {r.id} (sources {', '.join(r.source_ids)}): {r.note}" for r in reviews) or "None open."

    return [
        {
            "document_id": "P001-BRIEF-PROFILE",
            "content": (
                f"Patient condition overview: {patient_meta['name']} (ID P001, {patient_meta['age']} yrs, "
                f"{patient_meta['sex']}). Primary latest site: {patient_meta['site']}. "
                f"Longitudinal care across {len(hospitals)} facilities ({', '.join(hospitals)}) "
                f"from {span} covering {len(events)} clinical records."
            ),
            "context": "Structured patient demographic and cross-facility continuity overview.",
            "tags": ["visit_brief", "demographics"],
        },
        {
            "document_id": "P001-BRIEF-CONDITIONS",
            "content": (
                f"Longitudinal diagnoses and clinical conditions for {patient_meta['name']} (P001): "
                f"{cond_lines}. Allergies documented: {', '.join(allergies) or 'None verified'}."
            ),
            "context": "Structured longitudinal chronic and acute condition summary.",
            "tags": ["visit_brief", "conditions"],
        },
        {
            "document_id": "P001-BRIEF-MEDICATIONS",
            "content": (
                f"Medication profile for {patient_meta['name']} (P001). "
                f"Active prescriptions: {'; '.join(active_meds) or 'None'}. "
                f"Latest completed/stopped orders: {'; '.join(stopped_meds[-5:]) or 'None'}. "
                f"Open medication discrepancy sources: {', '.join(flag_ids) or 'None'}. "
                f"Note: carried-forward medication lists on later encounters do not prove active current consumption."
            ),
            "context": "Structured active vs completed medication reconciliation summary.",
            "tags": ["visit_brief", "medications"],
        },
        {
            "document_id": "P001-BRIEF-PROCEDURES",
            "content": (
                f"Major clinical procedures, hospitalizations, and screenings for {patient_meta['name']} (P001): "
                + "; ".join(procedures[-12:]) + "."
            ),
            "context": "Structured longitudinal procedure and screening summary.",
            "tags": ["visit_brief", "procedures"],
        },
        {
            "document_id": "P001-BRIEF-OPEN-HANDOFF",
            "content": (
                f"Currently open clinician handoff tasks & live visit observations for {patient_meta['name']} (P001):\n"
                f"{open_lines}"
            ),
            "context": "Structured summary of open clinician follow-ups and current patient condition notes.",
            "tags": ["visit_brief", "open_handoff"],
        },
    ]


async def _seed_bank(client: Hindsight, bank_id: str, items: list[dict]) -> None:
    existing = await client.alist_documents(bank_id)
    existing_ids = {d.id for d in existing.items}
    missing = [it for it in items if it["document_id"] not in existing_ids]
    if not missing:
        print(f"Bank '{bank_id}': already up to date ({len(existing_ids)} docs).")
        return
    print(f"Bank '{bank_id}': retaining {len(missing)} new structured docs...")
    res = await client.aretain_batch(bank_id=bank_id, items=missing, retain_async=False)
    print(f"Bank '{bank_id}': retain result -> success={res.success}, items={res.items_count}")


async def seed_p001_history() -> None:
    app.setup()
    events = app.timeline("P001")
    reviews = app.open_reviews("P001", events)
    with app.database() as db:
        patient_meta = app._patient_record(db, "P001")

    config = app.settings()
    key = (config.get("HINDSIGHT_API_KEY") or "").strip()
    url = (config.get("HINDSIGHT_BASE_URL") or "").strip().rstrip("/")
    banks = app._hindsight_banks(config)
    if not key or not banks or not url:
        raise SystemExit("Configure HINDSIGHT_API_KEY, HINDSIGHT_BASE_URL, and bank IDs in backend/.env.")

    client = Hindsight(base_url=url, api_key=key, timeout=60, max_attempts=1)
    try:
        for role, bank_id in banks:
            if role == "handoff":
                items = _build_handoff_items(events, reviews)
            elif role == "exact":
                items = _build_exact_note_items(events, reviews)
            else:
                items = _build_visit_brief_items(patient_meta, events, reviews)
            await _seed_bank(client, bank_id, items)
    finally:
        await client.aclose()


if __name__ == "__main__":
    asyncio.run(seed_p001_history())
