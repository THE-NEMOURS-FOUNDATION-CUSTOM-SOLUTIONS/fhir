// debug: log patient records to the browser console. For local testing only; keep false when deploying.
// (It used to switch the data requests too; they now always use the launched patient, see get_meds.)
const debug = false;

// D-04 (patient switching): read the launch from this page's own URL (?state=...). With the library's
// default, every window uses whichever launch happened last in shared storage, so a window could load
// another patient after a reload. Must match launch.html / launch-local.html.
if (typeof FHIR !== "undefined") {
    FHIR.oauth2.settings.fullSessionStorageSupport = false;
}
// Inference API: the local server when the page is opened from this computer, otherwise the hosted one over HTTPS
// (InfoSec intake Q6). The hosted address is from the original code; confirm it with Nemours IS before deploying.
const LOCAL_PAGE = ["localhost", "127.0.0.1"].includes(window.location.hostname);
const inference_server = LOCAL_PAGE
    ? "http://localhost:4000"
    : "https://wlmresfhr500.nemours.org/nemours-fhir-obesity/inference/";
function communicate_server(data) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", inference_server);

        xhr.setRequestHeader("Content-Type", "application/json");
        xhr.onload = function () {
            if (xhr.status === 200) {
                resolve(xhr.responseText); //SUCCESS
            } else {
                reject(new Error(xhr.statusText)); //ERROR
            }
        };
        xhr.onerror = function () {
            reject(new Error("Network error"));
        };
        xhr.send(JSON.stringify(data));
    });
}


function get_demographic() {
    return FHIR.oauth2.ready().then(function (client) {
        return client.patient.read().then(function (pt) {
            if (debug) {
                console.log(pt);
            }
            return pt;
        });

    }).catch(function (error) {
        console.error(error);
        throw error;
    });
}


function get_meds() {
    // Always the patient this window was launched for (client.patient.id). The old non-debug branch used a
    // pat_id that was never defined, so the page failed with debug off.
    return FHIR.oauth2.ready().then(function (client) {
        return client.patient.read().then(function (pt) {
            return client.request("/MedicationRequest?patient=" + client.patient.id, {
                resolveReferences: ["medicationReference"],
                graph: true,
            })
                .then(function (data) {
                    return data.entry;
                })
                .then(function (meds) {
                    if (!meds) {
                        return null;
                    }
                    if (!meds.length) {
                        return null;
                    }
                    let table = document.createElement('table')
                    for (var j = 0; j < meds.length; j++) {
                        let row = table.insertRow();

                        let date = row.insertCell();
                        date.textContent = meds[j]["resource"]["authoredOn"];

                        let code = row.insertCell();
                        code.textContent = meds[j]["resource"]["medicationCodeableConcept"]["coding"][0]["code"];

                        let name = row.insertCell();
                        name.textContent = meds[j]["resource"]["medicationCodeableConcept"]["coding"][0]["display"];

                    }
                    document.getElementById("meds").insertAdjacentElement("afterend", table);

                    return meds;
                });
        });
    });
}


function get_conds() {
    // Always the patient this window was launched for (client.patient.id). The old non-debug branch used a
    // pat_id that was never defined, so the page failed with debug off.
    return FHIR.oauth2.ready().then(function (client) {
        return client.patient.read().then(function (pt) {
            const patientId = pt.id;  // Assuming 'id' is the correct property

            return client.request("/Condition?patient=" + patientId, {
                resolveReferences: ["conditionReference"],
                graph: true,
            })
                .then(function (data) {
                    return data.entry;
                })
                .then(function (conds) {
                    if (!conds) {
                        return null;
                    }
                    if (!conds.length) {
                        return null;
                    }
                    let table = document.createElement('table');
                    for (var j = 0; j < conds.length; j++) {
                        let row = table.insertRow();

                        let date = row.insertCell();
                        date.textContent = conds[j]["resource"]["onsetDateTime"];

                        let code = row.insertCell();
                        code.textContent = conds[j]["resource"]["code"]["coding"][0]["code"];

                        let name = row.insertCell();
                        name.textContent = conds[j]["resource"]["code"]["coding"][0]["display"];

                    }
                    document.getElementById("conds").insertAdjacentElement("afterend", table);

                    return conds;
                });
        });
    });

}


function get_obsrvs() {
    // Always the patient this window was launched for (client.patient.id). The old non-debug branch used a
    // pat_id that was never defined, so the page failed with debug off.
    return FHIR.oauth2.ready().then(function (client) {
        return client.patient.read().then(function (pt) {
            const patientId = pt.id;

            return client.request(`/Observation?patient=${patientId}`, {
                resolveReferences: ["medicationReference"],
                graph: true,
            })
                .then(function (data) {
                    return data.entry;
                })
                .then(function (obrvs) {
                    if (!obrvs) {
                        return null;
                    }
                    if (!obrvs.length) {
                        return null;
                    }
                    let table = document.createElement('table');
                    for (var j = 0; j < obrvs.length; j++) {
                        if (!obrvs[j]["resource"]["code"]["coding"][0]["display"].includes("Body")) {
                            continue;
                        }
                        let row = table.insertRow();

                        let date = row.insertCell();
                        date.textContent = obrvs[j]["resource"]["effectiveDateTime"];

                        let row_no = row.insertCell();
                        row_no.textContent = j;

                        let code = row.insertCell();
                        code.textContent = obrvs[j]["resource"]["code"]["coding"][0]["code"];

                        let name = row.insertCell();
                        name.textContent = obrvs[j]["resource"]["code"]["coding"][0]["display"];

                        let value = row.insertCell();
                        value.textContent = obrvs[j]["resource"]["valueQuantity"]["value"].toFixed(2);

                    }
                    document.getElementById("obsrvs").insertAdjacentElement("afterend", table);

                    return obrvs;
                });
        });
    });

}


/* Payer for the model (Nov 2026): the patient's insurance from FHIR Coverage, or, if there is none,
   the insurer named on their claims (ExplanationOfBenefit). Returns a short list of
   {source, text, date}; an empty list if nothing is found or the server doesn't support it.
   The backend maps the most recent one to public / private / not recorded. */
function get_coverage() {
    return FHIR.oauth2.ready().then(function (client) {
        const id = client.patient.id;
        const entries = function (bundle) {
            return (bundle && bundle.entry) ? bundle.entry : [];
        };

        const fromCoverage = client.request("/Coverage?patient=" + id)
            .then(function (bundle) {
                return entries(bundle).map(function (e) {
                    const r = e.resource || {};
                    const names = (r.payor || []).map(function (p) { return p.display || ""; });
                    (r["class"] || []).forEach(function (c) { names.push(c.name || ""); });
                    if (r.type) {
                        names.push(r.type.text || ((r.type.coding || [])[0] || {}).display || "");
                    }
                    return {
                        source: "Coverage",
                        text: names.filter(Boolean).join(" | "),
                        date: (r.period && r.period.start) || ""
                    };
                });
            })
            .catch(function () { return []; });

        return fromCoverage.then(function (coverage) {
            if (coverage.some(function (c) { return c.text; })) {
                return coverage;
            }
            return client.request("/ExplanationOfBenefit?patient=" + id + "&_elements=insurance,billablePeriod&_count=100")
                .then(function (bundle) {
                    return entries(bundle).map(function (e) {
                        const r = e.resource || {};
                        const names = (r.insurance || []).map(function (i) {
                            return (i.coverage && i.coverage.display) || "";
                        });
                        return {
                            source: "ExplanationOfBenefit",
                            text: names.filter(Boolean).join(" | "),
                            date: (r.billablePeriod && r.billablePeriod.start) || ""
                        };
                    });
                })
                .catch(function () { return []; });
        });
    }).catch(function () { return []; });
}


function get_server_response(data) {
    data = JSON.parse(data);

    document.getElementById("result").innerHTML = data['result'];
    document.getElementById("risk").innerHTML = data['risk'];
    // UI-025: say so when there is nothing to list, instead of leaving an empty heading
    if (!document.querySelector("#risk li")) {
        document.getElementById("risk").innerHTML =
            '<span class="empty-note">No risk factors found in the available record.</span>';
    }
    document.getElementById("pop3").innerHTML = data['pop3'];
    document.getElementById('plot').src = 'data:image/png;base64,' + data['img'];
    /* new chart */
    setWeightReferenceCurves(data['weight_chart_data']);
    renderInteractiveBMIChart(data['chart_data']);
    renderChartSummary(data['chart_data']);
    renderRiskSentence(data);

}


/* Risk wording (demo feedback, Dec 2026): natural-frequency form used in shared decision-making,
   "In children like {Name}, about N out of 10 are expected to develop an unhealthy weight by age X."
   - Below 1%: "fewer than 1 out of 100".  1% to under 10%: "about N out of 100".
   - 10% and above: "about N out of 10", N rounded and kept between 1 and 9 (never "0" or "10 out of 10").
   - The predicted horizon is 3 years ahead, the same as the predicted points on the chart. */
function formatRiskPhrase(percent) {
    if (percent < 1) return "fewer than 1 out of 100";
    if (percent < 10) return "about " + Math.round(percent) + " out of 100";
    const n = Math.min(9, Math.max(1, Math.round(percent / 10)));
    return "about " + n + " out of 10";
}

function formatRiskSentence(firstName, percent, age) {
    const phrase = formatRiskPhrase(percent);
    const verb = phrase.indexOf("about 1 out of") === 0 ? "is" : "are";
    return "In children like " + firstName + ", " + phrase + " " + verb +
        " expected to develop an unhealthy weight by age " + age + ".";
}

function renderRiskSentence(data) {
    const el = document.getElementById("risk-sentence");
    if (!el) return;

    const predictions = Array.isArray(data.risk_predictions) ? data.risk_predictions : [];
    const targetAge = Number(data.model_age) + 3;
    const prediction = predictions.find(function (p) {
        return Number(p.age) === targetAge;
    });

    if (!prediction || !Number.isFinite(Number(prediction.percent)) || !data.first_name) {
        el.hidden = true;
        el.textContent = "";
        return;
    }

    // textContent, not innerHTML: the name comes from the patient record.
    el.textContent = formatRiskSentence(data.first_name, Number(prediction.percent), targetAge);
    el.hidden = false;
}


/* 1 -> "1st", 2 -> "2nd", 93 -> "93rd", 11 -> "11th" */
function ordinal(n) {
    const v = Math.round(n);
    const teen = v % 100 >= 11 && v % 100 <= 13;
    const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[v % 10] || "th");
    return v + suffix;
}


/* Accessibility: write the chart's points out as text (keyboard and screen-reader users can't
   hover the chart). Same points as the chart: recorded BMI from age 2 up, and the model's predictions. */
function renderChartSummary(chartData) {
    const box = document.getElementById("chart-summary-box");
    const body = document.getElementById("chart-summary");
    if (!box || !body) return;
    body.replaceChildren();

    const finite = function (p) { return Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)); };
    const recorded = ((chartData && chartData.observed) || []).filter(finite)
        .filter(function (p) { return Number(p.x) >= 2 && Number(p.x) <= 10; });
    const predicted = ((chartData && chartData.predicted) || []).filter(finite);

    const section = function (heading, items, emptyText) {
        const h = document.createElement("p");
        h.className = "chart-summary-heading";
        h.textContent = heading;
        body.appendChild(h);
        if (!items.length) {
            const p = document.createElement("p");
            p.textContent = emptyText;
            body.appendChild(p);
            return;
        }
        const ul = document.createElement("ul");
        items.forEach(function (text) {
            const li = document.createElement("li");
            li.textContent = text;
            ul.appendChild(li);
        });
        body.appendChild(ul);
    };

    section("Recorded BMI (age 2 and older)",
        recorded.map(function (p) {
            return "Age " + Number(p.x).toFixed(1) + " years: BMI " + Number(p.y).toFixed(1);
        }),
        "No recorded BMI from age 2 onward.");

    section("Predicted BMI (model, not validated)",
        predicted.map(function (p) {
            const pct = Number(p.percentile);
            const where = p.above_97th ? "at or above the 97th percentile"
                : (Number.isFinite(pct) ? ordinal(pct) + " percentile" : "");
            return "Age " + Number(p.x) + " years: BMI " + Number(p.y).toFixed(1) +
                (p.above_97th ? " or higher" : "") + (where ? " (" + where + ")" : "");
        }),
        "No predictions for this patient.");

    box.hidden = false;
}


/* ---- Shared growth-chart layout, matching the reference photos (BMICurve2.png, weightCurve.png) ---- */

/* Oldest age on both charts (also BMI_CHART_MAX_AGE in inference/bmi_chart.py; restart the API after changing). */
const CHART_MIN_AGE = 2;
const CHART_MAX_AGE = 10;

const OLIVE = "#7B701A", TEAL = "#1EA0C0", PURPLE = "#6E48F8", BLUE = "#006BDA",
      LIGHT_BLUE = "#198ED5", GREEN = "#379B29", RED = "#BF464C", BLACK = "#000000";

function curveDef(key, label, color) {
    const name = label + (/(^|[^1])1$/.test(label) ? "st" : /(^|[^1])2$/.test(label) ? "nd"
        : /(^|[^1])3$/.test(label) ? "rd" : "th") + " percentile";
    return { key: key, label: label, name: name, color: color };
}

/* CDC 2022 extended BMI-for-age chart, laid out as in BMICurve2.png: percentiles up to the 95th, then dashed
   lines at percentages of the 95th. "key" is the name the API sends (see inference/bmi_chart.py). */
function percentOf95th(percent, color) {
    return { key: "pct" + percent + "ofP95", label: percent + " % of 95th",
             name: percent + "% of 95th percentile", color: color, dashed: true };
}

const BMI_CURVES = [
    curveDef("P5", "5", TEAL), curveDef("P10", "10", PURPLE), curveDef("P25", "25", BLUE),
    curveDef("P50", "50", BLACK), curveDef("P75", "75", GREEN), curveDef("P85", "85", BLACK),
    curveDef("P90", "90", RED), curveDef("P95", "95", LIGHT_BLUE),
    percentOf95th(110, BLACK), percentOf95th(120, RED), percentOf95th(130, BLACK), percentOf95th(140, RED)
];

/* CDC 2000 weight-for-age chart. */
const WEIGHT_CURVES = [
    curveDef("P3", "3", OLIVE), curveDef("P5", "5", TEAL), curveDef("P10", "10", PURPLE),
    curveDef("P25", "25", BLUE), curveDef("P50", "50", BLACK), curveDef("P75", "75", GREEN),
    curveDef("P90", "90", RED), curveDef("P95", "95", LIGHT_BLUE), curveDef("P97", "97", OLIVE)
];

/* y axes: range and labelling as in the photos, fitted to ages 2-10. The right axis repeats BMI, or shows
   pounds (kg x 2.2, as the reference chart does). */
const BMI_AXIS = {
    min: 12, max: 36, step: 4, grid: 2, every: 4, title: "BMI (kg/m2)",
    rightTitle: "BMI (kg/m2)", right: function (v) { return v; }
};
const WEIGHT_AXIS = {
    min: 5, max: 55, step: 10, grid: 5, every: 10, title: "Weight (kg)",
    rightTitle: "Weight (lb)", right: function (v) { return Math.round(v * 2.2); }
};

const CHART_FONT = "Arial, Helvetica, sans-serif";

/* CDC's points joined by straight segments: no smoothing, so the line never leaves the published values. */
function buildReferenceDatasets(defs, curves) {
    return defs.map(function (def) {
        const points = ((curves || {})[def.key] || [])
            .map(function (p) { return { x: Number(p.x), y: Number(p.y) }; })
            .filter(function (p) { return Number.isFinite(p.x) && Number.isFinite(p.y); });
        return {
            label: def.name,
            curveLabel: def.label,   // drawn on the line by curveLabelPlugin
            data: points,
            borderColor: def.color,
            backgroundColor: def.color,
            borderWidth: 1.5,
            borderDash: def.dashed ? [8, 6] : [],
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBorderWidth: 2,
            pointHoverBorderColor: "#FFFFFF",
            pointHoverBackgroundColor: def.color,
            pointHitRadius: 10,
            fill: false,
            showLine: true,
            tension: 0
        };
    });
}

/* y values of the patient's points whose age is on the chart. */
function valuesOnChart(points) {
    return (points || [])
        .filter(function (p) { return p.x >= CHART_MIN_AGE && p.x <= CHART_MAX_AGE; })
        .map(function (p) { return p.y; });
}

/* The photo's y range, widened in whole steps when a patient value would otherwise be off the chart. */
function axisRange(values, min, max, step) {
    let lo = min, hi = max;
    values.filter(Number.isFinite).forEach(function (v) {
        while (v >= hi) hi += step;
        while (v <= lo && lo > 0) lo = Math.max(0, lo - step);
    });
    return { min: lo, max: hi };
}

function buildGrowthScales(range, axis) {
    const font = { family: CHART_FONT, size: 12, weight: "bold" };
    const grid = { color: "#E8E8E8" };
    const yScale = function (position, title, format) {
        return {
            type: "linear",
            position: position,
            min: range.min,
            max: range.max,
            grid: position === "left" ? grid : { drawOnChartArea: false },
            ticks: {
                stepSize: axis.grid,
                autoSkip: false,
                maxTicksLimit: 40,
                color: BLACK,
                font: font,
                // Grid lines every axis.grid; a number only every axis.every, counted from the photo's lowest value
                callback: function (v) { return (v - axis.min) % axis.every === 0 ? format(v) : ""; }
            },
            title: { display: true, text: title, color: BLACK, font: font }
        };
    };
    return {
        x: {
            type: "linear",
            min: CHART_MIN_AGE,
            max: CHART_MAX_AGE,
            grid: grid,
            ticks: {
                stepSize: 1,
                autoSkip: false,
                color: BLACK,
                font: font,
                callback: function (v) { return v % 2 === 0 ? v : ""; }
            },
            title: { display: true, text: "Age (years)", color: BLACK, font: font }
        },
        y: yScale("left", axis.title, function (v) { return v; }),
        y1: yScale("right", axis.rightTitle, axis.right)
    };
}

/* "BMI-for-age Percentiles (Girls, 2 to 10 years)". sex: 1 = male, 2 = female, as the curves were chosen. */
function chartHeading(metric, sex) {
    const who = sex === 2 ? "Girls, " : sex === 1 ? "Boys, " : "";
    return metric + "-for-age Percentiles (" + who + CHART_MIN_AGE + " to " + CHART_MAX_AGE + " years)";
}

/* Height of a line at pixel x (straight between its points). */
function lineYAt(points, x) {
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        if (x <= b.x) {
            if (x <= a.x || b.x === a.x) return a.y;
            return a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
        }
    }
    return points[points.length - 1].y;
}

/* Where to write each curve's name: on its own line at the right edge, sliding left until it overlaps no
   other name (lowest line first, as in the photos). obstacles are boxes to stay clear of (patient points).
   curves: [{text, width, points:[{x,y}], color}] in pixels; returns [{text, x, y, width, color}], x/y = centre. */
function placeCurveLabels(curves, area, height, obstacles) {
    const taken = (obstacles || []).slice();
    const placed = [];
    curves.filter(function (c) { return c.points.length; })
        .sort(function (a, b) { return lineYAt(b.points, area.right) - lineYAt(a.points, area.right); })
        .forEach(function (curve) {
            for (let right = area.right - 2; right - curve.width >= area.left; right -= 4) {
                const x = right - curve.width / 2;
                const y = lineYAt(curve.points, x);
                if (y < area.top || y > area.bottom) continue;
                const box = { x1: right - curve.width, x2: right, y1: y - height / 2, y2: y + height / 2 };
                const overlaps = taken.some(function (t) {
                    return box.x1 < t.x2 && t.x1 < box.x2 && box.y1 < t.y2 && t.y1 < box.y2;
                });
                if (overlaps) continue;
                taken.push(box);
                placed.push({ text: curve.text, x: x, y: y, width: curve.width, color: curve.color });
                return;
            }
        });
    return placed;
}

/* Names every percentile line on the line itself, so lines aren't told apart by colour alone. */
const curveLabelPlugin = {
    id: "curveLabels",
    afterDatasetsDraw: function (chart) {
        const ctx = chart.ctx;
        ctx.save();
        ctx.font = "bold 11px " + CHART_FONT;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const curves = [], dots = [];
        chart.data.datasets.forEach(function (dataset, i) {
            if (!chart.isDatasetVisible(i)) return;
            const points = chart.getDatasetMeta(i).data;
            if (dataset.curveLabel) {
                curves.push({
                    text: dataset.curveLabel,
                    width: ctx.measureText(dataset.curveLabel).width + 4,
                    points: points,
                    color: dataset.borderColor
                });
            } else if (dataset.isPatientPoints) {
                points.forEach(function (p) {
                    dots.push({ x1: p.x - 11, x2: p.x + 11, y1: p.y - 11, y2: p.y + 11 });
                });
            }
        });
        placeCurveLabels(curves, chart.chartArea, 12, dots).forEach(function (label) {
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(label.x - label.width / 2, label.y - 6, label.width, 12);
            ctx.fillStyle = label.color;
            ctx.fillText(label.text, label.x, label.y);
        });
        ctx.restore();
    }
};

/* Options shared by the BMI and weight charts. */
function buildGrowthChartOptions(heading, scales, tooltipLabel) {
    return {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        normalized: true,
        parsing: false,
        interaction: { mode: "nearest", intersect: false },
        plugins: {
            title: {
                display: true,
                text: heading,
                align: "start",
                color: BLACK,
                font: { family: CHART_FONT, size: 14, weight: "bold" },
                padding: { bottom: 8 }
            },
            // UI-010: legend for the patient's points only (the percentile lines are named on the lines).
            legend: {
                display: true,
                position: "bottom",
                labels: {
                    usePointStyle: true,
                    padding: 16,
                    filter: function (item, chartData) {
                        return Boolean(chartData.datasets[item.datasetIndex].isPatientPoints);
                    }
                }
            },
            tooltip: {
                enabled: true,
                backgroundColor: "rgba(33, 37, 41, 0.92)",
                titleColor: "#FFFFFF",
                bodyColor: "#FFFFFF",
                padding: 10,
                displayColors: false,
                callbacks: {
                    title: function (items) {
                        return items.length ? "Age: " + items[0].parsed.x.toFixed(2) + " years" : "";
                    },
                    label: tooltipLabel
                }
            }
        },
        scales: scales
    };
}

/* Recorded and predicted points share one size so predictions don't look bigger than measurements. */
const PATIENT_POINT_RADIUS = 7;
const PATIENT_POINT_HOVER_RADIUS = 10;

/* The patient's recorded values: solid dark dots. */
function recordedPointsDataset(label, points) {
    return {
        label: label,
        data: points,
        showLine: false,
        isPatientPoints: true,
        pointStyle: "circle",
        pointRadius: PATIENT_POINT_RADIUS,
        pointHoverRadius: PATIENT_POINT_HOVER_RADIUS,
        pointBackgroundColor: "#404052",
        pointBorderColor: "#404052",
        pointHitRadius: 14
    };
}


/* Predicted points are drawn as hatched circles (circleChange.png) so they read as
   predictions, not measurements. Returns a canvas that Chart.js uses as the point image;
   Chart.js draws the canvas at its own pixel size (it ignores pointRadius), so the canvas must
   be exactly `diameter` px to match the recorded dots; scaling it by devicePixelRatio would
   make the circle that many times larger. */
function makeHatchedPointStyle(diameter) {
    const canvas = document.createElement("canvas");
    canvas.width = diameter;
    canvas.height = diameter;
    const ctx = canvas.getContext("2d");

    const lineWidth = 2;
    const radius = diameter / 2 - lineWidth / 2;
    const centre = diameter / 2;

    ctx.beginPath();
    ctx.arc(centre, centre, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();

    // 45-degree stripes, clipped to the circle
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "#D32F2F";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = -diameter; i <= diameter; i += 4) {
        ctx.moveTo(i, diameter);
        ctx.lineTo(i + diameter, 0);
    }
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(centre, centre, radius, 0, Math.PI * 2);
    ctx.strokeStyle = "#D32F2F";
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    return canvas;
}


/* UI-007: Interactive BMI Growth Chart */

let bmiChartInstance = null;

function renderInteractiveBMIChart(chartData) {

    const wrapper = document.getElementById(
        "interactive-chart-wrapper"
    );

    const canvas = document.getElementById("bmiChart");
    const originalImage = document.getElementById("plot");

    // Preserve the original chart if data or Chart.js is missing.
    if (
        !wrapper ||
        !canvas ||
        !originalImage ||
        typeof Chart === "undefined" ||
        !chartData ||
        !chartData.percentiles
    ) {
        console.warn("Interactive chart unavailable. Using PNG.");
        return;
    }

    // Convert percentile curves into Chart.js datasets.
    const datasets = buildReferenceDatasets(BMI_CURVES, chartData.percentiles);

    // Add recorded patient BMI values.
    const observed = (chartData.observed || [])
        .map(function (point) {
            return {
                x: Number(point.x),
                y: Number(point.y)
            };
        })
        .filter(function (point) {
            return Number.isFinite(point.x) &&
                   Number.isFinite(point.y);
        });

    datasets.push(recordedPointsDataset("Recorded BMI", observed));

    /* UI-010: Predicted BMI points, if provided by backend */

    const riskColors = {
        low: "#2E7D32",       // Green
        moderate: "#B8860B",  // Yellow
        high: "#C62828"       // Red
    };

    const predicted = (
        Array.isArray(chartData.predicted)
            ? chartData.predicted
            : []
    )
    .map(function(point) {
        return {
            x: Number(point.x),
            y: Number(point.y),
            riskLevel: String(point.risk_level || "")
                .toLowerCase(),
            percentile: Number(point.percentile),
            above97: Boolean(point.above_97th)
        };
    })
    .filter(function(point) {
        return Number.isFinite(point.x) &&
            Number.isFinite(point.y);
    });

    if (predicted.length > 0) {
        datasets.push({
            label: "Predicted BMI (model)",
            data: predicted.map(function(point) {
                return { x: point.x, y: point.y };
            }),

            // UI-010: predicted points differ from recorded ones by more than color:
            // they are larger and joined by a dashed line; recorded points have no line.
            showLine: true,
            borderColor: "#D32F2F",
            borderWidth: 1.5,
            borderDash: [6, 5],
            isPatientPoints: true,
            // Shown in the tooltip next to the BMI.
            predictedPercentiles: predicted.map(function (point) {
                return { percentile: point.percentile, above97: point.above97 };
            }),
            // Hatched circles (circleChange.png): they look like predictions, not measurements.
            pointStyle: makeHatchedPointStyle(PATIENT_POINT_RADIUS * 2),
            pointRadius: PATIENT_POINT_RADIUS,
            pointHoverRadius: PATIENT_POINT_HOVER_RADIUS,
            pointHitRadius: 14
        });
    }

    // Require real reference data before replacing the PNG.
    const hasReferenceData = datasets.some(function (dataset) {
        return dataset.showLine && !dataset.isPatientPoints && dataset.data.length > 0;
    });

    if (!hasReferenceData) {
        console.warn("No BMI reference curves available.");
        return;
    }

    try {

        if (bmiChartInstance) {
            bmiChartInstance.destroy();
            bmiChartInstance = null;
        }

        // Make the canvas visible before creating the chart.
        wrapper.hidden = false;

        const range = axisRange(valuesOnChart(observed.concat(predicted)),
            BMI_AXIS.min, BMI_AXIS.max, BMI_AXIS.step);

        bmiChartInstance = new Chart(canvas, {
            type: "line",
            data: { datasets: datasets },
            plugins: [curveLabelPlugin],
            options: buildGrowthChartOptions(
                chartHeading("BMI", chartData.sex),
                buildGrowthScales(range, BMI_AXIS),
                function (context) {
                    const info = (context.dataset.predictedPercentiles || [])[context.dataIndex];
                    if (info) {
                        // Predicted points above the 97th are drawn at the 97th percentile's BMI.
                        if (info.above97) {
                            return context.dataset.label +
                                ": at or above the 97th percentile (BMI " +
                                context.parsed.y.toFixed(1) + " or higher)";
                        }
                        return context.dataset.label + ": BMI " +
                            context.parsed.y.toFixed(1) +
                            (Number.isFinite(info.percentile)
                                ? " (" + ordinal(info.percentile) + " percentile)"
                                : "");
                    }
                    return context.dataset.label + ": BMI " + context.parsed.y.toFixed(2);
                })
        });

        // Only hide the original image after Chart.js succeeds.
        originalImage.hidden = true;

        console.log(
            "Interactive BMI chart loaded.",
            "Recorded BMI points:",
            observed.length
        );

    } catch (error) {

        console.error("Interactive chart error:", error);

        wrapper.hidden = true;
        originalImage.hidden = false;
    }
}



/* ---- Weight tab: CDC weight-for-age percentile curves (Option B) ----
   One switch. Set to false and the Weight tab goes back to showing only the recorded weights.
   The backend sends the curves as data['weight_chart_data']; if it is missing the old chart is used. */
const SHOW_WEIGHT_PERCENTILES = true;
let weightReferenceCurves = null;

function setWeightReferenceCurves(chartData) {
    weightReferenceCurves =
        chartData && chartData.percentiles ? chartData : null;
}

/* Nine CDC percentile curves, then the patient's recorded weights as dark points. */
function buildWeightReferenceDatasets(curves, measurements) {
    const datasets = buildReferenceDatasets(WEIGHT_CURVES, curves.percentiles);
    datasets.push(recordedPointsDataset("Recorded weight", measurements));
    return datasets;
}

function createWeightReferenceChart(canvas) {
    const note = document.getElementById("weight-source-note");
    if (note) note.hidden = false;

    const range = axisRange(valuesOnChart(weightMeasurements),
        WEIGHT_AXIS.min, WEIGHT_AXIS.max, WEIGHT_AXIS.step);

    return new Chart(canvas, {
        type: "line",
        data: { datasets: buildWeightReferenceDatasets(weightReferenceCurves, weightMeasurements) },
        plugins: [curveLabelPlugin],
        options: buildGrowthChartOptions(
            chartHeading("Weight", weightReferenceCurves.sex),
            buildGrowthScales(range, WEIGHT_AXIS),
            function (context) {
                return context.dataset.label + ": " + context.parsed.y.toFixed(1) + " kg";
            })
    });
}


/* UI-008: BMI and Weight tabs */

let weightChartInstance = null;
let weightMeasurements = [];
let weightMeasurementsReady = false;

/* Extract recorded body-weight values from FHIR observations */
function prepareWeightMeasurements(patient, observationEntries) {

    weightMeasurements = [];
    weightMeasurementsReady = true;

    if (weightChartInstance) {
        weightChartInstance.destroy();
        weightChartInstance = null;
    }

    const dob = Date.parse(
        (patient?.birthDate || "") + "T00:00:00Z"
    );

    const entries = Array.isArray(observationEntries)
        ? observationEntries
        : (observationEntries?.entry || []);

    if (Number.isFinite(dob)) {

        entries.forEach(function (entry) {

            const observation = entry.resource || entry;
            const codes = (observation.code?.coding || [])
                .map(item => item.code);

            // LOINC codes for body weight
            if (!codes.some(code =>
                ["29463-7", "3141-9"].includes(code)
            )) {
                return;
            }

            const quantity = observation.valueQuantity;
            if (!quantity) return;

            const value = Number(quantity.value);
            const unit = String(
                quantity.code || quantity.unit || ""
            ).trim().toLowerCase();

            const measuredAt = Date.parse(
                observation.effectiveDateTime ||
                observation.effectiveInstant ||
                observation.effectivePeriod?.start ||
                ""
            );

            if (!Number.isFinite(value) ||
                !Number.isFinite(measuredAt)) {
                return;
            }

            let kilograms;

            if (["kg", "kilogram", "kilograms"].includes(unit)) {
                kilograms = value;
            } else if (["g", "gram", "grams"].includes(unit)) {
                kilograms = value / 1000;
            } else if (["[lb_av]", "lb", "lbs", "pound", "pounds"].includes(unit)) {
                kilograms = value * 0.45359237;
            } else {
                // Don't guess when units are unknown.
                return;
            }

            const ageYears =
                (measuredAt - dob) / (365.2425 * 86400000);

            if (ageYears >= 0 &&
                ageYears <= 10 &&
                kilograms > 0) {

                weightMeasurements.push({
                    x: ageYears,
                    y: kilograms
                });
            }
        });
    }

    weightMeasurements.sort((a, b) => a.x - b.x);

    console.log(
        "Recorded weight measurements:",
        weightMeasurements.length
    );

    // Update the chart if Weight is already selected.
    if (document.getElementById("weight-tab")
        ?.getAttribute("aria-selected") === "true") {

        showWeightChart();
    }
}

/* Draw the Weight chart only when its tab is visible */
function showWeightChart() {

    const wrapper =
        document.getElementById("weight-chart-wrapper");

    const message =
        document.getElementById("weight-chart-message");

    const canvas =
        document.getElementById("weightChart");

    if (!wrapper || !message || !canvas) return;

    if (!weightMeasurementsReady) {
        wrapper.hidden = true;
        message.hidden = false;
        message.textContent = "Loading weight measurements...";
        return;
    }

    if (weightMeasurements.length === 0) {
        wrapper.hidden = true;
        message.hidden = false;
        message.textContent =
            "No usable recorded weight measurements are available.";
        return;
    }

    if (typeof Chart === "undefined") {
        message.hidden = false;
        message.textContent = "Chart library is unavailable.";
        return;
    }

    wrapper.hidden = false;
    message.hidden = true;

    if (weightChartInstance) {
        weightChartInstance.resize();
        return;
    }

    // Option B: with CDC curves available, draw those; otherwise fall through to the original chart below.
    const sourceNote = document.getElementById("weight-source-note");
    if (sourceNote) sourceNote.hidden = true;
    if (SHOW_WEIGHT_PERCENTILES && weightReferenceCurves) {
        weightChartInstance = createWeightReferenceChart(canvas);
        return;
    }

    weightChartInstance = new Chart(canvas, {
        type: "line",

        data: {
            datasets: [{
                label: "Recorded weight",
                data: weightMeasurements,
                borderColor: "#0D3F6B",
                backgroundColor: "#0D3F6B",
                borderWidth: 2.5,
                pointRadius: 5,
                pointHoverRadius: 8,
                pointBorderColor: "#FFFFFF",
                pointBorderWidth: 2,
                showLine: true,
                fill: false,
                tension: 0.1
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            parsing: false,

            plugins: {
                legend: {
                    display: true
                },

                tooltip: {
                    enabled: true,
                    backgroundColor: "#212529",
                    titleColor: "#FFFFFF",
                    bodyColor: "#FFFFFF",
                    padding: 10,

                    callbacks: {
                        title: function(items) {
                            if (!items.length) return "";

                            return "Age: " +
                                items[0].parsed.x.toFixed(2) +
                                " years";
                        },

                        label: function(context) {
                            return "Recorded weight: " +
                                context.parsed.y.toFixed(2) +
                                " kg";
                        }
                    }
                }
            },

            scales: {
                x: {
                    type: "linear",
                    min: 0,
                    suggestedMax: Math.max(
                        1,
                        Math.ceil(weightMeasurements[weightMeasurements.length - 1].x)
                    ),

                    title: {
                        display: true,
                        text: "Age (years)"
                    }
                },

                y: {
                    beginAtZero: true,

                    title: {
                        display: true,
                        text: "Weight (kg)"
                    }
                }
            }
        }
    });
}

/* Change between the chart tabs */
function selectGrowthTab(tabName) {

    const bmiPanel = document.getElementById("bmi-chart-panel");
    const weightPanel = document.getElementById("weight-chart-panel");
    const bmiTab = document.getElementById("bmi-tab");
    const weightTab = document.getElementById("weight-tab");

    if (!bmiPanel || !weightPanel || !bmiTab || !weightTab) {
        return;
    }

    const isWeight = tabName === "weight";

    bmiPanel.hidden = isWeight;
    weightPanel.hidden = !isWeight;

    bmiTab.setAttribute("aria-selected", String(!isWeight));
    weightTab.setAttribute("aria-selected", String(isWeight));

    if (isWeight) {
        showWeightChart();
    } else if (bmiChartInstance) {
        bmiChartInstance.resize();
    }
}

/* Attach tab events after HTML is loaded */
document.addEventListener("DOMContentLoaded", function () {

    const bmiTab = document.getElementById("bmi-tab");
    const weightTab = document.getElementById("weight-tab");

    if (!bmiTab || !weightTab) return;

    bmiTab.addEventListener("click", function () {
        selectGrowthTab("bmi");
    });

    weightTab.addEventListener("click", function () {
        selectGrowthTab("weight");
    });

    [bmiTab, weightTab].forEach(function(tab) {
        tab.addEventListener("keydown", function(event) {
            if (event.key !== "ArrowLeft" &&
                event.key !== "ArrowRight") return;

            event.preventDefault();

            const other = tab === bmiTab ? weightTab : bmiTab;
            other.click();
            other.focus();
        });
    });
});



