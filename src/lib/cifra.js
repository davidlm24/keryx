// The chords only the console needs, apart from chords.js because every
// output loads that one: a chords-over-lyrics block made inline (the files
// brought in, the song editor's Cifra) and the chords of a key (its chips).
// Pure, tested (cifra.test.mjs).
import { isChordLine, isChordToken, isNoteLine, noteIndex, indexToNote } from "./chords.js";
import { partRow } from "./songParts.js";

// The chords of a key, for the song editor's chips: a major key's I ii iii
// IV V vi ("D" -> D Em F#m G A Bm), a minor key's i III iv v VI VII
// ("Am" -> Am C Dm Em F G). Flats where the key is written in flats (F, Bb,
// Dm, Gm…). [] when the key is not one ("", "x", "Verso").
const FLAT_MAJORS = new Set([5, 10, 3, 8, 1, 6]); // F Bb Eb Ab Db Gb
export function keyChords(key) {
    const m = /^([A-G])([#b]?)(m(?!aj))?/.exec(String(key || "").trim());
    if (!m) return [];
    const root = noteIndex(m[1], m[2]);
    const minor = Boolean(m[3]);
    const major = minor ? (root + 3) % 12 : root;
    const flats = m[2] === "b" || (m[2] !== "#" && FLAT_MAJORS.has(major));
    const steps = minor ? [[0, "m"], [3, ""], [5, "m"], [7, "m"], [8, ""], [10, ""]] : [[0, ""], [2, "m"], [4, "m"], [5, ""], [7, ""], [9, "m"]];
    return steps.map(([s, q]) => indexToNote(root + s, flats) + q);
}

// A token of a chords row -> the chord in it ("" for a bar line or "2x"):
// the row's own brackets, bars and parentheses go, the chord's stay
// ("(G", "| D", "[Em]" -> G, D, Em; "C7(9)" and "(C7(9)" -> C7(9)).
const chordIn = (token) => {
    const t = token.replace(/[|[\]]/g, "");
    return [t, t.replace(/^\(/, ""), t.replace(/\)$/, ""), t.replace(/^\(|\)$/g, "")].find(isChordToken) || "";
};

// Chords-over-lyrics -> inline: a chords-only line drops its chords into the
// lyric line below, each at its column (past the end: appended, in order).
// A chord line with no lyric right under it — nothing, a part's name — is
// dropped (intro bars belong in the notes); a musicians' note between the two
// stays where it is.
export function chordLinesToInline(raw) {
    const lines = String(raw || "").replace(/\r/g, "").split("\n");
    const out = [];
    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (!line.trim()) { out.push(""); continue; }
        if (isChordLine(line)) {
            let k = i + 1;
            while (k < lines.length && isNoteLine(lines[k])) k += 1;
            const next = lines[k];
            if (next && next.trim() && !isChordLine(next) && !partRow(next, { bare: true })) {
                let lyric = next;
                // From the last to the first, each at its column of the line
                // as typed: the ones put in already never move it.
                for (const m of [...line.matchAll(/\S+/g)].reverse()) {
                    const chord = chordIn(m[0]);
                    if (!chord) continue;
                    const at = Math.min(m.index, next.length);
                    lyric = `${lyric.slice(0, at)}[${chord}]${lyric.slice(at)}`;
                }
                out.push(...lines.slice(i + 1, k), lyric);
                i = k;
            }
            continue;
        }
        out.push(line);
    }
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
