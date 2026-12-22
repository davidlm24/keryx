// The students of a turma live in one row (BibleSchoolClass.students, their
// presences inside): two clicks close together each wrote the whole list as
// it was last drawn, and the first presence was lost (DEZ-336). So every
// change waits for the one before it and is made on the row as it is now, on
// that student. Pure but for the store it is given, tested.
import { listOf } from "../rowShape.js";
import { dayOf, isPresent, toggleAttendance } from "./school.js";

const newId = () => `s_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const newStudent = (name) => ({ id: newId(), name, age: 0, parent_phone: "", attendance: [] });

// Where that student is in the list now: by id; one from before the ids by
// the name, at the same place first. -1: not in the turma any more.
function placeOf(students, who, index) {
    if (who?.id && students.some((s) => s.id === who.id)) return students.findIndex((s) => s.id === who.id);
    const same = (s) => s && s.name === who?.name && (!s.id || !who?.id);
    return same(students[index]) ? index : students.findIndex(same);
}

// What a turma is saved with when one student changes: `who` as drawn at
// `index`, `change(student)` → the student now, or null to take them out.
// null: that student is gone, there is nothing to write.
export const withStudent = (who, index, change) => (row) => {
    const students = listOf(row?.students);
    const at = placeOf(students, who, index);
    if (at < 0) return null;
    return { students: students.map((s, i) => (i === at ? change(s) : s)).filter(Boolean).map((s) => (s.id ? s : { ...s, id: newId() })) };
};
export const withNewStudent = (student) => (row) => ({ students: [...listOf(row?.students), student] });

// The presence of a click: the day it was made, never the day the page was
// last drawn (left open past midnight, it wrote the day before; DEZ-353), and
// the other way of what the click saw (`who`, as drawn): pressed again because
// nothing had moved yet, it asks for the same, never to undo it.
export const toggleToday = (who, now = new Date()) => {
    const day = dayOf(now);
    const here = !isPresent(who, day);
    return (student) => (isPresent(student, day) === here ? student : toggleAttendance(student, day));
};

// What a field of Dados da turma saves when it is left: only what was typed
// in it (`typed`; null: nothing), never what it showed (a Tab through Nome
// after a rename wrote the old name back; DEZ-346).
export function fieldPatch(row, key, typed) {
    if (typed === null) return null;
    const value = key === "name" ? typed.trim() : typed;
    return (key === "name" && !value) || value === (row[key] || "") ? null : { [key]: value };
}
// What stays typed in it once the turma has another value there: nothing when
// the field was left, or when that value is what was typed. A window switched
// to another leaves the field without losing the focus, so its own save kept
// the old text there, and leaving it later wrote it back.
export const stillTyped = (typed, saved, focused) => (focused && typed !== null && typed.trim() !== saved.trim() ? typed : null);

// write(id, change): `change` (above) runs on the row read fresh, one write
// at a time. Answers the row saved, or null when there was nothing to write.
export function turmaWriter({ get, update }) {
    let last = Promise.resolve();
    return (id, change) => {
        const run = last.then(async () => {
            const patch = change(await get(id));
            return patch ? update(id, patch) : null;
        });
        last = run.catch(() => {});
        return run;
    };
}
