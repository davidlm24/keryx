// Putting things back on air: "Voltar ao anterior" (one history entry, back
// through the Prévia) and the Desfazer of Esc / Encerrar (everything the
// screens showed, and the player's music, straight back). Pure (only the
// live state's own helpers, by a relative path), so node --test can check it
// (restore.test.mjs).
import { airedAt, livePosition } from "../../../shared/live-state.mjs";
import { UP_AT } from "../../../shared/live-batch.mjs";
import { startArgs, startFrom } from "./songEnd.js";
import { startLookup } from "./mediaEnd.js";
import { noticeTime } from "./notice.js";
import { stageFromHistory } from "./stage.js";

// The op and args that put a history entry (live.history[i], see
// shared/live-state.mjs) back on the projector. `startOf`: where a Mídia file
// starts (startLookup): the live item does not say it, and without it a cut
// video showed the part the operator had cut off (audit DEZ-014).
export function restoreArgs(entry, startOf = null) {
    const d = entry.data;
    // The song's Fim, its Início and how it begins ride along (owner
    // 2026-11-12/28): a song put back keeps its marks. So does what the
    // Escola's activities had revealed, a discussion's timer by its own clock.
    // `intro`: whether it was still in its beginning; past it, it does not
    // begin again (audit DEZ-431; "blank" is not kept on the live item).
    if (entry.layer === "content") return ["content.show", { kind: d.kind, ref: d.ref, title: d.title, artist: d.artist, slides: d.slides, index: d.index, style: d.style, stage: d.stage, audio: d.audio, follow: d.follow, ends: d.ends, starts: d.starts, introMode: d.intro ? d.introMode || "blank" : d.introMode, intro: Boolean(d.intro), revealed: d.revealed }];
    if (entry.layer === "media") return d.playlist ? ["media.playlist", { items: d.playlist, index: d.playlistIndex }] : ["media.show", { kind: d.kind, url: d.url, title: d.title, duration: d.duration, id: d.id, poster: d.poster, notes: d.notes, ...startArgs({ url: d.url, at: startOf?.(d) }, d.url) }];
    if (entry.layer === "communication") return d.playlist ? ["communication.show", { playlist: d.playlist, index: d.playlistIndex }] : ["communication.show", { item: d.item }];
    if (entry.layer === "tool") return ["tool.show", { mode: d.mode, text: d.text, style: d.style, durationMs: d.mode === "timer" ? Math.max(1, d.endsAt - d.startedAt) : undefined, ...(d.bell ? { bell: true } : {}) }];
    throw new Error(`Entrada de histórico desconhecida: ${entry.layer}`);
}

// A history entry as a stage, for every list that offers what was on air
// (Voltar ao anterior, Recentes, Esteve no ar, the Bíblia's Voltar). `media`:
// the Mídia's rows, for a file's own Início.
export const historyStage = (entry, media) => stageFromHistory(entry, restoreArgs, (item) => startLookup(media)(item));

// Esc ends the projection at once (owner's decision 2026-10-10; with the
// exit fade of Transições since Rodada F2); its toast's
// Desfazer puts back what the screens showed, from the live state just
// before: the main layers bottom-up (each show takes down the layers above
// it, so the top one goes last), the video channel, the player's music and
// Tela preta / Logo. A timer or a cronômetro counts on as if it had never
// left, an aviso that counts too (`since`), and the letra automática is as
// it was (`follow`, live-batch.mjs): paused, or its clock running with the
// band (audit DEZ-008). A video (audit FUNC-008)
// and the music (Esc stops it since Rodada G3, owner 2026-10-17)
// come back at the second they stopped — `endedAt`, the updatedAt of Esc's
// change —, paused if they were, the volume rising over the pause fade
// (`fadeIn: true`, which withTransitions turns into Ao pausar o som's ms), a
// list at its item. A video past its length starts over, at its Início (the
// song's, or the file's own: `startOf`, as restoreArgs). A
// sound put back never stops another (Transições, one sound at a time:
// `mix`) and comes back at the volume it had. `kept`: the state a song's Fim
// left, which takes only the song (audit DEZ-001): what is still on air there
// (an aviso, a timer, a picture, another sound, Tela preta) is not started
// again, and the song goes back `under` it.
// It is one change (liveOps), so everything goes up at one time; what went up
// first still did (`ago`, live-batch.mjs): a clip sent over the verse covers it
// as before, a song's own clip is still the song's, and a song put back under a
// clip its Fim left there still came before it (`than`). What Camadas' eye hid
// comes back hidden (audit DEZ-388), and Tela preta or the Logo that was up
// with nothing under it comes back too (FUNC-006).
// `now`: the state on air as Desfazer is pressed. `before` is a copy nobody
// shifts, so when the computer's clock was put right since Esc
// (electron/liveClock.cjs) every time of day it holds moves by the difference
// here; the order of its layers and the seconds of its files are its own.
// -> [[op, args, { ago?, than?, follow?, since? }?], ...], empty when nothing was on air.
const asItWas = ([op, args], data) => [op, { ...args, transition: { mode: "mix" }, ...(typeof data?.playback?.volume === "number" ? { volume: data.playback.volume } : {}) }];
const whereItWas = ({ playback }, endedAt) => ({ position: livePosition(playback, endedAt ?? playback?.at) || 0, paused: Boolean(playback?.paused), fadeIn: true });
// `from`: its Início. A picture has no second to go on from, but a list paused
// on one is still paused: the clip after it never sounds by itself (listItem).
function goesOn(item, endedAt, from) {
    if (item.kind !== "video" && item.kind !== "audio" && item.kind !== "youtube") return item.playlist && item.playback?.paused ? { paused: true } : {};
    const was = whereItWas(item, endedAt);
    return { ...was, position: item.duration > 0 && was.position >= item.duration ? from : Math.max(from, was.position) };
}
function musicBack(a, endedAt) {
    const start = whereItWas(a, endedAt);
    const one = (it) => ({ kind: it.kind, url: it.url, title: it.title, duration: it.duration, id: it.id, poster: it.poster, notes: it.notes });
    const op = a.playlist ? ["audio.playlist", { items: a.playlist, index: a.playlistIndex, ...start }] : ["audio.show", { ...one(a), ...start }];
    return asItWas(op, a);
}
const moved = (o, ms, ...keys) => ({ ...o, ...Object.fromEntries(keys.filter((k) => Number.isFinite(o[k])).map((k) => [k, o[k] + ms])) });
function inOrder(ops, before, kept) {
    const upAt = ([op]) => { const layer = op.split(".")[0]; return UP_AT[layer] && airedAt(before[layer]); };
    const times = [...new Set(ops.map(upAt).filter(Boolean))].sort((a, b) => b - a);
    return ops.map((it) => {
        const [op, args, more] = it;
        if (op === "content.show" && airedAt(kept?.video) > upAt(it)) return [op, args, { ...more, ago: 1, than: "video" }];
        const ago = times.indexOf(upAt(it));
        return ago > 0 ? [op, args, { ...more, ago }] : it;
    });
}
export function undoEndOps(before, endedAt, kept = null, startOf = null, now = before) {
    if (!before) return [];
    const ms = (now?.clockMoved || 0) - (before.clockMoved || 0);
    const from = (item) => startFrom(before, item) || startOf?.(item) || 0;
    const ops = [];
    const back = (layer) => before[layer] && !kept?.[layer];
    const under = kept ? { under: true } : {};
    // Right after what it hides goes up, in the same change: never seen.
    const hidden = (layer) => ((before.hiddenLayers || []).includes(layer) ? [["layers.hide", { layer }]] : []);
    for (const layer of ["content", "media", "communication", "tool"]) {
        if (!back(layer)) continue;
        const op = restoreArgs({ layer, data: before[layer] });
        op[1] = { ...op[1], ...under };
        if (op[1].revealed) op[1].revealed = Object.fromEntries(Object.entries(op[1].revealed).map(([i, r]) => [i, moved(r, ms, "at")]));
        // A list starts each item at 0 ("Tocar todos" has no Início).
        if (layer === "media") op[1] = { ...op[1], ...goesOn(before.media, endedAt, before.media.playlist ? 0 : from(before.media)) };
        // Its music had given way to another sound: silent again.
        if (layer === "communication" && before.communication.hushed) op[1].hushed = true;
        if (layer === "tool") op[1] = moved({ ...op[1], startedAt: before.tool.startedAt, endsAt: before.tool.endsAt }, ms, "startedAt", "endsAt");
        const follow = layer === "content" && before.content.follow;
        const beside = follow ? { follow: follow.clock ? { ...follow, clock: moved(follow.clock, ms, "at") } : follow }
            : layer === "communication" && noticeTime(before.communication.item, 0) !== null ? { since: airedAt(before.communication) + ms } : null;
        ops.push(layer === "media" ? asItWas(op, before.media) : beside ? [...op, beside] : op);
        if (layer === "content") ops.push(...hidden("content"));
    }
    const v = before.video;
    if (back("video")) ops.push(asItWas(["video.show", { kind: v.kind, url: v.url, title: v.title, duration: v.duration, id: v.id, poster: v.poster, ...goesOn(v, endedAt, from(v)), ...under }], v));
    // A fundo musical never stopped (Esc leaves it): putting it back would restart it.
    if (back("audio") && !before.audio.bed) ops.push(musicBack(before.audio, endedAt));
    if (!kept && (before.screen === "black" || before.screen === "logo")) ops.push(["screen.set", { mode: before.screen }]);
    // Esc may have put the papel de parede on the Fundo: the one the item was
    // shown over comes back first (not while the padlock holds the Fundo).
    const held = (before.lockedLayers || []).includes("background");
    const shown = kept ? kept.background : before.defaultBackground;
    if (ops.length) ops.unshift(...hidden("background"));
    if (ops.length && !held && before.defaultBackground && JSON.stringify(before.background) !== JSON.stringify(shown)) {
        ops.unshift(before.background ? ["background.set", { ...before.background }] : ["background.clear", {}]);
    }
    return inOrder(ops, before, kept);
}

// Desfazer of a send that took a video off the screens (videoLeaves in
// videoSound.js; December 2026, mark 31 = A): the picture back at the second
// its sound is at now — a YouTube link, or a clip with no sound going on, where
// it stopped —, what was under it as it was, and what was sent off. `before`,
// `after`: the live state around that send; `live`, `now`: as Desfazer is
// pressed. Something else on air since stays, under the clip; a sound stopped
// or replaced since does not start again.
const ON_TOP = ["tool", "communication", "media", "content"];
const topOf = (s) => { const layer = ON_TOP.find((k) => s?.[k]); return layer ? `${layer}:${s[layer].startedAt ?? s[layer].shownAt}` : ""; };
export function undoVideoLeft(live, { before, after, now, startOf = null }) {
    if (!live || !before) return [];
    const layer = before.video ? "video" : "media";
    const was = before[layer];
    const wentOn = after.audio?.kind === "video" && after.audio.url === was.url;
    const sounds = wentOn && live.audio?.kind === "video" && live.audio.url === was.url;
    const still = topOf(live) === topOf(after);
    const off = (gone) => ON_TOP.filter((k) => still && live[k] && !gone?.[k]).map((k) => [`${k}.clear`, {}]);
    if (wentOn && !sounds) return off();
    const playback = sounds ? live.audio.playback : { ...was.playback, position: livePosition(was.playback, after.updatedAt), at: now };
    // Under it what was there, or, with something else on air since, nothing of it.
    const under = still ? before : { ...before, content: null, media: null, communication: null, tool: null, background: live.background, hiddenLayers: [] };
    const ops = undoEndOps({ ...under, [layer]: { ...was, playback }, audio: null, screen: "show", lockedLayers: live.lockedLayers, defaultBackground: live.background || (under.background ? {} : null) }, now, null, startOf, live);
    // The Setlist's item is again the one before (one change of place, no more).
    const { id, itemId, itemIndex, serviceId } = before.session || {};
    const item = still && itemId && live.session?.id === id && live.session.itemId !== itemId ? [["session.item", { itemId, index: itemIndex, serviceId }, { optional: true }]] : [];
    // The sound that never stopped goes on in the picture's player: no fade in.
    return [...off(before), ...(sounds ? [["audio.clear", { fade: 0 }]] : []), ...ops.map(([op, args, ...more]) => (sounds && op.startsWith(`${layer}.`) ? [op, { ...args, fadeIn: 0 }, ...more] : [op, args, ...more])), ...item];
}

// What the console says of a Desfazer (useConsole undoEnd; `before` and `kept`
// as undoEndOps took them). A fundo musical never stopped: only what left came
// back. The screens covered with nothing under them: what covers them.
export function undoneSay(before, kept = null) {
    if (before?.audio && !before.audio.bed && !kept?.audio) return "Projeção e música de volta.";
    const shown = ["content", "media", "communication", "tool", "video"].some((layer) => before?.[layer]);
    if (!shown && !kept && before?.screen === "black") return "Tela preta de volta.";
    if (!shown && !kept && before?.screen === "logo") return "Logo de volta.";
    return "Projeção de volta.";
}
