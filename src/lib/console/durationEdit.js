import { parseDuration, formatDuration } from "../songImport.js";
import { PREF_FIELDS } from "../prefs/schema.js";

// A length typed over `current` (an item of the Setlist, a song): { value } —
// null when the field was emptied or says 0: no length, the item never ends by
// itself — or { bad: true } when it cannot be read. parseDuration answers null
// to both, so an emptied field changed nothing and "3.45" said "Música salva."
// over the old length (audit DEZ-162). `required`: a timer is its length, it
// always has one (emptied, "Timer 10 min" counted 5 on air).
// Tested (durationEdit.test.mjs).
export function durationEdit(text, current = null, { required = false } = {}) {
    const typed = String(text ?? "").trim();
    const none = required ? { bad: true } : { value: null };
    if (!typed) return none;
    if (typed === formatDuration(current)) return { value: current };
    const seconds = parseDuration(typed);
    if (seconds === null) return { bad: true };
    return seconds ? { value: seconds } : none;
}

export const DURATION_HINT = "Duração: use m:ss, como 3:45.";

// Configurações › Culto's length for an item that brings none (`key`:
// duration_song | duration_other): only what the preference keeps
// (prefs/schema.js), else what was said to be saved was read as the factory's
// (audit DEZ-436). -> { value } | { error }
export function defaultDuration(key, text) {
    const seconds = parseDuration(text);
    if (seconds !== null && PREF_FIELDS[key].normalize(seconds) === seconds) return { value: seconds };
    return { error: seconds > 3600 ? "Use até 60:00." : "Use minutos:segundos, como 4:00." };
}
