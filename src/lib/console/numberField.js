// What a number field does with what is typed in it (NumInput, kx.jsx): the
// field keeps the text as it is, and the value follows only what is a number,
// within its limits. An empty text is no change: putting a number back
// while the field was being emptied made 10, then 5, a 15 minute timer
// (DEZ-435). Pure.

// -> the number, or null (no change).
export function typedNumber(text, min = -Infinity, max = Infinity) {
    const t = String(text ?? "").trim().replace(",", ".");
    const n = Number(t);
    return t === "" || !Number.isFinite(n) ? null : Math.min(max, Math.max(min, n));
}

// What the field shows. typed: { text, of, before }, the text, the value it
// stands for and the one there was when the typing began, until the field is
// left; a value that changed meanwhile by another hand (a ready timer, the
// element dragged) shows instead.
export const fieldText = (typed, value) => (typed && typed.of === value ? typed.text : value);

// The field is left. -> the number to put back, or null: 40 emptied one key at
// a time was a 4 on the way, so an empty field goes back to the 40.
export const leftNumber = (typed, value) => (typed && typed.of === value && typed.before !== value && typedNumber(typed.text) === null ? typed.before : null);
