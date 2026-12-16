"""Hindsight integration for confirmed, synthetic MediBridge review notes."""

from dataclasses import dataclass
from typing import Iterable

from hindsight_client import Hindsight


@dataclass(frozen=True)
class Review:
    id: str
    version: int
    note: str
    source_ids: tuple[str, ...]

    @property
    def document_id(self) -> str:
        return f"{self.id}-v{self.version}"


async def retain_review(client: Hindsight, bank_id: str, review: Review) -> bool:
    """Call after the doctor confirms the note and the backend saves it."""
    result = await client.aretain(
        bank_id=bank_id,
        document_id=review.document_id,
        content=review.note,
        context="Doctor-confirmed follow-up task for a synthetic patient.",
        metadata={
            "review_id": review.id,
            "version": str(review.version),
            "source_ids": ",".join(review.source_ids),
        },
        retain_async=False,
    )
    return result.success and result.items_count > 0 and not result.var_async


async def recall_reviews(
    client: Hindsight, bank_id: str, question: str, open_reviews: Iterable[Review]
) -> list[Review]:
    """Only return original, authorized reviews whose current versions matched."""
    reviews, _, _ = await recall_memory(client, bank_id, question, open_reviews, ())
    return reviews


async def recall_memory(
    client: Hindsight,
    bank_id: str,
    question: str,
    open_reviews: Iterable[Review],
    valid_event_ids: Iterable[str],
) -> tuple[list[Review], list[str], list[str]]:
    """Recall matching open reviews, linked historical event IDs, and semantic memory facts."""
    result = await client.arecall(
        bank_id=bank_id,
        query=question,
        types=["world", "experience"],
        max_tokens=1024,
    )
    current = {review.document_id: review for review in open_reviews}
    valid_events = set(valid_event_ids)
    matched_reviews: list[Review] = []
    matched_events: list[str] = []
    seen_reviews: set[str] = set()
    seen_events: set[str] = set()
    recalled_facts: list[str] = []

    for hit in result.results:
        doc_id = getattr(hit, "document_id", None)
        text = (getattr(hit, "text", None) or "").strip()
        if text and text not in recalled_facts and len(recalled_facts) < 8:
            recalled_facts.append(text)
        if not doc_id:
            continue
        if doc_id in current and doc_id not in seen_reviews:
            matched_reviews.append(current[doc_id])
            seen_reviews.add(doc_id)
        elif doc_id in valid_events and doc_id not in seen_events:
            matched_events.append(doc_id)
            seen_events.add(doc_id)

    return matched_reviews, matched_events, recalled_facts
