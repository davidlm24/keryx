import { useEffect, useRef } from "react";
import { keepInView, mayKeepInViewAfterPointer, outermost, staysInView } from "@/lib/console/keepInView";

// The box that actually scrolls: the list itself, else the nearest
// ancestor that scrolls (the Setlist scrolls in its panel's body).
function scrollerOf(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
        const st = getComputedStyle(n);
        const y = /(auto|scroll)/.test(st.overflowY) && n.scrollHeight > n.clientHeight + 1;
        const x = /(auto|scroll)/.test(st.overflowX) && n.scrollWidth > n.clientWidth + 1;
        // A row of cards that also scrolls down (the No ar strip, capped) still follows across.
        if (y || x) return { box: n, horizontal: x && (!y || (st.display === "flex" && st.flexDirection === "row")) };
    }
    return null;
}

// Where the card(s) matching `selector` are along the list, and their
// neighbours: { item, prev, next }, or null.
function rowIn(root, selector, { box, horizontal }) {
    const els = outermost([...root.querySelectorAll(selector)]);
    if (!els.length) return null;
    const first = els[0];
    const last = els[els.length - 1];
    const b = box.getBoundingClientRect();
    const span = (n) => {
        if (!n) return null;
        const r = n.getBoundingClientRect();
        return horizontal
            ? { start: r.left - b.left + box.scrollLeft, end: r.right - b.left + box.scrollLeft }
            : { start: r.top - b.top + box.scrollTop, end: r.bottom - b.top + box.scrollTop };
    };
    // A neighbour is the next card, never the list's drop tail, a drag's lit
    // slot or a hidden row.
    const sib = (n, dir) => { while (n && (n.hasAttribute?.("data-sort-tail") || n.classList?.contains("kx-sort-slot") || !n.getClientRects().length)) n = n[dir]; return n; };
    return { item: { start: span(first).start, end: span(last).end }, prev: span(sib(first.previousElementSibling, "previousElementSibling")), next: span(sib(last.nextElementSibling, "nextElementSibling")) };
}

// Keep the card(s) matching `selector` inside `ref` in view with their
// neighbours (src/lib/console/keepInView.js, owner 2026-10-16): the list moves
// at the next-to-last card. Several matches (verses on air together) count
// as one span. Sets the scroller's own offset, never scrollIntoView (which
// also scrolls the boxes around it).
// enabled: false keeps it still; pointerAt (a ref holding the time of the
// list's last pointer press) skips a move right after a press there.
export default function useKeepInView(ref, selector, deps, { pointerAt = null, enabled = true } = {}) {
    useEffect(() => {
        if (!enabled) return;
        if (pointerAt && !mayKeepInViewAfterPointer(pointerAt.current, performance.now())) return;
        const root = ref.current;
        if (!root) return;
        const found = scrollerOf(root);
        const row = found && rowIn(root, selector, found);
        if (!row) return;
        const { box, horizontal } = found;
        // What stays over the list's top while it scrolls (a bar) hides a row
        // as the edge does: the box says how tall it is, as for a focus.
        const over = horizontal ? 0 : parseFloat(getComputedStyle(box).scrollPaddingTop) || 0;
        const target = keepInView({ scroll: horizontal ? box.scrollLeft : box.scrollTop + over, size: horizontal ? box.clientWidth : box.clientHeight - over }, row.item, row);
        if (target === null) return;
        if (horizontal) box.scrollLeft = target; else box.scrollTop = Math.max(0, target - over);
    }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

// The box of a list down a column changed its height, at rest: never at every
// frame of a splitter or of a fold (staysInView; `selectors` from the most to
// the least important). A list hidden meanwhile (a page of its window over it)
// comes back as it was, but when what the first one matches changed under it:
// useKeepInView had no box to scroll then, so the list goes to it now.
export function useStaysInView(ref, selectors, deps = []) {
    const wanted = useRef(selectors);
    wanted.current = selectors;
    useEffect(() => {
        const root = ref.current;
        let box = root;
        while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
        if (!box) return undefined;
        let size = 0; // the last height it had
        let was = null; // the view before the change going on
        let hidden = null; // what the first selector matched as it was hidden
        let timer = 0;
        const ro = new ResizeObserver(() => {
            const h = box.clientHeight;
            if (!h) { hidden = hidden || [size ? root.querySelector(wanted.current[0]) : undefined]; return; }
            if (size && h !== size && !was) was = { scroll: box.scrollTop, size };
            size = h;
            if (!was && !hidden) return;
            clearTimeout(timer);
            timer = setTimeout(() => {
                const view = { scroll: box.scrollTop, size: box.clientHeight };
                const rows = wanted.current.map((s) => rowIn(root, s, { box }));
                const moved = hidden && rows[0] && root.querySelector(wanted.current[0]) !== hidden[0];
                const target = moved ? keepInView(view, rows[0].item, rows[0]) : was && staysInView(view, was, rows);
                was = null;
                hidden = null;
                if (Number.isFinite(target)) box.scrollTop = target;
            }, 250);
        });
        ro.observe(box);
        return () => { ro.disconnect(); clearTimeout(timer); };
    }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

// A row focused with Tab follows the selection (audit A11Y-18, C-60): ↑/↓
// move the green selection and Enter acts on the focused row, so while the
// focus is on a row of this list (`rowSel`) it moves to the selected one
// (`selectedSel`). A mouse click never leaves focus on a row (Console.jsx
// onMouseClick), so this only ever follows the keyboard. The scrolling stays
// useKeepInView's.
export function useFocusFollows(ref, rowSel, selectedSel, deps) {
    useEffect(() => {
        const root = ref.current;
        const at = typeof document !== "undefined" ? document.activeElement : null;
        if (!root || !at || !root.contains(at) || !at.matches(rowSel)) return;
        const to = root.querySelector(selectedSel);
        if (to && to !== at) to.focus({ preventScroll: true });
    }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
