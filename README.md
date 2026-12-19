# MediBridge AI (Ayusmiriti)

> ### 🔗 Live Demo: **[ayusmiriti.onrender.com](https://ayusmiriti.onrender.com)**
> Hosted on Render (free tier) — the first request may take **~30–50s** while the instance wakes from sleep, then it's instant.

**MediBridge AI (Ayusmiriti)** is a multi-facility EHR clinical handoff and medication-reconciliation assistant. It consolidates longitudinal FHIR records across hospitals, highlights medication discrepancies between completed orders and later carried-forward medication lists, stores clinician follow-up reviews in PostgreSQL (Supabase) or SQLite, recalls prior open follow-ups and patient history across fresh visits using **Hindsight Cloud** (3 specialized memory banks + per-patient Mental Models), and generates citation-verified conversational summaries via **Groq**.

> **Note:** Uses de-identified / Synthea FHIR patient data (`p_data/patient_01.json` – `p_data/patient_04.json`). Not for production clinical use.

![Ayusmiriti landing page](docs/ayusmiriti-landing-v2.png)

---

## Dashboard & Clinical Workspace

### Doctor Command Center (`Workspace`)
Overview across all 4 patients (`P001`–`P004`), live Hindsight & Supabase status, and facility record distribution:

![MediBridge Doctor Home workspace](docs/medibridge-workspace-v2.png)

### Memory Assistant & Multi-Facility Clinical Timeline
Conversational Hindsight + Groq assistant (`Online · Supabase Postgres · Hindsight (3 banks) · Groq`) alongside the chronological EHR timeline with medication discrepancy alerts (`S1-M22` vs. `S1-E26`):

![Ayusmiriti Memory Assistant](docs/ayusmiriti-assistant-v2.png)

![Ayusmiriti Clinical Timeline](docs/ayusmiriti-timeline-v2.png)

---

## Architecture

MediBridge separates **verified clinical records & reviews** (stored in PostgreSQL/SQLite) from **semantic memory retrieval** (3 Hindsight Cloud banks with per-patient `tags_match="any_strict"` isolation) and **structured claim generation** (Groq). Every claim returned by the assistant is validated against actual SQL source IDs before reaching the UI.

![MediBridge AI 3-bank architecture](docs/medibridge-architecture.jpg)

```mermaid
flowchart LR
    UI["Ayusmiriti React + TypeScript UI (Vite)"] -->|HTTPS / JSON| API["FastAPI Backend (backend/app.py)"]
    API -->|Normalized FHIR + Reviews + Grants| DB[("Supabase Postgres / SQLite fallback")]
    API -->|aretain & arecall (tags_match=any_strict)| HS["Hindsight Cloud (3 Banks + 4 Mental Models)"]
    API -->|Cited structured synthesis| GQ["Groq (gpt-oss-120b strict JSON)"]
    FHIR["p_data/*.json (1,038 Synthea FHIR records)"] -->|backend/fhir_loader.py| DB
```

| Layer | Technology | Files | Responsibility |
|---|---|---|---|
| **Frontend** | React 19, TypeScript, Vite, Lucide | [frontend/src/main.tsx](frontend/src/main.tsx), [workspace/](frontend/src/workspace/), [landing/](frontend/src/landing/), [panels.tsx](frontend/src/panels.tsx), [api.ts](frontend/src/api.ts) | Ayusmiriti landing page, Doctor Home queue, Memory Assistant with per-patient `sessionStorage` chat persistence, clinical timeline tabs, discrepancy banner, source drawer, review log, and access grant/revoke controls. |
| **Backend API** | Python 3.11, FastAPI, Pydantic | [backend/app.py](backend/app.py), [fhir_loader.py](backend/fhir_loader.py) | Loads and normalizes Synthea FHIR bundles (`P001`–`P004`), auto-onboards new SQL patients into Hindsight, enforces per-patient access grants (`403` before provider calls), runs discrepancy checks, and validates answers. |
| **Database** | Supabase Postgres (`psycopg` / `pg8000`) or SQLite | [backend/app.py](backend/app.py), `backend/workspace.sqlite3` | Authoritative store for `patients` (4), `events` (91 normalized clinical events), `reviews` (open/closed), `grants`, and `fhir_resources` (1,038 raw JSONB FHIR records). |
| **Memory** | Hindsight Cloud SDK (`hindsight-client`) | [backend/memory.py](backend/memory.py), [backend/seed_hindsight.py](backend/seed_hindsight.py), [hindsight-templates/](backend/hindsight-templates/) | Retains and recalls across **3 banks**: `Medicine M` (handoff tasks), `medibridge-exact-notes` (verbatim wording/dates), and `medibridge-visit-brief` (longitudinal briefs with `prefer_observations=True` and auto-refreshing Mental Models `p001-brief`–`p004-brief`). |
| **LLM** | Groq Chat Completions (Strict JSON Schema) | [backend/groq_api.py](backend/groq_api.py) | Synthesizes natural conversational answers across past history and current status with strict `source_ids` citation checking and automatic `new_note` extraction. |

### Key Endpoints

| Route | Purpose |
|---|---|
| `GET /api/health` | Health probe returning `{"status": "ok"}`. |
| `GET /api/patients` | List patients (`P001`–`P004`) and simulated access grant status (`granted`). |
| `POST /api/patients` | Add a new patient + events to SQL and auto-retain across all 3 Hindsight banks + create Mental Model. |
| `POST /api/patients/{id}/sync` | Idempotently sync one patient's records to all 3 Hindsight banks and ensure their Mental Model exists. |
| `POST /api/patients/{id}/access` | Grant or revoke demo access for a patient (`403` blocks all patient & provider routes). |
| `GET /api/patients/{id}/timeline` | Return patient metadata, chronological events, `flag`, `flag_detail`, and `reviews`. |
| `GET /api/patients/{id}/sources/{source_id}` | Return a single source excerpt for the evidence drawer. |
| `GET /api/patients/{id}/fhir` | Inspect raw FHIR resource counts and items stored in `fhir_resources`. |
| `POST /api/patients/{id}/reviews` | Save a new clinician follow-up note linked to patient source IDs (auto-retains to Hindsight). |
| `POST /api/patients/{id}/reviews/{rid}/close` | Close a review (kept in Review log, excluded from future answers). |
| `POST /api/patients/{id}/reviews/{rid}/retain` | Retry retaining an open review across configured Hindsight Cloud banks. |
| `POST /api/patients/{id}/ask` | Answer a question in `records`, `memory`, `cloud`, or `auto` mode with `local` or `groq` engine. |
| `GET /api/config` | Return server configuration status (`groq_configured`, `hindsight_configured`, `hindsight_banks`, `model`, `database`: `postgres` \| `sqlite`) with no secrets. |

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
- **Hindsight Cloud (optional live recall across all patients):** Set `HINDSIGHT_BASE_URL=https://api.hindsight.ai`, `HINDSIGHT_API_KEY=<your-key>`, and configure the 3 specialized banks (`HINDSIGHT_BANK_ID=Medicine M`, `HINDSIGHT_EXACT_NOTES_BANK_ID=medibridge-exact-notes`, `HINDSIGHT_VISIT_BRIEF_BANK_ID=medibridge-visit-brief`). Bank templates live in [backend/hindsight-templates/](backend/hindsight-templates/).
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

---

## Walkthrough & Testing

### Zero-Credit Local Walkthrough
1. Open `http://127.0.0.1:8766/` and click **Get Started** to enter the **Workspace** (`P001` **Willard Vandervort**, `P002` **Julio Patricio Lucio**, `P003` **Ravi Kumar**, `P004` **Anita Rao**).
2. Click a patient to open **Memory Assistant**, or switch to **Clinical Timeline** to inspect the **Medication discrepancy** banner (`S1-M22` completed Hydrochlorothiazide order vs. `S1-E26` carried-forward facility medication list).
3. Click **Add review** to save a follow-up note (stays inside your active chat thread), then click **New visit** when ready to start a fresh chat while preserving saved reviews.
4. Compare **Records only** vs. **With memory** using *"What follow-ups are still open?"* or *"Which medications have discrepancies?"*.
5. Open **Review Log** to inspect or close reviews, or click **Patients** to switch patients and test **Revoke / Grant** access (`403` enforcement).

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
- **Limitations:** Synthetic/de-identified multi-patient demo (`P001`–`P004`) with simulated grant toggles rather than production ABDM/FHIR OAuth.
