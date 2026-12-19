"use strict";
// Run with: node --test web/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const sandbox = {
    console: console,
    window: { devicePixelRatio: 1, addEventListener() {}, location: { hostname: "test" } },
    document: { getElementById() { return null; }, createElement() { return {}; }, addEventListener() {} }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "functions.js"), "utf8"), sandbox);
// Values made inside the sandbox have their own Array/Object prototypes; copy them out before comparing.
const run = (code) => JSON.parse(JSON.stringify(vm.runInContext(code, sandbox)));
const plain = (v) => JSON.parse(JSON.stringify(v));

test("BMI lines: BMICurve2's lines and colours", function () {
    const defs = run("BMI_CURVES");
    assert.deepStrictEqual(defs.map((d) => d.label + " " + d.color), [
        "5 #1EA0C0", "10 #6E48F8", "25 #006BDA", "50 #000000",
        "75 #379B29", "85 #000000", "90 #BF464C", "95 #198ED5",
        "110 % of 95th #000000", "120 % of 95th #BF464C", "130 % of 95th #000000",
        "140 % of 95th #BF464C"
    ]);
    assert.deepStrictEqual(defs.filter((d) => d.dashed).map((d) => d.key),
        [110, 120, 130, 140].map((p) => "pct" + p + "ofP95"));
    assert.strictEqual(defs[9].name, "120% of 95th percentile");
});

test("BMI axis is tall enough for the 140% line up to age 10", function () {
    const axis = run("BMI_AXIS");
    assert.deepStrictEqual([axis.min, axis.max], [12, 36]);
});

test("weight lines: the photo's nine lines and colours", function () {
    assert.deepStrictEqual(run("WEIGHT_CURVES").map((d) => d.label + " " + d.color), [
        "3 #7B701A", "5 #1EA0C0", "10 #6E48F8", "25 #006BDA", "50 #000000",
        "75 #379B29", "90 #BF464C", "95 #198ED5", "97 #7B701A"
    ]);
});

test("curves are drawn straight through CDC's points, and a missing one leaves the rest", function () {
    const ds = plain(sandbox.buildReferenceDatasets(
        [{ key: "A", label: "5", name: "5th percentile", color: "#000000" },
         { key: "B", label: "10", name: "10th percentile", color: "#000000", dashed: true }],
        { B: [{ x: 2, y: 14 }, { x: 3, y: "x" }] }));
    assert.strictEqual(ds.length, 2);
    assert.deepStrictEqual(ds.map((d) => d.tension), [0, 0]);
    assert.deepStrictEqual(ds[0].data, []);
    assert.deepStrictEqual(ds[1].data, [{ x: 2, y: 14 }]);
    assert.ok(ds[1].borderDash.length > 0 && ds[0].borderDash.length === 0);
});

test("y axis keeps the photo's range and grows only to keep a point visible", function () {
    const range = (v) => plain(sandbox.axisRange(v, 12, 40, 4));
    assert.deepStrictEqual(range([15, 39.9, NaN]), { min: 12, max: 40 });
    assert.deepStrictEqual(range([40]), { min: 12, max: 44 });
    assert.deepStrictEqual(range([47.5]), { min: 12, max: 48 });
    assert.deepStrictEqual(range([11]), { min: 8, max: 40 });
    assert.deepStrictEqual(plain(sandbox.axisRange([4], 5, 55, 10)), { min: 0, max: 55 });
});

test("patient values only stretch the axis when their age is on the chart", function () {
    assert.deepStrictEqual(
        plain(sandbox.valuesOnChart([{ x: 1.5, y: 50 }, { x: 4, y: 20 }, { x: 12, y: 60 }])), [20]);
});

test("labels sit on their own line and never overlap", function () {
    const area = { left: 0, right: 500, top: 0, bottom: 300 };
    const flat = (y) => [{ x: 0, y: y }, { x: 520, y: y }];
    const curves = [5, 10, 25].map((n, i) => ({ text: String(n), width: 14, points: flat(200 - i * 5) }));
    const labels = plain(sandbox.placeCurveLabels(curves, area, 12, []));
    assert.strictEqual(labels.length, 3);
    labels.forEach(function (a, i) {
        assert.strictEqual(a.y, 200 - Number(["5", "10", "25"].indexOf(a.text)) * 5);
        assert.ok(a.x - 7 >= area.left && a.x + 7 <= area.right, "inside the chart");
        labels.slice(i + 1).forEach(function (b) {
            assert.ok(Math.abs(a.x - b.x) >= 14 || Math.abs(a.y - b.y) >= 12, a.text + " overlaps " + b.text);
        });
    });
});

test("labels move aside for the patient's point", function () {
    const area = { left: 0, right: 500, top: 0, bottom: 300 };
    const dot = { x1: 485, x2: 505, y1: 90, y2: 110 };
    const labels = plain(sandbox.placeCurveLabels(
        [{ text: "95", width: 14, points: [{ x: 0, y: 100 }, { x: 500, y: 100 }] }], area, 12, [dot]));
    assert.ok(labels[0].x + 7 <= dot.x1);
});

test("axes: labels as in the photo, with a second axis on the right", function () {
    const s = sandbox.buildGrowthScales({ min: 5, max: 55 }, vm.runInContext("WEIGHT_AXIS", sandbox));
    assert.strictEqual(s.x.min, 2);
    assert.strictEqual(s.x.max, 10);
    assert.deepStrictEqual([2, 3, 4].map((v) => s.x.ticks.callback(v)), [2, "", 4]);
    assert.deepStrictEqual([5, 10, 15].map((v) => s.y.ticks.callback(v)), [5, "", 15]);
    assert.deepStrictEqual([5, 45, 55].map((v) => s.y1.ticks.callback(v)), [11, 99, 121]);
    assert.strictEqual(s.y1.position, "right");
    assert.strictEqual(s.y1.title.text, "Weight (lb)");
    assert.deepStrictEqual([s.y1.min, s.y1.max], [s.y.min, s.y.max]);
});

test("heading names the sex whose curves are drawn", function () {
    assert.strictEqual(sandbox.chartHeading("BMI", 2), "BMI-for-age Percentiles (Girls, 2 to 10 years)");
    assert.strictEqual(sandbox.chartHeading("Weight", 1), "Weight-for-age Percentiles (Boys, 2 to 10 years)");
    assert.strictEqual(sandbox.chartHeading("BMI", undefined), "BMI-for-age Percentiles (2 to 10 years)");
});
