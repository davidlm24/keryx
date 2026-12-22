// The chords only the console needs, apart from chords.js because every
// output loads that one: a chords-over-lyrics block made inline (the files
// brought in, the song editor's Cifra) and the chords of a key (its chips).
// Pure, tested (cifra.test.mjs).
import { isChordLine, isChordToken, isNoteLine, noteAt, readKey, stripNote, sungRow } from "./chords.js";
import { partRow } from "./songParts.js";

// The chords of a key, for the song editor's chips: a major key's I ii iii
// IV V vi ("D" -> D Em F#m G A Bm), a minor key's i III iv v VI VII
// ("Am" -> Am C Dm Em F G), spelled as the key is written ("F", "Fá": Bb).
// [] when the key is not one ("", "x", "Verso").
export function keyChords(key) {
    const k = readKey(key);
    if (!k) return [];
    const steps = k.minor ? [[0, "m"], [-3, ""], [-1, "m"], [1, "m"], [-4, ""], [-2, ""]] : [[0, ""], [2, "m"], [4, "m"], [-1, ""], [1, ""], [3, "m"]];
    return steps.map(([f, q]) => noteAt(k.root + f) + q);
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
                // Never inside the note after the words ("Santo // suave").
                // In a row sung twice ("//Santo//", sungRow) only its words take them.
                const twice = sungRow(next) !== next;
                const from = twice ? /^\s*(\/\/+:?\s*)?/.exec(next)[0].length : 0;
                const end = twice ? next.search(/\s*:?\/\/+[^/]*$/) : stripNote(next).length;
                // From the last to the first, each at its column of the line
                // as typed: the ones put in already never move it.
                for (const m of [...line.matchAll(/\S+/g)].reverse()) {
                    const chord = chordIn(m[0]);
                    if (!chord) continue;
                    const at = Math.max(from, Math.min(m.index, end));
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
