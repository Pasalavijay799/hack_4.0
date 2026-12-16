"""Practice locally. Add --live to an individual command to use Hindsight Cloud."""

import argparse
import asyncio
import json
import os
import re
from dataclasses import asdict
from pathlib import Path

from dotenv import load_dotenv
from hindsight_client import Hindsight

from .memory import Review, recall_reviews, retain_review


# This one known review stands in for Simha's authorized SQLite lookup for P001.
REVIEW = Review(
    id="R-01",
    version=1,
    note=(
        "The doctor left a task to request Hospital C's signed addendum "
        "to find out why Medicine M was stopped. Current use is unconfirmed."
    ),
    source_ids=("C-05", "D-06"),
)
QUESTION = "Which paperwork did the previous doctor request about Medicine M?"
LOCAL_FILE = Path(__file__).with_name(".local-review.json")


def show_review(review: Review) -> None:
    print(review.note)
    print("Sources:", ", ".join(review.source_ids))


def practice(action: str, question: str, path: Path) -> None:
    """A single local fixture for rehearsals, independent of the live memory bank."""
    print("LOCAL PRACTICE | Keyword matching only. No cloud calls.")
    if action == "retain":
        path.write_text(json.dumps(asdict(REVIEW)), encoding="utf-8")
        print(f"Saved {REVIEW.document_id} locally.")
        return

    if not path.exists():
        print("No local review yet. Run python -m backend.demo retain first.")
        return

    data = json.loads(path.read_text(encoding="utf-8"))
    review = Review(data["id"], data["version"], data["note"], tuple(data["source_ids"]))
    words = set(re.findall(r"[a-z]{4,}", question.lower()))
    terms = set(re.findall(r"[a-z]{4,}", review.note.lower()))
    if not (words & terms):
        print("No local keyword match.")
        return
    print(f"Local example {review.document_id}:")
    show_review(review)


async def run_cloud(action: str, question: str) -> None:
    load_dotenv(Path(__file__).with_name(".env"), encoding="utf-8-sig")
    key = os.getenv("HINDSIGHT_API_KEY", "").strip()
    bank = os.getenv("HINDSIGHT_BANK_ID", "").strip()
    url = os.getenv("HINDSIGHT_BASE_URL", "https://api.hindsight.ai").strip().rstrip("/")
    if not key or key.startswith("gsk_"):
        raise SystemExit("Set HINDSIGHT_API_KEY in backend/.env using Hindsight Cloud > Connect. Groq keys cannot be used here.")
    if not bank:
        raise SystemExit("Copy the synthetic bank ID into HINDSIGHT_BANK_ID in backend/.env.")
    if url not in {"https://api.hindsight.ai", "https://api.hindsight.vectorize.io"}:
        raise SystemExit("Check HINDSIGHT_BASE_URL in backend/.env. Use the Hindsight Cloud API URL.")

    print(f"LIVE | Hindsight Cloud {action}. Usage may consume credits.")
    client = Hindsight(base_url=url, api_key=key, timeout=60, max_attempts=1)
    try:
        if action == "retain":
            if not await retain_review(client, bank, REVIEW):
                raise SystemExit("Write not confirmed. Check the bank's Documents view before retrying.")
            print(f"Hindsight accepted {REVIEW.document_id}. Use recall --live to check it.")
            return

        matches = await recall_reviews(client, bank, question, [REVIEW])
        if not matches:
            print("No matching open review. For a new bank this is expected.")
            return
        for review in matches:
            print(f"Hindsight matched {review.document_id}. Original synthetic review:")
            show_review(review)
    except Exception as exc:
        # Never print request headers, full provider responses or credentials.
        hint = {
            401: "Check the Hindsight API key and its expiry.",
            402: "Check Hindsight credits in Billing. Omit --live for local practice.",
            403: "Check that the key has access to this bank.",
            404: "Check the bank ID and the API URL.",
            429: "Check usage limits and retry later.",
        }.get(getattr(exc, "status", None), "Check connectivity and the Hindsight dashboard.")
        raise SystemExit(f"Hindsight {action} failed ({type(exc).__name__}). {hint}") from None
    finally:
        await client.aclose()


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(description="Practice offline with the synthetic P001 review.")
    commands = parser.add_subparsers(required=True, dest="action")
    retain = commands.add_parser("retain", allow_abbrev=False, help="Save the example locally or use retain --live.")
    recall = commands.add_parser("recall", allow_abbrev=False, help="Search locally or use recall --live.")
    for command in (retain, recall):
        command.add_argument("--live", action="store_true", help="Use Hindsight Cloud for this command. May spend credits.")
    recall.add_argument("question", nargs="?", default=QUESTION)
    args = parser.parse_args(argv)
    question = getattr(args, "question", QUESTION)
    if args.live:
        asyncio.run(run_cloud(args.action, question))
    else:
        practice(args.action, question, LOCAL_FILE)


if __name__ == "__main__":
    main()
