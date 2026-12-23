"""Local-only GrowSmart smoke test using the app's built-in synthetic FHIR data.

Run this with the GrowSmart Flask backend listening on http://127.0.0.1:4000.
This is a software smoke test, NOT a clinical validation.
"""

import json
import re
from calendar import monthrange
from datetime import date
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

BASE = "http://127.0.0.1:4000"
DATE_KEYS = {
    "birthDate", "effectiveDateTime", "effectiveInstant", "onsetDateTime",
    "abatementDateTime", "recordedDate", "authoredOn", "issued",
}


def get_resources(endpoint):
    with urlopen(f"{BASE}/{endpoint}", timeout=25) as reply:  # nosec B310: fixed local http URL (BASE)
        bundle = json.load(reply)
    return [entry["resource"] for entry in bundle.get("entry", []) if "resource" in entry]


def move_date(value, years):
    if not isinstance(value, str) or not re.match(r"^\d{4}-\d{2}-\d{2}", value):
        return value
    original = date.fromisoformat(value[:10])
    new_year = original.year + years
    last_day = monthrange(new_year, original.month)[1]
    shifted = original.replace(year=new_year, day=min(original.day, last_day))
    return shifted.isoformat() + value[10:]


def shift_dates(obj, years):
    if isinstance(obj, list):
        return [shift_dates(item, years) for item in obj]
    if isinstance(obj, dict):
        return {
            key: move_date(value, years) if key in DATE_KEYS else shift_dates(value, years)
            for key, value in obj.items()
        }
    return obj


def main():
    source = {
        "patient": get_resources("Patient"),
        "observations": get_resources("Observation"),
        "conditions": get_resources("Condition"),
        "medications": get_resources("MedicationRequest"),
    }

    if len(source["patient"]) != 1:
        raise ValueError("Expected one built-in synthetic Patient resource")

    original_birth = date.fromisoformat(source["patient"][0]["birthDate"])
    years_to_shift = (date.today().year - 5) - original_birth.year

    patient = shift_dates(source["patient"][0], years_to_shift)
    payload = {
        "patient": patient,
        "observations": [{"resource": r} for r in shift_dates(source["observations"], years_to_shift)],
        "conditions": [{"resource": r} for r in shift_dates(source["conditions"], years_to_shift)],
        "medications": [{"resource": r} for r in shift_dates(source["medications"], years_to_shift)],
    }

    output_path = Path(__file__).with_name("local_synthetic_fhir_request.json")
    output_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    print("Synthetic test patient DOB:", patient["birthDate"])
    print("FHIR observations:", len(payload["observations"]))
    print("FHIR conditions:", len(payload["conditions"]))
    print("FHIR medication requests:", len(payload["medications"]))
    print("Saved fixture:", output_path)
    print("Submitting fixture to local Flask backend ...")

    request = Request(
        BASE + "/",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urlopen(request, timeout=120) as reply:  # nosec B310: fixed local http URL (BASE)
            response = json.load(reply)
            status = reply.status
    except HTTPError as exc:
        print("Flask returned HTTP", exc.code)
        print("Check the Flask terminal for the full Python traceback.")
        return
    except URLError as exc:
        print("Could not reach the local Flask server:", exc)
        return

    print("Flask HTTP status:", status)
    print("Prediction table returned:", bool(response.get("result")))
    print("PNG graph returned:", bool(response.get("img")))
    chart_data = response.get("chart_data") or {}
    print("Interactive chart data returned:", bool(chart_data))
    print("Predicted BMI points in response:", chart_data.get("predicted", "not yet included"))
    print("Check the Flask terminal for 'REGRESSION BMI PREDICTIONS'.")


if __name__ == "__main__":
    main()
