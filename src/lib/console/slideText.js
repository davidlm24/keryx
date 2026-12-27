// Marcar os tempos › Editar, Dividir, Juntar, Novo slide, Duplicar and Excluir
// (owner 2026-12-26, request 1): what each does to the page's draft
// (slideDraft.js), whose slides carry their rows of the lyrics (slideSource.js),
// and the lyrics Salvar writes. No other slide's time ever changes: each line
// goes with its own, and a slide with none waits for Aqui. The bar over the
// list and its words are here too. Pure, tested (slideText.test.mjs); the page
// is SyncView.jsx. Console only.
import { editMarks, rowKeys, followStarts, fmtTime } from "./lyricSync.js";
import { isBlank, lineTimes } from "./slideDraft.js";
import { sized, timesSung, countKept, countUnder, countNoted } from "./slideCount.js";
import { againRead } from "./slideRepeat.js";
import { readStanzas, sungGroups, wordsOf, slideSources, countOf, countAsNote, withoutCount, nameIn, withName, innerRows } from "./slideSource.js";

const isMark = (v) => Number.isFinite(v);
const exact = (v) => Math.round(v * 1e6) / 1e6;
const unCR = (s) => String(s ?? "").replace(/\r\n?/g, "\n");
const nulls = (n) => Array(n).fill(null);
const rowsOf = (s) => String(s.text ?? "").split("\n");
const NO_NAME = "Instrumental";

// The draft with each slide's rows of the lyrics; as it is when they do not
// follow them (`hasText` false: no slide can be edited). The slides put in on
// the page (`part`) are not in the lyrics yet.
export function withText(draft, lyrics) {
    const own = slideSources(draft.filter((s) => !s.part), unCR(lyrics));
    if (!own) return draft;
    let i = 0;
    return draft.map((s) => sized(s.part ? { ...s, head: `[${s.label || NO_NAME}]`, body: "" } : { ...s, ...own[i++] }));
}
export const hasText = (draft) => draft.length > 0 && draft.every((s) => typeof s.body === "string");

// Every slide under the name it shows: one that lost the "[Refrão]" it went on
// with (the slide above taken out, a part with no lyrics put before it) gets
// it back as its own; one with no name under a named one takes that one's.
function settle(draft) {
    let name = "";
    return draft.map((s) => {
        const own = nameIn(s.head);
        const want = s.label || "";
        if (isBlank(s)) {
            name = "";
            const label = want || own || NO_NAME;
            return own === label && want === label ? s : { ...s, label, head: withName(s.head, `[${label}]`) };
        }
        const has = own ?? name;
        // A name in what stands apart under it goes on to the slide after.
        name = nameIn(s.body.split(/\n\s*\n/).slice(1).join("\n\n")) ?? (want || has);
        if (want === has) return s;
        return want ? { ...s, head: withName(s.head, `[${want}]`) } : { ...s, label: has };
    });
}

// The lyrics of the slides: a stanza each, whatever the song's 2 or 4 linhas
// cut before, so lines_per_slide is 0 from here on.
export const lyricsOf = (draft) => settle(draft).map((s) => [s.head, s.body].filter(Boolean).join("\n").replace("\n\n\n", "\n\n")).join("\n\n");

// A slide made of `body` rows, with no time.
const slideFrom = (head, label, body, words) => ({ text: words.join("\n"), label, at: null, lines: nulls(Math.max(1, words.length)), again: [], seconds: null, head, body });

// What is written in the field, as slides: an empty row or a "[Name]" row
// starts another. `label`: the name they go on with. [] when it has no words.
function piecesOf(text, label = "") {
    const { list, tail } = readStanzas(countUnder(unCR(text)));
    const out = [];
    for (const s of list) {
        if (s.name && s.groups.length) label = s.name;
        out.push(slideFrom([s.lead, s.title].filter(Boolean).join("\n\n"), s.groups.length ? label : s.name, [...s.notes, ...(s.groups.length ? s.groups.flat() : s.rest)].join("\n"), wordsOf(s.groups)));
    }
    if (tail && out.length) out.at(-1).body = [out.at(-1).body, tail].join("\n\n");
    return out;
}
export const countSlides = (text) => piecesOf(text).length;

// The slide with the times its rows have on the file: it comes in at its first
// one's, never at a line inside it; with none there it waits for Aqui, and the
// others are kept (slideDraft.js) for a cut at their row, or its mark.
const timedAt = (s, times) => (isMark(times[0])
    ? { ...s, at: times[0], lines: times.map((v, i) => (!i ? 0 : isMark(v) && v > times[0] ? exact(v - times[0]) : null)) }
    : { ...s, at: null, lines: nulls(times.length), ...(times.some(isMark) ? { kept: times } : {}) });
// The times a slide's rows have now, on the file; the ones kept only while they
// are between the slides around it.
function timesOf(draft, k) {
    if (draft[k].kept) {
        const after = draft.slice(k + 1).find((s) => isMark(s.at))?.at ?? Infinity;
        const before = draft.slice(0, k).findLast((s) => isMark(s.at))?.at ?? -Infinity;
        return draft[k].kept.map((v) => (isMark(v) && v > before && v < after ? v : null));
    }
    const first = draft.slice(0, k).reduce((n, s) => n + s.lines.length, 0);
    return lineTimes(draft).slice(first, first + draft[k].lines.length);
}

// Every action answers { draft, at, was, now, turned }: `was` slides from `at` on
// are `now` slides (undoneDraft), `turned` the count that stopped counting.
const changed = (draft, at, was, slides, turned = 0) => ({ draft: settle([...draft.slice(0, at), ...slides.map(sized), ...draft.slice(at + was)]), at, was, now: slides.length, turned });

// Editar: slide `k` reads `text`. Its time stays on its first line and each
// line keeps its own by its words; an empty row cuts it, the second half coming
// in at its own first line's time when that has one. -> {} when nothing changed
export function editText(draft, k, text) {
    const s = draft[k];
    const next = countUnder(unCR(text).replace(/^(\s*\n)+/, "").trimEnd());
    if (next === s.body.trimEnd()) return {};
    const pieces = piecesOf(next, s.label).map((p) => (isBlank(p) ? p : { ...p, body: countKept(p.body, s.body) }));
    if (!pieces.length) return { refused: "empty" };
    const [first] = pieces;
    // Its own name and what stands above it stay, unless another was typed.
    const typed = nameIn(first.head) !== null;
    const above = first.head.split("\n");
    const name = typed ? above.pop() : null;
    first.head = [typed ? withName(s.head, name) : s.head, above.join("\n").trim()].filter(Boolean).join("\n\n");
    const times = editMarks(timesOf(draft, k), 0, rowKeys([s]), rowKeys(pieces));
    let row = 0;
    const cut = pieces.filter((p) => !isBlank(p)).length > 1;
    const last = pieces.findLastIndex((p) => !isBlank(p));
    const count = cut && timesSung(pieces[last]) === timesSung(s) ? timesSung(s) : 0;
    const out = pieces.map((p, i) => ({
        ...timedAt(p, times.slice(row, (row += p.lines.length))),
        ...(count && i === last ? { body: countNoted(p.body) } : {}),
        seconds: i ? null : s.seconds,
        // Cut, the times stay only with a first piece that still says the count.
        again: i || isBlank(p) || (cut && !timesSung(p)) ? [] : s.again,
    }));
    return changed(draft, k, 1, out, count);
}

// Dividir: slide `k` cut before its sung row `row`.
export function splitText(draft, k, row) {
    const [own, ...apart] = draft[k].body.split(/\n\s*\n/);
    const groups = sungGroups(own.split("\n"));
    if (!(row > 0 && row < groups.length)) return {};
    return editText(draft, k, [...[groups.slice(0, row), groups.slice(row)].map((g) => g.flat().join("\n")), ...apart].join("\n\n"));
}
export const splitWhy = (draft, k) => (draft[k]?.lines.length > 1 ? "" : "Este slide tem uma linha só");

// Juntar: slide `k` and the next in one, with the first one's name and time; the
// second's time stays on its line. Sung many times only when both were, as many.
export function joinText(draft, k) {
    const [a, b] = [draft[k], draft[k + 1]];
    const [n, m] = [timesSung(a), timesSung(b)];
    const same = n > 0 && n === m;
    // What stands apart in the lyrics (slideSource.js) would cut the slide again.
    const [over, ...aside] = a.body.split(/\n\s*\n/);
    const [under, ...apart] = b.body.split(/\n\s*\n/);
    const body = [[...innerRows(same ? withoutCount(over) : countAsNote(over)), ...innerRows([...aside, b.head].join("\n"), true), same ? under : countAsNote(under)].join("\n"), ...apart].join("\n\n");
    const words = [...rowsOf(a), ...rowsOf(b)];
    const one = timedAt(slideFrom(a.head, a.label, body, words), [...timesOf(draft, k), ...timesOf(draft, k + 1)]);
    return changed(draft, k, 2, [{ ...one, seconds: a.seconds }], same ? 0 : n || m);
}
export const joinWhy = (draft, k) => (!draft[k] || isBlank(draft[k]) ? "Um slide em branco não se junta" : !draft[k + 1] ? "Não há slide depois deste" : isBlank(draft[k + 1]) ? "O próximo é um slide em branco" : "");

// Novo slide: what was written, after slide `k`, with no time. {} when empty.
export function addText(draft, k, text) {
    const pieces = piecesOf(text, draft[k] && !isBlank(draft[k]) ? draft[k].label : "");
    return pieces.length ? changed(draft, k + 1, 0, pieces) : {};
}
// Duplicar: the same words after it, with no time; the count goes, its times do not.
export const copyText = (draft, k) => changed(draft, k + 1, 0, [{ ...slideFrom("", draft[k].label, draft[k].body.split(/\n\s*\n/)[0], rowsOf(draft[k])), seconds: draft[k].seconds }]);
// Excluir, and a slide in branco taken out.
export const dropText = (draft, k) => changed(draft, k, 1, []);
export const dropWhy = (draft, k) => (draft.some((s, i) => i !== k && !isBlank(s)) ? "" : "A letra precisa de um slide");

// Where a slide with no time comes in on air (followStarts), for its field:
// null when it has one, or when none can be told. `repeats`: the repetitions
// count (a file leads), so the ones after a slide that repeats wait for its last one.
export function guessedStarts(draft, { length = null, from = 0, repeats = false, stop } = {}) {
    const again = repeats ? againRead(draft, { stop }) : [];
    const at = followStarts(draft.map((s, k) => ({ text: s.text, start: s.at, ...(again[k] ? { again: again[k] } : {}) })), { length, from });
    return draft.map((s, i) => (isMark(s.at) || !isMark(at[i]) ? null : at[i]));
}

// ---------- The words ----------

export const guessWords = (at) => `≈ ${fmtTime(at).slice(0, -1)}`;
export const EMPTY_WORDS = "Um slide não fica vazio.";
export const APART = "Os slides desta música foram feitos à parte da letra: abra no Editor de música";
// Why no slide can be changed now ("" when one can).
export const editWhy = ({ apart = false, rec = false, dashed = false } = {}) => (apart ? APART : rec ? "Pare de gravar (Esc) para mexer nos slides" : dashed ? "Use ou desfaça as marcas tracejadas antes" : "");
export const becomes = (n) => (n > 1 ? `vira ${n} slides` : "");
export const dropQuestion = (slide, k) => ({ title: `Excluir o slide ${k + 1}?`, text: `“${rowsOf(slide).find((l) => l.trim()) || ""}” sai da letra quando você salvar. Desfazer traz de volta.`, ok: "Excluir", danger: true });
export const turnedWords = (n) => (n ? `“//${n}x” virou “// estrofe ${n}x”: valia para o slide inteiro.` : "");
// Salvar over lyrics changed elsewhere too: the page's go whole.
export const overLyricsWords = (title) => `A letra de "${title || "Música"}" também mudou em outro lugar. Salvar a letra e as marcas daqui por cima?`;
