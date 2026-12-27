// Marcar os tempos › Slide em branco and Depois da letra (owner 2026-12-26,
// request 2): a slide with no words — [Instrumental] alone in the lyrics — takes
// the lyrics off the screens while the sound and the background go on. The
// last one, after the last words, is the list's row "Depois da letra"
// (afterSlide in slideDraft.js): no number, not in the count of slides, and with no
// time it waits for the end of the sound (followStarts, lyricSync.js). The
// Fim is another thing: where the SOUND ends. What the page may do and what
// it says, pure (blankSlide.test.mjs); the page is SyncView.jsx.
import { fmtTime, indexAt } from "./lyricSync.js";
import { isBlank, againTimes, lineTimes } from "./slideDraft.js";
import { lineStops } from "./slideLines.js";

const isMark = (v) => Number.isFinite(v);
const secs = (v) => fmtTime(v).slice(0, -3);

// What "Slide em branco aqui" and the right click write, the first by default.
export const PARTS = ["Instrumental", "Ministração", "Solo", "Interlúdio"];
// Nobody takes the words off within this of their coming in: the key pressed twice.
export const JUST_IN = 0.5;

const early = (k, row = 0) => `${row ? `A ${row + 1}ª linha do slide ${k + 1}` : `O slide ${k + 1}`} acabou de entrar: toque até onde a letra deve sair e aperte de novo.`;
export const BLANK_HERE = "Aqui já está em branco.";
const MARK_FIRST = "Marque um slide antes.";

// "Slide em branco aqui" at `t`: after the slide playing then. A slide with no
// words that comes next anyway (Depois da letra too) takes the time instead of a second one.
// `intro`: what the screens show before the first slide ("" = the background).
// -> { set: k } | { insert: k } | { say }
export function blankAt(draft, t, { intro = "" } = {}) {
    const ats = draft.map((s) => s.at);
    if (!ats.some(isMark)) return { say: MARK_FIRST };
    const k = indexAt(ats, t);
    if (k < 0) return { say: intro ? "Antes do 1º slide vale a Intro, no alto da lista." : "As telas já mostram só o fundo." };
    if (isBlank(draft[k])) return { say: BLANK_HERE };
    if (t - ats[k] < JUST_IN) return { say: early(k) };
    return draft[k + 1] && isBlank(draft[k + 1]) ? { set: k + 1 } : { insert: k + 1 };
}

// The lyrics leaving at `t` for good (Espaço after the last slide, Aqui on
// Depois da letra): "" when they can, else why not. `after`: that row's slide (-1: none yet).
// `step`: in Karaokê, how many lines light together (lineStep): the last one marked counts too.
export function leaveWhy(draft, t, after = -1, step = 0) {
    const ats = draft.map((s, i) => (i === after ? null : s.at));
    const last = ats.findLastIndex(isMark);
    if (last < 0) return MARK_FIRST;
    if (t < ats[last]) return `O slide ${last + 1} entra em ${secs(ats[last])}: toque até onde a letra deve sair.`;
    // Still being repeated then: the last time it is sung with a mark. (The row's own time does not hide one.)
    const open = after < 0 ? draft : draft.map((s, i) => (i === after ? { ...s, at: null } : s));
    const again = againTimes(open)[last];
    const i = again.findLastIndex(isMark);
    if (i >= 0 && t < again[i]) return `A ${i + 2}ª vez do slide ${last + 1} entra em ${secs(again[i])}: toque até onde a letra deve sair.`;
    const first = open.slice(0, last).reduce((n, s) => n + s.lines.length, 0);
    const lines = lineTimes(open).slice(first, first + open[last].lines.length);
    const row = step ? lineStops(open[last], step).findLast((r) => isMark(lines[r])) : 0;
    if (t < lines[row]) return `A ${row + 1}ª linha do slide ${last + 1} entra em ${secs(lines[row])}: toque até onde a letra deve sair.`;
    return t - lines[row] < JUST_IN ? early(last, row) : "";
}

// The stretches with no lyrics, hatched on the timeline: each marked slide with no
// words up to the next mark, the last one up to `until`.
export function blankSpans(draft, until) {
    const marked = draft.filter((s) => isMark(s.at));
    return marked.flatMap((s, i) => {
        const to = marked[i + 1]?.at ?? until;
        return isBlank(s) && to > s.at ? [{ from: s.at, to }] : [];
    });
}

// ---------- The words ----------

// The row Depois da letra. `live`: no file, the band plays.
export const afterWords = (at, { live = false } = {}) => (isMark(at) ? `A letra sai em ${secs(at)}` : live ? "A letra fica até o fim" : "A letra fica até o som acabar");
// On the picture, over a slide with no words.
export const blankWords = (live) => (live ? "Em branco" : "Em branco: o som continua");
// The button Gravar while it records: slide `k` next, one of its repetitions
// (`again`, 0 the 2nd time, of `count` times), a line inside it (Karaokê: `row`
// of `rows`; the first one is the slide), or Depois da letra.
export const recWords = (k, { after = false, again = null, count = 0, row = 0, rows = 0 } = {}) => (after ? "Gravando · Espaço tira a letra" : `Gravando · slide ${k + 1}${again !== null ? ` · vez ${again + 2} de ${count}` : row ? ` · linha ${row + 1} de ${rows}` : ""}`);
export const recHelp = ({ after = false, live = false, again = null, row = 0 } = {}) => (after ? `Espaço tira a letra${live ? "" : ", o som continua"} · Esc para` : `Espaço marca${again !== null ? ` a ${again + 2}ª vez` : row ? ` a ${row + 1}ª linha` : ""} · ↓ pula para o próximo slide · Esc para`);

// Gravar goes on from the gold: from the line (`row`) or the repetition (`again`) of
// its slide, or from the slide's entry while that has no time (nothing in it can
// have one before). The button says where, in the words of the recording. `repeats`:
// after the slide itself comes its 2nd time (no line of its own to mark between).
export const recFrom = (slide, { again = null, row = 0 } = {}) => (isMark(slide?.at) ? { again, row } : { again: null, row: 0 });
export const recFromWords = (k, { after = false, again = null, row = 0 } = {}) => (after ? "Gravar onde a letra sai" : `Gravar a partir do slide ${k + 1}${again !== null ? ` · vez ${again + 2}` : row ? ` · linha ${row + 1}` : ""}`);
export const recFromHelp = ({ after = false, live = false, again = null, step = 0, repeats = false } = {}) => (after ? `Toca, e o Espaço tira a letra${live ? "" : ", o som continua"}`
    : `Toca e, a cada Espaço, marca o começo de ${again !== null || repeats ? "uma vez e pula para a próxima" : step === 1 ? "uma linha e pula para a próxima" : step ? "duas linhas e pula para as próximas" : "um slide e pula para o próximo"} · as marcas por onde a gravação passa dão lugar às novas`);

// The gold (or the recording) on line `v` when a slide with no words goes in at
// line `line` of the `n` there are: it goes with its slide. One put in at the
// end is Depois da letra itself (line `n` while that row has no slide): it stays.
export const goldPast = (v, line, n) => (v !== null && v >= line && line < n ? v + 1 : v);

// The band once the recording reached its end or the lyrics got a time to
// leave (`at`). A Fim (`end`) marked to take the lyrics off, as it was the only
// way until 2026-12-26, still takes the sound (`cuts`: endCuts): `endOff` offers
// Tirar o Fim, as for one that comes before the lyrics leave.
// `all`: every slide has a time. -> { title, text, endOff }
export function leftBand({ at = null, end = null, live = false, all = true, cuts = false }) {
    const title = all ? "Tudo marcado" : "Depois da letra";
    if (!isMark(at)) return { title, text: "Toque e confira. Uma fora do lugar: − / +, Aqui ou arraste a marca.", endOff: false };
    const out = `A letra sai em ${secs(at)}`;
    if (live) return { title, text: `${out}.`, endOff: false };
    if (isMark(end) && (cuts || end < at)) return { title, text: `${out}. O Fim em ${secs(end)} ainda tira o som.`, endOff: true };
    if (isMark(end)) return { title, text: `${out} e o som no Fim, em ${secs(end)}.`, endOff: false };
    return { title, text: `${out} e o som vai até o fim do arquivo.`, endOff: false };
}

// That Fim is said until it is answered (Tirar o Fim, Manter o Fim), whatever
// mark is touched meanwhile: only the Fim that came with the page or its file
// (`was.end`, null once answered) while the lyrics got another time to leave here (`at`,
// `was.at` as the page opened). One set here, typed or dragged is a choice, and a
// song saved with both is not asked about at every opening.
export const endCuts = ({ at, end, was }) => isMark(at) && isMark(end) && end === was.end && at !== was.at;

// One band over the timeline at a time (owner 2026-12-26): what waits for an
// answer first, then what is being done, then what is only said. `on`: which there are.
const BANDS = ["crop", "sug", "aligned", "run", "cutsNow", "swap", "endOff", "oneSlide", "cuts", "left", "moved", "split"];
export const bandOf = (on) => BANDS.find((id) => on[id]) || null;
