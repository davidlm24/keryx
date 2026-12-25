// The first row of Voltar ao anterior (audit UX-008, owner 2026-12-22, mark
// 17 = A): the item sent by mistake over the song costs one click to undo,
// not a trip through the Prévia. What it goes back to is what was on the
// projector just before what is on it now:
//   - an item still there, under what came over it (an aviso, a timer, a
//     video): what covers it leaves, and it is as it is now, never sent again
//     (a video would start over, a song lose where the letra automática is) —
//     but a song whose music the sound over it stopped, which would come back
//     in silence: it goes on air with it, at its slide (`backStage`, as every
//     song brought back: songBack.js);
//   - a video a text was sent over, playing on as sound: its picture again
//     (backToVideo, as the Bíblia's Antes line);
//   - else the newest of the history, on air again where it stopped
//     (historyStage), as any send.
// The Bíblia's own line (bibleBack.js) skips the run of passages; here the
// first row is the list's. Pure, tested (airBack.test.mjs). Console only.
import { airedAt, heard, layerHidden } from "../../../shared/live-state.mjs";
import { prefState } from "../outputPrefs.js";
import { videoUnder, backToVideo, backLabel } from "./bibleBack.js";
import { captionParts } from "./caption.js";
import { historyStage } from "./restore.js";
import { setlistMark } from "./sendChain.js";
import { soundBack, withItsSound } from "./songBack.js";

// Top to bottom, whatever Tela preta or the Logo cover (mainLayer reads them).
const LAYERS = ["tool", "communication", "media", "content"];

// The item on air is the one of the history, back since it left (Esc and its
// Desfazer give it another time). One sent again over itself left as this one
// came: the slide it was on is still a place to go back to.
const listed = (d) => (d.playlist || [d.item || d]).map((i) => [i.id, i.url, i.text]);
const WHO = { content: (d) => [d.kind, d.title, d.ref?.songId, d.ref?.serviceItemId, (d.slides || []).map((s) => s.text)], media: listed, communication: listed };
const LEFT_BEFORE_MS = 100; // the entries of one change are some ms apart (live-batch.mjs)
const putBack = ({ at, layer, data }, item) => Math.abs((item.startedAt ?? item.shownAt) - at) > LEFT_BEFORE_MS
    && Boolean(WHO[layer]) && JSON.stringify(WHO[layer](data)) === JSON.stringify(WHO[layer](item));

// -> { entry, label, where, ops, rest } or null. ops: what puts it back
// ([[op, args], …]), null = send it (historyStage(entry)); rest: the history
// under it, which goes through the Prévia as always. `projPref`: the Projeção's
// settings (a clip it does not receive is over nothing there).
export function airBack(live, projPref) {
    const history = live?.history || [];
    const top = LAYERS.find((k) => live?.[k]);
    // Tela preta or the Logo leaves too, as with any send.
    const seen = live?.screen === "black" || live?.screen === "logo" ? [["screen.set", { mode: "show" }]] : [];
    // A text that goes back is seen: Camadas' eye opens on it, as on any send.
    const shown = layerHidden(live, "content") ? [["layers.show", { layer: "content" }]] : [];
    // The Setlist goes back with a text of its own (sendOps marks it when it is
    // sent again): else its Próximo and the Autoplay go on from the item sent
    // by mistake. Only a text says which item it is.
    const mark = (entry) => {
        const it = entry.layer === "content" ? setlistMark(entry.data.ref) : null;
        return it && it.args.itemId !== live.session?.itemId ? [[it.op, it.args, { optional: true }]] : [];
    };
    const row = (entry, ops, rest) => ({
        entry, ops: ops && [...ops, ...seen, ...(entry.layer === "content" ? shown : []), ...mark(entry)], rest, label: backLabel(entry),
        where: entry.layer === "content" && entry.data.slides?.length > 1 ? "Vai direto ao ar, no slide em que estava" : "Vai direto ao ar",
    });
    // The video channel is no main layer: the history never had what its clip
    // covers, whatever it is, but the video its sound stopped (at that moment).
    const clip = prefState("/Projection", live, projPref)?.video;
    if (clip && !(top && airedAt(live[top]) >= airedAt(clip))) {
        const stopped = history[0]?.layer === "media" && history[0].at === clip.shownAt;
        if (top && !stopped) return row({ layer: top, title: captionParts({ [top]: live[top] }).title, data: live[top] }, [["video.clear", {}]], history);
        if (stopped) return row(history[0], null, history.slice(1));
    }
    const there = (h) => live[h.layer] && (airedAt(live[h.layer]) === airedAt(h.data) || putBack(h, live[h.layer]));
    const under = (top === "content" && videoUnder(live, live.content.startedAt)) || history.find((h) => !(h.layer === top && there(h)));
    if (!under) return null;
    const rest = history.filter((h) => h !== under);
    if (!there(under)) return row(under, backToVideo(live, under), rest);
    const over = LAYERS.slice(0, LAYERS.indexOf(under.layer)).filter((k) => live[k]);
    return row({ ...under, data: live[under.layer] }, over.map((k) => [`${k}.clear`, {}]), rest);
}

// The row pressed: the stage to send, or null when its own `ops` do it.
// `lists`: { songs, media }, the library as it is now; `now`: the live clock.
export function backStage({ entry, ops }, live, lists, now) {
    const stage = historyStage(entry, lists.media);
    if (!ops) return stage;
    // A video over it, or one whose sound goes on under what took the screens from it.
    const clip = live.audio?.kind === "video" && live.audio.shownAt === airedAt(live[LAYERS.find((k) => live[k])]);
    return entry.layer === "content" && (clip || [live.media, live.video].some(heard)) && soundBack(withItsSound(stage, lists), live, now) ? stage : null;
}
