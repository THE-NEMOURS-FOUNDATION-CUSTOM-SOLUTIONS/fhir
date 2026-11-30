const debug = true;

// D-04 (patient switching): read the launch from this page's own URL (?state=...). With the library's
// default, every window uses whichever launch happened last in shared storage, so a window could load
// another patient after a reload. Must match launch.html / launch-local.html.
if (typeof FHIR !== "undefined") {
    FHIR.oauth2.settings.fullSessionStorageSupport = false;
}
const inference_server = "http://localhost:4000"; // "https://wlmresfhr500.nemours.org/nemours-fhir-obesity/inference/";
const fhir_server = "http://localhost:3000"; // "https://wlmresfhr500.nemours.org/nemours-fhir-obesity/fhir/";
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
            console.log(pt);
            return pt;
        });

    }).catch(function (error) {
        console.error(error);
        throw error;
    });
}


function get_meds() {
    if (debug) {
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
    } else {
        return FHIR.oauth2.ready().then(function (client) {

            return client.request("/MedicationRequest?patient=" + pat_id, {
                resolveReferences: ["medicationReference"], graph: true,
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
        }).catch(function (error) {
            document.getElementById("meds").innerText = error.stack;
            throw error;
        });
    }

}

function get_conds() {
    if (debug) {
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

    } else {
        return FHIR.oauth2.ready().then(function (client) {
            return client.request("/Condition?patient=" + pat_id, {
                resolveReferences: ["conditionReference"], graph: true,
            })
                .then(function (data) {
                    console.log(data);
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
        }).catch(function (error) {
            document.getElementById("conds").innerText = error.stack;
            throw error;
        });
    }


}


function get_obsrvs() {
    if (debug) {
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

    } else {
        return FHIR.oauth2.ready().then(function (client) {

            return client.request("/Observation?patient=" + pat_id, {
                resolveReferences: ["medicationReference"], graph: true,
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
        }).catch(function (error) {
            document.getElementById("obsrvs").innerText = error.stack;
            throw error;
        });
    }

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
    document.getElementById("name").innerHTML = data['name'];
    document.getElementById("dob").innerHTML = data['dob'];
    document.getElementById("pop3").innerHTML = data['pop3'];
    document.getElementById('plot').src = 'data:image/png;base64,' + data['img'];
    /* new chart */
    renderInteractiveBMIChart(data['chart_data']);
    renderChartSummary(data['chart_data']);
    renderRiskSentence(data);

}


/* UI-014: "1 in X chance ... by age Y" sentence.
   DRAFT wording and rounding (to be approved):
   - Uses the prediction 3 years ahead, the same horizon as the predicted points on the chart.
   - 50% or lower: "1 in X", X = 100 / percent, rounded.  Above 50%: "N in 10".
   - Below 0.5%: "less than a 1 in 100 chance".
   Wording follows Figure 4 of the paper ("unhealthy weight"). */
function formatChance(percent) {
    if (percent < 0.5) return "less than a 1 in 100 chance";
    if (percent <= 50) return "a 1 in " + Math.max(2, Math.round(100 / percent)) + " chance";
    const n = Math.min(9, Math.round(percent / 10));
    return (n === 8 ? "an " : "a ") + n + " in 10 chance";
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
    el.textContent = data.first_name + " has " + formatChance(Number(prediction.percent)) +
        " of developing an unhealthy weight by the age of " + targetAge + ".";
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


/* Accessibility: name each percentile curve at its right-hand end ("5th" ... "97th"), so the
   curves aren't told apart by colour alone. Draws only curves that end inside the chart. */
const percentileLabelPlugin = {
    id: "percentileLabels",
    afterDatasetsDraw: function (chart) {
        const ctx = chart.ctx;
        const area = chart.chartArea;
        ctx.save();
        ctx.font = "600 11px Montserrat, sans-serif";
        ctx.fillStyle = "#34495E";
        ctx.textBaseline = "middle";
        const labels = [];
        chart.data.datasets.forEach(function (dataset, i) {
            if (!dataset.curveLabel || !chart.isDatasetVisible(i)) return;
            const points = chart.getDatasetMeta(i).data;
            const last = points[points.length - 1];
            if (!last || last.y < area.top || last.y > area.bottom) return;
            labels.push({ text: dataset.curveLabel, y: last.y });
        });
        // Keep neighbouring labels (e.g. 5th and 10th) at least 12px apart, working up from the bottom
        labels.sort(function (a, b) { return b.y - a.y; });
        for (let k = 1; k < labels.length; k++) {
            labels[k].y = Math.min(labels[k].y, labels[k - 1].y - 12);
        }
        labels.forEach(function (label) {
            ctx.fillText(label.text, area.right + 4, label.y);
        });
        ctx.restore();
    }
};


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

    const percentileNames = [
        "P5", "P10", "P25", "P50", "P75",
        "P85", "P90", "P95", "P97"
    ];

    const percentileColors = {
        P5:  "#2E86DE",
        P10: "#F39C12",
        P25: "#27AE60",
        P50: "#E74C3C",
        P75: "#8E44AD",
        P85: "#A0522D",
        P90: "#FF66CC",
        P95: "#7F8C8D",
        P97: "#B5A800"
    };

    // Convert percentile curves into Chart.js datasets.
    const datasets = percentileNames.map(function (name) {

        const points = (chartData.percentiles[name] || [])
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


        return {
            label: name.substring(1) + "th percentile",
            curveLabel: name.substring(1) + "th",  // drawn at the curve's end
            data: points,
            borderColor: percentileColors[name],
            backgroundColor: percentileColors[name],
            borderWidth: name === "P50" ? 3 : 2,

            // Normal points stay hidden
            pointRadius: 0,

            // Highlight the point when hovering
            pointHoverRadius: 5,
            pointHoverBorderWidth: 2,
            pointHoverBorderColor: "#FFFFFF",
            pointHoverBackgroundColor: percentileColors[name],

            pointHitRadius: 10,
            fill: false,
            showLine: true,
            tension: 0.15
        };

    });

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

    datasets.push({
        label: "Recorded BMI",
        data: observed,
        showLine: false,
        isPatientPoints: true,
        pointStyle: "circle",
        pointRadius: 7,
        pointHoverRadius: 10,
        pointBackgroundColor: "#0D3F6B",
        pointBorderColor: "#FFFFFF",
        pointBorderWidth: 2,
        pointHitRadius: 14
    });

    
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
            borderWidth: 2,
            borderDash: [6, 5],
            isPatientPoints: true,
            // Shown in the tooltip next to the BMI.
            predictedPercentiles: predicted.map(function (point) {
                return { percentile: point.percentile, above97: point.above97 };
            }),
            // Red circles, like the predicted points in the paper's Figure 4.
            // (To color by risk level again: predicted.map(p => riskColors[p.riskLevel] || "#64748B"))
            pointStyle: "circle",
            pointRadius: 10,
            pointHoverRadius: 13,

            pointBackgroundColor: "#D32F2F",

            pointBorderColor: "#FFFFFF",
            pointBorderWidth: 2,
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

        bmiChartInstance = new Chart(canvas, {
            type: "line",

            data: {
                datasets: datasets
            },

            plugins: [percentileLabelPlugin],

            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                normalized: true,

                parsing: false,

                // Room on the right for the percentile labels
                layout: {
                    padding: { right: 40 }
                },

                interaction: {
                    mode: "nearest",
                    intersect: false
                },

                plugins: {
                    // UI-010: legend for the patient's points only (not the percentile curves).
                    legend: {
                        display: true,
                        position: "bottom",
                        labels: {
                            usePointStyle: true,
                            padding: 16,
                            filter: function (item, chartData) {
                                return Boolean(
                                    chartData.datasets[item.datasetIndex].isPatientPoints
                                );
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
                                if (!items.length) return "";

                                return "Age: " +
                                    items[0].parsed.x.toFixed(2) +
                                    " years";
                            },

                            label: function (context) {
                                const info = (context.dataset.predictedPercentiles || [])[context.dataIndex];
                                if (info) {
                                    // Predicted points above the 97th are drawn on the 97th curve.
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
                                return context.dataset.label +
                                    ": BMI " +
                                    context.parsed.y.toFixed(2);
                            }
                        }
                    }
                },

                scales: {
                    x: {
                        type: "linear",
                        min: 2,
                        max: 10,

                        title: {
                            display: true,
                            text: "Age (years)"
                        }
                    },

                    y: {
                        min: 12,
                        max: 26,

                        title: {
                            display: true,
                            text: "BMI (kg/m²)"
                        }
                    }
                }
            }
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



