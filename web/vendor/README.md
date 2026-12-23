# Third-party front-end files

Served from here instead of public CDNs, so the app makes no third-party calls at runtime (InfoSec intake Q26).
Downloaded Dec 1, 2026 from the URLs the pages used before, so the app behaves the same. Update by downloading
the new version, checking its release notes, and changing the `<script>`/`<link>` tags in the pages.

| File | Library, version | Source | License |
|---|---|---|---|
| `fhir-client-2.6.3.js` | SMART on FHIR JS client 2.6.3 | cdn.jsdelivr.net/npm/fhirclient@2.6.3/build/fhir-client.js | Apache-2.0 |
| `jquery-3.7.1.min.js` | jQuery 3.7.1 | ajax.googleapis.com/ajax/libs/jquery/3.7.1/jquery.min.js | MIT |
| `chart-4.6.2.umd.min.js` | Chart.js 4.6.2 | cdn.jsdelivr.net/npm/chart.js@4.6.2/dist/chart.umd.min.js | MIT |
| `bootstrap-5.2.3.min.css` | Bootstrap 5.2.3 (CSS only) | cdn.jsdelivr.net/npm/bootstrap@5.2.3/dist/css/bootstrap.min.css | MIT |
| `w3-4.css` | W3.CSS 4.15 | www.w3schools.com/w3css/4/w3.css | Free to use (W3Schools) |
| `montserrat.css`, `fonts/*.woff2` | Montserrat 400 (Google Fonts v31) | fonts.googleapis.com/css?family=Montserrat | SIL Open Font License 1.1 |

fhirclient and Chart.js were loaded without a version before (always the newest); the versions above are what
the CDN served on Dec 1, 2026, byte-identical to the files the pages had been loading.

SHA-256:
```
f48396585c3f4b9d00181f5c6b727fbf150c6c267cea28fe0637e8cd8f71a7c1  fhir-client-2.6.3.js
fc9a93dd241f6b045cbff0481cf4e1901becd0e12fb45166a8f17f95823f0b1a  jquery-3.7.1.min.js
3f288f4f26882c26b58931fb586a9b4f30370b5de38d69dc005b0bd05b08e113  chart-4.6.2.umd.min.js
c0bcf7898fdc3b87babca678cd19a8e3ef570e931c80a3afbffcc453738c951a  bootstrap-5.2.3.min.css
4a7611bc677873a0f87fe21727bc3a2a43f57a5ded3b10ce33a0f371a2e6030f  w3-4.css
```
