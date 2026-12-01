# GrowSmart v2: changes since `main`

This branch collects the local fixes made in Nov 2026 to the model pipeline, the user interface and local testing, and a
security hardening pass done Dec 1, 2026. Predictions on the test patients are unchanged by the security pass (see
[Testing](#testing)).

All predictions are **unvalidated** against real outcomes and should be labeled that way wherever they are shown.

---

## 1. Model and backend fixes

| Change | Files |
|---|---|
| Fixed the crash on startup (`inference.config` import) | `inference/bmi_chart.py` |
| Ages 2-5 no longer crash; ages outside 2-6 show "No model available" | `inference/util.py`, `inference/main.py` |
| BMI after age 2 now reaches the model (it was being dropped) | `inference/util.py` |
| Measurement buckets fixed: they were one bucket too high compared with `pd.qcut` in training (affects all 35 measurements); checked against the training notebook | `inference/util.py` (`calc_q`) |
| BMI percentile (LOINC 59576-9) is calculated and fed in (it was always missing) | `inference/util.py` |
| BMI-for-age z-score fed in as concept 2000000043 (confirmed by the model's developer) | `inference/util.py` |
| Under-2 growth input (`BMIp_Change`) rebuilt to match training: WHO weight-for-length percentile per window, % change at 6/9/12/18 months, binned with the developer's cut values | `inference/util.py` |
| Payer read from insurance records (FHIR Coverage, falling back to the insurer on claims); it used to be Medicaid for every child | `inference/util.py`, `web/js/functions.js` |
| Regression model turned on; zero-padded to 4 yearly rows for ages under 6 (layout confirmed from the saved weights) | `inference/util.py`, `inference/main.py` |
| Regression output treated as a BMI percentile and converted to BMI with the CDC tables (**assumption, to be confirmed**) | `inference/main.py`, `inference/bmi_chart.py` |
| Predictions above the 97th percentile drawn on the 97th curve (the CDC formula breaks down above it) | `inference/main.py` |
| Chart curves use the patient's sex (they were always male) | `inference/main.py`, `inference/bmi_chart.py` |
| Age-6 risk table, and the age-5 table's "age 6" row, say "not available" instead of 0% (see Known limitations); regression still shown at age 6 | `inference/util.py`, `inference/main.py` |
| Chart image no longer leaks memory or fails when two requests overlap | `inference/bmi_chart.py` |
| Patient name, DOB and condition/medication names are escaped before they go into the page | `inference/main.py`, `inference/util.py` |

## 2. User interface

- Checklist items done: UI-001 to UI-010, UI-013, UI-016, UI-018 (per-category dropdowns), UI-019, UI-020 (Open / Add to AVS on every resource), UI-021 (English/Spanish toggle), UI-025 (spacing and hierarchy), UI-026 (narrow windows), UI-027 (keyboard and accessibility).
- Interactive BMI chart (Chart.js) with recorded and predicted points, a Weight tab, and a "Chart values as text" list for keyboard and screen-reader users; percentile curves labeled at their right-hand end.
- UI-014 "1 in X chance" sentence (wording and rounding still to be approved).
- Healthy-lifestyle resources list (`web/js/resources.js`). "Add to AVS" is a prototype only: nothing is written to Epic, and the page says so.
- **Fixed D-04 (patient switching):** each window keeps its own launch in its address (`index.html?state=...`), so a reload can't show another patient; a page without a launch asks for a relaunch.

## 3. Local testing tools

- `fhir_server/mock_fhir_server.py`: a local FHIR R4 server with synthetic patients (`--profile p50|p97|rising`, `--age`, `--payer`).
- `web/launch-local.html`: launches the app against the mock server without the SMART sandbox.
- `inference/local_regression_smoke_test.py` and `inference/local_synthetic_fhir_request.json` (synthetic test patient).

## 4. Security hardening (Dec 1, 2026)

**Inference API (`inference/`)**
- Flask debug mode removed (its debugger lets anyone who can reach the server run code). Settings come from environment variables (`config.py`); debug output is off by default.
- Browser calls accepted only from the web app's address (`GROWSMART_ALLOWED_ORIGINS`, default `http://localhost:8000`). `/` accepts POST only; requests over 50 MB are refused; `/health` added for the container.
- Per-request diagnostics (patient name, DOB, BMI values, model outputs) print only with `GROWSMART_DEBUG=1`, for local testing with synthetic patients. Production logs carry no patient data.
- Data and model folders are found next to the code (they used to depend on the debug setting, so turning debug off broke the app).
- Code lookup tables converted from pickle to JSON (loading a pickle can run code); contents verified identical.
- Listens on 127.0.0.1 by default; HTTPS only if a certificate is given (`GROWSMART_TLS_CERT`, `GROWSMART_TLS_KEY`).

**Web app (`web/`)**
- Front-end libraries bundled in `web/vendor/` (fhirclient 2.6.3, jQuery 3.7.1, Chart.js 4.6.2, Bootstrap 5.2.3, W3.CSS, Montserrat font): the app makes no requests to public CDNs. Sources, versions and checksums in `web/vendor/README.md`.
- SMART scopes narrowed from `patient/*.read` to the resources the app reads: Patient, Observation, Condition, MedicationRequest, Medication, Coverage, ExplanationOfBenefit (read only).
- Production mode fixed: the data requests always use the launched patient (the non-debug path used an undefined `pat_id`). The inference address is localhost when the page runs locally and the hosted HTTPS address otherwise.
- Web server (`web/main.py`) serves only page and asset file types (never `.py`, `Dockerfile`, `key/` or hidden files), lists no folders, logs addresses without query strings (the popup link carries the child's first name), sends `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`, and takes certificates from environment variables instead of `web/key/`.
- Removed `web/main_debug.py` (served any folder on port 80).

**Dependencies and containers**
- Upgraded packages with known vulnerabilities: torch 2.2.0 -> 2.14.1, pillow 12.3.0 -> 13.0.0, filelock 4.1.0 -> 4.2.1, setuptools 78.1.0 -> 84.2.1, and pip 25.0.1 -> 26.3 in the images.
- Inference image: Python 3.12 with CPU-only PyTorch (was a CUDA 2.2.0 image), gunicorn instead of Flask's development server, non-root user, health check.
- Web image: Python 3.12 (was 3.8, end-of-life), non-root user, health check. `launch-local.html` is left out of the image.
- `.dockerignore` files keep keys, caches and test files out of the images; `.gitignore` keeps keys, caches, spreadsheets and documents out of the repo; `.github/dependabot.yml` added.
- Local mock servers: debug off, listen on 127.0.0.1 only.

## 5. Running it

See `README.md` for Docker and the environment variables. Locally (three terminals):

```
cd fhir_server && python mock_fhir_server.py --profile p97 --age 5.2
cd inference   && python main.py        # set GROWSMART_DEBUG=1 first to see diagnostics
cd web         && python main.py
```

Then open `http://localhost:8000/launch-local.html`, or launch from https://launch.smarthealthit.org (R4) with
`http://localhost:8000/launch.html`.

`requirements.txt` needs Python 3.11 or newer (the security-fixed pillow and filelock); the containers use Python 3.12.

## Testing

- 19 synthetic patients (CDC 50th/97th/rising growth at ages 2.2-6.0, the fixture child, and payer variants) give identical risk values, risk tables, predicted points and payer results before and after the security changes, both on the old packages and in the new container (Python 3.12, torch 2.14.1). Chart images are pixel-identical.
- Browser test against the mock server: page, chart, risk table and predicted points as before; no console errors; no requests to outside sites.
- SMART sandbox (R4) launches into both the local servers and the containers: all FHIR requests succeed with the narrowed scopes, the chart and predictions display. The sandbox does not enforce scopes, so this still needs a check in Epic.
- Bandit (Python security scan): 23 issues before (4 high), 0 after. pip-audit of every package in both images and an OSV check of the bundled JavaScript libraries: no known vulnerabilities.

## Known limitations and open items

- **The age-6 risk model file (`inference/new_saved_models_d/obsNew_4.tar`) is untrained:** it gives 0% for every child, so the app shows "not available" for ages about 5.5-6.5. A checkpoint from a completed training run is needed. The age-6 regression model (`inference/new_saved_models_reg_d/obsNew_4.tar`) works and is used.
- The first year of the age-5 risk model (the "age 6" row) is always 0% and is shown as "not available". There is no model above age 6.5.
- Family history, medications and conditions after age 2 are coded as present for every child until the training coding is confirmed; the neighborhood index (COI) is fixed; inputs are bucketed into fifths.
- Before deployment: set `GROWSMART_ALLOWED_ORIGINS` to the production web address, restrict network access to the inference API to the web server, confirm the hosted inference address in `web/js/functions.js`, replace the placeholder `clientId` in `web/launch.html`, turn on Dependabot alerts and code scanning for the repository, and produce an SBOM for the release.
