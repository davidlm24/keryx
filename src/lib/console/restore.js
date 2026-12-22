// Putting things back on air: "Voltar ao anterior" (one history entry, back
// through the Prévia) and the Desfazer of Esc / Encerrar (everything the
// screens showed, and the player's music, straight back). Pure (only the
// live state's own helpers, by a relative path), so node --test can check it
// (restore.test.mjs).
import { livePosition } from "../../../shared/live-state.mjs";
import { UP_AT } from "../../../shared/live-batch.mjs";
import { startArgs } from "./songEnd.js";

// The op and args that put a history entry (live.history[i], see
// shared/live-state.mjs) back on the projector.
export function restoreArgs(entry) {
    const d = entry.data;
    // The song's Fim, its Início and how it begins ride along (owner
    // 2026-11-12/28): a song put back keeps its marks. So does what the
    // Escola's activities had revealed, a discussion's timer by its own clock.
    // `intro`: whether it was still in its beginning; past it, it does not
    // begin again (audit DEZ-431; "blank" is not kept on the live item).
    if (entry.layer === "content") return ["content.show", { kind: d.kind, ref: d.ref, title: d.title, artist: d.artist, slides: d.slides, index: d.index, style: d.style, stage: d.stage, audio: d.audio, follow: d.follow, ends: d.ends, starts: d.starts, introMode: d.intro ? d.introMode || "blank" : d.introMode, intro: Boolean(d.intro), revealed: d.revealed }];
    if (entry.layer === "media") return d.playlist ? ["media.playlist", { items: d.playlist, index: d.playlistIndex }] : ["media.show", { kind: d.kind, url: d.url, title: d.title, duration: d.duration, id: d.id, poster: d.poster }];
    if (entry.layer === "communication") return d.playlist ? ["communication.show", { playlist: d.playlist, index: d.playlistIndex }] : ["communication.show", { item: d.item }];
    if (entry.layer === "tool") return ["tool.show", { mode: d.mode, text: d.text, style: d.style, durationMs: d.mode === "timer" ? Math.max(1, d.endsAt - d.startedAt) : undefined }];
    throw new Error(`Entrada de histórico desconhecida: ${entry.layer}`);
}

// Esc ends the projection at once (owner's decision 2026-10-10; with the
// exit fade of Transições since Rodada F2); its toast's
// Desfazer puts back what the screens showed, from the live state just
// before: the main layers bottom-up (each show takes down the layers above
// it, so the top one goes last), the video channel, the player's music and
// Tela preta / Logo. A timer or a cronômetro counts on as if it had never
// left, and the letra automática is as it was (`follow`, live-batch.mjs):
// paused, or its clock running with the band (audit DEZ-008). Media and
// videos start again from the beginning; the
// music (Esc stops it since Rodada G3, owner 2026-10-17) comes back at the
// second it stopped — `endedAt`, the updatedAt of Esc's change —, paused if
// it was, its volume rising over the pause fade (`fadeIn: true`, which
// withTransitions turns into Ao pausar o som's ms), a list at its item. A
// sound put back never stops another (Transições, one sound at a time:
// `mix`) and comes back at the volume it had. `kept`: the state a song's Fim
// left, which takes only the song (audit DEZ-001): what is still on air there
// (an aviso, a timer, a picture, another sound, Tela preta) is not started
// again, and the song goes back `under` it.
// It is one change (liveOps), so everything goes up at one time; what went up
// first still did (`ago`, live-batch.mjs): a clip sent over the verse covers it
// as before, a song's own clip is still the song's, and a song put back under a
// clip its Fim left there still came before it (`than`).
// -> [[op, args, { ago?, than?, follow? }?], ...], empty when nothing was on air.
const asItWas = ([op, args], data) => [op, { ...args, transition: { mode: "mix" }, ...(typeof data?.playback?.volume === "number" ? { volume: data.playback.volume } : {}) }];
function musicBack(a, endedAt) {
    const pb = a.playback || {};
    const paused = Boolean(pb.paused);
    const start = { position: paused ? pb.position || 0 : livePosition(pb, endedAt ?? pb.at), paused, fadeIn: true };
    const one = (it) => ({ kind: it.kind, url: it.url, title: it.title, duration: it.duration, id: it.id, poster: it.poster });
    const op = a.playlist ? ["audio.playlist", { items: a.playlist, index: a.playlistIndex, ...start }] : ["audio.show", { ...one(a), ...start }];
    return asItWas(op, a);
}
function inOrder(ops, before, kept) {
    const upAt = ([op]) => { const layer = op.split(".")[0]; return before[layer]?.[UP_AT[layer]]; };
    const times = [...new Set(ops.map(upAt).filter(Boolean))].sort((a, b) => b - a);
    return ops.map((it) => {
        const [op, args, more] = it;
        if (op === "content.show" && kept?.video?.shownAt > upAt(it)) return [op, args, { ...more, ago: 1, than: "video" }];
        const ago = times.indexOf(upAt(it));
        return ago > 0 ? [op, args, { ...more, ago }] : it;
    });
}
export function undoEndOps(before, endedAt, kept = null) {
    if (!before) return [];
    const ops = [];
    const back = (layer) => before[layer] && !kept?.[layer];
    const under = kept ? { under: true } : {};
    for (const layer of ["content", "media", "communication", "tool"]) {
        if (!back(layer)) continue;
        const op = restoreArgs({ layer, data: before[layer] });
        op[1] = { ...op[1], ...under };
        // The song's own video starts again at its Início, not the file's 0.
        if (layer === "media" && op[0] === "media.show") op[1] = { ...op[1], ...startArgs(before.content?.starts, op[1].url) };
        if (layer === "tool") op[1] = { ...op[1], startedAt: before.tool.startedAt, endsAt: before.tool.endsAt };
        const follow = layer === "content" ? before.content.follow : null;
        ops.push(layer === "media" ? asItWas(op, before.media) : follow ? [...op, { follow }] : op);
    }
    const v = before.video;
    if (back("video")) ops.push(asItWas(["video.show", { kind: v.kind, url: v.url, title: v.title, duration: v.duration, id: v.id, poster: v.poster, ...startArgs(before.content?.starts, v.url), ...under }], v));
    // A fundo musical never stopped (Esc leaves it): putting it back would restart it.
    if (back("audio") && !before.audio.bed) ops.push(musicBack(before.audio, endedAt));
    if (ops.length && !kept && (before.screen === "black" || before.screen === "logo")) ops.push(["screen.set", { mode: before.screen }]);
    // Esc may have put the papel de parede on the Fundo: the one the item was
    // shown over comes back first (not while the padlock holds the Fundo).
    const held = (before.lockedLayers || []).includes("background");
    const now = kept ? kept.background : before.defaultBackground;
    if (ops.length && !held && before.defaultBackground && JSON.stringify(before.background) !== JSON.stringify(now)) {
        ops.unshift(before.background ? ["background.set", { ...before.background }] : ["background.clear", {}]);
    }
    return inOrder(ops, before, kept);
}
