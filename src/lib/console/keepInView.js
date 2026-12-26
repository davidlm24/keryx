// Lists that follow what is on air (owner 2026-10-16, 0.2.18): the Slides
// column, the No ar strip, the Setlist and the Bíblia's verses keep the card
// on air AND its neighbours in view, so the list moves when the card on air
// reaches the next-to-last visible card — the next one is always visible,
// never discovered only after it went on air. Pure: positions in px along
// the list's axis, the hook (useKeepInView.js) measures them.
//
//   view  { scroll, size }   the scroller's offset and visible length
//   item  { start, end }     the card(s) on air (several verses: their span)
//   next  { start, end }     the card after it, or null at the end
//   prev  { start, end }     the card before it, or null at the start
//   pad                      a little air at the edges
// -> the new scroll offset, or null when nothing needs to move.
export function keepInView(view, item, { next = null, prev = null, pad = 4 } = {}) {
    if (!view || !item || !(view.size > 0)) return null;
    const fits = (a, b) => b - a + 2 * pad <= view.size;
    // What should be visible, from the most to the least: the card before,
    // the card(s) on air and the one after; else the card(s) and the one
    // after; else the card(s) alone.
    let lo = prev ? prev.start : item.start;
    let hi = next ? next.end : item.end;
    if (!fits(lo, hi)) lo = item.start;
    if (!fits(lo, hi)) hi = item.end;
    let target = view.scroll;
    if (hi + pad > target + view.size) target = hi + pad - view.size;
    if (lo - pad < target) target = lo - pad;
    target = Math.max(0, Math.round(target));
    return Math.abs(target - view.scroll) < 1 ? null : target;
}

// A row open to be changed (Marcar os tempos): the whole of it in view, moving
// the least; taller than the view, its end (where its buttons are), unless the
// caret's line would leave by the top.
export function openInView(view, row, { caret = null, pad = 4 } = {}) {
    if (!view || !row || !(view.size > 0)) return null;
    const low = row.end + pad - view.size;
    let target = row.start - pad < low ? low : Math.min(row.start - pad, Math.max(low, view.scroll));
    if (caret) target = Math.min(target, caret.start - pad);
    target = Math.max(0, Math.round(target));
    return Math.abs(target - view.scroll) < 1 ? null : target;
}

// The box changed its size (Pedidos e chat opened under the list, its splitter
// let go, a window made smaller): what was in view stays in view, and what the
// operator had scrolled away from is not gone after. `was`: the view before;
// `rows`: { item, prev, next } from the most to the least important, a missing
// one left out — the first whose item was wholly in view counts, with its
// neighbours that were too. -> as keepInView.
export function staysInView(view, was, rows) {
    const shows = (v, a) => Boolean(a) && a.start >= v.scroll - 2 && a.end <= v.scroll + v.size + 2;
    const row = rows.find((r) => r && shows(was, r.item));
    if (!row) return null;
    const next = shows(was, row.next) ? row.next : null;
    if (shows(view, row.item) && (!next || shows(view, next))) return null;
    return keepInView(view, row.item, { next, prev: shows(was, row.prev) ? row.prev : null });
}

// The cards among what matched: the No ar tag inside a card has the card's own
// class, and taken for the last card it measured the tag, not the card's end,
// and found no next card (2026-12-26: the row on air was left cut at the edge).
export const outermost = (els) => els.filter((el) => !els.some((o) => o !== el && o.contains(el)));

// A pointer press may become the first half of a double click. Let that
// gesture finish on the row it started on instead of moving rows underneath
// it during React's following commit (audit 2026-11-28, HEUR-008).
export const POINTER_SCROLL_GUARD_MS = 400;
export function mayKeepInViewAfterPointer(pointerAt = null, now = 0) {
    return !Number.isFinite(pointerAt) || now - pointerAt >= POINTER_SCROLL_GUARD_MS;
}
