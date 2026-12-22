import test from "node:test";
import assert from "node:assert/strict";
import { newStudent, withStudent, turmaWriter, toggleToday, fieldPatch, stillTyped } from "./turmaWrites.js";
import { toggleAttendance } from "./school.js";

// The store, answering a moment later as the main process does.
function store(row) {
    let now = structuredClone(row);
    const later = () => new Promise((done) => setTimeout(done, 2));
    return {
        get: async () => { await later(); return structuredClone(now); },
        update: async (id, patch) => { await later(); now = { ...now, ...structuredClone(patch) }; return now; },
        now: () => now,
        put: (patch) => { now = { ...now, ...patch }; },
    };
}
const DAY = "2026-12-20";
const mark = (s) => toggleAttendance(s, DAY);
const names = (row) => row.students.map((s) => [s.name, s.attendance.length]);

// DEZ-336: each write took the whole list as last drawn.
test("two students marked from the same drawn list both keep the presence", async () => {
    const drawn = [{ name: "Ana", attendance: [] }, { name: "Beto", attendance: [] }];
    const db = store({ id: "t", students: drawn });
    const write = turmaWriter(db);
    await Promise.all([0, 1].map((i) => write("t", withStudent(drawn[i], i, mark))));
    assert.deepEqual(names(db.now()), [["Ana", 1], ["Beto", 1]]);
    assert.ok(db.now().students.every((s) => s.id), "each has an id from now on");
});

test("a student added elsewhere stays, and the one taken out or renamed is the one that was asked about", async () => {
    const ana = { ...newStudent("Ana"), attendance: [DAY] };
    const beto = newStudent("Beto");
    const db = store({ id: "t", students: [ana, beto] });
    const write = turmaWriter(db);
    // The question was open while another window took Ana out and added two.
    db.put({ students: [beto, newStudent("Caio"), newStudent("Davi")] });
    await write("t", withStudent(beto, 1, (s) => ({ ...s, name: "Beto Silva" })));
    assert.deepEqual(names(db.now()), [["Beto Silva", 0], ["Caio", 0], ["Davi", 0]]);
    await write("t", withStudent(beto, 1, () => null));
    assert.deepEqual(names(db.now()), [["Caio", 0], ["Davi", 0]]);
    assert.equal(await write("t", withStudent(ana, 0, mark)), null, "gone: nothing written, the caller says so");
    assert.deepEqual(names(db.now()), [["Caio", 0], ["Davi", 0]]);
});

test("a student from before the ids is found by the name, at their place first", async () => {
    const drawn = [{ name: "Maria", attendance: [] }, { name: "Maria", attendance: [] }, { name: "Rui", attendance: [] }];
    const db = store({ id: "t", students: drawn });
    const write = turmaWriter(db);
    await write("t", withStudent(drawn[1], 1, mark));
    assert.deepEqual(names(db.now()), [["Maria", 0], ["Maria", 1], ["Rui", 0]]);
    db.put({ students: db.now().students.slice(1) });
    await write("t", withStudent(drawn[2], 2, mark));
    assert.deepEqual(names(db.now()), [["Maria", 1], ["Rui", 1]]);
});

test("a write that fails does not hold the next one", async () => {
    const db = store({ id: "t", students: [newStudent("Ana")] });
    const get = db.get;
    let first = true;
    const write = turmaWriter({ ...db, get: (id) => { if (first) { first = false; return Promise.reject(new Error("caiu")); } return get(id); } });
    const lost = write("t", withStudent(db.now().students[0], 0, mark));
    const kept = write("t", withStudent(db.now().students[0], 0, mark));
    await assert.rejects(lost, /caiu/);
    await kept;
    assert.deepEqual(names(db.now()), [["Ana", 1]]);
});

// DEZ-353: the page open since Saturday night wrote Sunday's first presence on Saturday.
test("a presence goes to the day of the click, on both sides of midnight", () => {
    const ana = { name: "Ana", attendance: [] };
    const [before, after] = [new Date(2026, 11, 19, 23, 59), new Date(2026, 11, 20, 0, 1)];
    assert.deepEqual(toggleToday(ana, before)(ana).attendance, ["2026-12-19"]);
    assert.deepEqual(toggleToday(ana, after)(ana).attendance, ["2026-12-20"]);
    const sat = toggleToday(ana, before)(ana);
    assert.deepEqual(toggleToday(sat, after)(sat).attendance, ["2026-12-19", "2026-12-20"], "yesterday's stays");
});

// The clicks wait their turn now, so a second one on a row still drawn
// unmarked would have undone the first.
test("a student clicked twice before the page moved stays marked, and a click on a marked one unmarks", async () => {
    const drawn = [newStudent("Ana"), newStudent("Beto")];
    const db = store({ id: "t", students: drawn });
    const write = turmaWriter(db);
    const now = new Date(2026, 11, 20, 9, 0);
    await Promise.all([0, 0, 1].map((i) => write("t", withStudent(drawn[i], i, toggleToday(drawn[i], now)))));
    assert.deepEqual(names(db.now()), [["Ana", 1], ["Beto", 1]]);
    const [ana] = db.now().students;
    await write("t", withStudent(ana, 0, toggleToday(ana, now)));
    assert.deepEqual(names(db.now()), [["Ana", 0], ["Beto", 1]]);
});

// DEZ-346: Tab through Nome after a rename wrote the old name back.
test("a field of Dados da turma saves only what was typed in it", () => {
    const row = { name: "Adolescentes", teacher_name: "Ana", room: null };
    for (const key of ["name", "teacher_name", "room"]) assert.equal(fieldPatch(row, key, null), null, `${key}: nothing typed, whatever the row says`);
    assert.deepEqual(fieldPatch(row, "teacher_name", "Rute"), { teacher_name: "Rute" });
    assert.deepEqual(fieldPatch(row, "teacher_name", ""), { teacher_name: "" }, "a detail can be emptied");
    assert.equal(fieldPatch(row, "room", ""), null, "typed and taken back");
    assert.equal(fieldPatch(row, "teacher_name", "Ana"), null);
    assert.deepEqual(fieldPatch(row, "name", " Jovens "), { name: "Jovens" });
    assert.equal(fieldPatch(row, "name", "  "), null, "never a turma with no name");
});

test("a field left by switching windows follows the turma again once it saved", () => {
    // The window lost the focus, the field did not: its own save comes back.
    assert.equal(stillTyped("Jovens ", "Jovens", true), null, "saved: nothing is typed any more");
    assert.equal(stillTyped("Jov", "Adolescentes", true), "Jov", "renamed elsewhere while someone types");
    assert.equal(stillTyped("Jov", "Adolescentes", false), null);
    assert.equal(stillTyped(null, "Adolescentes", true), null);
});
