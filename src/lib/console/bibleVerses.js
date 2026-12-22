// Bible verses as what goes on screen: the rules the Bíblia environment and
// the command palette share. One verse goes out as its whole chapter,
// starting there (so ←/→ keep walking the chapter); a range picked on
// purpose goes out as that passage. Both are grouped 1/2/3 per slide or by
// length ("auto"), the church's Versículos por slide (owner 2026-10-22: the
// chapter too). Pure, no I/O; tested in bibleVerses.test.mjs. The stage
// around it is stageFromVerses in stage.js.
import { verseNumbers, verseSegments } from "../verseMarks.js";
import { parseReference } from "../bibleBooks.js";
import { chunkText } from "./textBudget.js";

// [3, 4, 5, 9] -> "3-5,9"
export const rangeLabel = (nums) => {
    const s = [...nums].sort((a, b) => a - b);
    if (!s.length) return "";
    const parts = []; let a = s[0]; let b = s[0];
    for (const n of s.slice(1)) { if (n === b + 1) b = n; else { parts.push(a === b ? `${a}` : `${a}-${b}`); a = b = n; } }
    parts.push(a === b ? `${a}` : `${a}-${b}`);
    return parts.join(",");
};

// "3-5,9" -> [3, 4, 5, 9] (rangeLabel back; [] when it is not one).
export function numsFromLabel(label) {
    const nums = [];
    for (const part of String(label || "").split(",")) {
        const m = /^\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*$/.exec(part);
        if (!m) return [];
        for (let n = Number(m[1]); n <= Number(m[2] || m[1]); n++) nums.push(n);
    }
    return nums;
}

// Where a favourite or a note (a BibleNote row) opens: { book, chapter,
// nums }, null when it names no passage. The row's own book and chapter say
// where; its verses are the ones its reference was saved with ("João 3:3,5"),
// never trimmed or refused as a typed one is, else the row's own verse.
export function notePassage(row) {
    const [, head, label] = /^(.*?)(?::([^:]*))?$/.exec(String(row?.reference || "").trim()) || [];
    const r = (row?.book && row.chapter && parseReference(`${row.book} ${row.chapter}`)) || parseReference(head);
    if (!r) return null;
    const nums = numsFromLabel(label);
    return { book: r.book, chapter: r.chapter, nums: nums.length || !row.verse ? nums : [Number(row.verse)] };
}

// Copiar o texto: the verse and where it is, in the edition it was read in.
export const copyText = ({ verse, book, chapter, edition }) => `${verse.text} (${book} ${chapter}:${verse.number}${edition ? ` ${edition}` : ""})`;

// The verses asked for that this edition leaves out (Mateus 17:21), in words:
// { all: none of them is there, text }, or null. Nothing is known while the
// chapter is being read (no verses).
export function missingWords(verses, nums, { book, chapter, version }) {
    if (!verses.length) return null;
    const gone = nums.filter((n) => !verses.some((v) => v.number === n));
    if (!gone.length) return null;
    const all = gone.length === nums.length;
    return { all, text: all ? `${book} ${chapter}:${rangeLabel(gone)} não existe na ${version}` : `${rangeLabel(gone)} ${gone.length === 1 ? "não existe" : "não existem"} na ${version}` };
}

// ↑/↓ (d = -1, 1) from a verse: the next one of the chapter, also from a
// verse it does not have; from none (null), the first or the last.
export function verseStep(verses, at, d) {
    if (!verses.length) return null;
    const next = d > 0 ? verses.find((v) => at == null || v.number > at) : verses.findLast((v) => at == null || v.number < at);
    return (next || (d > 0 ? verses.at(-1) : verses[0])).number;
}

// A second edition of the same chapter (the Bíblia's "2ª versão", Rodada
// P): { verses, version }, the same verse numbers in another edition. Each
// slide carries the second one's text for its verses as slide.pair (the
// screens draw it beside or under the first, style.pair); verses it does
// not have are left out, and a slide with none of them has no pair.
const secondOf = (pair) => (pair?.version && pair.verses?.length ? { version: pair.version, texts: new Map(pair.verses.map((v) => [v.number, v.text])) } : null);
function pairOf(nums, second) {
    const have = second ? nums.filter((n) => second.texts.has(n)) : [];
    if (!have.length) return null;
    const { text, marks } = numbered(have.map((n) => ({ number: n, text: second.texts.get(n) })));
    return { text, version: second.version, marks };
}
// Verses in one text, and where each one's number is in it (verseMarks.js).
function numbered(verses) {
    const marks = [];
    let text = "";
    for (const v of verses) {
        if (text) text += " ";
        marks.push([v.number, text.length]);
        text += `${v.number} ${v.text}`;
    }
    return { text, marks };
}
// "auto" fills a slide up to this many characters; with two editions on
// screen each holds half as much, so the slide does. The callers pass the
// Bíblia theme's own measure instead (fit.limit, textBudget.js; owner
// 2026-10-29, F4 = A): this is the default with no theme at hand.
export const AUTO_CHARS = 220;
// fit: { limit, split } — limit: the characters one slide holds with the
// theme (textBudget); split: the theme's "Quando não cabe › Dividir em mais
// slides" (F3 = A), a slide longer than limit cut into pieces that fit
// (chunkText). Never with a second edition: the two would split apart.
const limitOf = (fit, second) => (fit?.limit > 0 ? fit.limit : second ? AUTO_CHARS / 2 : AUTO_CHARS);

// Versículos por slide: "1", "2", "3" or "auto"; anything else reads as "1".
export const HOW = ["1", "2", "3", "auto"];
export const howOf = (how) => (HOW.includes(String(how)) ? String(how) : "1");

// Verses -> runs of verses, one run a slide: one, two, three, or by length (auto).
function runs(verses, how, limit) {
    const out = []; let cur = [];
    for (const v of verses) {
        if (how === "auto") { const len = cur.reduce((a, x) => a + x.text.length, 0); if (cur.length && len + v.text.length > limit) { out.push(cur); cur = []; } cur.push(v); }
        else { cur.push(v); if (cur.length >= Number(how)) { out.push(cur); cur = []; } }
    }
    if (cur.length) out.push(cur);
    return out;
}
const slideOf = (run, second) => {
    const p = pairOf(run.map((v) => v.number), second);
    // "v. 16–18"; verses picked apart keep the gap: "v. 28,38–39".
    return { ...numbered(run), label: `v. ${rangeLabel(run.map((v) => v.number)).replace(/-/g, "–")}`, ...(p ? { pair: p } : {}) };
};
// A run -> its slides: one, or (split) the pieces of one too long, each
// labelled "(1/2)". A verse's number is never cut from its first word: NUL
// holds the two together while the text is cut, and says where each piece's
// marks are; a piece that starts inside a verse opens with its number alone.
function slidesOf(run, second, fit, limit) {
    const slide = slideOf(run, second);
    if (!fit?.split || second || slide.text.length <= limit) return [slide];
    const parts = chunkText(run.map((v) => `${v.number}\0${v.text}`).join(" "), limit);
    if (parts.length < 2) return [slide];
    let on = null; // the verse the text goes on with
    return parts.map((part, i) => {
        const own = [...part.matchAll(/(\d+)\0/g)].map((m) => [Number(m[1]), m.index]);
        const marks = on === null || own[0]?.[1] === 0 ? own : [[on], ...own];
        on = marks[marks.length - 1][0];
        return { ...slide, text: part.replaceAll("\0", " "), marks, label: `${slide.label} (${i + 1}/${parts.length})` };
    });
}

// Verses -> slides: one, two, three per slide, or by length (auto).
// pair: a second edition ({ verses, version }; see secondOf).
export function groupVerses(verses, how, pair = null, fit = null) {
    const second = secondOf(pair);
    const limit = limitOf(fit, second);
    return runs(verses, howOf(how), limit).flatMap((r) => slidesOf(r, second, fit, limit));
}

// The verse numbers a parsed reference names ([] for a whole chapter); a list
// ("28,38-39", ref.verses) only its own.
export const referenceNums = (ref) => (ref?.verses || ref?.verseStart
    ? [...new Set(numsFromLabel(ref.verses || `${ref.verseStart}-${ref.verseEnd ?? ref.verseStart}`))]
    : []);

// The same edition twice is one edition.
const otherPair = (pair, version) => (pair?.version && pair.version !== version ? pair : null);

// Several verses: the passage (a BiblePassage's fields), or null.
// pair: a second edition, as in groupVerses.
export function passageOf({ verses, nums, how = "auto", version, book, chapter, pair = null, fit = null }) {
    how = howOf(how);
    const chosen = verses.filter((v) => nums.includes(v.number));
    const slides = groupVerses(chosen, how, otherPair(pair, version), fit);
    if (!slides.length || !version) return null;
    return { reference: `${book} ${chapter}:${rangeLabel(nums)} · ${version}`, book, chapter, verses: rangeLabel(nums), text: chosen.map((v) => `${v.number} ${v.text}`).join("\n"), slides, version };
}

// One verse: its whole chapter, grouped as `how` says, the verse at the
// start of its slide — the verses before it grouped on their own — and that
// slide the one shown (index); null when the verse is not in the chapter.
// pair: a second edition, as in groupVerses; its sigla rides in the ref as
// version2, and the grouping as how (chapterOnAir).
export function chapterOf({ verses, n, how = "1", version, book, chapter, pair = null, fit = null }) {
    if (!version || !verses.length) return null;
    const at = verses.findIndex((v) => v.number === n);
    if (at < 0) return null;
    how = howOf(how);
    const second = secondOf(otherPair(pair, version));
    const version2 = second?.version || null;
    const limit = limitOf(fit, second);
    const toSlides = (r) => slidesOf(r, second, fit, limit).map((s) => ({ ...s, ref: `${book} ${chapter}:${rangeLabel(r.map((v) => v.number))} · ${version}` }));
    const before = runs(verses.slice(0, at), how, limit).flatMap(toSlides);
    const slides = [...before, ...runs(verses.slice(at), how, limit).flatMap(toSlides)];
    return {
        id: `chapter:${book}:${chapter}:${version}${version2 ? `+${version2}` : ""}`,
        title: `${book} ${chapter}:${n}`,
        index: before.length,
        passage: { reference: `${book} ${chapter} · ${version}`, text: verses.map((v) => `${v.number} ${v.text}`).join("\n"), slides, version },
        ref: { book, chapter, version, ...(version2 ? { version2 } : {}), how, ...(fit?.limit > 0 ? { limit: fit.limit, split: Boolean(fit.split) } : {}), wholeChapter: true },
    };
}

// Is this chapter (same version) the one on air, as a whole chapter? Then a
// verse of it only moves the slide on air. version2: the second edition
// asked for now (none: null); how: the grouping (a chapter sent before
// 2026-10-22 had one verse a slide); look: the church's display now
// (lookDefaults(…).bible; none = not compared). The chapter on air with
// another second edition, grouping, reference line or place for the second
// edition is sent again rather than moved, so a send never keeps what the
// bar changed while the screens were locked.
const refMode = (v) => v || "full";
// fit: the theme's measure (chapterOf): a chapter cut for another theme
// (its size, capitals, Quando não cabe) is sent again too.
export const chapterOnAir = (onAir, { book, chapter, version, version2 = null, how = "1", look = null, fit = null }) => Boolean(onAir && onAir.ref?.wholeChapter && onAir.ref.book === book && Number(onAir.ref.chapter) === Number(chapter) && onAir.ref.version === version
    && (onAir.ref.version2 || null) === (version2 && version2 !== version ? version2 : null)
    && howOf(onAir.ref.how) === howOf(how)
    && (!fit?.limit || (onAir.ref.limit === fit.limit && Boolean(onAir.ref.split) === Boolean(fit.split)))
    && (!look || (refMode(onAir.style?.ref_line) === refMode(look.ref_line) && (!onAir.ref.version2 || (onAir.style?.pair || "side") === (look.pair || "side")))));

// -- The bar under the Bíblia's No ar screen, on what is on air (owner
// 2026-10-22, as in Holyrics: its changes reach the screens at once).

// What each slide shows: `begins`, the verses its text marks, and `on`, those
// and, on a later piece of a verse cut in pieces, the one that goes on from
// the piece before. The slide's own marks say both; one saved without them is
// read by its label ("v. 16 (2/3)"; verseMarks.js).
function versesOn(slides) {
    let last = null;
    return (slides || []).map((s) => {
        const segs = verseSegments(s?.text, s?.marks || s?.label);
        const begins = segs.filter((x) => x.n !== null).map((x) => x.n);
        const goesOn = last !== null && segs[0].n === null && /\(([2-9]|\d\d+)\/\d+\)$/.test(s?.label || "");
        const on = s?.marks ? verseNumbers(s.text, s.marks) : goesOn ? [last, ...begins] : begins;
        last = on.at(-1) ?? null;
        return { on, begins };
    });
}

// The verses on the slide on air (the reading and Versículos mark them).
export const airVerses = (content) => versesOn(content?.slides)[content?.index]?.on ?? [];

// The verse the slide on air starts with: its first verse mark, else the
// verse it goes on with (a later piece), else null.
export const airVerse = (content) => {
    const s = versesOn(content?.slides)[content?.index];
    return s?.begins[0] ?? s?.on[0] ?? null;
};

// What the Bíblia can rebuild of the passage on air: a whole chapter, or a
// range the Bíblia sent (its ref keeps the verses, nums) — { book, chapter,
// version, nums (null = the chapter), verse }; null for anything else (a
// passage of the Setlist keeps its slides).
export function airPassage(content) {
    const r = content?.kind === "bible" ? content.ref : null;
    if (!r?.book || !r.chapter || !r.version) return null;
    const nums = r.wholeChapter ? null : Array.isArray(r.nums) && r.nums.length ? r.nums.map(Number) : undefined;
    if (nums === undefined) return null;
    return { book: r.book, chapter: Number(r.chapter), version: r.version, nums, verse: airVerse(content) ?? nums?.[0] ?? 1 };
}

// The slide verse n starts on, else the one whose label spans it (a number
// the edition leaves out), else the first one past it, else the last.
const spans = (slide, n) => { const nums = numsFromLabel(/^v\. ([\d,–]+)/.exec(slide?.label || "")?.[1]); return n >= nums[0] && n <= nums.at(-1); };
export function slideWithVerse(slides, n) {
    const marks = versesOn(slides).map((x) => x.begins);
    const at = marks.findIndex((m) => m.includes(n));
    if (at >= 0) return at;
    const held = slides.findIndex((s) => spans(s, n));
    if (held >= 0) return held;
    const past = marks.findIndex((m) => m.length && m[0] > n);
    return past >= 0 ? past : Math.max(0, slides.length - 1);
}

// The passage on air rebuilt as `slides`: the slide of `verse`, and as many
// pieces into it as the screen was (its last piece when it takes fewer now),
// so a verse cut in pieces does not start again when only the bar changed.
export function rebuiltIndex(content, slides, verse) {
    let i = slideWithVerse(slides, verse);
    if (airVerse(content) !== verse) return i;
    const on = versesOn(slides);
    for (let left = content.index - slideWithVerse(content.slides, verse); left > 0 && on[i + 1]?.on[0] === verse; left--) i++;
    return i;
}

// The verse of a chapter to start from: n, else the first one past it (an
// edition that numbers the chapter otherwise), else the last.
export const verseNear = (verses, n) => (verses.find((v) => v.number >= n) || verses[verses.length - 1])?.number ?? null;

// The style on air with the reference line and the second edition's place
// the bar asks for now (look: lookDefaults(…).bible); the rest stays.
export function airStyle(style, look, hasPair) {
    const out = { ...(style || {}) };
    delete out.ref_line;
    delete out.pair;
    if (look?.ref_line) out.ref_line = look.ref_line;
    if (hasPair && look?.pair) out.pair = look.pair;
    return out;
}
