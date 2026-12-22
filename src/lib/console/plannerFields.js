// The text fields of Planejar o culto (the culto's and an open item's): each
// shows its row as it is now, and over it only what is being typed there.
// They used to keep a copy made when the culto was opened, so a click in and
// out of Hora wrote back over what another window or computer had changed
// since (audit DEZ-158). Tested (plannerFields.test.mjs).

// An edit is { value } while it is typed, { value, was } once it was sent to
// be saved over `was`; no edit = the field was not touched.
const isSent = (edit) => edit?.was !== undefined;

// What the field shows. A sent edit holds until the row answers.
export function shownField(stored, edit, fallback = "") {
    if (edit && !(isSent(edit) && edit.was !== (stored ?? ""))) return edit.value;
    return stored || fallback;
}

// Leaving the field: { save, edit }, what to save (undefined = nothing: not
// touched, the same as the row, or already on its way) and the edit left.
export function leaveField(stored, edit) {
    if (!edit || isSent(edit)) return { edit: edit || null };
    if (edit.value === (stored ?? "")) return { edit: null };
    return { save: edit.value, edit: { value: edit.value, was: stored ?? "" } };
}

// The edit after the row changed: a sent one goes, whoever's change it was.
export const settleField = (stored, edit) => (isSent(edit) && edit.was !== (stored ?? "") ? null : edit || null);
export function settleFields(edits, row) {
    const kept = Object.entries(edits).filter(([key, edit]) => settleField(row?.[key], edit));
    return kept.length === Object.keys(edits).length ? edits : Object.fromEntries(kept);
}

// Salvar (and Ctrl+S) ends the field being edited: a field refused as it was
// left (a Duração that cannot be read) has just said why, and "Culto salvo."
// took the place of that toast. A click on Salvar leaves the field on the way
// down, so it is the last second that counts. -> what Salvar says, or null
const REFUSED_MS = 1000;
export const savedSay = (refusedAt, now) => (now - refusedAt < REFUSED_MS ? null : "Culto salvo.");

// The Culto panel's fields, as shown (the end time and the PDF read them too).
export const serviceForm = (svc, edits, today) => ({
    title: shownField(svc.title, edits.title),
    date: shownField(svc.date, edits.date, svc.date === "" ? "" : today),
    startTime: shownField(svc.startTime, edits.startTime, svc.time || ""),
    location: shownField(svc.location, edits.location),
    service_type: svc.service_type || "culto",
    event_description: shownField(svc.event_description, edits.event_description),
    notes: shownField(svc.notes, edits.notes),
});
