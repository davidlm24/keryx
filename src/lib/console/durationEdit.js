import { parseDuration, formatDuration } from "../songImport.js";

// A length typed over `current` (an item of the Setlist, a song): { value } —
// null when the field was emptied or says 0: no length, the item never ends by
// itself — or { bad: true } when it cannot be read. parseDuration answers null
// to both, so an emptied field changed nothing and "3.45" said "Música salva."
// over the old length (audit DEZ-162). Tested (durationEdit.test.mjs).
export function durationEdit(text, current = null) {
    const typed = String(text ?? "").trim();
    if (!typed) return { value: null };
    if (typed === formatDuration(current)) return { value: current };
    const seconds = parseDuration(typed);
    return seconds === null ? { bad: true } : { value: seconds || null };
}

export const DURATION_HINT = "Duração: use m:ss, como 3:45.";
