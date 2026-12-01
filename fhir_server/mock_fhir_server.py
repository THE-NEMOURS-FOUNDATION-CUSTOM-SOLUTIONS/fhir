"""Local stand-in for the SMART sandbox FHIR server (for development when it is down).

Serves the project's synthetic test patient (inference/local_synthetic_fhir_request.json) as an
open (no-auth) FHIR R4 server on http://localhost:3000. All dates are shifted so the child is
--age years old today (default 5), which keeps them inside the model's 2-6 year range.

Use together with web/launch-local.html:
    python mock_fhir_server.py [--age 5] [--port 3000] [--profile fixture|p50|p97|rising]
--profile p50/p97/rising generates a girl with routine well-child visits following that CDC percentile.
This is synthetic data for software testing only.
"""

import argparse
import json
import re
from datetime import date, datetime, timedelta
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs

FIXTURE = Path(__file__).resolve().parent.parent / "inference" / "local_synthetic_fhir_request.json"
DATE_KEYS = {"birthDate", "effectiveDateTime", "effectiveInstant", "onsetDateTime",
             "abatementDateTime", "recordedDate", "authoredOn", "issued"}


def shift(obj, days):
    if isinstance(obj, list):
        return [shift(x, days) for x in obj]
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if k in DATE_KEYS and isinstance(v, str) and re.match(r"^\d{4}-\d{2}-\d{2}", v):
                out[k] = (date.fromisoformat(v[:10]) + timedelta(days=days)).isoformat() + v[10:]
            else:
                out[k] = shift(v, days)
        return out
    return obj


def load_data(age_years):
    raw = json.loads(FIXTURE.read_text(encoding="utf-8"))
    dob = date.fromisoformat(raw["patient"]["birthDate"])
    target_dob = date.today() - timedelta(days=round(age_years * 365.25))
    days = (target_dob - dob).days
    patient = shift(raw["patient"], days)
    return patient, {
        "Observation": [e["resource"] for e in shift(raw["observations"], days)],
        "Condition": [e["resource"] for e in shift(raw["conditions"], days)],
        "MedicationRequest": [e["resource"] for e in shift(raw["medications"], days)],
    }


GIRL_LENGTH_CM = {1: 53.7, 2: 57.1, 4: 62.1, 6: 65.7, 9: 70.1, 12: 74.0, 15: 77.5, 18: 80.7,
                  24: 86.4, 36: 95.1, 48: 102.7, 60: 109.4, 72: 115.9}
PROFILES = {  # CDC percentile followed at each visit (months)
    "p50": lambda m: "P50",
    "p97": lambda m: "P97",
    "rising": lambda m: "P50" if m <= 24 else {36: "P85", 48: "P95"}.get(m, "P97"),
}


def load_profile(age_years, profile):
    """Girl with routine well-child visits whose growth follows a CDC percentile (synthetic)."""
    import csv
    data_dir = FIXTURE.parent / "data"
    wfl = [r for r in csv.DictReader(open(data_dir / "wfl_g.csv"))]
    bmip = [r for r in csv.DictReader(open(data_dir / "bmip.csv")) if r["Sex"] == "2"]

    def weight(m, h, pct):
        if m < 24:  # weight-for-length
            return float(min(wfl, key=lambda r: abs(float(r["Length"]) - h))[pct])
        bmi = float(min(bmip, key=lambda r: abs(float(r["Agemos"]) - (m + 0.5)))[pct])
        return round(bmi * (h / 100) ** 2, 2)

    patient = json.loads(FIXTURE.read_text(encoding="utf-8"))["patient"]
    dob = date.today() - timedelta(days=round(age_years * 365.25))
    patient["birthDate"] = dob.isoformat()
    patient["gender"] = "female"
    obs = []
    for m, h in GIRL_LENGTH_CM.items():
        if m / 12 > age_years:
            break
        when = (dob + timedelta(days=round(m * 30.44))).isoformat() + "T10:00:00+00:00"
        for code, disp, val, unit in [("8302-2", "Body Height", h, "cm"),
                                      ("29463-7", "Body Weight", weight(m, h, PROFILES[profile](m)), "kg")]:
            obs.append({"resourceType": "Observation", "id": f"{code}-{m}m", "status": "final",
                        "category": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/observation-category",
                                                  "code": "vital-signs"}]}],
                        "code": {"coding": [{"system": "http://loinc.org", "code": code, "display": disp}], "text": disp},
                        "subject": {"reference": f"Patient/{patient['id']}"},
                        "effectiveDateTime": when,
                        "valueQuantity": {"value": val, "unit": unit, "system": "http://unitsofmeasure.org", "code": unit}})
    return patient, {"Observation": obs, "Condition": [], "MedicationRequest": []}


def bundle(base, resources):
    return {
        "resourceType": "Bundle", "type": "searchset", "total": len(resources),
        "meta": {"lastUpdated": datetime.now().astimezone().isoformat()},
        "entry": [{"fullUrl": f"{base}/{r['resourceType']}/{r['id']}", "resource": r,
                   "search": {"mode": "match"}} for r in resources],
    }


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, body=None):
        payload = json.dumps(body).encode() if body is not None else b""
        self.send_response(status)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        if body is not None:
            self.send_header("Content-Type", "application/fhir+json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_OPTIONS(self):
        self._send(204)

    def do_GET(self):
        url = urlparse(self.path)
        parts = [p for p in url.path.split("/") if p]
        base = f"http://{self.headers.get('Host', 'localhost')}"
        pid = PATIENT["id"]

        if parts == ["metadata"]:
            return self._send(200, {"resourceType": "CapabilityStatement", "status": "active",
                                    "fhirVersion": "4.0.1", "kind": "instance", "format": ["json"]})
        if parts == ["Patient"]:
            return self._send(200, bundle(base, [PATIENT]))
        if len(parts) == 2 and parts[0] == "Patient":
            if parts[1] == pid:
                return self._send(200, PATIENT)
            return self._send(404, {"resourceType": "OperationOutcome", "issue": [
                {"severity": "error", "code": "not-found", "diagnostics": f"Patient/{parts[1]} not found"}]})
        if len(parts) == 1 and parts[0] in RESOURCES:
            wanted = parse_qs(url.query).get("patient", [pid])[0].split("/")[-1]
            return self._send(200, bundle(base, RESOURCES[parts[0]] if wanted == pid else []))
        return self._send(404, {"resourceType": "OperationOutcome", "issue": [
            {"severity": "error", "code": "not-supported", "diagnostics": f"Unsupported path {url.path}"}]})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--age", type=float, default=5.0, help="patient age in years today (model covers 2-6)")
    ap.add_argument("--port", type=int, default=3000)
    ap.add_argument("--profile", choices=["fixture", *PROFILES], default="fixture",
                    help="fixture = project's synthetic patient; p50/p97/rising = generated growth profile")
    ap.add_argument("--payer", choices=["none", "public", "private"], default="none",
                    help="insurance record to serve: none (no Coverage), public (Medicaid) or private (commercial)")
    args = ap.parse_args()

    if args.profile == "fixture":
        PATIENT, RESOURCES = load_data(args.age)
    else:
        PATIENT, RESOURCES = load_profile(args.age, args.profile)
    # Insurance (Coverage) for the model's payer input
    payor = {"public": ("Delaware Medicaid", "Medicaid"), "private": ("Blue Cross Blue Shield", "Health Insurance Plan")}
    RESOURCES["Coverage"] = [] if args.payer == "none" else [{
        "resourceType": "Coverage", "id": "coverage-1", "status": "active",
        "type": {"text": payor[args.payer][1]},
        "payor": [{"display": payor[args.payer][0]}],
        "beneficiary": {"reference": f"Patient/{PATIENT['id']}"},
        "period": {"start": PATIENT["birthDate"]},
    }]
    RESOURCES["ExplanationOfBenefit"] = []
    print(f"Mock FHIR server on http://localhost:{args.port}")
    print(f"Patient/{PATIENT['id']}  DOB {PATIENT['birthDate']}  "
          + ", ".join(f"{k}: {len(v)}" for k, v in RESOURCES.items()))
    # Threading: a browser's idle keep-alive connection would otherwise block every other request.
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()  # this computer only
