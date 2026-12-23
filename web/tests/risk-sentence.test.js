"use strict";
// Run with: node --test web/tests/
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// functions.js is a browser script: load it into a sandbox with stub globals.
function loadFunctions(elements) {
    const sandbox = {
        console: console,
        window: { devicePixelRatio: 1, addEventListener() {}, location: { hostname: "test" } },
        document: {
            getElementById: function (id) { return elements[id] || null; },
            createElement: function () { return {}; },
            addEventListener() {}
        }
    };
    vm.createContext(sandbox);
    const src = fs.readFileSync(path.join(__dirname, "..", "js", "functions.js"), "utf8");
    vm.runInContext(src, sandbox);
    return sandbox;
}

test("phrase boundaries never say 0 or 10 out of 10", function () {
    const f = loadFunctions({});
    assert.strictEqual(f.formatRiskPhrase(0), "fewer than 1 out of 100");
    assert.strictEqual(f.formatRiskPhrase(0.99), "fewer than 1 out of 100");
    assert.strictEqual(f.formatRiskPhrase(1), "about 1 out of 100");
    assert.strictEqual(f.formatRiskPhrase(9.99), "about 10 out of 100");
    assert.strictEqual(f.formatRiskPhrase(10), "about 1 out of 10");
    assert.strictEqual(f.formatRiskPhrase(34), "about 3 out of 10");
    assert.strictEqual(f.formatRiskPhrase(95), "about 9 out of 10");
    assert.strictEqual(f.formatRiskPhrase(100), "about 9 out of 10");
});

test("sentence has the approved form", function () {
    const f = loadFunctions({});
    assert.strictEqual(
        f.formatRiskSentence("Ana", 34, 9),
        "In children like Ana, about 3 out of 10 are expected to develop an unhealthy weight by age 9."
    );
});

test("sentence uses 'is expected' only when the count is exactly 1", function () {
    const f = loadFunctions({});
    assert.ok(f.formatRiskSentence("Ana", 10, 9).includes("about 1 out of 10 is expected"));
    assert.ok(f.formatRiskSentence("Ana", 0.2, 9).includes("fewer than 1 out of 100 are expected"));
});

test("name is rendered as text, never as markup", function () {
    const el = { hidden: true, textContent: "" };
    Object.defineProperty(el, "innerHTML", {
        set: function () { throw new Error("innerHTML must not be used"); }
    });
    const f = loadFunctions({ "risk-sentence": el });
    f.renderRiskSentence({
        first_name: "<b>x</b>",
        model_age: 6,
        risk_predictions: [{ age: 9, percent: 34 }]
    });
    assert.ok(el.textContent.includes("<b>x</b>"));
    assert.strictEqual(el.hidden, false);
});

test("hatched point style draws a clipped circle with several stripes", function () {
    const calls = [];
    const ctx = new Proxy({}, {
        get: function (_, name) {
            return function () { calls.push(String(name)); };
        },
        set: function () { return true; }
    });
    const canvas = { width: 0, height: 0, getContext: function () { return ctx; } };
    const f = loadFunctions({});
    f.document.createElement = function () { return canvas; };
    const out = f.makeHatchedPointStyle(20);
    assert.strictEqual(out, canvas);
    assert.strictEqual(canvas.width, 20);   // devicePixelRatio is 1 in the sandbox
    assert.strictEqual(canvas.height, 20);
    assert.ok(calls.includes("arc"), "draws the circle");
    assert.ok(calls.includes("clip"), "stripes are clipped to the circle");
    assert.ok(calls.filter(function (c) { return c === "lineTo"; }).length >= 5, "at least 5 stripes");
});
