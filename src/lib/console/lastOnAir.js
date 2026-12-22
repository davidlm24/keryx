// What the Slides column keeps after Esc (owner 2026-10-23, Rodada Q7, pick
// S4 = A): Esc takes the song off the screens, not out of the operator's
// hands. The item whose slides were on air stays in the column as "Saiu do
// ar", the slide where it stopped marked; a click prepares a slide in the
// Prévia (which stays empty until then), a double click sends it. Limpar
// texto (C) keeps it the same way when it took text slides off. Pure (the
// live state's helpers by a relative path), so node --test can check it.
import { restoreArgs } from "./restore.js";

// Which items are on air now, by when each started: a new one (or Desfazer
// putting the old one back) changes it, and the kept item goes. Volume,
// seeks, Tela preta and the Fundo leave it as it is.
export function airKey(live) {
    if (!live) return "";
    return [live.content?.startedAt, live.media?.shownAt, live.video?.shownAt, live.tool?.startedAt, live.communication?.startedAt].map((v) => v ?? "").join("|");
}

// The id the console's lists know the item by (liveStageId in stage.js), so
// the Setlist and the Biblioteca still find it.
function idOf(content, at) {
    const r = content.ref || {};
    if (r.songId) return `song:${r.songId}`;
    if (r.materialId) return `material:${r.materialId}`;
    if (r.passageId) return `passage:${r.passageId}`;
    if (r.mediaId) return `media:${r.mediaId}`;
    return `last:${at}`;
}

// `before`: the live state just before Esc / Limpar; `after`: the state they
// made. Null when no slides were on air (a video or a picture alone does not
// count) or the text is still there. -> a stage (as stageFromHistory builds
// one: sending it puts the item back at that slide, a song with its sound,
// songBack.js) plus `stopped`, the slide
// it left on, and `key`, airKey(after).
export function lastFromEnd(before, after) {
    const content = before?.content;
    if (!content?.slides?.length || after?.content) return null;
    const at = after?.updatedAt ?? content.startedAt ?? 0;
    const [op, restored] = restoreArgs({ layer: "content", data: content });
    // The item's own background (its theme's) went to the Fundo layer when it
    // was sent, so the content alone has none: sent again it came back over
    // the culto's papel de parede, which Esc had put on. The Fundo on air
    // goes with it, unless it was the papel de parede itself (as Desfazer
    // judges it, restore.js).
    const bg = before.background;
    const own = bg && JSON.stringify(bg) !== JSON.stringify(before.defaultBackground ?? null);
    const args = own ? { ...restored, fundo: { ...bg } } : restored;
    const stopped = Math.max(0, Math.min(content.slides.length - 1, content.index || 0));
    return { kind: content.kind, id: idOf(content, at), title: content.title || "", meta: "Saiu do ar", slides: content.slides, index: stopped, op, args, back: true, stopped, key: airKey(after) };
}

// Whether the kept item still stands: not once something new is on air (the
// key moved on) or the Prévia holds an item (`hand`).
export const lastStays = (last, live, hand) => Boolean(last && !hand && airKey(live) === last.key);

// What the Slides column shows: the Prévia's item, else what is on air, else
// the item kept after Esc. -> "prev" | "air" | "last" | null.
export function columnSource({ hand, air, last }) {
    if (hand) return "prev";
    if (air?.slides?.length) return "air";
    if (last?.slides?.length) return "last";
    return null;
}

// A "slide no ar" in the Prévia (stageAirSlide in stage.js) whose job is
// over (audit 2026-11-26, UX-001): the item it belongs to
// left the air or was replaced, or the air already is on that slide.
export function airSlideStale(prev, content) {
    if (!prev?.airSlide) return false;
    if (!content) return true;
    if (prev.airAt != null && content.startedAt !== prev.airAt) return true;
    return content.index === prev.index;
}

// What stands in the Prévia only for a moment: a "slide no ar", a theme's
// example (stage.theme). The item prepared before it stays behind it, to come
// back (UX-002, UX-009). behindPrev: what is behind once `stage` takes the
// Prévia from `was` (`behind`: what was behind that one).
export const standsIn = (stage) => Boolean(stage && (stage.airSlide || stage.theme));
export function behindPrev(stage, was, behind = null) {
    if (!standsIn(stage)) return null;
    return was && !standsIn(was) ? was : behind;
}

// The Prévia after a send (audit 2026-12-21, DEZ-017 and DEZ-411): only what
// was sent leaves it. An item sent straight from a list keeps the song
// prepared next, and so does one prepared while the send was running.
// `current`: the Prévia now; `was`: when the send was asked for; `behind`:
// the item a "slide no ar" or a theme's example stands in front of, which
// comes back.
export function prevAfterSend(current, { sent, was = null, behind = null }) {
    if (!current || !sent) return current;
    const itself = current === sent
        || (current.id === sent.id && (current === was || (current.index || 0) === (sent.index || 0)));
    if (!itself) return current;
    return standsIn(current) && behind && behind.id !== sent.id ? behind : null;
}

// The item behind a "slide no ar" comes back to the Prévia by itself, so the
// Enter meant for that slide would send another song over the singing
// (DEZ-407). `mark` = { id, at, by }: which item came back, when, and why —
// "sent" (that slide was sent: a second Enter, a double click on Enviar ao
// ar) or "air" (the letra automática, the phone or an arrow got there first:
// the hand is still on its way, so longer, and one press only). A send that
// names its item (a list, the palette) is never held.
const HELD_MS = { sent: 800, air: 3000 };
export const holdsRestored = (mark, stage, now) => Boolean(mark && stage && stage.id === mark.id && now - mark.at < (HELD_MS[mark.by] || 0));
export const restoredSay = (stage) => `${stage.title || "O item"} voltou para a Prévia · Enter de novo envia.`;
