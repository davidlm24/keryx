const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { focusVerdict, meterVerdict, OTHER_IN_FRONT, OTHER_PLAYING } = require("./smoke-verdicts.cjs");

const consoleWin = { name: "console" };
const projector = { name: "projector" };

test("focus: the console keeps it, another program in front is inconclusive, an output holding it fails", () => {
    assert.equal(focusVerdict(consoleWin, consoleWin), true);
    assert.equal(focusVerdict(null, consoleWin), OTHER_IN_FRONT);
    assert.ok(focusVerdict(null, consoleWin), "inconclusive still passes");
    assert.equal(focusVerdict(projector, consoleWin), false);
    assert.equal(focusVerdict(projector, projector), true, "the projector clicked on purpose");
    assert.equal(focusVerdict(null, null), true, "no window to compare with");
});

test("meters: a drop passes, another program playing is inconclusive, KERYX still audible fails", () => {
    assert.equal(meterVerdict(true, []), true);
    assert.equal(meterVerdict(false, []), OTHER_PLAYING);
    assert.ok(meterVerdict(false, []), "inconclusive still passes");
    assert.equal(meterVerdict(false, ["http://127.0.0.1:7700/Projection"]), false);
});

// DEZ-260: a check that never reached its verdict printed SMOKE OK over a
// false, and one left in the verdict after its step went would fail the run
// for nothing. smoke.cjs only runs once per release: this reads it.
const smoke = fs.readFileSync(path.join(__dirname, "smoke.cjs"), "utf8");

// Written for whoever reads a red run, judged by nothing.
const FOR_READING = {
    checkOutputs: ["focusAfterMove"],
    checkLive: ["drive"],
    checkVideo: ["fileName", "lastState", "continuityState", "playErrs", "shared"],
    checkConsole: ["focusedInstead", "noticeOnAir", "metersAfterMute", "forecastDebug", "camadasWhere", "edFill", "inconclusive"],
    checkNetwork: ["dropLabel"],
    checkSystem: ["media", "mediaError"],
    checkUpdates: ["error", "whatsNewError"],
};

// Each check function: what its steps write on `result`, what that starts
// with, and its verdict.
function checksOf(source) {
    return source.split(/^(?=(?:async )?function )/m)
        .map((body) => {
            const name = (body.match(/^(?:async )?function (\w+)/) || [])[1];
            const at = body.lastIndexOf("result.ok = ");
            const names = (text, re) => new Set([...text.matchAll(re)].map((m) => m[1]));
            const written = names(body, /\bresult\.(\w+)(?:\.\w+)*\s*=(?!=)/g);
            const starts = names((body.match(/const result = \{([\s\S]*?)\};/) || ["", ""])[1], /(?:^|[\s,{])(\w+):/g);
            const read = names(body, /\bresult\.(\w+)\b(?!(?:\.\w+)*\s*=(?!=))/g);
            return { name, at, written, starts, read, verdict: at < 0 ? new Set() : names(body.slice(at), /\bresult\.(\w+)/g) };
        })
        .filter((c) => c.at >= 0);
}
const gone = ({ written, starts, verdict }) => [...verdict].filter((key) => key !== "ok" && !written.has(key) && !starts.has(key));
const unread = ({ name, written, read }) => [...written].filter((key) => key !== "ok" && !read.has(key)
    && !read.has(`${key}Ok`) && !/^shot[A-Z]|Diag$/.test(key) && !(FOR_READING[name] || []).includes(key));

test("every result of the smoke is judged, or says it is only for reading", () => {
    const checks = checksOf(smoke);
    assert.deepEqual(checks.map((c) => c.name), ["checkOutputs", "checkLive", "checkVideo", "checkLayers", "checkConsole", "checkNetwork", "checkSystem", "checkUpdates"]);
    for (const c of checks) assert.deepEqual(unread(c), [], `${c.name}: in no verdict`);
    // The list above holds nothing that is gone.
    for (const [name, keys] of Object.entries(FOR_READING)) {
        const { written } = checks.find((c) => c.name === name);
        assert.deepEqual(keys.filter((key) => !written.has(key)), [], `${name}: no longer written`);
    }
});

test("every name in a verdict of the smoke is still written by a step", () => {
    for (const c of checksOf(smoke)) assert.deepEqual(gone(c), [], c.name);
});

test("the two readings above notice a lost check and a lost step", () => {
    const [c] = checksOf("async function checkX() {\n    const result = { ok: false };\n    result.a = 1; result.b = 2; result.shotB = 3;\n    result.ok = Boolean(result.a && result.gone);\n    return result;\n}\n");
    assert.deepEqual(unread(c), ["b"]);
    assert.deepEqual(gone(c), ["gone"]);
});
