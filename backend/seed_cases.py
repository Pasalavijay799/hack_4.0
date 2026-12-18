"""Ingest per-patient structured case summaries into the MediBridge Hindsight Knowledge Bank.

One structured case summary per patient (PAT-001 -> P001, PAT-009 -> P002,
PAT-012 -> P003, PAT-016 -> P004), tagged ``patient:P00N`` so the assistant can
recall each patient's reference case in strict isolation, exactly like the report
PDFs seeded by ``seed_reports.py``. The summaries are embedded here as markdown and
ingested in-memory (no files on disk). Idempotent: re-running skips cases already
present (document id ``P00N-CASE``).

Usage:
    .venv\\Scripts\\python.exe -m backend.seed_cases
"""
import asyncio
from typing import Any

from . import app
from .seed_reports import knowledge_bank, _ids

# patient id -> (short title, structured markdown summary)
CASES: list[tuple[str, str, str]] = [
    (
        "P001",
        "PAT-001 - Heart & Stroke (iTTP)",
        """# PAT-001 - Heart & Stroke

**Patient:** 59-year-old male

**Related disease:** Acquired immune-mediated thrombotic thrombocytopenic purpura (iTTP), diabetes mellitus, and recurrent acute ischemic stroke.

**CT scan record:** Admission brain CT showed a right middle cerebral artery (MCA) parietotemporal lobe infarct; a 24-hour repeat CT showed a new left frontal lobe ischemic lesion in the left MCA territory.

**Blood test record:** Platelets dropped from 77 x 10^3/uL to 21 x 10^3/uL; haemoglobin dropped from 15.0 to 11.8 g/dL; LDH 1,148 U/L; total bilirubin 1.9 to 4.4 mg/dL (indirect 1.1 to 3.1 mg/dL); reticulocytes 2.6%; elevated ESR, CRP, ferritin, fibrinogen, and D-dimer. Diagnosis confirmed via ADAMTS-13 assay.

**Vitals:** Temperature 37.4 C, BP 150/90 mmHg, HR 73 bpm, RR 16/min, SpO2 97%.

**Reference:** PMC9883936 - Two Ischemic Stroke Events Within 48 h.
""",
    ),
    (
        "P002",
        "PAT-009 - Kidney Stone (cystinuria)",
        """# PAT-009 - Kidney Stone

**Patient:** 2-year-old female

**Related disease:** Cystinuria / antenatal urolithiasis and left ureteropelvic junction (UPJ) obstruction.

**CT scan record:** CT KUB showed a 2.4 x 1.1 cm oval pelvic stone (2.58 g, 100% cystine) with left hydronephrosis (pelvic diameter 13.1 mm). A 1.5-year follow-up showed recurrent non-obstructive stones of 7 mm (lower pole) and 9 mm (pelvic).

**Blood test record:** Serum creatinine 0.4 mg/dL, bicarbonate 27.6 mmol/L, eGFR 82%.

**Reference:** PMC9403006 - Antenatal Urolithiasis: A Case Report.
""",
    ),
    (
        "P003",
        "PAT-012 - Diabetes / Sugar Level (beta-thalassemia)",
        """# PAT-012 - Diabetes / Sugar Level

**Patient:** 36-year-old female

**Related disease:** Silent beta-thalassemia (Hb J-Bangkok variant) masking impaired glucose tolerance and insulin resistance.

**CT scan record:** No CT scan performed. Diagnosed via HPLC chromatogram, haemoglobin electrophoresis, and genetic sequencing showing the HBB: c.170G>A mutation.

**Blood test record:** HbA1c 3.4% (reference 3.9-6.1%); fasting blood glucose 100.8 mg/dL; OGTT 2-hour plasma glucose 166.3 mg/dL (dropped to 130.3 mg/dL after 3 months); glycated albumin (GA) 14.89% (dropped to 13.67%); Hb 138 g/L; MCV 96 fL.

**Reference:** PMC9114733 - Abnormally Low HbA1c Caused by Rare beta-Thalassemia.
""",
    ),
    (
        "P004",
        "PAT-016 - Thyroid / Endocrine (hypothyroidism)",
        """# PAT-016 - Thyroid / Endocrine

**Patient:** 49-year-old male

**Related disease:** Long-term asymptomatic severe primary hypothyroidism (Hashimoto's thyroiditis) with mixed dyslipidemia and elevated muscle enzymes.

**Imaging record:** Thyroid ultrasound demonstrated a very atrophic thyroid gland with a benign cyst replacing the right thyroid lobe.

**Blood test record:** TSH 153 and 172 mIU/L; Free T4 0.07 ng/dL (repeat 1.13 after treatment); Free T3 0.4; CK 2,797 U/L (dropped to 297 U/L); AST 90 U/L; ALT 48 U/L; total cholesterol 310 mg/dL; LDL 217 mg/dL; triglycerides 168 mg/dL; HDL 59 mg/dL; Anti-TPO 16; TRAb 16.

**Reference:** PMC11835451 - A Case Report of Long-Term Asymptomatic Primary Hypothyroidism.
""",
    ),
]


async def seed_cases(*, client: Any = None) -> dict:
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
    ingested: list[str] = []
    skipped: list[str] = []
    try:
        # 1. Ensure the knowledge bank exists (idempotent, shared with seed_reports).
        try:
            existing_banks = _ids(await hc.alist_knowledge_banks())
        except Exception:
            existing_banks = set()
        if bank not in existing_banks:
            try:
                await hc.acreate_knowledge_bank(bank_id=bank)
                created_bank = True
                print(f"Created knowledge bank '{bank}'.")
            except Exception as exc:
                print(f"Knowledge bank create note: {exc}")

        # 2. Skip cases already ingested.
        try:
            existing_docs = _ids(await hc.alist_knowledge_documents(bank_id=bank))
        except Exception:
            existing_docs = set()

        files: list[tuple[str, bytes]] = []
        files_options: list[dict] = []
        pending: list[str] = []
        for pid, _title, markdown in CASES:
            doc_id = f"{pid}-CASE"
            if doc_id in existing_docs:
                skipped.append(pid)
                continue
            files.append((f"{doc_id}.md", markdown.encode("utf-8")))
            files_options.append({
                "document_id": doc_id,
                "tags": [f"patient:{pid}", "case_report", "structured", "knowledge"],
            })
            pending.append(pid)

        # 3. Ingest the structured summaries (Hindsight splits and embeds them).
        if files:
            print(f"Ingesting {len(files)} structured case summary(ies) into '{bank}'...")
            res = await hc.aingest_knowledge_files(bank_id=bank, files=files, files_options=files_options)
            doc_ids = list(getattr(res, "document_ids", None) or [])
            op_ids = list(getattr(res, "operation_ids", None) or [])
            ingested = pending
            print(f"Ingest accepted. documents={doc_ids or '(see bank)'} operations={op_ids or '(none)'}")
            print("Note: embedding runs in the background; documents become searchable shortly.")
        else:
            print("Nothing to ingest; all case summaries already present.")
    finally:
        if owns_client:
            await hc.aclose()

    return {
        "bank": bank,
        "created_bank": created_bank,
        "ingested": ingested,
        "skipped_existing": skipped,
    }


if __name__ == "__main__":
    print(asyncio.run(seed_cases()))
