// Setlist automática (owner 2026-10-20, Rodada N2, the mockup's marks: the
// switch in the Setlist header; with it on every item goes to the next
// unless the operator changes it; a countdown on the next row and a toast
// with Cancelar). Plain JS, so node --test can check it; the console's
// watcher is useSetlistAutoplay.js, the switch Service.autoplay, each item's
// choice ServiceItem.end_action, the pause Service.autoplay_gap (else the
// church's User.autoplay_gap).
import { airedAt, livePosition } from "../../../shared/live-state.mjs";
import { isSection, itemOnAir } from "./setlist.js";
import { clockLength, clockFollow } from "./player.js";
import { mediaOfFile, songForTake, takesOf } from "./mediaTakes.js";
import { playbackGone } from "./songStage.js";
import { listOf } from "../rowShape.js";

// What an item does when it ends, with the switch on. "" (and the old
// autoAdvance: true) = "next".
export const END_ACTIONS = ["next", "loop", "stop"];
export const END_LABEL = { next: "Ir para o próximo", loop: "Repetir", stop: "Parar" };
export const END_ICON = { next: "arrow-right", loop: "refresh", stop: "stop" };
export const END_TIP = { next: "Ao terminar: vai para o próximo", loop: "Ao terminar: repete", stop: "Ao terminar: para" };
export const endChoice = (item) => (END_ACTIONS.includes(item?.end_action) ? item.end_action : "next");
// What the item does now: its choice while the culto's switch is on, else
// nothing ("stop": the Setlist waits for the operator, as always). One that
// left the Setlist while on air (setlistPlace.js) has nothing to repeat.
export const endActionOf = (item, service) => (!service?.autoplay ? "stop" : item?.gone && endChoice(item) === "loop" ? "next" : endChoice(item));

// The pause before the next one goes on air (seconds): the culto's, else the church's.
export const GAPS = [0, 3, 5, 10];
export const gapLabel = (s) => (s ? `${s} s` : "Sem pausa");
// The pause as the Setlist's footer says it beside Autoplay (owner
// 2026-11-10: very short): "5s", "0s".
export const pauseWord = (s) => `${Number(s) || 0}s`;
export const gapOf = (service, prefs) => {
    const own = service?.autoplay_gap;
    if (own !== null && own !== undefined && own !== "" && GAPS.includes(Number(own))) return Number(own);
    const church = Number(prefs?.autoplay_gap);
    return GAPS.includes(church) && prefs?.autoplay_gap !== null && prefs?.autoplay_gap !== "" ? church : 5;
};

const TYPE = (item) => String(item?.type || "").toUpperCase();
// MATERIAL: an Escola material may be a video or a picture (stageFromMaterial).
const ON_PROJECTOR = new Set(["VIDEO", "IMAGE", "PDF", "POWERPOINT", "MATERIAL"]);
// The song's file, when it can play here: one that is gone (or still coming)
// went on air as its lyrics alone (songStage.js) and ends as a song with no media.
const fileOf = (song) => (playbackGone(song) ? null : song?.audio_url || null);
// The song as it went on air (`gone`: without its playback): a file that
// arrives while its lyrics are on air is not playing there, and its end, which
// never comes, would hold the Setlist.
export const songAsSent = (song, gone) => (song && playbackGone(song) !== gone ? { ...song, mediaMissing: gone, mediaSyncing: false } : song);
const hasMarks = (song) => listOf(song?.slides).some((s) => Number.isFinite(s?.start));

// Whether an item is heard: a video, an audio file, a song with its
// playback or clip. On the desktop the sound engine plays it, always
// (SoundEngine.jsx); in the browser preview the Projeção tab does, so with
// it closed the Setlist never moves on to (or from) one.
export function hasSound(item, song = null) {
    const t = TYPE(item);
    return t === "VIDEO" || t === "AUDIO" || (t === "SONG" && Boolean(fileOf(song)));
}

// Whether an item can end by itself: its file ends, or it has a duration.
// A song with marks and no media ends with its live clock (letra automática).
// false: "Sem duração: não avança sozinho" in its menu.
export function endsByItself(item, song = null) {
    const t = TYPE(item);
    if (t === "VIDEO" || t === "AUDIO") return true;
    if (t === "SONG" && (fileOf(song) || hasMarks(song))) return true;
    return Number(item?.duration) > 0;
}

// The song of a Setlist item with the version of its playback that plays: the
// one on air now (an item keeps what it started with), else the one it picked
// (ServiceItem.take_id, mediaTakes.js). The library's rows name the default's
// file, so an item on another version never ended. null = not a song.
export function itemSong(item, { songs = [], media = [], live = null } = {}) {
    if (TYPE(item) !== "SONG") return null;
    const song = songs.find((s) => s.id === item.contentId) || null;
    const file = song ? mediaOfFile(media, song.audio_url) : null;
    if (!file) return song;
    // An end from before this item was sent is another item's (the same song in another version).
    const ended = live?.ended?.at >= (live?.session?.itemAt || 0) ? live.ended.url : null;
    const urls = [live?.audio?.url, live?.video?.url, live?.media?.url, ended];
    const takes = takesOf(file);
    const playing = urls.map((u) => (u ? takes.find((t) => t.file_url === u)?.id : null)).find(Boolean);
    const take = playing || item.take_id;
    return take ? songForTake(song, file, take) : song;
}

// endsByItself by the version the item picked: the Setlist menu's "Sem
// duração", in the console and in a detached Setlist (one rule for both).
export const itemEndsAlone = (item, lists) => endsByItself(item, itemSong(item, lists));

// The layer playing the item's own file: [layer, item] or null. A media
// item by its Media id; a song by its playback or clip (the follow's url).
function itemMedia(live, item, song) {
    const t = TYPE(item);
    const own = item.contentId || null;
    if (t === "AUDIO") return own && live.audio?.id === own ? ["audio", live.audio] : null;
    if (ON_PROJECTOR.has(t)) {
        if (own && live.media?.id === own) return ["media", live.media];
        if (own && live.video?.id === own) return ["video", live.video];
        return null;
    }
    if (t === "SONG") {
        const url = songUrl(live, song);
        if (!url) return null;
        for (const k of ["video", "audio", "media"]) if (live[k]?.url === url) return [k, live[k]];
    }
    return null;
}
const songUrl = (live, song) => fileOf(song) || live?.content?.follow?.url || null;

// How close to the end counts as the end (a report can come a frame late).
export const END_SLACK = 0.25;

// The layer that shows the item (an audio's: that plays it); null while it is
// not on air. What is under it does not count: "Tocar todos" goes on under a
// timer or an aviso.
const shownBy = (live, item) => (!itemOnAir(live, [item]) ? null : TYPE(item) === "AUDIO" ? live.audio : live.tool || live.communication || live.media || live.content);

// When the item last went on air (the live clock, ms): sent from the Setlist
// (session.itemAt), or shown again from the Biblioteca or the search, which
// writes no session.item (DEZ-012). A list ("Tocar todos") coming round to
// it is not a send. `moved`: nor is a song's clip that went on as sound for
// what was put over it (movedUnder). 0 = not known (restoreState).
function sentAt(live, item, song, moved = null) {
    const own = itemMedia(live, item, song)?.[1];
    const starts = [shownBy(live, item), own && airedAt(own) !== moved ? own : null].map((l) => (l && !l.playlist ? airedAt(l) || 0 : 0));
    return Math.max(Number(live.session.itemAt) || 0, ...starts);
}
// The start of a song's own file while something else is on the screens: its
// clip becomes sound in the same change that puts a verse or an aviso there
// (videoSound.js), so it begins with them and they would not be over it.
const movedUnder = (live, item, song) => (TYPE(item) !== "SONG" || itemOnAir(live, [item]) ? null : airedAt(itemMedia(live, item, song)?.[1]) || null);
// When something playing passed `length` seconds (the live clock, ms), or
// null; `slack` seconds early counts, as now.
function passedAt(playback, length, now, slack = 0) {
    const over = length > 0 ? livePosition(playback, now) - length : -Infinity;
    return over >= -slack ? (playback.paused ? Number(playback.at) || 0 : now) - Math.max(0, over) * 1000 : null;
}

// When the item of this Setlist on air (live.session) ended, on the live
// clock (ms), or null while it has not:
//  - a video or audio file: its output said so (live.ended, a single video
//    cleared at its end, a list past its last item, a file played out), or
//    it played to its length (the item's, else what the output reported);
//    gone without `ended` = Esc, Limpar or Parar: never ended;
//  - a song with a playback, a clip or marks: its media's (or live clock's) end;
//  - anything else (text, Bíblia, a picture, a timer, a song without media):
//    `duration` seconds after it went on air, while it is still on air; no
//    duration, never.
// reported(layer, url) → seconds an output measured, or null.
export function endedAt({ live, item, now, reported = null, song = null }) {
    const s = live?.session;
    if (!s || !item || s.itemId !== item.id) return null;
    const since = sentAt(live, item, song);
    const t = TYPE(item);
    const url = t === "SONG" ? songUrl(live, song) : null;
    const e = live.ended;
    if (e && e.at >= since) {
        if (["VIDEO", "AUDIO", "IMAGE", "MATERIAL"].includes(t) && item.contentId && e.id === item.contentId) return e.at;
        if (url && e.url === url) return e.at;
    }
    const m = itemMedia(live, item, song);
    if (m && m[1].playback && m[1].kind !== "image" && m[1].kind !== "gif") {
        const [layer, l] = m;
        if (l.playlist && l.playlistIndex < l.playlist.length - 1) return null;
        const length = l.duration || reported?.(layer, l.url) || (t === "SONG" ? live.content?.follow?.length : null) || null;
        return passedAt(l.playback, length, now, END_SLACK);
    }
    // Its file is what ends it: still loading, or taken off (no `ended`).
    if (t === "VIDEO" || t === "AUDIO" || url) return null;
    const f = live.content?.follow;
    if (t === "SONG" && clockFollow(f)) {
        if (!f.clock || !itemOnAir(live, [item])) return null;
        return passedAt(f.clock, clockLength(live.content.slides, f), now);
    }
    const d = Number(item.duration) || 0;
    // No itemAt: found on air when KERYX opened (restoreState), it waits for
    // the operator. In its turn of a list ("Tocar todos") the list's end counts.
    const top = shownBy(live, item);
    if (d <= 0 || !s.itemAt || !top || top.playlist) return null;
    const end = since + d * 1000;
    return now >= end ? end : null;
}
export const itemEnded = (o) => endedAt(o) !== null;

// The live state without what was put over the item, while it is still there
// under it: a length that runs out there is an end too (putOver holds it), so
// taking the aviso off does not set the Setlist going (mark 20).
function uncovered(live, item) {
    let l = live;
    for (const k of ["tool", "communication", "media"]) {
        if (itemOnAir(l, [item])) return l;
        l = { ...l, [k]: null };
    }
    return itemOnAir(l, [item]) ? l : live;
}

// The console's watcher (useSetlistAutoplay.js), a step at a time: an end
// counts only when it happens while the console watches (DEZ-270, DEZ-354).
// Autoplay turned on, or a length shortened, over an item already past its
// time, and an old end found by a page that has just reloaded move nothing.
//   watch: what the last step returned (null: the watch begins);
//   fresh: this page has just opened: an end of the last FRESH_MS, while it
//          was away, still counts, unless something newer is on air. The same
//          after AWAY_MS without a look: the PC slept with the item on air.
//   training: the air is the training's copy; coming or going, it is another air.
// A song counts as it was sent, with its playback or its lyrics alone
// (songAsSent), whatever its file does meanwhile. `base`: the lists already
// playing when it was sent, `own`: the layer its file plays on (putOver). What came back on air with
// the item (a Desfazer: the song under the timer, the music) is not new.
// -> { watch, act: it ended now, late: it is past its end and will wait (said once) }
export const FRESH_MS = 10_000;
export const AWAY_MS = 120_000;
// What the console noted on the live clock (a watch, a wait), after the
// computer's clock was put right: the live state's times moved with it
// (electron/liveClock.cjs, `clockMoved` in all), and so do these.
export function onClock(noted, live) {
    const ms = (live?.clockMoved || 0) - (noted?.clockMoved || 0);
    if (!noted || !ms) return noted;
    const moved = ["itemAt", "sent", "moved", "from", "seen", "since", "until"].filter((k) => Number.isFinite(noted[k])).map((k) => [k, noted[k] + ms]);
    return { ...noted, ...Object.fromEntries(moved), clockMoved: live.clockMoved };
}
export function watchStep(before, { live, item, now, reported = null, song = null, fresh = false, training = false }) {
    const watch = onClock(before, live);
    const itemAt = live.session.itemAt || null;
    const same = watch?.id === item.id && watch.itemAt === itemAt && watch.training === training;
    // Covered by something else, what was sent is not sent again when it is back.
    const asSent = same ? songAsSent(song, watch.gone) : song;
    const moved = movedUnder(live, item, asSent) ?? (same ? watch.moved : null);
    const sent = Math.max(sentAt(live, item, asSent, moved), same ? watch.sent : 0);
    const gone = same && sent === watch.sent ? watch.gone : playbackGone(song);
    song = songAsSent(song, gone);
    const duration = Number(item.duration) || 0;
    const w = { id: item.id, itemAt, training, sent, moved, own: itemMedia(live, item, asSent)?.[0] || null, gone, duration, seen: now, on: itemOnAir(live, [item]), up: LAYERS.filter((k) => live[k]), lists: listsOn(live), base: same && sent === watch.sent ? watch.base : listsOn(live), from: watch?.from, done: Boolean(watch?.done), clockMoved: live.clockMoved || 0 };
    let armed = true;
    if (!watch) w.from = fresh ? now - FRESH_MS : now;
    // Sent (again), or another live state (the training). Never back past what was seen.
    else if (!same || sent > watch.sent) w.from = Math.max(sent, watch.seen);
    else if (watch.duration !== duration) w.from = now;
    else armed = false;
    if (armed) w.done = false;
    if (watch && now - watch.seen > AWAY_MS) w.from = Math.max(w.from, now - FRESH_MS);
    const end = w.done ? null : endedAt({ live, item, now, reported, song }) ?? endedAt({ live: uncovered(live, item), item, now, reported, song });
    if (end === null) return { watch: w, act: false, late: false };
    // Answered either way: one that waits stays so when its output reports the end after this.
    w.done = true;
    if (end < w.from) return { watch: w, act: false, late: w.on };
    const back = same && w.on && !watch.on ? w.up.filter((k) => !watch.up.includes(k)) : [];
    return { watch: w, act: !newOnAir(live, end, watch?.lists || w.lists, back), late: false };
}

// The next item that can go on air after `currentId`: sections are headers,
// disabled items and the ones whose song or file is gone (`lost`) are skipped.
// null after the last.
export function nextPlayable(items, currentId) {
    const list = items || [];
    const i = list.findIndex((x) => x.id === currentId);
    if (i < 0) return null;
    return list.slice(i + 1).find((x) => !isSection(x) && x.enabled !== false && !x.lost) || null;
}

// "Ele espera você" (December 2026, mark 20 = A). The Tela preta or the Logo
// over the item that ended ("" = the screens show it): the wait is held, the
// row says so (heldSay), and it starts again when the cover comes off.
export const coverOn = (live) => (live?.screen === "black" ? "Tela preta" : live?.screen === "logo" ? "Logo" : "");
export const heldSay = ({ cover, nextId, fromId }) => `${cover}: ${nextId && nextId === fromId ? "a repetição espera" : "o próximo espera"}`;
// What the operator put over the item after it was sent (a verse, an aviso, a
// timer, a picture, a clip), its layer, or null: the Setlist never takes that
// off by itself. `watch`: watchStep's. What was there before the item is not
// over it: an older song under a video that ended, the avisos going round
// under a music.
export function putOver(live, item, watch) {
    const layer = ["video", "tool", "communication", "media", "content"].find((k) => live?.[k]);
    const top = layer && live[layer];
    if (!top || !watch || layer === watch.own || !(airedAt(top) > watch.sent)) return null;
    if (item?.contentId && [top, ...(top.playlist || [])].some((x) => x.id === item.contentId)) return null;
    return TYPE(item) === "AUDIO" && top.playlist && listsOn(live)[layer] === watch.base?.[layer] ? null : layer;
}

// Whether the Setlist may move on now. Locked: nothing new goes on air
// (Travar telas). Something put over the item, or the screens covered: it
// waits (above). No way out for the sound (`projectorOpen` false: only the
// browser preview with its Projeção tab closed; the desktop's sound engine
// always plays) with something to hear: it stops and says so (amber).
export function shouldAdvance({ locked = false, over = false, covered = false, projectorOpen = true, hasSound: sound = false } = {}) {
    if (locked) return { ok: false, why: "locked" };
    if (over) return { ok: false, why: "over" };
    if (covered) return { ok: false, why: "covered" };
    if (!projectorOpen && sound) return { ok: false, why: "projector" };
    return { ok: true, why: null };
}

// The lists playing ("Tocar todos"), by layer: their next track, picture or
// aviso is not something sent (DEZ-013).
export function listsOn(live) {
    const out = {};
    for (const k of ["media", "audio", "communication"]) if (live?.[k]?.playlist) out[k] = JSON.stringify(live[k].playlist.map((x) => x.url || x.id));
    return out;
}
// Whether something new went on air after `since` (the live clock): a send
// by hand, from the phone or another window — a wait for the next item gives
// way to it. What leaves (the ended video's layer cleared) is not new, nor
// is a list of `lists` (listsOn, taken then) that goes on by itself, nor the
// layers `back` (watchStep).
const LAYERS = ["content", "media", "video", "audio", "tool", "communication"];
export function newOnAir(live, since, lists = {}, back = []) {
    const now = listsOn(live);
    return Number(live?.session?.itemAt) > since
        || LAYERS.some((k) => airedAt(live?.[k]) > since && !back.includes(k) && !(now[k] && now[k] === lists[k]));
}

// A wait for the next item (`pending`), looked at again when the air or the
// list changes: { keep } it goes on; { from } the next one left the Setlist,
// so it is chosen again after the item that ended (DEZ-272; `kept`: the list
// with that one in its place even if it left too, setlistPlace.js). Neither:
// something new on air, the switch off, another culto: the wait is over.
export function waitStep(pending, { live, on, items, kept = items }) {
    if (!on || newOnAir(live, onClock(pending, live).since, pending.lists)) return { keep: false, from: null };
    if (items.some((x) => x.id === pending.nextId)) return { keep: true, from: null };
    return { keep: false, from: kept.find((x) => x.id === pending.fromId) || null };
}

// What is up while a wait is held (`noted`, kept in the pending), and whether
// somebody took it off since: an Esc or a Limpar pressed on an output's own
// window, which the console's `mayGo` does not hear, ends the wait as its own
// does. What left at its end (live.ended) and a music stopped under the cover
// (Parar) are no such order.
export const noted = (live) => ({ up: LAYERS.filter((k) => live?.[k]), endedAt: live?.ended?.at || 0 });
export function takenOff({ up = [], endedAt }, live) {
    const left = up.filter((k) => !live[k]);
    if (!left.length || noted(live).endedAt !== endedAt) return false;
    return !coverOn(live) || left.some((k) => k !== "audio");
}

// The pause ran out with nobody awake (the lid was closed on it): the next
// one never goes on air by itself hours later.
export const WAIT_LATE_MS = 5000;
export const waitOver = (pending, live, now) => now - onClock(pending, live).until > WAIT_LATE_MS;

// What the console says (pt-BR, the mockup's words).
export const AUTOPLAY_SAY = {
    locked: "Telas travadas: a Setlist não avançou.",
    over: "O item terminou por baixo do que está no ar: a Setlist espera você.",
    projector: "A janela do projetor está fechada: a Setlist parou. Abra a Projeção em Saídas.",
    last: "Era o último item: a Setlist parou.",
    cancel: "Cancelado: o próximo não entra sozinho.",
    on: "Avançar sozinho ligado: quando o item no ar terminar, o próximo vai ao ar.",
    off: "Avançar sozinho desligado: a Setlist espera você.",
    late: "O item no ar já passou do tempo: envie o próximo e a Setlist segue sozinha dali.",
};
export const countdownSay = (title, seconds) => `Próximo em ${seconds} s: ${title}`;
export const NO_DURATION = "Sem duração: não avança sozinho";
