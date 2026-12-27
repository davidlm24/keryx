import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { followPosition } from "@shared/live-state.mjs";
import { keryx } from "@/api/keryxClient";
import { useLiveState } from "@/hooks/useLiveState";
import { watchFit } from "@/hooks/useBoxFit";
import { fitScale, fitSearch, lineRoom, LINE_MIN } from "@/lib/screenFit";
import { columnOf, litGroups, litAt, nextLine, isNear, glideMs, placeRows, underTitle, insetOf, hasWords, GAP, EASE } from "@/lib/karaoke";

// A song in Karaokê on a screen (owner 2026-12-26, request 4; the rules are
// src/lib/karaoke.js): the lit line, pair or stanza where the theme puts its
// text, in the theme's size, font, colour and margin, the lines round it faint;
// the column goes up as the song goes on. Loaded on demand (ScreenRenderer's
// Lyrics), never by the Palco, the Pastor or the Transmissão.
//
// Only transform and opacity move, each row a layer of its own, and only the
// rows near the lit one are drawn: a weak TV never lays anything out per frame.
// The song's position is read from the live state as it is, never from the
// screen's own view of it (a rule that leaves the video out has no position),
// and one timer waits for the next line.
//
// `still`: the slide's first line lit, nothing moves (a preview); `calm`: it
// cuts (the console's Programa asked for less motion). `ghost`: this screen as
// it was, leaving: it draws what was drawn last (`left`), for the position is
// gone with the song. `late`: it came while this very slide was drawn whole, that
// many ms after it, and goes on with its way in from there. `look`: { text, extra, vars, nudge, size, pos, align }.
// `clock`: { t, goes, rate }, the page Marcar os tempos drawing its draft at the
// time it plays: the live state is not looked at, and who gives it draws the
// column again at each line.
const AROUND = 3; // rows kept ready past the steps before and after

export default function Karaoke({ content, look, titled, still = false, calm = false, ghost = false, late = 0, left, clock = null }) {
    const raw = useLiveState();
    const titleRef = useRef(null), areaRef = useRef(null), boxRef = useRef(null), probeRef = useRef(null), emRef = useRef(null), rowsRef = useRef(null);
    const [view, setView] = useState(() => (ghost && left.current.karaoke?.of === content.startedAt ? left.current.karaoke : null));
    const kept = ghost && view !== null; // the ghost of what was on the screen
    const [began] = useState(late);
    const [geo, setGeo] = useState(0);
    const [, tick] = useState(0);

    // ---- which step is lit ----
    const song = !clock && raw?.content?.startedAt === content.startedAt ? raw : null;
    const follow = song?.content.follow;
    const now = keryx.live.now();
    const pos = still || !follow || follow.paused || !content.stage.karaoke.at ? null : followPosition(song, now);
    const t = clock ? clock.t : pos === null ? null : pos + (follow.offset || 0);
    const goes = clock ? clock.goes : t !== null && followPosition(song, now + 1000) > pos;
    const led = still || t !== null;
    // The song by what it says: every change of the live state brings it anew.
    const words = useMemo(() => JSON.stringify([content.slides, content.stage.karaoke, content.ends]), [content]);
    const byLine = useMemo(() => columnOf(content, true), [words]); // eslint-disable-line react-hooks/exhaustive-deps
    const byHand = useMemo(() => columnOf(content, false), [words]); // eslint-disable-line react-hooks/exhaustive-deps
    const was = useRef(null);
    let column = led ? byLine : byHand;
    let lit = litAt(column, content.index, t, content.intro);
    // The sound ended on the last line of the song: it stays lit until the next
    // slide, the Fim or Esc, never the whole stanza again.
    const last = was.current;
    if (!clock && !led && last?.led && last.of === content.startedAt && last.step.slide === content.index && !content.intro
        && !byLine.steps.slice(last.lit + 1).some((s) => !s.wall) && !followed(song)) { column = byLine; lit = last.lit; }
    const step = column.steps[lit];
    const next = goes && !clock ? nextLine(column, lit) : null;
    const nextAt = goes ? column.steps[lit + 1]?.at ?? null : null;
    useEffect(() => {
        if (next === null) return undefined;
        const id = setTimeout(() => tick((n) => n + 1), Math.max(0, (next - t) * 1000) + 5);
        return () => clearTimeout(id);
    });

    // ---- where everything stands ----
    const sizes = useRef(new Map()); // slide, led or by hand -> its lines measured (sizeOf)
    const lookKey = JSON.stringify(look);
    useLayoutEffect(() => {
        if (kept) return undefined;
        return watchFit(() => { sizes.current = new Map(); setGeo((n) => n + 1); }, areaRef.current, emRef.current);
    }, [kept, lookKey, words, titled]);
    // Measured on a hidden copy: the slide at the size its widest line fits in
    // (one size for the whole slide: the letters never change from line to line),
    // wrapped only under LINE_MIN; then the lines it lights together fit the height
    // (a stanza lit whole is smaller than its lines one by one, when it is long).
    const sizeOf = useCallback((column, i, area) => {
        const key = `${column.led}:${i}`;
        const seen = sizes.current.get(key);
        if (seen) return seen;
        const probe = probeRef.current;
        const texts = hasWords(content.slides[i]) ? content.slides[i].text.split("\n") : ["mmm"];
        probe.replaceChildren(...texts.map((text) => { const el = document.createElement("div"); el.textContent = text || " "; return el; }));
        const els = [...probe.children];
        const at = (f, wrap) => {
            probe.style.fontSize = `${f}em`;
            for (const el of els) { el.style.whiteSpace = wrap ? "pre-wrap" : "pre"; el.style.maxWidth = wrap ? `${area.width}px` : "none"; }
        };
        at(1, false);
        const wide = Math.max(...els.map((el) => el.offsetWidth));
        const scale = fitScale(area.width, wide, LINE_MIN);
        const wrap = wide * scale > area.width + 1;
        const groups = litGroups(column, i);
        const h = fitSearch((f) => {
            at(scale * f, wrap);
            return groups.every(([a, b]) => els.slice(a, b).reduce((sum, el) => sum + el.offsetHeight, 0) <= area.room + 1);
        });
        at(scale * h, wrap);
        const out = { size: scale * h, wrap, h: els.map((el) => el.offsetHeight), w: Math.max(...els.map((el) => el.offsetWidth)) };
        probe.replaceChildren();
        sizes.current.set(key, out);
        return out;
    }, [words]); // eslint-disable-line react-hooks/exhaustive-deps

    const id = `${column.led}:${lit}`;
    useLayoutEffect(() => {
        if (kept || !geo) return;
        const el = areaRef.current, box = boxRef.current;
        if (!el.clientWidth) return;
        // The room of a line: the area less what the Faixa or the Bloco takes.
        const cs = getComputedStyle(box);
        const px = (v) => parseFloat(v) || 0;
        const padX = px(cs.paddingLeft) + px(cs.marginLeft), padY = px(cs.paddingTop);
        const screen = el.closest(".ks")?.clientWidth || el.clientWidth;
        const area = { width: lineRoom(el.clientWidth, { maxWidth: look.extra.maxWidth, paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight, marginLeft: cs.marginLeft, marginRight: cs.marginRight }), room: el.clientHeight - 2 * padY };
        // Where the song's title ends, from the top of the area.
        const title = titleRef.current;
        const head = title ? title.offsetTop + title.offsetHeight - el.parentElement.offsetTop - el.offsetTop : 0;
        const steps = column.steps;
        const from = Math.max(0, steps[Math.max(0, lit - 1)].a - AROUND);
        const to = Math.min(column.rows.length, steps[Math.min(steps.length - 1, lit + 1)].b + AROUND);
        const near = column.rows.slice(from, to).map((r) => { const m = sizeOf(column, Math.max(0, r.slide), area); return { ...r, m, h: m.h[r.line || 0] }; });
        const { y, show, top, height } = placeRows(near, [step.a - from, step.b - from], { room: el.clientHeight, pos: look.pos, pad: padY, gap: (GAP * screen) / 100, head, nudge: ((look.nudge || 0) * 0.5625 * screen) / 100 });
        const x = look.align === "left" ? padX : look.align === "right" ? el.clientWidth - padX - area.width : (el.clientWidth - area.width) / 2;
        const rows = near.map((r, i) => {
            const inset = insetOf({ justify: look.extra.textAlign === "justify", band: look.band, align: look.align }, area.width, r.m.w);
            return { key: r.key, text: r.text, note: r.note, y: Math.round(y[i]), o: show[i], x: x + inset, w: area.width - inset, size: r.m.size, wrap: r.m.wrap };
        });
        const wide = sizeOf(column, Math.max(0, step.slide), area).w;
        const bx = look.align === "left" ? padX : look.align === "right" ? el.clientWidth - padX - wide : (el.clientWidth - wide) / 2;
        const back = { y: top - padY, h: height + 2 * padY, x: look.band ? 0 : bx - px(cs.paddingLeft), w: look.band ? el.clientWidth - px(cs.marginLeft) - px(cs.marginRight) : wide + 2 * px(cs.paddingLeft), o: step.wall ? 0 : 1 };
        const before = was.current;
        const here = { of: content.startedAt, led: column.led, lit, step };
        const same = before && before.of === here.of && before.led === here.led && before.lit === here.lit;
        const nearby = before && before.of === here.of && isNear(before, here);
        // Laid out again where it was (a resize, a font): at once.
        const ms = still || calm || same || !nearby ? 0 : glideMs(nextAt === null ? null : (nextAt - t) / (clock?.rate || 1));
        was.current = here;
        const olds = ms && view ? view.rows : null;
        if (olds && title) for (const r of rows) { const old = olds.find((o) => o.key === r.key); r.fade = old ? underTitle(old, r, head, ms) : null; }
        const drawn = { of: here.of, rows, back, ms, at: performance.now(), from: olds, turn: (view?.turn || 0) + (view && !same && !nearby ? 1 : 0) };
        if (left && !ghost) left.current.karaoke = drawn;
        setView(drawn);
    }, [id, geo, content.startedAt]); // eslint-disable-line react-hooks/exhaustive-deps

    // The ghost of a column caught half way goes on from there.
    useLayoutEffect(() => {
        const gone = kept && view.from ? performance.now() - view.at : Infinity;
        if (gone >= view?.ms || !rowsRef.current) return;
        view.rows.forEach((r, i) => {
            const old = view.from.find((o) => o.key === r.key), el = rowsRef.current.children[i];
            if (!old || !el?.animate) return;
            const glide = { duration: view.ms, easing: EASE };
            const way = el.animate([{ transform: move(0, old.y) }, { transform: move(0, r.y) }], glide);
            const fade = el.animate([{ opacity: old.o }, { opacity: r.o }], { ...(r.fade || glide), fill: "backwards" });
            way.currentTime = fade.currentTime = gone;
        });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    // The Faixa or the Bloco takes its new size with the column: scaled, never laid out per frame.
    const back = view?.back;
    const backWas = useRef(null);
    useLayoutEffect(() => {
        const old = backWas.current;
        backWas.current = back;
        if (!old || !back || kept || !view.ms || !old.o || !back.o) return;
        if (old.y === back.y && old.h === back.h && old.x === back.x && old.w === back.w) return;
        boxRef.current.animate?.([{ transform: `${move(old.x, old.y)} scale(${old.w / back.w}, ${old.h / back.h})` }, { transform: move(back.x, back.y) }], { duration: view.ms, easing: EASE });
    }, [back]); // eslint-disable-line react-hooks/exhaustive-deps

    const travel = (fade) => (view?.ms ? `transform ${view.ms}ms ${EASE}, opacity ${fade ? `${fade.duration}ms ${fade.easing} ${fade.delay}ms` : `${view.ms}ms ${EASE}`}` : "none");
    const { maxWidth: _w, backgroundColor, padding, borderRadius, marginInline, alignSelf: _s, boxDecorationBreak: _d, WebkitBoxDecorationBreak: _k, ...extra } = look.extra;
    const fades = still || calm || ghost ? "" : "ks-kk-in";
    const silent = step.wall;
    return (
        <>
            {titled && content.title && <div ref={titleRef} className="ks-title ks-kk-title" style={{ fontFamily: look.text.fontFamily, opacity: silent ? 0 : undefined, transition: travel() }}>{content.title}</div>}
            <div className={`ks-content ks-kk ks-al-${look.align} ks-pos-${look.pos}`} style={{ "--ks-size": `${look.size}cqw`, ...look.vars }}>
                <div ref={areaRef} className="ks-text ks-kk-area" style={{ ...look.text, ...extra }}>
                    <i ref={emRef} className="ks-kk-em" />
                    <i ref={boxRef} className="ks-kk-box" style={{ padding, borderRadius, marginInline, ...(back ? { backgroundColor, width: back.w, height: back.h, transform: move(back.x, back.y), opacity: back.o, transition: view.ms ? `opacity ${view.ms}ms linear` : "none" } : { opacity: 0 }) }} />
                    {view && (
                        <div key={view.turn} ref={rowsRef} className={fades} style={began && !view.turn ? { animationDelay: `${-began}ms` } : undefined}>
                            {view.rows.map((r) => (
                                <div key={r.key} className={`ks-kk-row ${r.o === 1 ? "is-lit" : ""}`} aria-hidden={r.o ? undefined : "true"} style={{ left: r.x, width: r.w, transform: move(0, r.y), opacity: r.o, transition: travel(r.fade) }}>
                                    <span className={r.wrap ? "is-wrap" : undefined} style={{ fontSize: `${r.size}em` }}>{r.note ? <Notes /> : r.text || " "}</span>
                                </div>
                            ))}
                        </div>
                    )}
                    <span ref={probeRef} className="ks-kk-probe" aria-hidden="true" />
                </div>
            </div>
        </>
    );
}

const move = (x, y) => `translate(${x}px, ${y}px)`;
// Whether what the song follows is still there (paused included).
const followed = (state) => Boolean(state?.content?.follow) && followPosition(state, 0) !== null;

// ♪ ♪ ♪, drawn: a church's font may not have the sign.
function Notes() {
    return (
        <svg className="ks-kk-notes" viewBox="0 0 72 24" aria-hidden="true">
            {[0, 26, 52].map((x) => <path key={x} transform={`translate(${x} 0)`} d="M7 2v13.2A4.2 3.4 0 1 0 9.2 18V8.2c2.8.7 4.7 2.2 4.9 5.6 1.9-4.6.1-7.6-2.3-9.4C10.3 3.3 9.3 2.9 9.2 2Z" />)}
        </svg>
    );
}
