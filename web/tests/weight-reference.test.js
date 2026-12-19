"use strict";
// Run with: node --test web/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadFunctions() {
    const sandbox = {
        console: console,
        window: { devicePixelRatio: 1, addEventListener() {}, location: { hostname: "test" } },
        document: { getElementById() { return null; }, createElement() { return {}; }, addEventListener() {} }
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "functions.js"), "utf8"), sandbox);
    return sandbox;
}

const NAMES = ["P3", "P5", "P10", "P25", "P50", "P75", "P90", "P95", "P97"];
function fakeCurves() {
    const percentiles = {};
    NAMES.forEach(function (n, i) {
        percentiles[n] = [{ x: 2, y: 10 + i }, { x: 10, y: 25 + i * 3 }];
    });
    return { percentiles: percentiles };
}

test("weight datasets: nine CDC curves, then the recorded weights as points", function () {
    const f = loadFunctions();
    const recorded = [{ x: 3, y: 14 }, { x: 5, y: 18 }];
    const ds = f.buildWeightReferenceDatasets(fakeCurves(), recorded);
    assert.strictEqual(ds.length, 10);
    const last = ds[9];
    assert.strictEqual(last.label, "Recorded weight");
    assert.strictEqual(last.isPatientPoints, true);
    assert.strictEqual(last.showLine, false);
    assert.deepStrictEqual(last.data, recorded);
});

test("weight datasets: labels and colors as in the photo", function () {
    const f = loadFunctions();
    const ds = f.buildWeightReferenceDatasets(fakeCurves(), []);
    const byLabel = {};
    ds.slice(0, 9).forEach(function (d) { byLabel[d.curveLabel] = d; });
    assert.deepStrictEqual(Object.keys(byLabel), ["3", "5", "10", "25", "50", "75", "90", "95", "97"]);
    assert.strictEqual(byLabel["50"].borderColor, "#000000");
    assert.strictEqual(byLabel["50"].borderWidth, 1.5);
    assert.strictEqual(byLabel["3"].borderColor, byLabel["97"].borderColor);
});

test("weight datasets: a missing percentile does not break the chart", function () {
    const f = loadFunctions();
    const curves = fakeCurves();
    delete curves.percentiles.P75;
    const ds = f.buildWeightReferenceDatasets(curves, []);
    assert.strictEqual(ds.length, 10);
    // (length check: arrays built inside the vm sandbox have a different Array prototype)
    assert.strictEqual(ds.find(function (d) { return d.curveLabel === "75"; }).data.length, 0);
});
