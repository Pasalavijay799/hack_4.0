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
    result = await client.arecall(
        bank_id=bank_id,
        query=question,
        types=["world", "experience"],
        max_tokens=512,
    )
    # One document can produce several facts. Keep the retrieval order, once each.
    current = {review.document_id: review for review in open_reviews}
    doc_ids = dict.fromkeys(hit.document_id for hit in result.results if hit.document_id)
    return [current[doc_id] for doc_id in doc_ids if doc_id in current]
