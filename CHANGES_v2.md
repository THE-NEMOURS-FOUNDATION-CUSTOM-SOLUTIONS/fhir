# GrowSmart change log (v2 and v3)

This file covers two stages of work:

- **v3** (branch `v3`, Dec 7-19, 2026): demo-feedback UI changes, new CDC growth charts, rewritten information text, new
  tests, and removal of the AVS buttons. Section [v3](#v3-changes-since-v2) below.
- **v2** (branch `v2`, Nov 2026 - Dec 1, 2026): local fixes to the model pipeline, the user interface and local testing,
  and a security hardening pass. Sections 1-5, Testing and Known limitations below. Predictions on the test patients
  are unchanged by the security pass (see [Testing](#testing)).

All predictions are **unvalidated** against real outcomes and should be labeled that way wherever they are shown.

---

## v3: changes since v2

### AVS system removed (Dec 19, 2026)

Decision: remove the after-visit-summary (AVS) system for now.

- Removed the "Add to AVS" button on every resource, the "No resources marked for the after-visit summary" line, and the
  "Prototype: ... does not add it to the patient's AVS in Epic" note (`web/js/resources.js`, `web/index.html`), along with
  their code and styling.
- **Kept:** all resources, including the two YouTube video playlists. Each resource keeps its **Open** button; a resource
  with no link still shows "Link needed".
- Not removed: the English/Spanish toggle for the resource links (it is a separate feature).
- Earlier mentions of "Add to AVS" in this file (UI-020 in section 2, and the resources line) describe v2 and no longer
  apply to v3.
- A copy of the web folder from before this change is kept outside the repo (`backups/pre-avs-removal-20261219`).

### Resource list: Spanish versions and publishers (Dec 19, 2026)

Checked the English videos and websites for Spanish versions (recorded in a spreadsheet kept outside the repo,
`Resources_English_Spanish_Publishers.xlsx`; spreadsheets are not committed):

- **Videos:** neither playlist has a Spanish version of the same video. Healthy Recipes (Nemours, 13 videos) and Fitness
  Videos (Cincinnati Children's HealthWorks, 7 videos) are English audio and captions only, so their Spanish link stays
  empty (`es: null`). Cincinnati Children's Spanish HealthWorks videos are a different series, so they were not used.
- **Websites:** the Spanish links already in `web/js/resources.js` were confirmed to be the matching Spanish pages
  (KidsHealth pairs through their own language tags; HealthyChildren.org "Nutrition" and "Nutrición" by comparing the
  pages). No change needed.
- Publisher recorded for each resource (Nemours, Nemours KidsHealth, American Academy of Pediatrics, Cincinnati Children's,
  USDA for WIC, United Way for 211). The strength-and-movement handout's publisher is inferred.
- WIC and 211 still have no links in either language.

### Demo-feedback UI changes (Dec 11-12, 2026)

Reviewer feedback from live demos: make the page read as a professional clinical tool that sits inside Epic.
Planning notes for these changes are kept outside the repo.

- **Name and date of birth no longer shown** on the page (the provider already sees the patient in Epic). The first name is
  still used inside the risk sentence (`web/index.html`, `web/js/functions.js`).
- **Risk sentence** reworded to natural frequencies: "In children like {Name}, about N out of 10 are expected to develop an
  unhealthy weight by age X." N is rounded and never 0 or 10; under 10% it reads "about N out of 100", under 1% "fewer than
  1 out of 100" (`formatRiskPhrase`, `formatRiskSentence` in `web/js/functions.js`). Wording and rounding still need approval.
- **Predicted points drawn as hatched circles** (like `circleChange.png`) so they read as predictions, not measurements, with
  a matching legend swatch. Recorded and predicted points are the same size. A note under each chart says hatched circles are
  model predictions.
- **Information text rewritten in neutral clinical language** (`web/intro.html`, `web/popup1.html`, `popup2.html`,
  `popup3.html`): fixed typos, "BMI >= 95%" became "95th percentile", the conversation script became "Suggested language for
  the conversation with the family". **Removed the "93% accurate ... so you can be confident" claim** (it had no source, and the
  age-6 model is untrained); the text now says the model was developed and internally validated on historical records, that
  performance may differ in other populations, and that the tool supports, and does not replace, clinical judgment.

### Growth charts rebuilt from CDC data (Dec 12, 2026)

Goal from the reviewer: the BMI and weight curves must be accurately constructed and look like the example photos.

- **BMI chart** (ages 2-10, the patient's sex): CDC 2022 extended BMI-for-age table (`inference/data/bmi-age-2022.csv`, CDC's
  file unchanged). Lines at the 5th, 10th, 25th, 50th, 75th, 85th, 90th and 95th percentiles, then dashed lines at 110%, 120%, 130% and
  140% of the 95th (120% is CDC's own column; the others are CDC's 95th times the percentage), in the colors of
  `BMICurve2.png`. The 97th-percentile line is gone from this chart. The BMI axis starts at 12 to 36 and grows in whole
  steps if a patient value would fall outside it.
- **Weight tab:** CDC 2000 weight-for-age curves (3rd to 97th, `inference/data/wtage.csv`) with the patient's recorded weights;
  the API sends them as a new `weight_chart_data` key (`get_weight_percentile_curves` in `inference/bmi_chart.py`). A switch,
  `SHOW_WEIGHT_PERCENTILES`, turns the tab back to the old chart. Predicted weight is not shown (the model predicts BMI).
- **Chart look:** curves joined by straight segments through CDC's values (no smoothing), a label at the end of each line in
  the line's color, 1-year gridlines labeled every 2 years, y-axis on both sides (weight right axis in lb), a heading naming the
  sex shown ("BMI-for-age Percentiles (Girls, 2 to 10 years)"), a CDC source line, and a taller chart (520 px, 420 px on narrow
  windows, from 400 and 430).
- Predicted points above the 97th percentile are still drawn at the 97th-percentile BMI and say "at or above the 97th
  percentile". Model inputs and outputs are unchanged.

### Tests added

- `web/tests/growth-chart.test.js`, `risk-sentence.test.js`, `weight-reference.test.js`: 18 tests. Run
  `node --test web/tests/*.test.js` (on Node 22 the folder form `node --test web/tests/` fails).
- `inference/test_bmi_range.py`, `inference/test_weight_curves.py`: 8 tests. Every curve point equals CDC's published value for
  both sexes. Run `python -m unittest test_bmi_range test_weight_curves` from `inference/`.
- All 26 pass as of Dec 19, 2026.
- `web/.dockerignore` now leaves the `tests` folder out of the web image.

### Local test servers

The page was checked locally on Dec 19 with the mock FHIR server (port 3000), the inference server (4000) and the web server
(8000): the resource list shows 12 resources and no AVS elements. The servers were stopped afterward.

---

# v2: changes since `main`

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
