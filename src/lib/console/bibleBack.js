// "Antes: Hino de exemplo · 2/6 · Voltar" in the Bíblia's No ar column
// (vistoria de UX 2026-12-07, Fase A; owner's mark F1 = A): the pastor asks
// for a verse in the middle of a song, and afterwards the operator goes back
// to the song where it stopped, in one click, without leaving the Bíblia
// (Voltar ao anterior lives only in the Programa's pill). The line shows only
// while a passage is on air AND it came in over something else: the entry of
// live.history that the passage — or the run of passages before it — took
// the place of. Nothing was replaced (the air was empty, or Esc came in
// between): no line. A passage sent over a video playing with sound covered
// the video, which plays on as sound (videoSound.js videoLeaves). Pure, tested (bibleBack.test.mjs). Console only.
import { mainLayer } from "../../../shared/live-state.mjs";
import { undoSoundStays } from "./videoSound.js";
import { playedOut } from "./player.js";
import { captionParts } from "./caption.js";

const isPassage = (h) => h?.layer === "content" && h.data?.kind === "bible";

// The video that became sound for the passage of `firstAt` (the first of the
// run), as the history kept it: the two ops of one send are a moment apart,
// and it still plays. The eye pressed long before is another gesture.
const SAME_SEND_MS = 1500;
const turnedToSound = (live, h) => h?.layer === "media" && live.audio?.kind === "video" && h.at === live.audio.shownAt && h.data?.url === live.audio.url && !playedOut(live, "audio");
export const videoUnder = (live, firstAt) => (live.history || []).find((h) => turnedToSound(live, h) && firstAt >= h.at && firstAt - h.at <= SAME_SEND_MS);

// The history entry to go back to, or null.
export function backFromBible(live) {
    const c = live?.content;
    if (!c || c.kind !== "bible" || mainLayer(live) !== "content") return null;
    // Each entry was remembered at the moment the next thing came in: walk
    // back while that chain holds, through the passages, to what they covered.
    let cameInAt = c.startedAt;
    let under = null;
    for (const h of live.history || []) {
        if (!Number.isFinite(cameInAt) || h.at !== cameInAt) break;
        if (!isPassage(h)) { under = h; break; }
        cameInAt = h.data?.startedAt;
    }
    return videoUnder(live, cameInAt) || under;
}

// Voltar to a video that plays on as sound: its picture back at the second
// it is, the passage off (the send's own Desfazer), as ops; null for any
// other entry, which goes back on air by itself (stageFromHistory). A text
// from before that send was under the video (a timer took the screens): it stays.
export const backToVideo = (live, entry) => (turnedToSound(live, entry) ? undoSoundStays(live, { url: live.audio.url, startedAt: live.content?.startedAt >= live.audio.shownAt ? live.content.startedAt : null }) : null);

// The name of an entry wherever the history is listed (Voltar ao anterior,
// Esteve no ar, the search's Recentes): the history calls a tool by the live
// state's own word ("clock").
export const entryTitle = (entry) => (entry?.layer === "tool" && captionParts({ tool: entry.data || {} }).title) || entry?.title || entry?.data?.title || "Item anterior";

// What the line says: the item's name and, for slides, where it stopped.
export function backLabel(entry) {
    if (!entry) return "";
    const d = entry.data || {};
    const title = entryTitle(entry);
    const n = entry.layer === "content" && Array.isArray(d.slides) ? d.slides.length : 0;
    return n > 1 ? `${title} · ${(d.index || 0) + 1}/${n}` : title;
}
