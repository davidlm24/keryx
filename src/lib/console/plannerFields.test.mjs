import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shownField, leaveField, settleField, settleFields, serviceForm } from "./plannerFields.js";

const planner = readFileSync(new URL("../../components/console/ServicePlanner.jsx", import.meta.url), "utf8");

test("an untouched field follows the row and saves nothing (DEZ-158)", () => {
    // Opened at 19:00; another computer makes it 18:30; a click in and out.
    assert.equal(shownField("19:00", undefined), "19:00");
    assert.equal(shownField("18:30", undefined), "18:30");
    assert.deepEqual(leaveField("18:30", undefined), { edit: null });
    assert.equal(shownField(null, undefined, "19:30"), "19:30", "never set: what it stands for");
});

test("what is typed stays while the row changes under it, and leaving the field saves it", () => {
    const typed = { value: "20:00" };
    assert.equal(shownField("18:30", typed), "20:00");
    assert.deepEqual(leaveField("18:30", typed), { save: "20:00", edit: { value: "20:00", was: "18:30" } });
    assert.deepEqual(leaveField("20:00", typed), { edit: null }, "typed and the same: nothing to save");
    assert.equal(leaveField("Notas", { value: "" }).save, "", "emptied is a change");
    assert.deepEqual(leaveField(null, { value: "" }), { edit: null });
});

test("sent, it shows until the row answers, then the row again", () => {
    const sent = { value: "20:00", was: "18:30" };
    assert.equal(shownField("18:30", sent), "20:00", "no flash of the old value");
    assert.deepEqual(leaveField("18:30", sent), { edit: sent }, "never sent twice");
    assert.equal(settleField("18:30", sent), sent);
    assert.equal(settleField("20:00", sent), null, "saved");
    assert.equal(settleField("17:00", sent), null, "another computer's came last");
    assert.equal(settleField("18:30", { value: "x" }).value, "x", "still being typed");
});

test("the culto's fields: settled keep the object when nothing changed", () => {
    const edits = { title: { value: "Culto novo" }, notes: { value: "a", was: "" } };
    assert.equal(settleFields(edits, { title: "Culto", notes: "" }), edits);
    assert.deepEqual(settleFields(edits, { title: "Culto", notes: "a" }), { title: { value: "Culto novo" } });
    const form = serviceForm({ title: "Culto", date: "2026-12-27", time: "18:00", startTime: "", service_type: "" }, { title: { value: "Culto novo" } }, "2026-12-22");
    assert.deepEqual(form, { title: "Culto novo", date: "2026-12-27", startTime: "18:00", location: "", service_type: "culto", event_description: "", notes: "" });
    assert.equal(serviceForm({ title: "Culto" }, {}, "2026-12-22").date, "2026-12-22");
});

test("Salvar does nothing, and says so, on a tab with no culto (DEZ-458)", () => {
    assert.match(planner, /const save = \(\) => \{ if \(!showsPlan\) return;/, "Ctrl+S too: no \"Culto salvo.\" there");
    assert.match(planner, /<Btn small kind="brand" disabled=\{!showsPlan\} onClick=\{save\} title=\{showsPlan \? "Salvar · Ctrl\+S" : "/);
});

test("Planejar o culto keeps no copy of the culto or of an item's notes", () => {
    assert.doesNotMatch(planner, /setForm\(/, "the copy made when the culto was opened wrote old values back");
    assert.doesNotMatch(planner, /defaultValue=/, "a field of an item that does not follow its row");
});
