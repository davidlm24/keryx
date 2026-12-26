// Chords, one module: what counts as a chord, how inline bracket chords
// ([G]Deus é [D]fiel, ChordPro-style) are read, stripped and transposed. The
// projector never shows chords: slides are built from the STRIPPED text
// (songImport.js, content.js); the Palco draws the chorded lines
// (StageScreen). Pure, so node --test checks it. Every output loads this
// module: what only the console needs (a chords-over-lyrics block made
// inline, the chords of a key) is cifra.js.

import { CHORD_BODY } from "../../shared/chord.mjs";

// The notes by fifths, C = 0: F -1, G 1, D 2 … then F# 6; back from F, Bb -2,
// Eb -3. A key moves every note of a song by the same number of steps here,
// so each one keeps what it is in the key, and its spelling: G down to F
// turns C into Bb, never A#.
const LETTERS = "FCGDAEB";
const WORDS = ["Fá", "Dó", "Sol", "Ré", "Lá", "Mi", "Si"];
const sign = (acc) => (acc === "#" ? 7 : acc === "b" ? -7 : 0);
const fifthOf = (letter, acc) => LETTERS.indexOf(letter) - 1 + sign(acc);
// Never Cb, Fb, E# or B#: the plain note.
const plain = (f) => (f > 10 ? f - 12 : f < -6 ? f + 12 : f);
export const noteAt = (f, names = LETTERS) => { const i = plain(f); return names[(i + 8) % 7] + (i > 5 ? "#" : i < -1 ? "b" : ""); };

// A song's Tom as it is typed: "G", "f#m", "Bb", "Sol", "Ré menor", "Cmaj7"
// -> { root (by fifths), acc, minor, names, end }; null for what is not a key
// ("Verso", "Casa", "").
const KEY_RE = /^(\s*(d[oó]|r[eé]|mi|f[aá]|sol|l[aá]|si|[a-g])(?:\s*([#b]))?)\s*(m(?:in|eno?r?)?|ma(?:j|ior?))?(?![a-zà-ü]|\s*(?:be|su))/i;
export function readKey(text) {
    const m = KEY_RE.exec(text || "");
    if (!m) return null;
    const word = m[2].length > 1;
    const at = word ? "fadosorelamisi".indexOf(m[2].normalize("NFD").slice(0, 2).toLowerCase()) / 2 : LETTERS.indexOf(m[2].toUpperCase());
    const acc = (m[3] || "").toLowerCase();
    return { root: at - 1 + sign(acc), acc, minor: /^(m(?!a)|ME)/.test(m[4] || ""), names: word ? WORDS : LETTERS, end: m[1].length };
}

// One chord token (shared/chord.mjs says what is one).
export const CHORD_RE = new RegExp(`^${CHORD_BODY}$`);
export const isChordToken = (t) => CHORD_RE.test(String(t || ""));

// A line that is only chords ("C   G/B   Am7   F", or "[G] [D]"), with its
// bars and how many times ("| G | D | 2x").
export const isChordLine = (line) => {
    const words = String(line || "").split(/\s+/).filter((w) => w && !/^([|–-]+|\(?(\d+x|x\d+)\)?)$/i.test(w));
    return words.length > 0 && words.every((w) => isChordToken(w.replace(/[()|[\]]/g, "")) || isChordToken(w.replace(/[|[\]]/g, "")));
};

const INLINE_RE = /\[([^\][]+)\]/g;

// Any bracket chord anywhere in the text (a full-line [Refrão] is not one).
export function hasInlineChords(text) {
    for (const m of String(text || "").matchAll(INLINE_RE)) if (isChordToken(m[1])) return true;
    return false;
}

// One line with its inline chords removed; "[x2]" and section markers stay.
export const stripLine = (line) => String(line ?? "").replace(INLINE_RE, (all, tok) => (isChordToken(tok) ? "" : all));

// A note for the musicians (owner 2026-11-26): "// suave" alone on a line,
// or after the line ("Rompe cadeias // 2x"), Holyrics' comment mark. Like a
// chord it rides only in the chorded twin, so the Palco (and the Pastor, the
// Equipe's Cifra) draw it in italics where it was written and the projector
// never shows it. "://" (a link) is not one.
const NOTE_MARK_RE = /(^|[^:])\/\/(.*)$/;
// Printed lyrics write "cante duas vezes" as //Santo é o Senhor// (or
// "//: … ://"): a row opened and closed with // is sung (owner 2026-12-22,
// mark 23 = A). -> it without the marks, what comes after the closing one
// ("2x") its note, a comma there the words'; any other row as it is. The mark
// closes against a word, or with only a count after it ("// Santo // 2x").
// A count alone is not words, and only chords are the band's.
const REPEAT_RE = new RegExp("^\\s*//(?!N).*(//N|[^\\s/:]//|://\\s)".replace(/N/g, "([\\s/:\\d().x]|bis|vez(es)?)*$"), "i");
export const sungRow = (line) => {
    const s = String(line ?? "");
    const [first, ...rest] = s.replace(/(\S)\s*:?\/\/+([.,;!?]+)/g, "$1$2//").split(/\s*:?\/\/+:?\s*/);
    const note = rest.pop();
    const words = rest.filter(Boolean).join(" ");
    return !REPEAT_RE.test(stripLine(s)) || isChordLine(words) ? s : `${first}${words}${stripLine(note).trim() ? " // " : note && " "}${note}`;
};
export const hasNote = (line) => NOTE_MARK_RE.test(sungRow(line));
export const noteOf = (line) => { const m = NOTE_MARK_RE.exec(sungRow(line)); return m ? m[2].trim() : ""; };
// The line without its note (its chords stay).
export const stripNote = (line) => {
    const s = sungRow(line);
    const m = NOTE_MARK_RE.exec(s);
    return m ? s.slice(0, m.index + m[1].length).replace(/\s+$/, "") : s;
};
// A line that is only a note ("// suave").
export const isNoteLine = (line) => hasNote(line) && !stripNote(line).trim();
export const hasNotes = (text) => String(text ?? "").split("\n").some(hasNote);

// The words of a line, and a line that has only chords ("[G] [D]"; a marker
// like [Refrão] is not one).
const wordsOf = (line) => stripLine(stripNote(line));
const onlyChords = (line) => hasInlineChords(line) && !wordsOf(line).trim();

// A whole text: inline chords and notes out of every line; a line that was
// only chords or only a note disappears; markers and plain lines stay. What
// the projector shows.
export const stripChords = (text) => String(text ?? "").split("\n")
    .filter((line) => !isNoteLine(line) && !onlyChords(line)).map(wordsOf).join("\n");

// A chorded twin with its notes out (a screen whose Anotações is off).
export const dropNotes = (twin) => String(twin ?? "").split("\n")
    .filter((line) => !isNoteLine(line)).map(stripNote).join("\n");

// A chorded twin without how many times its slide is sung ("//5x", always its
// last note), for the screen that counts them down (the Palco, timesLeft).
export const dropCount = (twin) => {
    const rows = twin.trimEnd().split("\n");
    const last = stripNote(rows.pop());
    return [...rows, ...(last ? [last] : [])].join("\n");
};

// A chorded twin with its chords out and its notes kept: a Palco whose Cifra
// is off still shows the notes. A chords-only line goes.
export const notesOnly = (twin) => String(twin ?? "").split("\n")
    .filter((line) => isNoteLine(line) || !onlyChords(line))
    .map((line) => (isNoteLine(line) ? line : `${wordsOf(line).replace(/\s+$/, "")}${hasNote(line) ? ` // ${noteOf(line)}` : ""}`))
    .join("\n");

// The key's signature before and after `n` semitones, by fifths: Am is C's,
// F#/Gb stays on the side the song is on. key: the song's Tom; one that is
// not a key = the text's first chord. acc: "#" or "b" when the new key has a
// spelling of its own (a version whose Tom is C#, mediaTakes.js).
function move(text, n, key, acc) {
    const s = String(text ?? "");
    const first = [...s.matchAll(INLINE_RE)].map((m) => m[1]).find(isChordToken) || s.split("\n").find(isChordLine);
    const { root, minor } = readKey(key) || readKey(/[A-G][#b]?(m(?!a))?/.exec(first)?.[0]) || { root: 0 };
    let k = root - (minor ? 3 : 0);
    if (k > 7) k -= 12;
    const lo = k < 0 ? 6 : 5;
    const to = ((((k + 7 * n + lo) % 12) + 12) % 12) - lo;
    return [k, to + (acc === "#" && to < 0 ? 12 : acc === "b" && to > 0 ? -12 : 0)];
}

// One chord from the key `k` to the key `to`: "C" -> "D", its bass as it
// stands to the root ("D/F#" -> "Eb/G"); what is not a note stays ("D7/9").
// A note far from the key is one written with the other sign (A# in F).
function moveChord(chord, [k, to], was = 0, now = 0) {
    return chord.replace(/(^[([|]?|\/)([A-G])([#b]?)/g, (_, s, letter, acc) => {
        const f = fifthOf(letter, acc);
        const bass = s === "/";
        let d = f - (bass ? was : k);
        if (d < -5) d += 12;
        else if (d > (bass ? 6 : acc ? 9 : 7)) d -= 12;
        if (bass) return s + noteAt(now + d);
        was = f;
        now = plain(to + d);
        return s + noteAt(now);
    });
}

const moveInline = (s, keys) => s.replace(INLINE_RE, (all, tok) => (isChordToken(tok) ? `[${moveChord(tok, keys)}]` : all));

// Bracket chords in a chorded line, transposed; everything else untouched.
export const transposeInline = (text, n, key, acc) => (!n ? String(text ?? "") : moveInline(String(text ?? ""), move(text, n, key, acc)));

// A legacy chords block, line by line: bracket chords when it has them; a
// bare chords-only line token by token; a lyric line untouched (the old code
// transposed "Deus" to "Eeus").
export function transposeChords(text, n, key, acc) {
    if (!text || !n) return text;
    const keys = move(text, n, key, acc);
    return String(text).split("\n").map((line) => (hasInlineChords(line) ? moveInline(line, keys)
        : isChordLine(line) ? line.split(/(\s+)/).map((tok) => moveChord(tok, keys)).join("") : line)).join("\n");
}

// The Tom itself, in the names it is written with: "G" -> "A", "Sol" ->
// "Lá", "Ré menor" -> "Mi menor". What is not a key stays as it is.
export function transposeKey(text, n, acc) {
    const s = String(text ?? "").trim();
    const key = n ? readKey(s) : null;
    if (!key) return s;
    const keys = move("", n, s, acc);
    const now = plain(keys[1] + (key.minor ? 3 : 0));
    return noteAt(now, key.names) + moveChord(s.slice(key.end), keys, key.root, now);
}

export function semitoneLabel(semitones) {
    if (semitones === 0) return "Original";
    return (semitones > 0 ? "+" : "") + semitones;
}

// A chorded line as segments for rendering: [{ chord, text }], the chord
// riding the text that follows it. A literal non-chord bracket stays in the
// text. A line with no chords is one { chord: null } segment.
export function parseChordLine(line) {
    const s = String(line ?? "");
    const segs = [];
    let last = 0;
    let pending = null;
    for (const m of s.matchAll(INLINE_RE)) {
        if (!isChordToken(m[1])) continue;
        const before = s.slice(last, m.index);
        if (pending !== null || before) segs.push({ chord: pending, text: before });
        pending = m[1];
        last = m.index + m[0].length;
    }
    const tail = s.slice(last);
    if (pending !== null || tail || !segs.length) segs.push({ chord: pending, text: tail });
    return segs;
}

// parseChordLine's segments cut into words, the chord on the first (the
// screens' ChordedLines). No lookbehind here: Safari before 16.4 has none.
export const byWords = (segs) => segs.flatMap((g) => (g.text.match(/^\s+|\S+\s*/g) || [""]).map((text, i) => ({ chord: i ? "" : g.chord, text })));
