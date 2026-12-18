"""Ingest per-patient case-report PDFs into a MediBridge Hindsight Knowledge Bank.

report-1.pdf -> P001, report-2.pdf -> P002, report-3.pdf -> P003, report-4.pdf -> P004.
Each PDF becomes one tagged knowledge document (tag ``patient:P00N``) so the assistant
can recall per-patient reference literature in strict isolation, the same way the
memory banks are tagged. Idempotent: re-running skips reports already ingested.

Usage:
    .venv\\Scripts\\python.exe -m backend.seed_reports
"""
import asyncio
from pathlib import Path
from typing import Any

from . import app

ROOT = Path(__file__).resolve().parent.parent
P_DATA = ROOT / "p_data"

# report file -> patient id. One reference case report per patient.
REPORTS: list[tuple[str, str]] = [
    ("P001", "report-1.pdf"),
    ("P002", "report-2.pdf"),
    ("P003", "report-3.pdf"),
    ("P004", "report-4.pdf"),
]


def knowledge_bank(config: dict) -> str:
    return (config.get("HINDSIGHT_KNOWLEDGE_BANK_ID") or "").strip()


def _ids(resp: Any) -> set[str]:
    items = getattr(resp, "items", None) or getattr(resp, "banks", None) or getattr(resp, "documents", None) or []
    out: set[str] = set()
    for it in items:
        for attr in ("id", "bank_id", "document_id"):
            val = getattr(it, attr, None)
            if val:
                out.add(str(val))
                break
    return out


async def seed_reports(*, client: Any = None) -> dict:
    config = app.settings()
    key = (config.get("HINDSIGHT_API_KEY") or "").strip()
    url = (config.get("HINDSIGHT_BASE_URL") or "").strip().rstrip("/")
    bank = knowledge_bank(config)
    if not key or not url or not bank:
        raise RuntimeError(
            "Set HINDSIGHT_API_KEY, HINDSIGHT_BASE_URL, and HINDSIGHT_KNOWLEDGE_BANK_ID in backend/.env."
        )

    owns_client = client is None
    hc = client or app.Hindsight(base_url=url, api_key=key, timeout=180, max_attempts=1)
    created_bank = False
    ingested: list[dict] = []
    skipped: list[str] = []
    try:
        # 1. Ensure the knowledge bank exists (idempotent).
        try:
            existing_banks = _ids(await hc.alist_knowledge_banks())
        except Exception:
            existing_banks = set()
        if bank not in existing_banks:
            try:
                await hc.acreate_knowledge_bank(bank_id=bank)
                created_bank = True
                print(f"Created knowledge bank '{bank}'.")
            except Exception as exc:  # already exists / race -> continue
                print(f"Knowledge bank create note: {exc}")

        # 2. Skip reports already ingested.
        try:
            existing_docs = _ids(await hc.alist_knowledge_documents(bank_id=bank))
        except Exception:
            existing_docs = set()

        files: list[str] = []
        files_options: list[dict] = []
        pending: list[tuple[str, str]] = []
        for pid, fname in REPORTS:
            doc_id = f"{pid}-REPORT"
            path = P_DATA / fname
            if not path.exists():
                print(f"WARNING: {path} missing, skipping {pid}.")
                continue
            if doc_id in existing_docs:
                skipped.append(pid)
                continue
            files.append(str(path))
            files_options.append({
                "document_id": doc_id,
                "tags": [f"patient:{pid}", "case_report", "knowledge"],
            })
            pending.append((pid, doc_id))

        # 3. Ingest the remaining PDFs (Hindsight parses, splits and embeds them).
        if files:
            print(f"Ingesting {len(files)} report PDF(s) into '{bank}'...")
            res = await hc.aingest_knowledge_files(bank_id=bank, files=files, files_options=files_options)
            doc_ids = list(getattr(res, "document_ids", None) or [])
            op_ids = list(getattr(res, "operation_ids", None) or [])
            for (pid, doc_id), ret_id in zip(pending, doc_ids or [d for _, d in pending]):
                ingested.append({"patient": pid, "document_id": doc_id, "returned_id": str(ret_id)})
            print(f"Ingest accepted. documents={doc_ids or '(see bank)'} operations={op_ids or '(none)'}")
            print("Note: embedding runs in the background; documents become searchable shortly.")
        else:
            print("Nothing to ingest; all reports already present.")
    finally:
        if owns_client:
            await hc.aclose()

    result = {
        "bank": bank,
        "created_bank": created_bank,
        "ingested": [i["patient"] for i in ingested],
        "skipped_existing": skipped,
    }
    return result


if __name__ == "__main__":
    print(asyncio.run(seed_reports()))
