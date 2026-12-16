# Vijay's Hindsight setup

For browser testing, open the [patient workspace](http://127.0.0.1:8766/) and follow the [dashboard walkthrough](../README.md). The examples below cover the separate command-line demo.

**Practice locally by default.** From PowerShell in `D:\hack_4.0`, these commands use zero credits, even with live keys in `.env`.

```powershell
.\.venv\Scripts\python.exe -m backend.demo retain
.\.venv\Scripts\python.exe -m backend.demo recall "Which paperwork did the doctor request?"
```

Local practice saves one fictional review in `backend/.local-review.json` and matches keywords. It runs independently of Hindsight Cloud and Groq. Use it for the screen flow and rehearsals. For judging, show Hindsight's actual retrieval using the live commands below. The `--live` flag applies to one command only.

### How to manage the $50 Hindsight credit budget

- Use offline/local mode for repeated development and rehearsals (uses 0 Hindsight credits). Keep **Find reviews with Hindsight** unchecked in the UI until ready for a live recall check.
- Use [01-review-handoff.json](hindsight-templates/01-review-handoff.json) (`retain_extraction_mode: "concise"`, `enable_observations: false`) to minimize retain token usage, and keep `max_tokens=512` on recall.
- Reserve most of the $50 credit balance for final live verification, recording, and judging. Check Billing in Hindsight Cloud for your exact remaining balance. The CLI does not enforce a dollar cap.
- At [Hindsight's published rates](https://docs.hindsight.ai/cloud/billing/), 100 tests using 100 billable retain tokens and 200 billable recall tokens each cost about **$0.12** combined. This assumes 100 distinct writes and includes context in both token counts. Large documents, Reflect, file conversion, page refreshes and other services are outside this estimate.
- Keep the same account for release. If a separate deployment needs isolation, create a dedicated bank and scoped key. Set `HINDSIGHT_API_KEY`, `HINDSIGHT_BANK_ID` and `HINDSIGHT_BASE_URL` on the deployment server. Save the synthetic review once in that bank. An empty bank starts with no previous reviews. Keep credentials out of the published repository.

## 1. Set up Hindsight Cloud

1. Open [Hindsight Cloud](https://ui.hindsight.ai/). Create or select your MediBridge organization.
2. Choose **Create Memory Bank**. Use a fresh bank for the synthetic patient P001. I suggest naming it `mb-run01-p001`. Copy the bank ID shown by Hindsight. It may differ from the display name.
3. Keep the bank settings at their defaults (or import one of the three bank configuration templates in [hindsight-templates](hindsight-templates/): `01-review-handoff.json` for concise follow-up extraction, `02-exact-notes.json` for verbatim preservation with an uncertainty directive, or `03-visit-brief.json` for verbose extraction with a `visit-brief` mental model). An optional **Profile → Background** entry is “Synthetic P001 follow-up reviews. Preserve the reviewer’s task, source IDs and uncertainty.” You can skip mental models, knowledge banks and Reflect for this workflow.
4. Open **Connect → Create API Key**. Name it `medibridge-demo`, choose an expiry that covers the event and select **Restrict to specific banks**. Select only the demo bank. An organization owner or admin can create this key. Copy the key once.
5. Open the local file `backend/.env`. Paste the key beside `HINDSIGHT_API_KEY=` and put the actual ID beside `HINDSIGHT_BANK_ID=`. Keep the default `HINDSIGHT_BASE_URL=https://api.hindsight.ai` for the current cloud API. Save the file.

Keep all credentials out of chat, source code, React, screenshots and Git. Only the web API uses `GROQ_API_KEY`. The standalone CLI ignores it. If a Groq key was exposed, [revoke it and check usage](https://console.groq.com/docs/production-readiness/security-onboarding) in the [Groq console](https://console.groq.com/keys). Save its replacement in `backend/.env`.

[Cloud quickstart](https://docs.hindsight.ai/cloud/getting-started/) · [Bank settings](https://docs.hindsight.ai/cloud/memory-banks/) · [Scoped keys](https://docs.hindsight.ai/cloud/api-keys/)

## 2. Verify Hindsight Cloud when needed

The following commands use your cloud account and may consume credits. For the existing demo bank, use just the last command. Run all three only when demonstrating a fresh bank. Each starts a new Python process.

```powershell
.\.venv\Scripts\python.exe -m backend.demo recall --live
.\.venv\Scripts\python.exe -m backend.demo retain --live
.\.venv\Scripts\python.exe -m backend.demo recall --live "What document did the last doctor want from Hospital C?"
```

| Command | What to look for |
|---|---|
| First recall | An empty bank returns “No matching open review.” This is the baseline. |
| Retain | The only write sends the fictional R-01 review and C-05/D-06 references to the dedicated bank. Look for `R-01-v1` under **Documents**. Repeating this uses the same document ID. |
| Second recall | A match prints `R-01-v1`, the original request for Hospital C's signed addendum and both source IDs. The question contains no answer. |

In Hindsight, open **Recall** and search for “Which paperwork is missing for Medicine M?” Inspect the matching facts. If the script finds nothing, check that **Documents** contains `R-01-v1` in the same bank and that processing has finished. A manually uploaded document with another ID will not match the demo's approved review. A 401 indicates a key problem. For a 403, check the bank restriction.

In live mode, the CLI sends the question to Hindsight and matches returned document IDs against the single example review in [demo.py](demo.py). Only `retain --live` sends the note. Live recall displays its original wording only after a matching ID comes back. It does not generate a medical answer. Use only synthetic records and questions.

## 3. Where this fits in MediBridge

See the [architecture](../docs/medibridge-architecture.png). Edit [memory.py](memory.py) for Hindsight, [groq_api.py](groq_api.py) for the prompt and output checks, [app.py](app.py) for the API routes and [demo.py](demo.py) for the practice case.

```mermaid
sequenceDiagram
    participant UI as Doctor dashboard
    participant API as FastAPI
    participant DB as SQLite
    participant H as Hindsight
    participant G as Groq
    UI->>API: Confirm review with C-05 and D-06
    API->>DB: Check source IDs and save the review locally
    opt Send to Hindsight confirmed
        UI->>API: Send one open review
        API->>H: Retain the versioned review
        H-->>API: Write status
        API-->>UI: Show sync status
    end
    UI->>API: Ask a question in a new visit
    API->>DB: Load this demo patient's source records
    alt One Hindsight recall confirmed
        API->>H: Recall by question in P001's bank
        H-->>API: Matching document IDs
        API->>DB: Match current open reviews for P001
    else With memory
        API->>DB: Match open notes locally
    else Records only
        API->>API: Exclude reviews
    end
    opt Ask Groq once confirmed
        API->>G: Question, six records and up to five matched notes
        G-->>API: Claims with evidence IDs
        API->>API: Check IDs and review status
    end
    API-->>UI: Summary or original excerpts with source links
```

**Vijay** owns `retain_review()` and `recall_reviews()`. They call the async equivalents of [retain and recall](https://docs.hindsight.ai/cloud/python-sdk/), so Simha can await them in FastAPI. Retain confirmed review notes only. Recall provides candidates. The original dated records and reviewer notes supply the displayed evidence.

**Simha** can extend [the FastAPI backend](app.py). Local saves go to `POST /api/patients/{id}/reviews`. The separate `POST /api/patients/{id}/reviews/{rid}/retain` action sends only the chosen open review. In `POST /api/patients/{id}/ask`, the cloud option calls `recall_reviews` with source-linked reviews from SQLite. Live mode is limited to P001. Access grants and revocation remain planned.

### Groq configuration and API

The web server uses `GROQ_API_KEY`, `GROQ_MODEL` (default `openai/gpt-oss-120b`, also accepts `openai/gpt-oss-20b`) and `GROQ_TIMEOUT_SECONDS` (default 30, range 1–120). See [Groq structured outputs](https://console.groq.com/docs/structured-outputs). The local `GET /api/config` endpoint checks the configuration format without making a network request or returning keys.

`POST /api/patients/P001/ask` accepts a question, mode and optional engine. The default engine is `local`. For example, this request body uses Groq and locally matched notes.

```json
{"question":"Which follow-up is still open?","mode":"memory","engine":"groq"}
```

| Option | Required extra header | Effect |
|---|---|---|
| `mode: records` | None | Exclude review notes |
| `mode: memory` | None | Match open notes with local keywords |
| `mode: cloud` | `X-MediBridge-Cloud: once` | Use one Hindsight recall |
| `engine: groq` | `X-MediBridge-Groq: once` | Generate one summary without automatic retries |

For both providers together, send both headers. These headers guard against accidental clicks. The app has no production authentication. Keep the server local and use synthetic data only. The response reports the actual `mode`, `engine`, `model` and any fallback `notice`. Citation checks verify IDs. A reviewer still needs to check that the wording matches the source.

## Other laptops and offline tests

From the repository root, use the following setup once per new laptop with uv. Fill in the local .env after copying it.

```powershell
uv venv --python 3.11 .venv
uv pip install --python .venv\Scripts\python.exe -r backend\requirements-dev.txt
if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
```

Run `.\.venv\Scripts\python.exe -m unittest -v backend.test_app backend.test_demo backend.test_memory` without any keys. The tests cover the web API, provider confirmations, source checks and fallback behavior. They simulate Groq locally and exercise the Hindsight SDK against a local imitation of its API.
