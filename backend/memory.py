"""Hindsight integration for confirmed, synthetic MediBridge review notes."""

import asyncio
from dataclasses import dataclass
import re
from typing import Iterable

from hindsight_client import Hindsight

BANK_LABELS = {
    "handoff": "Handoff",
    "exact": "Exact Note",
    "brief": "Condition Brief",
}

RETAIN_CONTEXT = {
    "handoff": "Doctor-confirmed follow-up task and medication reconciliation for a synthetic patient.",
    "exact": "Verbatim wording of clinician note, dates, facility names, and stated uncertainty for a synthetic patient.",
    "brief": "Structured longitudinal clinical status update summarizing patient condition for a synthetic patient.",
}


def _doc_owner(doc_id: str | None) -> str | None:
    if not doc_id:
        return None
    if doc_id == "R-01-v1" or doc_id.startswith("R-01-"):
        return "P001"
    m = re.match(r"^(?:S([1-9])|P(\d{3}))-", doc_id)
    if not m:
        return None
    if m.group(1):
        return f"P00{m.group(1)}"
    return f"P{m.group(2)}"


def _belongs_to_patient(hit, patient: str | None, excluded_names: set[str]) -> bool:
    if not patient:
        return True
    tags = set(getattr(hit, "tags", None) or [])
    patient_tags = {t for t in tags if t.startswith("patient:")}
    if patient_tags and f"patient:{patient}" not in patient_tags:
        return False
    meta = getattr(hit, "metadata", None) or {}
    if isinstance(meta, dict) and meta.get("patient") and meta.get("patient") != patient:
        return False
    owner = _doc_owner(getattr(hit, "document_id", None))
    if owner and owner != patient:
        return False
    if excluded_names:
        hay = f"{getattr(hit, 'text', '') or ''} {getattr(hit, 'context', '') or ''}".lower()
        if any(name in hay for name in excluded_names):
            return False
    return True


@dataclass(frozen=True)
class Review:
    id: str
    version: int
    note: str
    source_ids: tuple[str, ...]

    @property
    def document_id(self) -> str:
        return f"{self.id}-v{self.version}"


async def retain_review(
    client: Hindsight,
    bank_id: str,
    review: Review,
    context: str = "Doctor-confirmed follow-up task for a synthetic patient.",
    patient: str | None = None,
) -> bool:
    """Call after the doctor confirms the note and the backend saves it."""
    meta = {
        "review_id": review.id,
        "version": str(review.version),
        "source_ids": ",".join(review.source_ids),
    }
    kwargs: dict = {}
    if patient:
        meta["patient"] = patient
        kwargs["tags"] = [f"patient:{patient}"]
    result = await client.aretain(
        bank_id=bank_id,
        document_id=review.document_id,
        content=review.note,
        context=context,
        metadata=meta,
        retain_async=False,
        **kwargs,
    )
    return result.success and result.items_count > 0 and not result.var_async


async def retain_review_banks(
    client: Hindsight,
    banks: Iterable[tuple[str, str]],
    review: Review,
    patient: str | None = None,
) -> tuple[bool, list[str]]:
    """Retain a confirmed review across one or more configured Hindsight banks."""
    bank_list = list(banks)
    if not bank_list:
        return False, []
    if len(bank_list) == 1:
        role, bank_id = bank_list[0]
        ok = await retain_review(client, bank_id, review, patient=patient)
        return ok, ([bank_id] if ok else [])

    results = await asyncio.gather(
        *(
            retain_review(
                client,
                bank_id,
                review,
                context=RETAIN_CONTEXT.get(role, RETAIN_CONTEXT["handoff"]),
                patient=patient,
            )
            for role, bank_id in bank_list
        ),
        return_exceptions=True,
    )
    synced: list[str] = []
    primary_ok = False
    for idx, ((_, bank_id), res) in enumerate(zip(bank_list, results)):
        if res is True:
            synced.append(bank_id)
            if idx == 0:
                primary_ok = True
    return (primary_ok or bool(synced)), synced


async def recall_reviews(
    client: Hindsight, bank_id: str, question: str, open_reviews: Iterable[Review]
) -> list[Review]:
    """Only return original, authorized reviews whose current versions matched."""
    reviews, _, _ = await recall_memory(client, bank_id, question, open_reviews, ())
    return reviews


def _collect_hits(
    hits,
    current: dict[str, Review],
    valid_events: set[str],
    matched_reviews: list[Review],
    matched_events: list[str],
    seen_reviews: set[str],
    seen_events: set[str],
    recalled_facts: list[str],
    prefix: str = "",
    max_facts: int = 8,
    patient: str | None = None,
    excluded_names: set[str] | None = None,
) -> None:
    excl = excluded_names or set()
    for hit in hits:
        if not _belongs_to_patient(hit, patient, excl):
            continue
        doc_id = getattr(hit, "document_id", None)
        text = (getattr(hit, "text", None) or "").strip()
        if text and len(recalled_facts) < max_facts:
            labeled = f"{prefix.lower()} memory: {text}" if prefix else text
            if labeled not in recalled_facts:
                recalled_facts.append(labeled)
        if not doc_id:
            continue
        if doc_id in current and doc_id not in seen_reviews:
            matched_reviews.append(current[doc_id])
            seen_reviews.add(doc_id)
        elif doc_id in valid_events and doc_id not in seen_events:
            matched_events.append(doc_id)
            seen_events.add(doc_id)


async def recall_memory(
    client: Hindsight,
    bank_id: str,
    question: str,
    open_reviews: Iterable[Review],
    valid_event_ids: Iterable[str],
    patient: str | None = None,
    excluded_names: Iterable[str] = (),
) -> tuple[list[Review], list[str], list[str]]:
    """Recall matching open reviews, linked historical event IDs, and semantic memory facts."""
    recall_kwargs: dict = {
        "bank_id": bank_id,
        "query": question,
        "types": ["world", "experience"],
        "max_tokens": 1024,
    }
    if patient:
        recall_kwargs["tags"] = [f"patient:{patient}"]
        recall_kwargs["tags_match"] = "any_strict"
    result = await client.arecall(**recall_kwargs)
    current = {review.document_id: review for review in open_reviews}
    valid_events = set(valid_event_ids)
    excl = {n.strip().lower() for n in excluded_names if n and n.strip()}
    matched_reviews: list[Review] = []
    matched_events: list[str] = []
    seen_reviews: set[str] = set()
    seen_events: set[str] = set()
    recalled_facts: list[str] = []
    _collect_hits(
        result.results, current, valid_events,
        matched_reviews, matched_events, seen_reviews, seen_events, recalled_facts,
        patient=patient, excluded_names=excl,
    )
    return matched_reviews, matched_events, recalled_facts


async def recall_banks(
    client: Hindsight,
    banks: Iterable[tuple[str, str]],
    question: str,
    open_reviews: Iterable[Review],
    valid_event_ids: Iterable[str],
    patient: str | None = None,
    excluded_names: Iterable[str] = (),
) -> tuple[list[Review], list[str], list[str], list[str]]:
    """Recall concurrently across configured Hindsight banks and verify IDs against SQL."""
    bank_list = list(banks)
    if not bank_list:
        return [], [], [], []
    if len(bank_list) == 1:
        _, bank_id = bank_list[0]
        reviews, events, facts = await recall_memory(
            client, bank_id, question, open_reviews, valid_event_ids,
            patient=patient, excluded_names=excluded_names,
        )
        return reviews, events, facts, [bank_id]

    async def _recall_one(role: str, bank_id: str):
        types = ["world", "experience", "observation"] if role == "brief" else ["world", "experience"]
        kwargs: dict = {
            "bank_id": bank_id,
            "query": question,
            "types": types,
            "max_tokens": 512,
        }
        if role == "brief":
            kwargs["prefer_observations"] = True
        if patient:
            kwargs["tags"] = [f"patient:{patient}"]
            kwargs["tags_match"] = "any_strict"
        return await client.arecall(**kwargs)

    responses = await asyncio.gather(
        *(_recall_one(role, bank_id) for role, bank_id in bank_list),
        return_exceptions=True,
    )
    current = {review.document_id: review for review in open_reviews}
    valid_events = set(valid_event_ids)
    excl = {n.strip().lower() for n in excluded_names if n and n.strip()}
    matched_reviews: list[Review] = []
    matched_events: list[str] = []
    seen_reviews: set[str] = set()
    seen_events: set[str] = set()
    recalled_facts: list[str] = []
    used_banks: list[str] = []
    first_err: Exception | None = None

    for (role, bank_id), resp in zip(bank_list, responses):
        if isinstance(resp, Exception):
            if first_err is None:
                first_err = resp
            continue
        used_banks.append(bank_id)
        _collect_hits(
            resp.results, current, valid_events,
            matched_reviews, matched_events, seen_reviews, seen_events, recalled_facts,
            prefix=BANK_LABELS.get(role, role), max_facts=12,
            patient=patient, excluded_names=excl,
        )

    if not used_banks and first_err is not None:
        raise first_err
    return matched_reviews, matched_events, recalled_facts, used_banks


async def ensure_patient_mental_model(
    client: Hindsight,
    brief_bank_id: str,
    patient: str,
    patient_name: str,
    existing_models: Iterable | None = None,
) -> bool:
    """Create a refreshing per-patient Mental Model in the visit-brief bank if missing."""
    if existing_models is None:
        resp = await client.alist_mental_models(brief_bank_id)
        models = list(getattr(resp, "items", None) or [])
    else:
        models = list(existing_models)

    mm_id = (re.sub(r"[^a-z0-9-]+", "-", patient.lower()).strip("-") or "patient") + "-brief"
    patient_tag = f"patient:{patient}"
    already_exists = any(
        getattr(m, "id", None) in (mm_id, patient_tag)
        or patient_tag in (getattr(m, "tags", None) or [])
        or patient.lower() in (getattr(m, "name", None) or "").lower()
        for m in models
    )
    if already_exists:
        return False

    await client.acreate_mental_model(
        bank_id=brief_bank_id,
        id=mm_id,
        name=f"{patient} · {patient_name} Brief",
        source_query=(
            f"Summarize chronic conditions, past procedures, active vs completed medications, "
            f"allergies, unresolved discrepancies, and open clinician follow-ups for {patient_name}."
        ),
        tags=[patient_tag],
        max_tokens=512,
        trigger={"refresh_after_consolidation": True},
    )
    return True
