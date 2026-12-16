"""One-time idempotent seed of P001's longitudinal clinical history into Hindsight Cloud."""
import asyncio

from dotenv import dotenv_values
from hindsight_client import Hindsight

from . import app


async def seed_p001_history() -> None:
    app.setup()
    events = app.timeline("P001")
    # Select all 26 clinical encounters + distinct medication milestones (skipping repetitive annual refills)
    seen_meds: set[tuple[str, str]] = set()
    selected: list[dict] = []
    for ev in reversed(events):  # chronological oldest -> newest
        if ev["kind"] in ("prescribed", "stopped"):
            key = (ev["medicine"] or ev["title"], ev["kind"])
            if key in seen_meds and ev["id"] != "S1-M22":
                continue
            seen_meds.add(key)
        selected.append(ev)

    config = app.settings()
    key = (config.get("HINDSIGHT_API_KEY") or "").strip()
    bank = (config.get("HINDSIGHT_BANK_ID") or "").strip()
    url = (config.get("HINDSIGHT_BASE_URL") or "").strip().rstrip("/")
    if not key or not bank or not url:
        raise SystemExit("Configure HINDSIGHT_API_KEY, HINDSIGHT_BANK_ID, and HINDSIGHT_BASE_URL in backend/.env.")

    client = Hindsight(base_url=url, api_key=key, timeout=60, max_attempts=1)
    try:
        existing = await client.alist_documents(bank)
        existing_ids = {d.id for d in existing.items}
        items = []
        for ev in selected:
            if ev["id"] in existing_ids:
                continue
            items.append({
                "document_id": ev["id"],
                "content": f"[{ev['date']}] {ev['hospital']} — {ev['title']}. {ev['excerpt']}",
                "timestamp": f"{ev['date']}T12:00:00Z",
                "context": f"Historical EHR clinical record for Willard Vandervort (P001) at {ev['hospital']}.",
                "metadata": {"event_id": ev["id"], "hospital": ev["hospital"], "date": ev["date"], "kind": ev["kind"]},
                "tags": ["ehr_history", ev["kind"]],
            })
        if not items:
            print(f"All {len(selected)} P001 history items are already in bank '{bank}'.")
            return
        print(f"Retaining {len(items)} longitudinal clinical events into bank '{bank}'...")
        res = await client.aretain_batch(bank_id=bank, items=items, retain_async=False)
        print("Retain result:", res)
    finally:
        await client.aclose()


if __name__ == "__main__":
    asyncio.run(seed_p001_history())

