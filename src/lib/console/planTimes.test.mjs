import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plan } from "./setlist.js";
import { planSays } from "./planTimes.js";
import { remoteState } from "./remote.js";
import { setlistRows } from "../network/remoteView.js";

// Planejar o culto (owner 2026-12-22, mark 19 = A): the hours are there only
// with the church's Previsão do culto on and a start time in the culto.
const items = [
    { id: "a", type: "SONG", title: "Hino de exemplo", duration: 252 },
    { id: "b", type: "BIBLE", title: "João 3:16-18", duration: 60 },
];
const culto = { id: "s", title: "Culto", startTime: "19:00" };

test("planSays: the items and the length; the end only when the plan has hours", () => {
    assert.equal(planSays(plan(culto, items)), "2 itens · 5 min");
    assert.equal(planSays(plan({}, items, true)), "2 itens · 5 min");
    assert.equal(planSays(plan(culto, items, true)), "2 itens · 5 min · termina às 19:05");
    assert.equal(planSays(plan(culto, items.slice(0, 1))), "1 item · 4 min");
});

test("the phone's Setlist says an hour only when the plan has one", () => {
    const subs = (rows) => setlistRows(remoteState({ v: 2, service: culto, items, rows })).map((r) => r.sub);
    assert.deepEqual(subs(plan(culto, items).rows), ["Música · 4:12", "Bíblia · 1:00"]);
    assert.deepEqual(subs(plan(culto, items, true).rows), ["Música · 19:00 · 4:12", "Bíblia · 19:04 · 1:00"]);
});

// Without the switch the plan has no hours, so a page that forgets it would
// stay without them for a church that turned the forecast on.
test("every page that shows the plan's hours gives it the church's switch", () => {
    const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
    for (const [path, calls] of [["components/console/ServicePlanner.jsx", 2], ["components/console/Rundown.jsx", 1], ["pages/Console.jsx", 3]]) {
        const text = read(path);
        const used = [...text.matchAll(/(?<![\w.])(?:plan|plannedTimes|exportServiceToPdf)\((?=.*(?<!const )showForecast)/g)];
        assert.ok(text.includes("useShowForecast()"), path);
        assert.equal(used.length, calls, path);
    }
    assert.match(read("utils/servicePdfExport.js"), /plan\(service, items, forecast\)/);
    assert.match(read("components/console/settings/CultoSection.jsx"), /label="Mostrar a previsão: a hora de cada item, o fim do culto e o atraso"/, "the switch says all it brings back to a screen reader too");
});
