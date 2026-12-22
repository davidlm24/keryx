const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { afterLimit, consoleQuestion } = require("./crashPlan.cjs");

test("after three reloads in a minute: the console asks, an output is marked, another window goes to the bell", () => {
    assert.equal(afterLimit({ console: true }), "ask");
    assert.equal(afterLimit({ output: "/Projection" }), "markFailed");
    assert.equal(afterLimit({}), "notify");
});

test("the question: Enter and Esc reopen the console, closing KERYX is a click", () => {
    assert.equal(consoleQuestion.message, "O console parou de responder");
    assert.deepEqual(consoleQuestion.buttons, ["Reabrir o console", "Fechar o KERYX"]);
    assert.deepEqual([consoleQuestion.defaultId, consoleQuestion.cancelId], [0, 0]);
});

// main.cjs runs in no test: what the answers do.
test("Reabrir gives the console its reloads back and touches nothing else", () => {
    const main = fs.readFileSync(path.join(__dirname, "main.cjs"), "utf8");
    const crash = main.slice(main.indexOf("function recoverFromCrashes"), main.indexOf("function guardWindow"));
    const ask = crash.slice(crash.indexOf("const askReopen"), crash.indexOf("webContents.on(\"render-process-gone\""));
    assert.match(ask, /limiter\.reset\(\);\s*return reopen\(\);/);
    assert.doesNotMatch(ask, /outputs|soundEngine/);
    // Closing asks what every X asks: the detached pages' unsaved changes first.
    assert.match(ask, /letGo\(\)[\s\S]*app\.quit\(\)/);
});
