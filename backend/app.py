"""Local MediBridge workspace for synthetic records. Run via start.ps1."""
import asyncio
import json
import os
import re
import sqlite3
import ssl
from contextlib import asynccontextmanager, closing, contextmanager
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlparse
from uuid import uuid4

from dotenv import dotenv_values
from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from hindsight_client import Hindsight
try:
    import psycopg
    from psycopg.rows import dict_row
except ImportError:
    psycopg = None
    dict_row = None
try:
    import pg8000.dbapi as pg8000_dbapi
except ImportError:
    pg8000_dbapi = None
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from starlette.middleware.trustedhost import TrustedHostMiddleware
from typing import Annotated, Literal

from . import groq_api
from .demo import REVIEW
from .fhir_loader import load_p_data
from .memory import Review, recall_banks, retain_review_banks

ROOT = Path(__file__).parent
DEFAULT_DB = ROOT / "workspace.sqlite3"
DB = DEFAULT_DB
# Set True at startup if a configured Postgres (DATABASE_URL) can't be reached, so
# the app serves from bundled SQLite instead of crashing on boot (which 502s Render).
_PG_FALLBACK = False
FALLBACK_PATIENTS = {
    "P001": {"id": "P001", "name": "Ravi Kumar", "age": 46, "sex": "Male", "site": "Hospital E"},
    "P002": {"id": "P002", "name": "Anita Rao", "age": 39, "sex": "Female", "site": "Hospital E"},
}


class _DictCursor:
    def __init__(self, cur):
        self._cur = cur

    def __iter__(self):
        return iter(self.fetchall())

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self._cur.close()

    @property
    def rowcount(self):
        return self._cur.rowcount

    def close(self):
        self._cur.close()

    def fetchone(self):
        row = self._cur.fetchone()
        if row is None or not self._cur.description:
            return None
        cols = [d[0] for d in self._cur.description]
        return dict(zip(cols, row))

    def fetchall(self):
        rows = self._cur.fetchall()
        if not self._cur.description:
            return []
        cols = [d[0] for d in self._cur.description]
        return [dict(zip(cols, r)) for r in rows]


class _DB:
    def __init__(self, conn, is_postgres: bool, is_pg8000: bool = False):
        self.conn = conn
        self.is_postgres = is_postgres
        self.is_pg8000 = is_pg8000

    def execute(self, sql: str, params=()):
        if self.is_postgres:
            sql = sql.replace("?", "%s")
            if self.is_pg8000:
                cur = self.conn.cursor()
                cur.execute(sql, tuple(params)) if params else cur.execute(sql)
                return _DictCursor(cur)
            return self.conn.execute(sql, params) if params else self.conn.execute(sql)
        return self.conn.execute(sql, params)

    def executemany(self, sql: str, seq_of_params):
        if self.is_postgres:
            sql = sql.replace("?", "%s")
            cur = self.conn.cursor()
            cur.executemany(sql, seq_of_params)
            if not self.is_pg8000:
                cur.close()
            return cur
        return self.conn.executemany(sql, seq_of_params)


def _pg8000_connect(url: str):
    parsed = urlparse(url)
    qs = parse_qs(parsed.query)
    sslmode = (qs.get("sslmode") or [""])[0].lower()
    if sslmode == "disable":
        ssl_ctx = None
    else:
        ssl_ctx = ssl.create_default_context()
        if sslmode not in ("verify-ca", "verify-full"):
            ssl_ctx.check_hostname = False
            ssl_ctx.verify_mode = ssl.CERT_NONE
    return pg8000_dbapi.connect(
        user=unquote(parsed.username or ""),
        password=unquote(parsed.password or ""),
        host=parsed.hostname or "localhost",
        port=parsed.port or 5432,
        database=(parsed.path or "/postgres").lstrip("/") or "postgres",
        ssl_context=ssl_ctx,
        timeout=10,
    )


def _normalize_pg_url(url: str) -> str:
    if "://" not in url:
        return url
    scheme, rest = url.split("://", 1)
    if "@" not in rest:
        return url
    userinfo, host_rest = rest.rsplit("@", 1)
    if ":" not in userinfo:
        return url
    user, password = userinfo.split(":", 1)
    if any(ch in password for ch in "@#?/:&="):
        password = quote(password, safe="")
    return f"{scheme}://{user}:{password}@{host_rest}"


def database_url() -> str:
    if DB != DEFAULT_DB or _PG_FALLBACK:
        return ""
    if "DATABASE_URL" in os.environ:
        raw = (os.environ.get("DATABASE_URL") or "").strip()
    else:
        raw = (dotenv_values(ROOT / ".env", encoding="utf-8-sig").get("DATABASE_URL") or "").strip()
    return _normalize_pg_url(raw)


@contextmanager
def database():
    url = database_url()
    if url:
        if psycopg is not None and dict_row is not None:
            with psycopg.connect(url, row_factory=dict_row, connect_timeout=10, prepare_threshold=None) as connection:
                yield _DB(connection, True)
            return
        if pg8000_dbapi is not None:
            connection = _pg8000_connect(url)
            try:
                yield _DB(connection, True, is_pg8000=True)
                connection.commit()
            except Exception:
                connection.rollback()
                raise
            finally:
                connection.close()
            return
        raise RuntimeError("No PostgreSQL driver available; unset DATABASE_URL to use SQLite.")
    with closing(sqlite3.connect(DB)) as connection, connection:
        connection.row_factory = sqlite3.Row
        yield _DB(connection, False)


def setup():
    """Boot the database. If a configured Postgres can't be reached, fall back to the
    bundled SQLite so the service still starts (a crash here is what 502s Render)."""
    global _PG_FALLBACK
    try:
        _setup_once()
    except Exception as exc:
        if database_url():
            print(
                f"[startup] Postgres unavailable ({type(exc).__name__}: {exc}). "
                "Falling back to bundled SQLite.",
                flush=True,
            )
            _PG_FALLBACK = True
            _setup_once()
        else:
            raise


def _setup_once():
    p_patients, p_events, p_raws = load_p_data()
    with database() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS patients (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, age INTEGER NOT NULL,
            sex TEXT NOT NULL, site TEXT NOT NULL, source_file TEXT NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS events (
            patient TEXT, id TEXT, hospital TEXT, date TEXT, title TEXT, kind TEXT,
            procedure TEXT, medicine TEXT, excerpt TEXT, PRIMARY KEY(patient, id))""")
        seq_col = "seq BIGINT GENERATED ALWAYS AS IDENTITY, " if db.is_postgres else ""
        db.execute(f"""CREATE TABLE IF NOT EXISTS reviews (
            {seq_col}patient TEXT, id TEXT, note TEXT, sources TEXT, version INTEGER DEFAULT 1,
            closed INTEGER DEFAULT 0, synced INTEGER DEFAULT 0, PRIMARY KEY(patient, id))""")
        db.execute("""CREATE TABLE IF NOT EXISTS grants (
            patient TEXT PRIMARY KEY, granted INTEGER NOT NULL DEFAULT 1)""")
        fhir_col = "JSONB" if db.is_postgres else "TEXT"
        db.execute(f"""CREATE TABLE IF NOT EXISTS fhir_resources (
            patient TEXT NOT NULL, id TEXT NOT NULL, resource_type TEXT NOT NULL,
            resource_id TEXT NOT NULL, provider_name TEXT, event_date TEXT,
            fhir {fhir_col} NOT NULL, PRIMARY KEY(patient, id))""")

        if p_patients:
            already_seeded = (
                db.execute("SELECT count(*) AS n FROM patients").fetchone()["n"] == len(p_patients)
                and db.execute("SELECT count(*) AS n FROM events WHERE patient IN ('P001', 'P002', 'P003', 'P004')").fetchone()["n"] == len(p_events)
                and db.execute("SELECT count(*) AS n FROM fhir_resources").fetchone()["n"] == len(p_raws)
                and db.execute("SELECT 1 FROM events WHERE id = 'A-01' OR id LIKE 'P001-%' LIMIT 1").fetchone() is None
            )
            if already_seeded:
                return
            db.executemany(
                """INSERT INTO patients(id, name, age, sex, site, source_file) VALUES (?,?,?,?,?,?)
                ON CONFLICT (id) DO UPDATE SET
                name=excluded.name, age=excluded.age, sex=excluded.sex,
                site=excluded.site, source_file=excluded.source_file""",
                [(p["id"], p["name"], p["age"], p["sex"], p["site"], p["source_file"]) for p in p_patients],
            )
            for p in p_patients:
                db.execute("INSERT INTO grants(patient, granted) VALUES (?, 1) ON CONFLICT (patient) DO NOTHING", (p["id"],))
            db.execute(
                "DELETE FROM events WHERE id IN ('A-01','B-02','B-03','C-04','C-05','D-06') OR id LIKE ? OR id LIKE ?",
                ("P001-%", "P002-%"),
            )
            db.execute("DELETE FROM reviews WHERE id='R-01' AND (sources='[\"C-05\", \"D-06\"]' OR sources='[\"P001-M22\", \"P001-E26\"]')")
            db.executemany(
                """INSERT INTO events VALUES (?,?,?,?,?,?,?,?,?)
                ON CONFLICT (patient, id) DO UPDATE SET
                hospital=excluded.hospital, date=excluded.date, title=excluded.title,
                kind=excluded.kind, procedure=excluded.procedure, medicine=excluded.medicine,
                excerpt=excluded.excerpt""",
                [(e["patient"], e["id"], e["hospital"], e["date"], e["title"], e["kind"],
                  e["procedure"], e["medicine"], e["excerpt"]) for e in p_events],
            )
            db.execute(
                "INSERT INTO reviews(patient,id,note,sources) VALUES (?,?,?,?) ON CONFLICT (patient, id) DO NOTHING",
                ("P001", "R-01",
                 "Verify Hydrochlorothiazide 25 MG status with Community Health Programs Inc before Berkshire Medical Center Inc's next medication reconciliation.",
                 json.dumps(["S1-M22", "S1-E26"])),
            )
            existing_raw = db.execute("SELECT count(*) AS n FROM fhir_resources").fetchone()["n"]
            if existing_raw != len(p_raws):
                db.executemany(
                    """INSERT INTO fhir_resources(patient, id, resource_type, resource_id, provider_name, event_date, fhir)
                    VALUES (?,?,?,?,?,?,?) ON CONFLICT (patient, id) DO NOTHING""",
                    [(r["patient"], r["id"], r["resource_type"], r["resource_id"],
                      r["provider_name"], r["event_date"], json.dumps(r["fhir"])) for r in p_raws],
                )
        else:
            for pid, p in FALLBACK_PATIENTS.items():
                db.execute(
                    """INSERT INTO patients(id, name, age, sex, site, source_file) VALUES (?,?,?,?,?,?)
                    ON CONFLICT (id) DO NOTHING""",
                    (pid, p["name"], p["age"], p["sex"], p["site"], "synthetic"),
                )
                db.execute("INSERT INTO grants(patient, granted) VALUES (?, 1) ON CONFLICT (patient) DO NOTHING", (pid,))
            for path in sorted((ROOT / "data").glob("hospital-*.json")):
                hospital = "Hospital " + path.stem[-1].upper()
                for item in json.loads(path.read_text(encoding="utf-8")):
                    procedure = (item.get("operation") or item.get("encounter", {}).get("procedure")
                                 or item.get("surgery_label") or item.get("visit", {}).get("operation_name"))
                    db.execute("""INSERT INTO events VALUES (?,?,?,?,?,?,?,?,?)
                        ON CONFLICT (patient, id) DO UPDATE SET
                        hospital=excluded.hospital, date=excluded.date, title=excluded.title,
                        kind=excluded.kind, procedure=excluded.procedure, medicine=excluded.medicine,
                        excerpt=excluded.excerpt""",
                               ("P001", item["id"], hospital, item["date"], item["title"], item["kind"],
                                procedure, item.get("medicine"), item["excerpt"]))
            db.execute("INSERT INTO reviews(patient,id,note,sources) VALUES (?,?,?,?) ON CONFLICT (patient, id) DO NOTHING",
                       ("P001", REVIEW.id, REVIEW.note, json.dumps(REVIEW.source_ids)))


async def _startup_hindsight_sync() -> None:
    try:
        from .seed_hindsight import sync_patients_to_hindsight
        await sync_patients_to_hindsight()
    except Exception:
        pass


@asynccontextmanager
async def lifespan(app):
    setup()
    sync_task = None
    if DB == DEFAULT_DB and _hindsight_configured(settings()):
        sync_task = asyncio.create_task(_startup_hindsight_sync())
    try:
        yield
    finally:
        if sync_task and not sync_task.done():
            sync_task.cancel()


def _allowed_hosts() -> list[str]:
    env_val = os.environ.get("ALLOWED_HOSTS")
    if env_val is None:
        env_val = dotenv_values(ROOT / ".env", encoding="utf-8-sig").get("ALLOWED_HOSTS") or ""
    hosts = [h.strip() for h in env_val.split(",") if h.strip()]
    return hosts or ["localhost", "127.0.0.1", "testserver"]


app = FastAPI(title="MediBridge demo", lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=_allowed_hosts())


def _patient_record(db, patient: str) -> dict | None:
    row = db.execute("SELECT id, name, age, sex, site FROM patients WHERE id=?", (patient,)).fetchone()
    return dict(row) if row else None


def check_patient(patient: str, db=None) -> dict:
    # This is a two-patient demo allowlist and simulated grant, not production authentication.
    if db is None:
        with database() as conn:
            return check_patient(patient, conn)
    person = _patient_record(db, patient)
    if not person:
        raise HTTPException(403, "This patient is outside the demo.")
    row = db.execute("SELECT granted FROM grants WHERE patient=?", (patient,)).fetchone()
    if row is not None and not row["granted"]:
        raise HTTPException(403, "Demo access for this patient is currently revoked.")
    return person


def timeline(patient: str, db=None):
    if db is None:
        with database() as conn:
            return timeline(patient, conn)
    check_patient(patient, db)
    return [dict(r) for r in db.execute("SELECT * FROM events WHERE patient=? ORDER BY date DESC, id ASC", (patient,))]


def issues(events):
    for later in events:
        if later["kind"] == "imported_history":
            later_text = later["excerpt"].lower()
            for prior in events:
                if prior["kind"] == "stopped" and prior["medicine"] and prior["date"] < later["date"]:
                    base_med = prior["medicine"].split()[0].lower()
                    if prior["medicine"] == later["medicine"] or base_med in later_text:
                        return [prior["id"], later["id"]]
    return []


def issue_detail(events, flag: list[str]) -> str | None:
    if len(flag) < 2:
        return None
    by_id = {e["id"]: e for e in events}
    prior, later = by_id.get(flag[0]), by_id.get(flag[1])
    if not prior or not later:
        return None
    med = prior["medicine"] or prior["title"]
    return f"{med} (completed {prior['date']} at {prior['hospital']}) appears on {later['hospital']}'s {later['date']} medication list."


def reviews(patient: str, events, db=None):
    if db is None:
        with database() as conn:
            return reviews(patient, events, conn)
    valid = {event["id"] for event in events}
    order = "seq" if db.is_postgres else "rowid"
    rows = db.execute(f"SELECT * FROM reviews WHERE patient=? ORDER BY {order} DESC", (patient,))
    return [dict(id=r["id"], version=r["version"], note=r["note"], source_ids=sources,
                 closed=bool(r["closed"]), synced=bool(r["synced"]))
            for r in rows if (sources := json.loads(r["sources"])) and set(sources) <= valid]


def open_reviews(patient, events, db=None):
    return [Review(r["id"], r["version"], r["note"], tuple(r["source_ids"]))
            for r in reviews(patient, events, db) if not r["closed"]]


Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=600)]
HistoryText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class AccessGrant(BaseModel):
    model_config = ConfigDict(extra="forbid")
    granted: bool


class NewEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=32)]
    hospital: Text
    date: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{4}-\d{2}-\d{2}$")]
    title: Text
    kind: Literal["surgery", "prescribed", "stopped", "imported_history", "followup"] = "followup"
    procedure: str | None = None
    medicine: str | None = None
    excerpt: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class NewPatient(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9_-]{2,24}$")]
    name: Text
    age: int = Field(ge=0, le=130)
    sex: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=24)]
    site: Text
    source_file: str = "sql_api"
    granted: bool = True
    events: list[NewEvent] = Field(default_factory=list, max_length=100)
    sync: bool = True


@app.get("/api/patients")
def patients():
    with database() as db:
        people = [dict(r) for r in db.execute("SELECT id, name, age, sex, site FROM patients ORDER BY id")]
        rows = {r["patient"]: bool(r["granted"]) for r in db.execute("SELECT patient, granted FROM grants")}
    return [{**person, "granted": rows.get(person["id"], True)} for person in people]


@app.post("/api/patients", status_code=201)
async def add_patient(data: NewPatient, request: Request):
    with database() as db:
        db.execute(
            """INSERT INTO patients(id, name, age, sex, site, source_file) VALUES (?,?,?,?,?,?)
            ON CONFLICT (id) DO UPDATE SET
            name=excluded.name, age=excluded.age, sex=excluded.sex,
            site=excluded.site, source_file=excluded.source_file""",
            (data.id, data.name, data.age, data.sex, data.site, data.source_file),
        )
        db.execute(
            "INSERT INTO grants(patient, granted) VALUES (?, ?) ON CONFLICT (patient) DO UPDATE SET granted=excluded.granted",
            (data.id, int(data.granted)),
        )
        if data.events:
            db.executemany(
                """INSERT INTO events VALUES (?,?,?,?,?,?,?,?,?)
                ON CONFLICT (patient, id) DO UPDATE SET
                hospital=excluded.hospital, date=excluded.date, title=excluded.title,
                kind=excluded.kind, procedure=excluded.procedure, medicine=excluded.medicine,
                excerpt=excluded.excerpt""",
                [(data.id, e.id, e.hospital, e.date, e.title, e.kind,
                  e.procedure, e.medicine, e.excerpt) for e in data.events],
            )
    synced = False
    mm_created: list[str] = []
    notice = None
    if data.sync and data.granted and (DB == DEFAULT_DB or request.headers.get("X-MediBridge-Cloud") == "once"):
        if _hindsight_configured(settings()):
            try:
                from .seed_hindsight import sync_patients_to_hindsight
                res = await sync_patients_to_hindsight([data.id])
                synced = True
                mm_created = res.get("mental_models_created", [])
            except Exception as exc:
                notice = f"Saved patient in SQL; Hindsight sync failed: {exc}"
    return {
        "patient": {"id": data.id, "name": data.name, "age": data.age, "sex": data.sex, "site": data.site, "granted": data.granted},
        "events_added": len(data.events),
        "hindsight_synced": synced,
        "mental_models_created": mm_created,
        "notice": notice,
    }


@app.post("/api/patients/{patient}/sync")
async def sync_patient(patient: str, request: Request):
    check_patient(patient)
    if DB != DEFAULT_DB and request.headers.get("X-MediBridge-Cloud") != "once":
        raise HTTPException(403, "Confirm one cloud operation.")
    if not _hindsight_configured(settings()):
        raise HTTPException(503, "Check your Hindsight settings in backend/.env.")
    try:
        from .seed_hindsight import sync_patients_to_hindsight
        return await sync_patients_to_hindsight([patient])
    except Exception as exc:
        raise HTTPException(503, "Hindsight unavailable. Check the connection, bank and credits.") from exc


@app.post("/api/patients/{patient}/access")
def set_access(patient: str, access: AccessGrant):
    with database() as db:
        if not _patient_record(db, patient):
            raise HTTPException(403, "This patient is outside the demo.")
        db.execute("INSERT INTO grants(patient, granted) VALUES (?, ?) ON CONFLICT (patient) DO UPDATE SET granted=excluded.granted",
                   (patient, int(access.granted)))
    return {"patient": patient, "granted": access.granted}


@app.get("/api/patients/{patient}/timeline")
def workspace(patient: str):
    with database() as db:
        person = check_patient(patient, db)
        events = timeline(patient, db)
        flag = issues(events)
        return {"patient": person, "events": events, "flag": flag,
                "flag_detail": issue_detail(events, flag), "reviews": reviews(patient, events, db)}


@app.get("/api/patients/{patient}/fhir")
def fhir_records(patient: str, resource_type: str | None = None, limit: int = 50):
    check_patient(patient)
    safe_limit = max(1, min(limit, 200))
    with database() as db:
        counts = {
            r["resource_type"]: r["n"]
            for r in db.execute(
                "SELECT resource_type, count(*) AS n FROM fhir_resources WHERE patient=? GROUP BY resource_type ORDER BY n DESC",
                (patient,),
            )
        }
        if resource_type:
            rows = db.execute(
                "SELECT id, resource_type, resource_id, provider_name, event_date, fhir FROM fhir_resources WHERE patient=? AND resource_type=? ORDER BY event_date DESC LIMIT ?",
                (patient, resource_type, safe_limit),
            )
        else:
            rows = db.execute(
                "SELECT id, resource_type, resource_id, provider_name, event_date, fhir FROM fhir_resources WHERE patient=? ORDER BY event_date DESC LIMIT ?",
                (patient, safe_limit),
            )
        items = []
        for r in rows:
            raw_fhir = r["fhir"]
            items.append({
                "id": r["id"],
                "resource_type": r["resource_type"],
                "resource_id": r["resource_id"],
                "provider_name": r["provider_name"],
                "event_date": r["event_date"],
                "fhir": json.loads(raw_fhir) if isinstance(raw_fhir, str) else raw_fhir,
            })
    return {"patient": patient, "total": sum(counts.values()), "counts": counts, "items": items}


@app.get("/api/patients/{patient}/sources/{source_id}")
def source(patient: str, source_id: str):
    for event in timeline(patient):
        if event["id"] == source_id:
            return event
    raise HTTPException(404, "Source unavailable for this patient.")


class Note(BaseModel):
    model_config = ConfigDict(extra="forbid")
    note: Text
    source_ids: list[str] = Field(min_length=1, max_length=6)
    retain: bool = False


@app.post("/api/patients/{patient}/reviews", status_code=201)
async def save_review(patient: str, data: Note, request: Request):
    check_patient(patient)
    if data.retain and request.headers.get("X-MediBridge-Cloud") != "once":
        raise HTTPException(403, "Confirm one cloud operation.")
    valid = {e["id"] for e in timeline(patient)}
    sources = list(dict.fromkeys(data.source_ids))
    if not set(sources) <= valid:
        raise HTTPException(400, "Choose a source from this patient's timeline.")
    rid = "R-" + uuid4().hex[:8].upper()
    with database() as db:
        db.execute("INSERT INTO reviews(patient,id,note,sources) VALUES (?,?,?,?)",
                   (patient, rid, data.note, json.dumps(sources)))
    synced = False
    notice = None
    if data.retain:
        try:
            async with cloud(request, patient) as (client, banks):
                synced, _ = await retain_review_banks(
                    client, banks, Review(rid, 1, data.note, tuple(sources)), patient=patient
                )
            if synced:
                with database() as db:
                    db.execute("UPDATE reviews SET synced=1 WHERE patient=? AND id=?", (patient, rid))
            else:
                notice = "Saved to database; Hindsight did not confirm sync."
        except HTTPException as exc:
            notice = f"Saved to database; {exc.detail}"
    return {"id": rid, "version": 1, "synced": synced, "notice": notice}


@app.post("/api/patients/{patient}/reviews/{rid}/close")
def close_review(patient: str, rid: str):
    check_patient(patient)
    with database() as db:
        if not db.execute("UPDATE reviews SET closed=1 WHERE patient=? AND id=?", (patient, rid)).rowcount:
            raise HTTPException(404, "Review unavailable.")
    return {"closed": True}


def settings():
    return {**dotenv_values(ROOT / ".env", encoding="utf-8-sig"), **os.environ}


def _hindsight_banks(config: dict) -> list[tuple[str, str]]:
    banks: list[tuple[str, str]] = []
    seen: set[str] = set()
    for role, env_key in (
        ("handoff", "HINDSIGHT_BANK_ID"),
        ("exact", "HINDSIGHT_EXACT_NOTES_BANK_ID"),
        ("brief", "HINDSIGHT_VISIT_BRIEF_BANK_ID"),
    ):
        bank_id = (config.get(env_key) or "").strip()
        if bank_id and bank_id not in seen:
            banks.append((role, bank_id))
            seen.add(bank_id)
    return banks


def _hindsight_configured(config: dict) -> bool:
    key = (config.get("HINDSIGHT_API_KEY") or "").strip()
    banks = _hindsight_banks(config)
    url = (config.get("HINDSIGHT_BASE_URL") or "").strip().rstrip("/")
    return bool(key and not key.startswith("gsk_") and banks and url in {
        "https://api.hindsight.ai", "https://api.hindsight.vectorize.io"
    })


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/config")
def provider_status():
    """Configuration presence only. No provider requests or credentials in responses."""
    config = settings()
    storage = "postgres" if database_url() else "sqlite"
    hindsight_ok = _hindsight_configured(config)
    hindsight_banks = [b for _, b in _hindsight_banks(config)] if hindsight_ok else []
    try:
        groq = groq_api.Settings.read(config)
    except groq_api.GroqError as exc:
        return {"groq_configured": False, "hindsight_configured": hindsight_ok, "hindsight_banks": hindsight_banks,
                "model": None, "hint": str(exc), "database": storage}
    return {"groq_configured": True, "hindsight_configured": hindsight_ok, "hindsight_banks": hindsight_banks,
            "model": groq.model, "hint": None, "database": storage}


@asynccontextmanager
async def cloud(request: Request, patient: str):
    check_patient(patient)
    if request.headers.get("X-MediBridge-Cloud") != "once":
        raise HTTPException(403, "Confirm one cloud operation.")
    config = settings()
    key = (config.get("HINDSIGHT_API_KEY") or "").strip()
    banks = _hindsight_banks(config)
    url = (config.get("HINDSIGHT_BASE_URL") or "").strip().rstrip("/")
    if not key or key.startswith("gsk_") or not banks or url not in {
        "https://api.hindsight.ai", "https://api.hindsight.vectorize.io"
    }:
        raise HTTPException(503, "Check your Hindsight settings in backend/.env.")
    client = Hindsight(base_url=url, api_key=key, timeout=30, max_attempts=1)
    try:
        yield client, banks
    except Exception as exc:
        raise HTTPException(503, "Hindsight unavailable. Check the connection, bank and credits.") from exc
    finally:
        await client.aclose()


@app.post("/api/patients/{patient}/reviews/{rid}/retain")
async def sync_review(patient: str, rid: str, request: Request):
    review = next((r for r in open_reviews(patient, timeline(patient)) if r.id == rid), None)
    if not review:
        raise HTTPException(404, "Open review unavailable.")
    async with cloud(request, patient) as (client, banks):
        confirmed, _ = await retain_review_banks(client, banks, review, patient=patient)
    if not confirmed:
        raise HTTPException(503, "Hindsight did not confirm the write. The local review is saved.")
    with database() as db:
        db.execute("UPDATE reviews SET synced=1 WHERE patient=? AND id=?", (patient, rid))
    return {"synced": True}


class Turn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    text: HistoryText


class Query(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: Text
    mode: Literal["records", "memory", "cloud", "auto"]
    engine: Literal["local", "groq"] = "local"
    history: list[Turn] = Field(default_factory=list, max_length=8)


HINDSIGHT_TERMS = {
    "hindsight", "memory", "remember", "recall", "recalled", "retain",
    "open", "outstanding", "pending", "follow", "followup", "followups",
    "task", "tasks", "unresolved", "review", "reviews", "reviewer",
    "handover", "handoff", "previous", "prior", "last", "agreed",
    "discrepancy", "discrepancies", "reconcile", "reconciliation",
    "missing", "paperwork", "addendum", "verify", "confirm", "unconfirmed",
}


GREETINGS = {"hi", "hello", "hey", "ok", "okay", "thanks", "thank", "morning", "evening"}


def needs_hindsight(question: str) -> bool:
    tokens = set(re.findall(r"[a-z0-9]{2,}", question.lower()))
    if not tokens or tokens <= GREETINGS:
        return False
    return True


def detect_retain_note(question: str) -> str | None:
    stripped = question.strip()
    match = re.match(r"^(?:remember(?:\s+to)?|save\s+(?:review|follow-?up|note)|log\s+follow-?up|retain)\s*[:,-]?\s+(.+)$", stripped, re.IGNORECASE)
    if not match:
        return None
    note = match.group(1).strip()
    return note if len(note) >= 6 else None


def keywords(text):
    return set(re.findall(r"[a-z0-9]{3,}", text.lower())) - {
        "the", "did", "has", "was", "what", "which", "where", "when", "why", "who", "how",
        "for", "are", "about", "and", "does", "from", "this", "any", "with", "his", "her",
        "latest", "show", "please", "patient", "previous", "that", "can", "have",
    }


def select_groq_records(
    events: list[dict],
    question: str,
    matches: list[Review],
    recalled_event_ids: list[str] | tuple[str, ...] = (),
    limit: int = 14,
) -> list[dict]:
    if len(events) <= limit:
        return events
    priority_ids = set(issues(events))
    for review in matches:
        priority_ids.update(review.source_ids)
    by_id = {e["id"]: e for e in events}
    recalled_events = [by_id[eid] for eid in recalled_event_ids if eid in by_id]
    terms = keywords(question)
    chosen: list[dict] = []
    seen: set[str] = set()
    # Include both recent status (top 10) and earlier baseline history (e.g. 2013 cardiac meds)
    chronological_anchors = [*events[:10], *events[-8:], *events]
    for bucket in (
        [e for e in events if e["id"] in priority_ids],
        recalled_events,
        [e for e in events if terms and (terms & keywords(f"{e['title']} {e['procedure']} {e['hospital']} {e['medicine'] or ''} {e['excerpt']}"))],
        chronological_anchors,
    ):
        for event in bucket:
            if event["id"] not in seen:
                chosen.append(event)
                seen.add(event["id"])
                if len(chosen) >= limit:
                    return chosen
    return chosen


async def _persist_and_retain(patient: str, note_text: str, sources: list[str], request: Request) -> tuple[Review, bool, str | None, list[str]]:
    rid = "R-" + uuid4().hex[:8].upper()
    clean_sources = list(dict.fromkeys(sources))
    with database() as db:
        db.execute("INSERT INTO reviews(patient,id,note,sources) VALUES (?,?,?,?)",
                   (patient, rid, note_text, json.dumps(clean_sources)))
    review_obj = Review(rid, 1, note_text, tuple(clean_sources))
    synced = False
    synced_banks: list[str] = []
    notice = None
    try:
        async with cloud(request, patient) as (client, banks):
            synced, synced_banks = await retain_review_banks(client, banks, review_obj, patient=patient)
        if synced:
            with database() as db:
                db.execute("UPDATE reviews SET synced=1 WHERE patient=? AND id=?", (patient, rid))
        else:
            notice = "Saved to SQL database; Hindsight did not confirm sync."
    except HTTPException as exc:
        notice = f"Saved to SQL database; {exc.detail}"
    return review_obj, synced, notice, synced_banks


@app.post("/api/patients/{patient}/ask")
async def ask(patient: str, query: Query, request: Request):
    events = timeline(patient)
    groq = None
    if query.engine == "groq":
        if request.headers.get("X-MediBridge-Groq") != "once":
            raise HTTPException(403, "Confirm one Groq request.")
        try:
            groq = groq_api.Settings.read(settings())
        except groq_api.GroqError as exc:
            raise HTTPException(503, str(exc)) from None

    retain_note = detect_retain_note(query.question) if query.mode in ("auto", "cloud") else None
    if retain_note and request.headers.get("X-MediBridge-Cloud") == "once":
        flag_ids = issues(events)
        sources = flag_ids if flag_ids else ([events[0]["id"]] if events else [])
        if sources:
            review_obj, synced, notice, synced_banks = await _persist_and_retain(patient, retain_note, sources, request)
            summary = (
                f"I saved that follow-up note ({review_obj.id}) to the patient's SQL review log"
                + (" and retained it in Hindsight Cloud so future visits recall it automatically." if synced else ".")
            )
            return {
                "summary": summary,
                "claims": [{"text": retain_note, "source_ids": sources, "review_ids": [review_obj.id]}],
                "follow_up": "You can click New visit and ask about open follow-ups to verify Hindsight recall.",
                "reviews": [review_obj],
                "mode": "cloud" if synced else "memory",
                "engine": "groq" if groq else "local",
                "model": groq.model if groq else None,
                "notice": notice,
                "memory_status": "matched",
                "hindsight_used": synced,
                "hindsight_action": "retained" if synced else None,
                "hindsight_banks": synced_banks,
            }

    terms = keywords(query.question)
    pending = bool(terms & {"open", "outstanding", "pending", "follow", "tasks", "task", "unresolved", "review", "reviews", "reconciliation"})
    medication = bool(terms & {
        "medicine", "medication", "medications", "prescribed", "prescription", "stopped", "stop", "taking",
        "discrepancy", "discrepancies", "lisinopril", "hydrochlorothiazide", "clopidogrel", "simvastatin",
        "metoprolol", "nitroglycerin", "naproxen", "acetaminophen", "meperidine", "fluoride",
    })
    history = bool(terms & {"surgery", "surgeries", "procedures", "timeline", "summarize", "visits", "hospitals", "clinical", "history"})
    records = []
    for event in events:
        if history or ((medication or pending) and event["medicine"]) or (
            not medication and not pending and terms & keywords(event["title"] + " " + event["excerpt"])
        ):
            records.append({"text": event["procedure"] if history else event["excerpt"], "source_ids": [event["id"]]})
    matches = []
    recalled_event_ids: list[str] = []
    recalled_facts: list[str] = []
    recalled_banks: list[str] = []
    warnings = []
    mode = query.mode
    hindsight_used = False
    hindsight_action = None
    want_cloud = query.mode == "cloud" or (
        query.mode == "auto" and needs_hindsight(query.question)
        and request.headers.get("X-MediBridge-Cloud") == "once"
    )
    if query.mode != "records":
        active = open_reviews(patient, events)
        valid_event_ids = [e["id"] for e in events]
        with database() as db:
            others = [
                r["name"] for r in db.execute("SELECT id, name FROM patients WHERE id != ?", (patient,)).fetchall()
            ]
        if want_cloud:
            try:
                async with cloud(request, patient) as (client, banks):
                    hits, recalled_event_ids, recalled_facts, recalled_banks = await recall_banks(
                        client, banks, query.question, active, valid_event_ids,
                        patient=patient, excluded_names=others,
                    )
                current = {r.document_id for r in open_reviews(patient, events)}
                matches = [r for r in hits if r.document_id in current]
                if query.mode == "auto" and active:
                    seen_docs = {r.document_id for r in matches}
                    broad = bool(terms & {"summary", "summarize", "status", "current", "symptom", "symptoms", "doctor", "clinician", "note", "notes", "open", "pending", "follow", "last", "recent"})
                    for r in active:
                        if r.document_id not in seen_docs and (broad or (terms & keywords(r.note))):
                            matches.append(r)
                            seen_docs.add(r.document_id)
                mode = "cloud"
                hindsight_used = True
                hindsight_action = "recalled"
            except HTTPException as exc:
                if query.mode == "cloud" and (not groq or exc.status_code != 503):
                    raise
                if query.mode == "auto":
                    mode = "memory"
                    matches = [r for r in active if pending or terms & keywords(r.note)]
                    warnings.append("Hindsight unavailable. Matched SQL review log locally.")
                else:
                    mode = "records"
                    warnings.append("Hindsight unavailable. Used hospital records only.")
        else:
            mode = "memory"
            matches = [r for r in active if pending or terms & keywords(r.note)]
    engine = "local"
    summary = ""
    follow_up = ""
    if groq:
        try:
            # Cap outbound review & record data to keep Groq fast and within TPM limits.
            matches = matches[:5]
            history_turns = [{"role": t.role, "text": t.text} for t in query.history]
            scoped_events = select_groq_records(events, query.question, matches, recalled_event_ids)
            with database() as db:
                prow = db.execute("SELECT id, name, age, sex, site FROM patients WHERE id=?", (patient,)).fetchone()
            patient_info = dict(prow) if prow else None
            generated = await groq_api.generate(
                groq, query.question, scoped_events, matches, history_turns, recalled_facts,
                valid_record_ids={e["id"] for e in events},
                patient=patient_info,
            )
            if matches:
                # A second session may have closed a task while generation was running.
                current = {r.document_id for r in open_reviews(patient, events)}
                if any(r.document_id not in current for r in matches):
                    raise groq_api.GroqError("A review changed during generation.")
            records = generated["claims"]
            summary = generated["summary"]
            follow_up = generated["follow_up"]
            new_note = (generated.get("new_note") or "").strip()
            if (
                new_note
                and query.mode != "records"
                and request.headers.get("X-MediBridge-Cloud") == "once"
                and not any(new_note.lower() == r.note.lower() for r in open_reviews(patient, events))
            ):
                claim_sources = [sid for c in records for sid in c.get("source_ids", [])]
                note_sources = claim_sources[:4] or issues(events) or ([events[0]["id"]] if events else [])
                if note_sources:
                    saved_rev, synced, save_notice, synced_banks = await _persist_and_retain(patient, new_note, note_sources, request)
                    matches = [saved_rev, *matches][:5]
                    if synced:
                        hindsight_used = True
                        hindsight_action = "retained"
                        mode = "cloud"
                        recalled_banks = synced_banks
                    if save_notice:
                        warnings.append(save_notice)
            engine = "groq"
        except groq_api.GroqError as exc:
            current = {r.document_id for r in open_reviews(patient, events)}
            matches = [r for r in matches if r.document_id in current]
            warnings.append(f"{exc} Showing original evidence instead.")
    return {"summary": summary, "claims": records, "follow_up": follow_up,
            "reviews": matches, "mode": mode, "engine": engine,
            "model": groq.model if groq and engine == "groq" else None,
            "notice": " ".join(warnings) or None,
            "memory_status": "off" if mode == "records" else ("matched" if matches else "empty"),
            "hindsight_used": hindsight_used, "hindsight_action": hindsight_action,
            "hindsight_banks": recalled_banks}


_AUDIO_EXT = {
    "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4",
    "audio/mpeg": "mp3", "audio/mpga": "mp3", "audio/wav": "wav",
    "audio/x-wav": "wav", "audio/m4a": "m4a", "audio/x-m4a": "m4a",
}


@app.post("/api/transcribe")
async def transcribe_audio(request: Request):
    """Transcribe one short voice recording with Groq Whisper (server-side), so
    dictation does not depend on the browser's own speech service."""
    if request.headers.get("X-MediBridge-Groq") != "once":
        raise HTTPException(403, "Confirm one Groq request.")
    audio = await request.body()
    if not audio:
        raise HTTPException(400, "No audio captured.")
    if len(audio) > 25 * 1024 * 1024:
        raise HTTPException(413, "Recording is too large. Keep it short.")
    base_ctype = (request.headers.get("content-type") or "audio/webm").split(";")[0].strip().lower()
    ext = _AUDIO_EXT.get(base_ctype, "webm")
    try:
        text = await groq_api.transcribe(settings(), audio, f"audio.{ext}", base_ctype)
    except groq_api.GroqError as exc:
        raise HTTPException(503, str(exc)) from None
    return {"text": text}


dist = ROOT.parent / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
