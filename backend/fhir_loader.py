"""Normalize Synthea FHIR bundles from p_data/ into MediBridge patients, events, and raw records."""
import base64
from datetime import date
from functools import lru_cache
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
P_DATA = ROOT / "p_data"
FILES = [
    ("P001", "patient_01.json"),
    ("P002", "patient_02.json"),
    ("P003", "patient_03.json"),
    ("P004", "patient_04.json"),
]


def _iso_date(item: dict) -> str:
    raw = item.get("event_date")
    if isinstance(raw, dict):
        raw = raw.get("$date", "")
    elif raw is None:
        raw = item.get("encounter_start") or ""
        if isinstance(raw, dict):
            raw = raw.get("$date", "")
    return str(raw)[:10]


def _display(codeable: dict | None, fallback: str = "") -> str:
    if not isinstance(codeable, dict):
        return fallback
    if codeable.get("text"):
        return str(codeable["text"])
    for coding in codeable.get("coding") or []:
        if coding.get("display"):
            return str(coding["display"])
    return fallback


def _clean_person_name(name_obj: dict, fallback: str) -> str:
    raw = " ".join([*(name_obj.get("given") or []), name_obj.get("family", "")]).strip()
    cleaned = re.sub(r"\d+", "", raw)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned or fallback


def _clean_facility(name: str | None) -> str:
    if not name:
        return "Unknown facility"
    words = []
    for w in name.strip().split():
        if w.upper() in {"INC", "LLC", "PC", "VA"}:
            words.append(w.upper() if w.upper() == "LLC" else w.capitalize())
        elif w.upper() == "OF":
            words.append("of")
        elif w.upper() == "AND":
            words.append("and")
        elif w == "-":
            words.append("-")
        else:
            words.append(w.capitalize())
    return " ".join(words)


def _short_med_title(med_name: str, status: str) -> str:
    prefix = "Active order" if status == "active" else "Completed order"
    short = re.split(r"\s+\d", med_name, maxsplit=1)[0].strip()
    if len(short) > 64:
        short = short[:61].rstrip() + "..."
    return f"{prefix}: {short}"
def _age(birth_date: str) -> int:
    if not birth_date or len(birth_date) < 4:
        return 0
    born = date.fromisoformat(birth_date[:10])
    ref = date(2026, 12, 17)
    return ref.year - born.year - ((ref.month, ref.day) < (born.month, born.day))


def _decode_note(doc: dict) -> str:
    for content in doc.get("fhir", {}).get("content") or []:
        data = (content.get("attachment") or {}).get("data")
        if data:
            return base64.b64decode(data).decode("utf-8", errors="replace").strip()
    return ""


def _note_section(note_text: str, marker: str) -> str:
    idx = note_text.find(marker)
    if idx == -1:
        return ""
    body = note_text[idx + len(marker):].strip()
    lines = []
    for ln in body.splitlines():
        s = ln.strip()
        if s.startswith("#"):
            break
        if s:
            lines.append(s)
    return " ".join(lines[:2])


def _note_medications(note_text: str) -> str:
    return _note_section(note_text, "# Medications")


@lru_cache(maxsize=1)
def load_p_data() -> tuple[tuple[dict, ...], tuple[dict, ...], tuple[dict, ...]]:
    """Return (patients, normalized_events, raw_fhir_rows) from p_data/."""
    patients: list[dict] = []
    events: list[dict] = []
    raw_rows: list[dict] = []

    for pid, filename in FILES:
        path = P_DATA / filename
        if not path.exists():
            continue
        items = json.loads(path.read_text(encoding="utf-8"))
        pat_item = next((x for x in items if x.get("resource_type") == "Patient"), None)
        pf = pat_item["fhir"] if pat_item else {}
        name_obj = (pf.get("name") or [{}])[0]
        full_name = _clean_person_name(name_obj, pid)
        sex = (pf.get("gender") or "unknown").capitalize()
        age = _age(pf.get("birthDate", ""))

        docs_by_enc: dict[str, str] = {}
        procs_by_enc: dict[str, list[str]] = {}
        conds_by_enc: dict[str, list[str]] = {}
        for x in items:
            raw_rows.append({
                "patient": pid,
                "id": x["_id"],
                "resource_type": x.get("resource_type", "Unknown"),
                "resource_id": x.get("resource_id", x["_id"]),
                "provider_name": x.get("provider_name"),
                "event_date": _iso_date(x) or None,
                "fhir": x.get("fhir") or {},
            })
            enc_id = x.get("encounter_id")
            if not enc_id:
                continue
            rt = x.get("resource_type")
            if rt == "DocumentReference":
                note = _decode_note(x)
                if note:
                    docs_by_enc[enc_id] = note
            elif rt == "Procedure":
                label = _display(x.get("fhir", {}).get("code"))
                if label:
                    procs_by_enc.setdefault(enc_id, []).append(label)
            elif rt == "Condition":
                label = _display(x.get("fhir", {}).get("code"))
                if label and not any(skip in label.lower() for skip in ("employment", "labor force", "educated to")):
                    conds_by_enc.setdefault(enc_id, []).append(label)

        encounters = [x for x in items if x.get("resource_type") == "Encounter"]
        encounters.sort(key=_iso_date)
        latest_site = _clean_facility(next((e.get("provider_name") for e in reversed(encounters) if e.get("provider_name")), "Primary Care Clinic"))
        patients.append({
            "id": pid,
            "name": full_name,
            "age": age,
            "sex": sex,
            "site": latest_site,
            "source_file": filename,
        })

        seq = 1
        seen_enc_keys: set[tuple[str, str, str]] = set()
        for enc in encounters:
            dt = _iso_date(enc)
            if not dt:
                continue
            fhir = enc.get("fhir") or {}
            hospital = _clean_facility(enc.get("provider_name"))
            enc_class = (fhir.get("class") or {}).get("code", "AMB")
            enc_type = _display((fhir.get("type") or [{}])[0], "Clinical encounter")
            key = (dt, hospital, enc_type)
            if key in seen_enc_keys:
                continue
            seen_enc_keys.add(key)
            enc_id = enc.get("encounter_id") or enc.get("resource_id") or ""
            note = docs_by_enc.get(enc_id, "")
            med_line = _note_medications(note)
            complaint = _note_section(note, "# Chief Complaint")
            note_summary = _note_section(note, "# Notes")
            allergies = _note_section(note, "# Allergies")
            procs = list(dict.fromkeys(procs_by_enc.get(enc_id, [])))
            conds = list(dict.fromkeys(conds_by_enc.get(enc_id, [])))

            is_surgery = enc_class == "IMP" or any("colonoscopy" in p.lower() or "surgical" in p.lower() for p in procs)
            if med_line:
                kind = "imported_history"
                title = f"{enc_type.split(' (')[0]} · Medication list"
            elif is_surgery:
                kind = "surgery"
                title = enc_type.split(" (")[0]
            else:
                kind = "followup"
                title = enc_type.split(" (")[0]

            parts = [f"{enc_type} ({enc_class}) at {hospital}."]
            if conds:
                parts.append("Conditions: " + "; ".join(conds[:5]) + ".")
            if procs:
                parts.append("Procedures: " + "; ".join(procs[:4]) + ".")
            if complaint and complaint.lower() != "no complaints.":
                parts.append(f"Chief complaint: {complaint}")
            elif complaint:
                parts.append("Chief complaint: No complaints.")
            elif note_summary:
                parts.append(f"Notes: {note_summary}")
            if allergies:
                parts.append(f"Allergies: {allergies}.")
            if med_line:
                parts.append(f"Recorded medication list: {med_line}.")
            eid = f"S{pid[-1]}-E{seq:02d}"
            seq += 1
            events.append({
                "patient": pid,
                "id": eid,
                "hospital": hospital,
                "date": dt,
                "title": title[:120],
                "kind": kind,
                "procedure": "; ".join(procs[:2]) if procs else enc_type,
                "medicine": None,
                "excerpt": " ".join(parts),
            })

        meds = [x for x in items if x.get("resource_type") == "MedicationRequest"]
        meds.sort(key=_iso_date)
        med_seq = 1
        for med in meds:
            dt = _iso_date(med)
            fhir = med.get("fhir") or {}
            med_name = _display(fhir.get("medicationCodeableConcept"))
            if not dt or not med_name:
                continue
            status = (fhir.get("status") or "unknown").lower()
            hospital = _clean_facility(med.get("provider_name"))
            kind = "prescribed" if status == "active" else "stopped"
            title = _short_med_title(med_name, status)
            eid = f"S{pid[-1]}-M{med_seq:02d}"
            med_seq += 1
            events.append({
                "patient": pid,
                "id": eid,
                "hospital": hospital,
                "date": dt,
                "title": title[:120],
                "kind": kind,
                "procedure": f"MedicationRequest ({status})",
                "medicine": med_name,
                "excerpt": f"{med_name} recorded with FHIR status '{status}' at {hospital} on {dt}.",
            })

    return tuple(patients), tuple(events), tuple(raw_rows)


if __name__ == "__main__":
    pats, evs, raws = load_p_data()
    print("patients:", pats)
    print("events total:", len(evs), "P001:", sum(1 for e in evs if e["patient"] == "P001"), "P002:", sum(1 for e in evs if e["patient"] == "P002"))
    print("raw_rows:", len(raws))
    for pid in ("P001", "P002"):
        pevs = sorted((e for e in evs if e["patient"] == pid), key=lambda x: x["date"], reverse=True)
        for later in pevs:
            if later["kind"] == "imported_history":
                for prior in pevs:
                    if prior["kind"] == "stopped" and prior["medicine"] and prior["date"] < later["date"]:
                        base_med = prior["medicine"].split()[0].lower()
                        if base_med in later["excerpt"].lower():
                            print(pid, "flag:", [prior["id"], later["id"]], "|", prior["medicine"], "|", prior["date"], "->", later["date"])
                            break
                else:
                    continue
                break
