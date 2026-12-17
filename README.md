# MediBridge AI

**MediBridge AI** is a multi-facility EHR clinical handoff and medication-reconciliation assistant. It consolidates longitudinal FHIR records across hospitals, highlights medication discrepancies between completed orders and later carried-forward medication lists, stores clinician follow-up reviews in PostgreSQL (Supabase) or SQLite, recalls prior open follow-ups across fresh visits using **Hindsight Cloud**, and generates citation-verified summaries via **Groq**.

> **Note:** Uses de-identified / Synthea FHIR patient data (`p_data/patient_01.json` and `p_data/patient_02.json`). Not for production clinical use.

![MediBridge AI architecture](docs/medibridge-architecture.png)

---

## Architecture

MediBridge separates **verified clinical records & reviews** (stored in PostgreSQL/SQLite) from **semantic memory retrieval** (Hindsight Cloud) and **structured claim generation** (Groq). Every claim returned by the assistant is validated against actual source IDs before reaching the UI.

```mermaid
flowchart LR
    UI["React + TypeScript Dashboard (Vite)"] -->|HTTP / JSON| API["FastAPI Backend (backend/app.py)"]
    API -->|Normalized FHIR + Reviews + Grants| DB[("Supabase Postgres / SQLite fallback")]
    API -->|Explicit retain & recall (X-MediBridge-Cloud: once)| HS["Hindsight Cloud (1 bank for P001)"]
    API -->|Explicit cited summary (X-MediBridge-Groq: once)| GQ["Groq (gpt-oss-120b strict JSON)"]
    FHIR["p_data/*.json (998 Synthea FHIR records)"] -->|backend/fhir_loader.py| DB
```

| Layer | Technology | Files | Responsibility |
|---|---|---|---|
| **Frontend** | React 19, TypeScript, Vite, Lucide | [frontend/src/main.tsx](frontend/src/main.tsx), [panels.tsx](frontend/src/panels.tsx), [api.ts](frontend/src/api.ts) | Patient timeline, hospital filter, discrepancy banner, source drawer, review log, new-visit reset, access grant/revoke controls, and one-time API dialog. |
| **Backend API** | Python 3.11, FastAPI, Pydantic | [backend/app.py](backend/app.py), [fhir_loader.py](backend/fhir_loader.py) | Loads and normalizes Synthea FHIR bundles, enforces per-patient access grants (`403` before provider calls), runs discrepancy checks, and validates answers. |
| **Database** | Supabase Postgres (`psycopg`) or SQLite | [backend/app.py](backend/app.py), `backend/workspace.sqlite3` | Stores `patients`, `events` (75 normalized clinical events), `reviews`, `grants`, and `fhir_resources` (998 raw JSONB FHIR records). |
| **Memory** | Hindsight Cloud SDK (`hindsight-client`) | [backend/memory.py](backend/memory.py), [01-review-handoff.json](backend/hindsight-templates/01-review-handoff.json) | Retains confirmed follow-up tasks (`aretain`) and recalls matching `document_id`s by meaning (`arecall`, `max_tokens=512`) on `P001` using **1 memory bank**. |
| **LLM** | Groq Chat Completions (Strict JSON Schema) | [backend/groq_api.py](backend/groq_api.py) | Summarizes the question, patient records, and verified open reviews with strict `source_ids` validation and automatic fallback on invalid citations. |

### Key Endpoints

| Route | Purpose |
|---|---|
| `GET /api/patients` | List patients and simulated access grant status (`granted`). |
| `POST /api/patients/{id}/access` | Grant or revoke demo access for a patient (`403` blocks all patient & provider routes). |
| `GET /api/patients/{id}/timeline` | Return patient metadata, chronological events, `flag`, `flag_detail`, and `reviews`. |
| `GET /api/patients/{id}/sources/{source_id}` | Return a single source excerpt for the evidence drawer. |
| `GET /api/patients/{id}/fhir` | Inspect raw FHIR resource counts and items stored in `fhir_resources`. |
| `POST /api/patients/{id}/reviews` | Save a new clinician follow-up note linked to patient source IDs. |
| `POST /api/patients/{id}/reviews/{rid}/close` | Close a review (kept in Review log, excluded from future answers). |
| `POST /api/patients/{id}/reviews/{rid}/retain` | Explicitly send one open `P001` review to Hindsight Cloud (`X-MediBridge-Cloud: once`). |
| `POST /api/patients/{id}/ask` | Answer a question in `records`, `memory` (local), or `cloud` (Hindsight) mode with `local` or `groq` engine. |
| `GET /api/config` | Return server configuration status (`groq_configured`, `model`, `database`: `postgres` \| `sqlite`) with no secrets. |

---

## How to Run

### Prerequisites
- **Python 3.11** and **[uv](https://docs.astral.sh/uv/)**
- **Node.js 22.12+** (includes `npm`)

### 1. Configure Environment Variables

Copy the example environment file (never commit `backend/.env`):

```powershell
Copy-Item backend\.env.example backend\.env
```

Edit `backend/.env`:
- **Database (optional online Postgres):** Leave `DATABASE_URL=` blank to use local SQLite (`backend/workspace.sqlite3`), or paste your Supabase Postgres **Session pooler** URI (`postgresql://...`) to persist `patients`, `events`, `reviews`, `grants`, and `fhir_resources` in Supabase.
- **Hindsight Cloud (optional live recall for `P001`):** Set `HINDSIGHT_BASE_URL=https://api.hindsight.ai`, `HINDSIGHT_BANK_ID=<your-bank-id>`, and `HINDSIGHT_API_KEY=<your-key>`. Create **1 memory bank** for `P001` using the concise template [backend/hindsight-templates/01-review-handoff.json](backend/hindsight-templates/01-review-handoff.json).
- **Groq (optional LLM summaries):** Set `GROQ_API_KEY=gsk_...`, `GROQ_MODEL=openai/gpt-oss-120b`, and `GROQ_TIMEOUT_SECONDS=30`.

### 2. Start the App (Single Command)

From the repository root in PowerShell:

```powershell
.\start.ps1
```

- First run creates `.venv`, installs Python & frontend dependencies, builds `frontend/dist/`, seeds the database from `p_data/`, and starts FastAPI on **`http://127.0.0.1:8766/`**.
- Use `.\start.ps1 -Build` after editing frontend files or dependencies.
- Use `.\start.ps1 -Reset` to clear local `backend/workspace.sqlite3` and `.local-review.json` and re-seed a clean local database.
- Interactive API docs: `http://127.0.0.1:8766/docs` · Config check: `http://127.0.0.1:8766/api/config`.

![MediBridge patient workspace](docs/medibridge-workspace.png)

---

## Walkthrough & Testing

### Zero-Credit Local Walkthrough
1. Open `http://127.0.0.1:8766/` (`P001` — **Willard Vandervort**, 51 timeline events across 4 facilities).
2. Click the **Medication discrepancy** banner (`S1-M22` completed Hydrochlorothiazide order vs. `S1-E26` carried-forward facility medication list).
3. Click **Add review**, save a follow-up note, then click **New visit** (clears chat while keeping saved reviews).
4. Compare **Records only** vs. **With memory** using *"What follow-ups are still open?"* or *"Which medications have discrepancies?"*.
5. Open **Review log** to inspect or close reviews, and click the patient name to switch to `P002` (**Julio Patricio Lucio**, 24 events) or test **Revoke / Grant** access (`403` enforcement).

### Optional Live Cloud Checks (Explicit Opt-In)
- **Local searches never spend Hindsight or Groq credits.**
- To send one review to Hindsight Cloud: open **Review log** on `P001` → **Send to Hindsight**.
- To run a one-time cloud summary or recall: click **Ask Groq** (leave **Find reviews with Hindsight** unchecked to test Groq with zero Hindsight credits, or check it for a combined Hindsight recall + Groq run).

### Run Automated Tests & Frontend Build

```powershell
uv pip install --python .venv\Scripts\python.exe -r backend\requirements-dev.txt
.\.venv\Scripts\python.exe -m unittest -v backend.test_app backend.test_demo backend.test_memory
npm.cmd run build --prefix frontend
```

All automated unit tests use temporary SQLite databases and mocked HTTP/Hindsight clients (zero cloud credits required).

---

## AWS EC2 Deployment (Single Instance)

Both FastAPI and the built React frontend (`frontend/dist/`) can run together on a single Ubuntu EC2 instance behind Nginx (same origin, zero CORS or Mixed-Content issues):

1. **Launch EC2 Instance:** Ubuntu 22.04/24.04 LTS (`t3.small` recommended for `npm run build`), Security Group allowing inbound TCP **`22`** (SSH, your IP) and **`80`** (HTTP, `0.0.0.0/0`).
2. **Clone & Configure `backend/.env`:**
   ```bash
   git clone <your-repo-url> ~/medibridge && cd ~/medibridge
   cp backend/.env.example backend/.env
   nano backend/.env
   ```
   Set `HINDSIGHT_API_KEY`, `HINDSIGHT_BANK_ID`, `GROQ_API_KEY`, `DATABASE_URL` (Supabase session/transaction pooler URI), and `ALLOWED_HOSTS=*` (or your EC2 public IP / domain, comma-separated).
3. **Run One-Shot Setup Script:**
   ```bash
   bash deploy/ec2-setup.sh
   ```
   This installs `uv`, Python 3.11, Node.js 22, Nginx, builds `frontend/dist/`, registers `medibridge.service` (`127.0.0.1:8766`), and proxies port `80 -> 8766` with `proxy_read_timeout 120s`.
4. **Verify Live Deployment:**
   ```bash
   curl -s http://127.0.0.1/api/health
   curl -s http://127.0.0.1/api/config
   sudo journalctl -u medibridge -n 50 --no-pager
   ```
   Open `http://<EC2-PUBLIC-IP>/` in your browser.

---

## Project Status & Limitations
- See [WORK_STATUS.md](WORK_STATUS.md) for current progress and handoff notes, and [backend/README.md](backend/README.md) for Hindsight bank configuration and CLI details.
- **Limitations:** Two-patient demo allowlist with simulated grant toggles (not production ABDM/FHIR OAuth); live Hindsight Cloud and Groq actions are restricted to `P001`.
