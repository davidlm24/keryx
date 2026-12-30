// The controle remoto's page (/Remote, a phone on the church Wi-Fi): what it
// shows, worked out from the live state (over SSE) and the console's `state`
// (shared/remoteProtocol.json). Pure, so node --test checks it; the page
// (src/pages/RemoteView.jsx) only draws it.
import PROTOCOL from "../../../shared/remoteProtocol.json" with { type: "json" };
import { activitySteps, revealStep, livePosition, mainLayer, toolTime } from "../../../shared/live-state.mjs";
import { captionParts, airFor, textHidden, TEXT_HIDDEN } from "../console/caption.js";
import { playerLayer, playedOut, videoSwap, clock } from "../console/player.js";
import { followLabel, followAction } from "../console/followWords.js";
import { typeLabel, typeIcon } from "../console/setlistTypes.js";
import { readQuickRef } from "../console/quickRef.js";
import { bibleBooks, BIBLE_VERSIONS, formatReference } from "../bibleBooks.js";
import { REVEAL_WORDS } from "../revealWords.js";
import { verseSegments } from "../verseMarks.js";
import { PEDIDO_MAX } from "../console/pedidoMax.js";

const { messages } = PROTOCOL;

// Nothing from the computer for this long (live frames and the hb every
// 10 s): the link is dead, whatever the socket says.
export const STALE_MS = 25000;
// How often the phone asks for `state` while it is on screen.
export const STATE_EVERY_MS = 20000;
// The Desfazer after Encerrar tudo, as on the console.
export const UNDO_MS = 8000;

// The sections this console runs. A version 1 console sends no caps: it
// runs only what the old page did (slides, Tela preta/Logo, the Setlist, a
// verse; tocar/pausar is its `play`, see isV1).
const V1_CAPS = ["live", "setlist", "bible"];
export const isV1 = (state) => Boolean(state) && !Array.isArray(state.caps);
export function capsOf(state) {
    if (!state) return new Set();
    return new Set(Array.isArray(state.caps) ? state.caps : V1_CAPS);
}
// An action the console runs (its cap there; `state` always).
export const canRun = (caps, action) => {
    const cap = PROTOCOL.actions[action]?.cap;
    return Boolean(PROTOCOL.actions[action]) && (!cap || caps.has(cap));
};

// R reads, S puts on air, T takes off (per value of one arg where the
// contract says so).
export function kindOf(action, args = {}) {
    const a = PROTOCOL.actions[action];
    if (!a) return null;
    return (a.kindBy && a.kindBy.cases[String(args?.[a.kindBy.arg])]) || a.kind;
}
// Whether a control may be pressed now. Locked screens refuse whatever puts
// something on air; a dead link too (the tap would go nowhere, or land late),
// while Tela preta, Logo, Limpar and Encerrar stay: an emergency is tried.
export function allowed(action, args, { stale = false, locked = false } = {}) {
    const kind = kindOf(action, args);
    if (kind !== "S") return true;
    return !stale && !locked;
}

// The sticky header: what the screens show, its colour, and one chip per
// layer on air with its Tirar.
//   tone: "air" (red) | "amber" (Tela preta, Logo, Texto oculto, locked) | "grey" (nothing, or no link)
const CONTENT_LABEL = { lyrics: "Letra", bible: "Bíblia", text: "Texto", presentation: "Apresentação" };
const MEDIA_LABEL = { video: "Vídeo", image: "Imagem", gif: "Imagem", pdf: "PDF", powerpoint: "Apresentação", youtube: "YouTube", audio: "Áudio" };
const TOOL_LABEL = { clock: "Relógio", stopwatch: "Cronômetro", timer: "Timer", freetext: "Texto livre" };
export function airHeader(live, { stale = false, now = Date.now() } = {}) {
    const { title, pos } = captionParts(live);
    const screen = live?.screen || "show";
    const hidden = textHidden(live);
    const covered = screen === "black" || screen === "logo" || hidden;
    const onAir = Boolean(title) && title !== "nada" && !covered;
    const locked = Boolean(live?.locked);
    const tone = stale ? "grey" : covered || locked ? "amber" : onAir ? "air" : "grey";
    const chips = [];
    const chip = (key, label, action, args = {}, amber = false) => chips.push({ key, label, action, args, amber });
    if (live) {
        if (screen === "black") chip("black", "Tela preta", "black", { on: false }, true);
        if (screen === "logo") chip("logo", "Logo", "logo", { on: false }, true);
        if (live.content) chip("content", CONTENT_LABEL[live.content.kind] || "Texto", "off", { layer: "content" });
        if (live.media) chip("media", MEDIA_LABEL[live.media.kind] || "Mídia", "off", { layer: "media" });
        if (live.video) chip("video", "Telas de vídeo", "off", { layer: "video" });
        if (live.audio) chip("audio", "Áudio", "off", { layer: "audio" });
        if (live.tool) chip("tool", TOOL_LABEL[live.tool.mode] || "Timer", "off", { layer: "tool" });
        if (live.communication) chip("communication", "Aviso", "off", { layer: "communication" });
        if (live.alert) chip("alert", "Aviso rápido", "alertClear");
    }
    return {
        tone,
        title: screen === "black" ? "Tela preta" : screen === "logo" ? "Logo na tela" : hidden ? TEXT_HIDDEN : onAir ? title : "Nada no ar",
        pos: onAir ? pos : "",
        since: onAir && !stale ? airFor(live, now) : "",
        chips,
        locked,
    };
}

// The banner under the header, at most one: no link, an outcome unknown,
// the screens locked.
export function bannerOf({ stale = false, unknown = false, locked = false, canUnlock = true } = {}) {
    if (stale) return { tone: "grey", text: "Sem sinal do computador. Os envios ficam desligados até voltar; Tela preta, Logo e Limpar continuam.", refresh: true };
    if (unknown) return { tone: "amber", text: messages.unknownOutcome, refresh: true };
    // The banner itself unlocks (held), where it says so (audit 2026-11-28, HEUR-012).
    if (locked) return { tone: "amber", text: `Telas travadas: nada novo vai ao ar. Tela preta, Logo e Limpar continuam. ${canUnlock ? "Segure para destravar." : "Destrave em Saídas, no computador."}`, unlock: canUnlock, refresh: false };
    return null;
}

// What a slide says on the phone: its text, else its label (a PDF's
// "Página 3"), else that it is a picture; a blank one, a part with no lyrics,
// "Instrumental · em branco" (owner 2026-12-26).
const isBlank = (slide) => Boolean(slide?.label) && !String(slide.text || "").trim() && !slide.image_url;
export const slideText = (slide) => String(slide?.text || "").trim() || (isBlank(slide) ? `${slide.label} · em branco` : slide?.label || (slide?.image_url ? "Imagem" : ""));

// Ao vivo's cards and arrows from the content on air. reveal: false, or what
// → does there instead of changing slide (REVEAL_WORDS).
//   -> { has, index, count, now, next, reveal }
export function slideInfo(content) {
    const slides = content?.slides || [];
    if (!slides.length) return { has: false, index: 0, count: 0, now: "", next: "", reveal: false };
    const index = content.index || 0;
    const cur = slides[index];
    // An activity not fully revealed: → reveals it before changing slide.
    const reveal = activitySteps(cur) > revealStep(content, index) && (REVEAL_WORDS[cur.activity.kind] || REVEAL_WORDS.choice);
    return { has: true, index, count: slides.length, now: slideText(cur), next: slides[index + 1] ? slideText(slides[index + 1]) : "", reveal };
}
// What covers the slides on air: the church sees this, the slides wait under
// it (DEZ-289); "" while they show. A clip of the video channel covers them,
// one sent before them too (clipOver.js), unless the song came with it: a send
// is one change, so its clip and its lyrics went up at the same moment.
export function coverOf(live) {
    const main = mainLayer(live);
    if (main === "black") return "Tela preta";
    if (main === "logo") return "Logo";
    if (!live?.content) return "";
    if (textHidden(live)) return TEXT_HIDDEN;
    if (main === "content") return live.video && live.video.shownAt !== live.content.startedAt ? "Vídeo" : "";
    return main === "tool" ? TOOL_LABEL[live.tool.mode] : main === "media" ? MEDIA_LABEL[live.media.kind] || "Mídia" : "Aviso";
}

// The No ar bar under every tab but Ao vivo (Rodada Q, S5 = A): ⏮ · the
// slide on air and its place, the next under it · ⏭; null with nothing on
// air. The arrows only while slides are on air; with none the line is what
// the header says (a video, a picture, Tela preta), and over slides the one
// waiting under it.
//   -> null | { tone, now, pos, next, arrows, reveal }
const oneLine = (text) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).join(" / ");
export function nowBarInfo(live) {
    if (!live) return null;
    const h = airHeader(live);
    if (!h.chips.length) return null;
    const s = slideInfo(live.content);
    if (!s.has || coverOf(live)) return { tone: h.tone, now: h.title, pos: h.pos, next: s.has && live.screen === "show" ? `Por baixo: ${oneLine(s.now)}` : "", arrows: s.has, reveal: false };
    const title = live.content.title || "Texto";
    return {
        tone: h.tone,
        now: oneLine(s.now) || title,
        pos: s.count > 1 ? `${s.index + 1}/${s.count}` : "",
        next: s.reveal ? `Próximo: ${s.reveal[0]}` : s.next ? `Próximo: ${oneLine(s.next)}` : title,
        arrows: true,
        reveal: s.reveal && s.reveal[1],
    };
}
// Whether anything is on air (a layer, Tela preta, the Logo): the dock's
// arrows, Limpar and Encerrar only mean something then.
export const onAirNow = (live) => airHeader(live).chips.length > 0;

// Apresentar (owner 2026-10-28, M3 = A): every slide of the item on air as a
// big card, its whole text; the one on air, the next, those already shown.
//   -> [{ i, label, text, state: "air" | "next" | "past" | "" }]
export function presentRows(content) {
    const slides = content?.slides || [];
    const at = content?.index || 0;
    return slides.map((s, i) => ({
        i,
        label: [String(s.label || "").trim(), String(i + 1)].filter(Boolean).join(" · "),
        // The name is already the card's label.
        text: isBlank(s) ? "em branco" : slideText(s) || `Slide ${i + 1}`,
        state: i === at ? "air" : i === at + 1 ? "next" : i < at ? "past" : "",
    }));
}

// Controls on the page (owner 2026-11-08, "mais simples" N7 = A): the
// passage on air controls itself from the Bíblia — the chapter open on the
// phone is the one on air, so each verse knows its slide (the slides' "v. 14"
// / "v. 14,16–17" labels, a cut one's verse on the "(2/3)" it starts on) and a tap
// goes there. null when another chapter (or nothing of the Bíblia) is on air.
//   -> null | { at, slideOf(n), stateOf(n) -> "air" | "next" | null }
// "14,16–17" -> [[14, 14], [16, 17]].
const verseRuns = (text) => String(text || "").split(",").map((p) => p.split(/[–-]/).map(Number)).filter(([a]) => a > 0).map(([a, b = a]) => [a, b]);
const labelRuns = (slide) => verseRuns(/^v\.\s*([\d,\s–-]+)/.exec(String(slide?.label || ""))?.[1]);
export function bibleOnAir(content, ref) {
    const r = content?.ref;
    if (!r || !ref?.chapter || content?.kind !== "bible") return null;
    if (String(r.book || "") !== String(ref.book || "") || Number(r.chapter) !== Number(ref.chapter)) return null;
    const slides = content.slides || [];
    const at = content.index || 0;
    const of = new Map();
    const begins = slides.map((s) => verseSegments(s?.text, s?.marks || s?.label).map((x) => x.n));
    const has = (i, n) => begins[i].includes(n);
    slides.forEach((sl, i) => {
        for (const [from, to] of labelRuns(sl)) for (let n = from; n <= to; n += 1) if (!of.has(n) || (has(i, n) && !has(of.get(n), n))) of.set(n, i);
    });
    if (!of.size) return null;
    // The last verse of the slide on air begun by then: a later piece goes on
    // with it, and one that starts only further on is not on air yet.
    let on = null;
    const runs = labelRuns(slides[at]);
    of.forEach((i, n) => { if (i <= at && has(i, n) && runs.some(([a, b]) => n >= a && n <= b)) on = n; });
    const slideOf = (n) => (of.has(n) ? of.get(n) : null);
    return { at, slideOf, stateOf: (n) => (slideOf(n) === at || n === on ? "air" : slideOf(n) === at + 1 ? "next" : null) };
}
// What the dock's arrows say: the verses of a passage ("v. 14" / "v. 16"),
// else Anterior / Próximo.
export function arrowLabels(content) {
    const slides = content?.slides || [];
    const at = content?.index || 0;
    const verse = (i) => { const [run] = labelRuns(slides[i]); return run ? `v. ${run[0]}` : ""; };
    const bible = content?.kind === "bible";
    return { prev: (bible && at > 0 && verse(at - 1)) || "Anterior", next: (bible && at + 1 < slides.length && verse(at + 1)) || "Próximo" };
}

// The dock's two sides (M2 = A): Letra while slides are on air, Player while
// the console's player has something. The side the operator chose stays
// while it still means something; else slides first, then the player.
//   -> { letra, player, mode: "letra" | "player" }
export function dockModes(live, chosen = null) {
    const letra = slideInfo(live?.content).has && live?.screen !== "black" && live?.screen !== "logo";
    const player = Boolean(playerLayer(live) && live[playerLayer(live)]);
    const can = { letra, player };
    const mode = chosen && can[chosen] ? chosen : letra ? "letra" : player ? "player" : "letra";
    return { letra, player, mode };
}

// Encerrar's state on the phone (M5): "off" with nothing on air, "arm" while
// something is, "done" for the UNDO_MS after the phone's own Encerrar tudo
// when the console can put it back (left: the seconds of Desfazer).
//   ended: { at, undo } of the last Encerrar this phone ran, or null.
export function endState({ live, ended = null, now = Date.now(), canUndo = false }) {
    const left = ended?.undo && canUndo ? Math.min(UNDO_MS / 1000, Math.ceil((ended.at + UNDO_MS - now) / 1000)) : 0;
    if (left > 0) return { state: "done", left };
    return { state: live && onAirNow(live) ? "arm" : "off", left: 0 };
}

// The Bíblia verse by verse (M4 = A): each verse of the chapter with how it
// is marked, the ends of the range "sel", inside it "in" (a list typed,
// "28,38-39": each of its ranges).
//   verses: the chapter from bibleFind { whole: true }, [{ n, text }]
export function verseRows(verses, ref) {
    const s = ref?.verseStart ?? null;
    const runs = ref?.verses ? verseRuns(ref.verses) : s == null ? [] : [[s, ref.verseEnd ?? s]];
    return (verses || []).map((v) => {
        const run = runs.find(([a, b]) => v.n >= a && v.n <= b);
        return { n: v.n, text: v.text, mark: !run ? "" : run.includes(v.n) ? "sel" : "in" };
    });
}

// The slides sheet: one row per slide, the first line as its title.
export function slideRows(content) {
    return (content?.slides || []).map((s, i) => {
        const lines = slideText(s).split("\n").map((l) => l.trim()).filter(Boolean);
        return { i, title: lines[0] || `Slide ${i + 1}`, sub: lines.slice(1).join(" · "), air: i === (content.index || 0) };
    });
}

// The player card: the layer the console's player shows, where it is, its
// volume, and the eye (a video on the projector can leave it and keep its
// sound). null when nothing plays.
export function playerInfo(live, now = Date.now()) {
    const layer = playerLayer(live);
    const item = layer ? live[layer] : null;
    if (!item) return null;
    const pb = item.playback || {};
    const list = item.playlist;
    const swap = videoSwap(live, layer);
    return {
        layer,
        kind: item.kind,
        title: item.title || MEDIA_LABEL[item.kind] || "Mídia",
        at: clock(livePosition(pb, now)),
        length: item.duration ? clock(item.duration) : "",
        pct: item.duration ? Math.min(100, Math.max(0, (livePosition(pb, now) / item.duration) * 100)) : 0,
        // A file that played out waits for Tocar, as on the console's player.
        paused: Boolean(pb.paused) || playedOut(live, layer),
        volume: Math.round((pb.volume ?? 1) * 100),
        list: list && list.length > 1 ? `${(item.playlistIndex ?? 0) + 1}/${list.length}` : "",
        swap: swap ? { disabled: Boolean(swap.disabled), title: swap.title, sound: swap.action === "showVideo" } : null,
    };
}
// Volume in steps of 10 % (owner's pick: no slider on the phone).
export function volumeStep(volume, delta) {
    const v = Math.round((Number(volume) || 0) / 10) * 10 + delta;
    return Math.max(0, Math.min(100, v));
}

// Letra automática, when the song on air has one.
export function followInfo(content) {
    const f = content?.follow;
    if (!f) return null;
    return { label: followLabel(f), action: followAction(f), paused: Boolean(f.paused) };
}

// A timer on air (the one − / + adjust); a stopwatch shows its time only.
export function timerInfo(live, now = Date.now()) {
    const t = live?.tool;
    if (!t || (t.mode !== "timer" && t.mode !== "stopwatch")) return null;
    return { mode: t.mode, text: clock(toolTime(t, now) / 1000), adjust: t.mode === "timer" };
}

// The Setlist as the phone lists it: sections as headers, each item with
// its kind, time and length, and which one is on air, next, or was the last
// sent (on air no more: after Esc, or something else went on).
export const STATUS_TEXT = { missing: "Arquivo não encontrado", syncing: "Baixando…", blocked: "Preparando páginas" };
// A presentation's state in the console's words when it sends them
// ("Preparando páginas 3/12", or why the pages failed; Rodada H, HB).
const statusText = (st, progress) => (st === "blocked" && typeof progress === "string" && progress ? progress : STATUS_TEXT[st] || "");
const two = (n) => String(n).padStart(2, "0");
const clockAt = (seconds) => {
    const s = Math.round(seconds) % 86400;
    return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}`;
};
export function setlistRows(state, live = null) {
    const air = state?.airItemId || null;
    const next = state?.nextItemId || null;
    const sent = live?.session?.itemId || null;
    return (state?.items || []).map((it) => {
        if (it.section || String(it.type).toUpperCase() === "SECTION") return { id: it.id, section: true, title: it.title || "Seção" };
        const sub = [typeLabel(it.type), Number.isFinite(it.at) ? clockAt(it.at) : "", it.dur ? clock(it.dur) : ""].filter(Boolean).join(" · ");
        const st = it.st && it.st !== "ok" ? it.st : null;
        return {
            id: it.id,
            section: false,
            title: it.title || "Sem título",
            icon: typeIcon(it.type),
            sub,
            tag: it.id === air ? "air" : it.id === next ? "next" : !air && it.id === sent ? "last" : null,
            st,
            stText: st ? statusText(st, it.progress) : "",
        };
    });
}
export const TAG_TEXT = { air: "no ar", next: "próximo", last: "último" };

// Dragging a Setlist row by its grip (vistoria 2026-11-07, S1): where it
// lands is the number of other rows whose middle is above the dragged
// row's middle now (`mids`: each row's middle when the drag began) — the
// index setlist.move takes.
export function dragTarget(mids, from, center) {
    let to = 0;
    for (let j = 0; j < mids.length; j++) if (j !== from && mids[j] < center) to++;
    return to;
}
// How far row j moves aside while row `from` is held over `to`: the rows
// between give up the dragged row's pitch (its height and the gap).
export function dragShift(j, from, to, pitch) {
    if (j === from || from < 0) return 0;
    if (from < to && j > from && j <= to) return -pitch;
    if (to < from && j >= to && j < from) return pitch;
    return 0;
}

// Apresentar's strip (P1 = A): Item anterior and Próximo item in SETLIST
// order, as the console's Setlist footer. An older console sends no
// prevItemId: its Voltar (the last one sent, from the history) takes the
// place. -> { prev, next, prevWord } each { id, title, ok } | null
export function setlistStrip(state) {
    const items = state?.items || [];
    const find = (id) => {
        const it = id ? items.find((i) => i.id === id) : null;
        return it ? { id: it.id, title: it.title || "Sem título", ok: !it.st || it.st === "ok" } : null;
    };
    const ownPrev = state?.prevItemId !== undefined;
    return {
        prev: find(ownPrev ? state.prevItemId : state?.backItemId),
        next: find(state?.nextItemId),
        prevWord: ownPrev ? "Item anterior" : "Voltar",
        hasPrev: ownPrev || state?.backItemId !== undefined,
    };
}

// ---- Mídia (PR3b) ----------------------------------------------------------

// Mídia's chips: which `library` page each lists, and how its rows are sent
// (sendMedia's kind).
export const MEDIA_CHIPS = [
    { key: "songs", label: "Músicas", tab: "songs", send: "song", icon: "music" },
    { key: "video", label: "Vídeos", tab: "media", kind: "video", send: "media", icon: "film" },
    { key: "image", label: "Imagens", tab: "media", kind: "image", send: "media", icon: "image" },
    { key: "audio", label: "Áudios", tab: "media", kind: "audio", send: "media", icon: "volume" },
    { key: "pdf", label: "Slides", tab: "media", kind: "pdf", send: "media", icon: "presentation" },
    { key: "pieces", label: "Avisos", tab: "pieces", send: "piece", icon: "megaphone" },
    { key: "materials", label: "Escola", tab: "materials", send: "material", icon: "book" },
];
export const chipOf = (key) => MEDIA_CHIPS.find((c) => c.key === key) || MEDIA_CHIPS[0];
// Pages of 30 (the contract allows 50): a phone's screen and a half.
export const PAGE_SIZE = 30;
// The search waits for the typing to stop.
export const SEARCH_DEBOUNCE_MS = 250;

// The `library` args for a chip, a search and where the list is.
export function libraryArgs(key, q = "", skip = 0) {
    const c = chipOf(key);
    const args = { tab: c.tab, skip, limit: PAGE_SIZE };
    if (c.kind) args.kind = c.kind;
    const text = String(q || "").trim().slice(0, PROTOCOL.actions.library.args.q.max);
    if (text) args.q = text;
    return args;
}
// The list as it grows: `key` is what it lists (chip and search). A page for
// another key (an answer late after the search changed) or not continuing it
// (skip ≠ what is listed) is dropped.
export const emptyList = (key) => ({ key, rows: [], total: 0, ready: true, done: false });
export function joinPage(list, key, page) {
    if (!page || list.key !== key) return list;
    const skip = Number(page.skip) || 0;
    if (skip !== list.rows.length) return list;
    const rows = [...list.rows, ...(page.rows || [])];
    const total = Number(page.total) || 0;
    return { key, rows, total, ready: page.ready !== false, done: rows.length >= total || !(page.rows || []).length };
}
// A row as the phone lists it; a file missing, still downloading or a
// presentation still being prepared cannot be picked.
export function mediaRow(row) {
    const st = row.st && row.st !== "ok" ? row.st : null;
    return {
        id: row.id,
        title: row.title || "Sem título",
        sub: [row.sub, row.dur ? clock(row.dur) : ""].filter(Boolean).join(" · "),
        thumb: typeof row.thumb === "string" && row.thumb.startsWith("/media/") ? row.thumb : null,
        st,
        stText: st ? statusText(st, row.progress) : "",
    };
}
// What sendMedia gets for a row of a chip (a video: on the projector or the
// video screens).
export function sendMediaArgs(key, id, toVideo = false) {
    const c = chipOf(key);
    return { kind: c.send, id, ...(c.key === "video" && toVideo ? { toVideo: true } : {}) };
}

// + Setlist (Rodada Q, `setlist.add`): what a chip's row adds at the end of
// the culto's Setlist; null for the avisos (the Setlist takes none).
const SETLIST_KIND = { song: "song", media: "media", material: "material" };
export function addToSetlistArgs(key, id) {
    const kind = SETLIST_KIND[chipOf(key).send];
    return kind && id ? { kind, id } : null;
}

// ---- Bíblia (PR3b) ---------------------------------------------------------

// The field: "jo 3 16", "Jo 3:16-18", "jo 3" (the console's quick jump
// rules, quickRef.js). -> { book, chapter, verseStart, verseEnd, verses? }
// (verses only for a list, "28,38-39") | null
export function fieldRef(text) {
    const r = readQuickRef(text);
    if (!r.book || !r.valid || !r.chapter) return null;
    const start = r.verseStart ?? null;
    return { book: r.book.name, chapter: r.chapter, verseStart: start, verseEnd: start == null ? null : r.verseEnd ?? start, ...(r.verses ? { verses: r.verses } : {}) };
}
// The book typed so far, before its chapter ("joã" → João), else null.
export const fieldBook = (text) => readQuickRef(text).book?.name || null;
// The picker's verses: a tap picks one, a tap on another makes the range,
// the next tap starts again; the same verse again lets it go (the chapter).
export function tapVerse(ref, verse) {
    const { verseStart: s, verseEnd: e } = ref;
    if (s != null && s === e && verse === s) return clearBibleSelection(ref);
    if (s != null && s === e) return { ...ref, verseStart: Math.min(s, verse), verseEnd: Math.max(s, verse) };
    return { ...clearBibleSelection(ref), verseStart: verse, verseEnd: verse };
}
// Once a selected passage was sent, the chapter's next taps are navigation
// again; leaving the old range marked made a tap extend it (HEUR-077).
export function clearBibleSelection(ref) {
    if (!ref) return ref;
    const { verses: _list, ...rest } = ref;
    return { ...rest, verseStart: null, verseEnd: null };
}
// What the field says for a picked reference ("João 3:16-18", "João 3").
export const refLabel = (ref) => (!ref ? "" : ref.chapter ? formatReference(ref) : ref.book);
// bibleFind / bibleSend args (the structured group of the contract's oneOf).
export function bibleArgs(ref, version = "") {
    const args = { book: ref.book, chapter: ref.chapter };
    if (ref.verseStart != null) { args.verseStart = ref.verseStart; args.verseEnd = ref.verseEnd ?? ref.verseStart; }
    if (ref.verses) args.verses = ref.verses;
    if (version) args.version = version;
    return args;
}
// bibleFind for the chapter read verse by verse (M4 = A): the marks are the
// phone's, so the chapter is asked once, whatever is marked.
export function chapterArgs(ref, version = "") {
    const args = { book: ref.book, chapter: ref.chapter, whole: true };
    if (version) args.version = version;
    return args;
}
// + Setlist for a passage: only with its verses (a chapter alone is 400:
// it would be the whole chapter).
export function biblePlanArgs(ref, version = "") {
    if (!ref?.chapter || ref.verseStart == null) return null;
    return bibleArgs(ref, version);
}
// The book grid: the Old and the New Testament, by their short names.
export const BIBLE_SECTIONS = [["Antigo Testamento", bibleBooks.slice(0, 39)], ["Novo Testamento", bibleBooks.slice(39)]];
export const bookOf = (name) => bibleBooks.find((b) => b.name === name) || null;
// The editions on offer: the one chosen on the computer first, then those
// installed there, then the ones read online.
export function bibleVersions(bible) {
    const installed = new Set(bible?.installed || []);
    // The church's own editions (installed from its file) after the list's.
    const ids = [...BIBLE_VERSIONS.filter((v) => installed.has(v.id) || v.online).map((v) => v.id), ...[...installed].filter((id) => !BIBLE_VERSIONS.some((v) => v.id === id))];
    const first = bible?.version && ids.includes(bible.version) ? [bible.version] : [];
    return [...first, ...ids.filter((id) => id !== bible?.version)].map((id) => ({ id, installed: installed.has(id) }));
}

// ---- The Equipe (Rodada Q PR4) ---------------------------------------------

// Which environment the page is: the role the console's `state` answers
// (the code that signed the phone in). Before the first answer the page
// waits a moment for it (RemoteView), then draws the Controle. An answer with
// a role this page does not know, or none, is no page (null).
const ROLES = ["control", "team", "pulpit"];
export const roleOf = (state) => (ROLES.includes(state?.role) ? state.role : null);

// O Púlpito (owner 2026-11-30, quadro 4 = C): what the preacher's phone shows
// from the live state — the slide on air big, its place, the next, and the
// line that says why the arrows are off.
//   -> { tone: "air" | "covered" | "idle", title, pos, text, empty, next,
//        arrows, covered, banner }
export function pulpitView(live, { stale = false, unknown = false } = {}) {
    const locked = Boolean(live?.locked);
    const banner = stale ? { tone: "grey", text: "Sem sinal do computador. Os slides voltam quando a conexão voltar.", refresh: true }
        : unknown ? { tone: "amber", text: messages.unknownOutcome, refresh: true }
        : locked ? { tone: "amber", text: "Telas travadas: os slides não mudam agora." } : null;
    const cover = coverOf(live);
    const covered = cover && `${cover} nas telas`;
    const content = live?.content;
    const s = slideInfo(content);
    if (s.has) {
        const label = String(content.slides[s.index]?.label || "").trim();
        const intro = Boolean(content.intro);
        return {
            tone: covered ? "covered" : "air",
            title: [content.title || "Texto", intro ? "Introdução" : isBlank(content.slides[s.index]) ? "" : label].filter(Boolean).join(" · "),
            pos: s.count > 1 ? `${s.index + 1}/${s.count}` : "",
            text: intro ? "" : s.now, // a blank slide's name too, so not in the title
            empty: intro ? "Introdução: a letra entra no próximo." : "",
            next: s.reveal ? `Próximo: ${s.reveal[0]}` : intro ? `Próximo: ${oneLine(s.now)}` : s.next ? `Próximo: ${oneLine(s.next)}` : "Último slide",
            arrows: true, covered, banner,
        };
    }
    const { title } = captionParts(live);
    const something = Boolean(title) && title !== "nada";
    return {
        tone: covered ? "covered" : "idle",
        title: something ? title : "Nada no ar",
        pos: "", text: "",
        empty: something ? "Sem slides para passar." : "Quando um slide for ao ar, ele aparece aqui.",
        next: "", arrows: false, covered, banner,
    };
}

// The tabs of each environment: [key, label, icon, cap], a bar at the bottom
// for both (owner 2026-11-08, "mais simples" N1 = A; replaced the ☰ of the
// 07/11 vistoria). The Controle opens on the Biblioteca (owner 2026-10-28,
// M1 = A: it never leaves it by itself); what is on air is "No ar" (the old
// Apresentar). The Equipe has three (N8: Chat — its pedidos inside —,
// Biblioteca, Setlist; no Bíblia, owner 2026-11-08) and never a projection.
export const CONTROL_TABS = [
    ["library", "Biblioteca", "media", "library"],
    ["present", "No ar", "monitor", "live"],
    ["bible", "Bíblia", "book", "bible"],
    ["setlist", "Setlist", "list", "setlist"],
    ["more", "Mais", "more", null],
];
export const TEAM_TABS = [
    ["chat", "Chat", "chat", "requests"],
    ["songs", "Biblioteca", "media", "library"],
    ["setlist", "Setlist", "list", null],
];
// The tabs a phone shows: its role's, those whose cap the console runs
// (all of them while no state came yet). role: the page drawn (the Equipe's
// before its first answer, so it never shows the Controle's tabs).
export function tabsFor(state, role = null) {
    const who = state ? roleOf(state) : role || "control";
    const tabs = who === "team" ? TEAM_TABS : who ? CONTROL_TABS : [];
    if (!state) return tabs;
    const caps = capsOf(state);
    return tabs.filter(([, , , cap]) => !cap || caps.has(cap));
}

// The Equipe's strip on top (no buttons, no Tirar): what is on air, its
// place, and that this phone only reads; with no answer from the computer,
// that, and Atualizar (owner 2026-12-22, mark 34 = A).
//   -> { tone, text, pos, refresh? }
export function teamStrip(live, { stale = false, unknown = false } = {}) {
    if (stale) return { tone: "grey", text: "Sem sinal do computador", pos: "", refresh: true };
    if (!live) return { tone: "grey", text: "Sem sinal do computador", pos: "só leitura" };
    if (unknown) return { tone: "amber", text: messages.unknownOutcome, pos: "", refresh: true };
    const h = airHeader(live);
    const on = h.title !== "Nada no ar";
    return { tone: h.tone, text: on ? `No ar · ${h.title}` : "Nada no ar", pos: [on ? h.pos : "", "só leitura"].filter(Boolean).join(" · ") };
}

// The sender's name, asked once and kept on the phone.
export const NAME_KEY = "keryx.remote.name";
const clip = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
// The fields' maxLength: the console's own (pedidoMax.js), and the sender's,
// which only this page asks.
export const PEDIDO_LIMITS = { from: 40, singer: PEDIDO_MAX.singer, song: PEDIDO_MAX.song, note: PEDIDO_MAX.note, link: PEDIDO_MAX.link, text: PEDIDO_MAX.chat };
export const cleanName = (value) => clip(value, PEDIDO_LIMITS.from);

// A YouTube link as typed ("youtu.be/abc…", "https://www.youtube.com/watch?v=…",
// a Shorts link) -> its id, or null when it is not YouTube's. What goes is
// the URL rebuilt from the id; the console rebuilds it again (and refuses
// anything else, 400).
const YT_ID = /^[\w-]{11}$/;
export function youtubeId(value) {
    const raw = String(value || "").trim();
    if (!raw || raw.length > PEDIDO_LIMITS.link) return null;
    let url;
    try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
    if (url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
    let id = null;
    if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com") id = url.searchParams.get("v") || (url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/) || [])[1];
    return id && YT_ID.test(id) ? id : null;
}
export const youtubeUrl = (value) => {
    const id = youtubeId(value);
    return id ? `https://www.youtube.com/watch?v=${id}` : null;
};
// The cover of a YouTube link (the console's Pedidos shows YouTube's too).
export const youtubeCover = (link) => {
    const id = youtubeId(link);
    return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null;
};

// The pedido sheet's fields -> request.send's args, within PEDIDO_LIMITS.
// mediaId (S15): a video or an audio picked in the sheet's Vídeos or Áudios;
// never beside a songId. -> { args } | { error, message }
export function pedidoArgs({ from, singer, song, songId, mediaId, note, link } = {}) {
    const name = cleanName(from);
    if (!name) return { error: "from", message: "Escreva o seu nome." };
    const title = clip(song, PEDIDO_LIMITS.song);
    // A YouTube link alone is a pedido too: the console names it from YouTube.
    if (!title && !String(link || "").trim()) return { error: "song", message: "Escreva o louvor, escolha da biblioteca ou cole um link do YouTube." };
    const args = { from: name };
    if (title) args.song = title;
    const who = clip(singer, PEDIDO_LIMITS.singer);
    if (who) args.singer = who;
    if (songId && new RegExp(PROTOCOL.idPattern).test(songId)) args.songId = songId;
    else if (mediaId && new RegExp(PROTOCOL.idPattern).test(mediaId)) args.mediaId = mediaId;
    const obs = String(note ?? "").trim().slice(0, PEDIDO_LIMITS.note);
    if (obs) args.note = obs;
    if (String(link || "").trim()) {
        const url = youtubeUrl(link);
        if (!url) return { error: "link", message: messages.notYouTube };
        args.link = url;
    }
    return { args };
}
// The composer -> chat.send's args. A link alone goes with a text of its
// own (the contract asks for one).
export function chatArgs({ from, text, link } = {}) {
    const name = cleanName(from);
    if (!name) return { error: "from", message: "Escreva o seu nome." };
    const args = { from: name, text: String(text ?? "").trim().slice(0, PEDIDO_LIMITS.text) };
    if (String(link || "").trim()) {
        const url = youtubeUrl(link);
        if (!url) return { error: "link", message: messages.notYouTube };
        args.link = url;
        if (!args.text) args.text = "Vídeo do YouTube";
    }
    if (!args.text) return { error: "text", message: "Escreva a mensagem." };
    return { args };
}
// The Equipe asks `requests` for each kind (its Pedidos and its Chat, S12)
// every 15 s, every 5 s for the chat while the Chat is open (the operator
// answers there), and right after a send; the newest page only.
// The other side of the phone (owner 2026-10-30, C = A): the sign-in page
// on that side (electron/lan.cjs codePage, ?role=), which asks for that
// side's own code — the Equipe never becomes the Controle without it.
export const SWAP_TO = { control: "/lan/remote-code?role=control", team: "/lan/remote-code?role=team" };

export const REQUESTS_EVERY_MS = 15000;
export const REQUESTS_CHAT_MS = 5000;
export const requestsEvery = (kind, chatOpen) => (kind === "chat" && chatOpen ? REQUESTS_CHAT_MS : REQUESTS_EVERY_MS);
const hhmm = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : `${two(d.getHours())}:${two(d.getMinutes())}`;
};
// The culto's messages as the phone lists them, oldest first: this phone's
// own (by its name) on the right as "Você"; the operator's (side
// "operator", S12/S14: a reply in the console's Chat, a pedido it noted) as
// "Operador" and "Anotado pelo operador"; a pedido says whether the operator
// saw to it. Everything is drawn as plain text (it came from phones).
const isMine = (r, mine) => Boolean(mine) && r.side !== "operator" && cleanName(r.from).toLowerCase() === mine;
// The Escolher da biblioteca sheet's tabs (S15 = A): Letras · Vídeos ·
// Áudios, each a chip of the Mídia's list (its library args and glyph).
export const PICK_CHIPS = ["songs", "video", "audio"].map((key) => ({ ...chipOf(key), label: { songs: "Letras", video: "Vídeos", audio: "Áudios" }[key] }));
// A pedido's glyph: the kind of its video or audio (requests' media), else a song.
const PEDIDO_GLYPH = { video: "film", youtube: "youtube", audio: "volume" };
export const pedidoGlyph = (r) => PEDIDO_GLYPH[r?.media] || "music";

export function messageRows(rows = [], me = "") {
    const mine = cleanName(me).toLowerCase();
    return rows.map((r) => {
        const own = isMine(r, mine);
        const op = r.side === "operator";
        const at = hhmm(r.at);
        const done = r.status === "done";
        const who = op ? "Operador" : own ? "Você" : r.from || "Equipe";
        return {
            id: r.id,
            kind: r.kind === "pedido" ? "pedido" : "chat",
            mine: own,
            operator: op,
            head: [who, at].filter(Boolean).join(" · "),
            // A pedido card's line on top.
            by: op ? "Anotado pelo operador" : own ? "Você pediu" : `Pedido de ${r.from || "Equipe"}`,
            at,
            text: String(r.text || ""),
            singer: String(r.singer || ""),
            song: String(r.song || ""),
            icon: pedidoGlyph(r),
            link: r.link || null,
            cover: r.link ? youtubeCover(r.link) : null,
            done,
            status: done ? "✓ Atendido" : op ? "" : own ? "Enviado · aguardando o operador" : "Aguardando o operador",
        };
    });
}

// What this phone has not seen yet (the Chat tab's gold dot, N8; both kinds:
// the pedidos and the messages): a row it did not send, newer than the last one it
// saw there (`seen`, an ISO time kept per kind in SEEN_KEY).
export const SEEN_KEY = "keryx.remote.seen";
// The Equipe's one conversation (owner 2026-11-08, N8): the pedidos and the
// chat of the culto in one thread, oldest first — the two pages of
// `requests` (each kind asked on its own, the contract unchanged) merged by
// when each was sent, the id breaking a tie. `more`: the computer keeps
// older ones than either page shows.
export function threadRows(pages = {}) {
    const rows = [...(pages.pedido?.rows || []), ...(pages.chat?.rows || [])];
    rows.sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")) || String(a.id || "").localeCompare(String(b.id || "")));
    const more = ["pedido", "chat"].some((k) => pages[k] && pages[k].total > (pages[k].rows || []).length);
    return { rows, more, ready: Boolean(pages.pedido || pages.chat) };
}
export function newestAt(rows = []) {
    return rows.reduce((m, r) => (String(r.at || "") > m ? String(r.at || "") : m), "");
}
export function hasUnseen(rows = [], seen = "", me = "") {
    const mine = cleanName(me).toLowerCase();
    return rows.some((r) => !isMine(r, mine) && String(r.at || "") > String(seen || ""));
}

// The Equipe's Setlist to read: the item on air marked and the next
// playable one after it. A song opens its lyrics.
const isSection = (it) => Boolean(it.section) || String(it.type).toUpperCase() === "SECTION";
export function teamSetlistRows(state) {
    const items = state?.items || [];
    const air = state?.airItemId || null;
    const at = air ? items.findIndex((it) => it.id === air) : -1;
    const next = at >= 0 ? items.slice(at + 1).find((it) => !isSection(it))?.id || null : null;
    return items.map((it) => {
        if (isSection(it)) return { id: it.id, section: true, title: it.title || "Seção" };
        return {
            id: it.id,
            section: false,
            title: it.title || "Sem título",
            icon: typeIcon(it.type),
            sub: typeLabel(it.type),
            // A song opens its lyrics when the console says which song it is.
            songId: String(it.type || "").toUpperCase() === "SONG" && it.songId ? it.songId : null,
            // Who sings, when the item came from a pedido (S13).
            singer: String(it.singer || "").trim(),
            tag: it.id === air ? "air" : it.id === next ? "next" : null,
        };
    });
}

// A song's lyrics on the phone (songText): the chords cut out of each line
// and shown above it (Cifra), or left out; a musicians' note ("// suave",
// chords.js) apart, always shown (the Equipe is the musicians).
// -> [{ name, lines: [{ chords, text, note }] }]
const CHORD = /\[([^\]\n]{1,12})\]/g;
const NOTE = /(^|[^:])\/\/(.*)$/;
export function lyricParts(song, { chords = false } = {}) {
    return (song?.parts || []).map((p) => ({
        name: String(p.name || "").trim(),
        lines: (p.lines || []).map((raw) => {
            const m = NOTE.exec(String(raw));
            const line = m ? String(raw).slice(0, m.index + m[1].length) : String(raw);
            const found = [...line.matchAll(CHORD)].map((c) => c[1]);
            const text = line.replace(CHORD, "").replace(/\s{2,}/g, " ").trim();
            return { chords: chords ? found.join("  ") : "", text, note: m ? m[2].trim() : "" };
        }).filter((l) => l.text || l.chords || l.note),
    })).filter((p) => p.lines.length);
}
export const hasChords = (song) => (song?.parts || []).some((p) => (p.lines || []).some((l) => /\[[^\]\n]{1,12}\]/.test(l)));
// "Pedras Vivas · Tom G"
export const songSub = (song) => [song?.artist, song?.key ? `Tom ${song.key}` : ""].filter(Boolean).join(" · ");
