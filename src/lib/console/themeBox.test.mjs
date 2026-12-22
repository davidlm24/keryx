import test from "node:test";
import assert from "node:assert/strict";
import { themeBoxRect, rectToTheme, BOX_H, MIN_WIDTH, SAFE, safeArea, marginOf, marginFromEdge } from "./themeBox.js";

test("the safe area is screen.css's padding: 8 % each side, 7cqw above and below", () => {
    assert.deepEqual(SAFE, { x: 8, y: 12.4, w: 84, h: 75.1 });
});

test("an untouched theme is a centred, full-width box in the middle third of the safe area", () => {
    const r = themeBoxRect({});
    assert.deepEqual(r, { x: 8, y: 37.5, w: 84, h: 25 });
    // And that rectangle writes nothing back.
    assert.deepEqual(rectToTheme(r), { text_align: "", text_position: "", text_max_width: "", text_nudge: "" });
});

test("align and position place the box; the width is a % of the safe area, as on screen", () => {
    assert.deepEqual(themeBoxRect({ text_align: "left", text_position: "top", text_max_width: 60 }), { x: 8, y: 12.4, w: 50.4, h: 25 });
    assert.deepEqual(themeBoxRect({ text_align: "right", text_position: "bottom", text_max_width: 50 }), { x: 50, y: 62.5, w: 42, h: 25 });
    // Centre with a width: centred horizontally.
    assert.equal(themeBoxRect({ text_max_width: 60 }).x, 24.8);
});

test("the nudge moves the box, never out of the safe area", () => {
    assert.equal(themeBoxRect({ text_nudge: 10 }).y, 47.5);
    assert.equal(themeBoxRect({ text_nudge: -10 }).y, 27.5);
    assert.equal(themeBoxRect({ text_position: "bottom", text_nudge: 20 }).y, 62.5, "bottom + 20 stays at the area's foot");
    assert.equal(themeBoxRect({ text_position: "top", text_nudge: -20 }).y, 12.4);
});

test("round trip: fields -> rect -> the same fields", () => {
    for (const style of [
        { text_align: "left", text_position: "top", text_max_width: 60, text_nudge: "" },
        { text_align: "right", text_position: "bottom", text_max_width: 48, text_nudge: "" },
        { text_align: "", text_position: "", text_max_width: "", text_nudge: "" },
        { text_align: "", text_position: "top", text_max_width: "", text_nudge: 8 },
        { text_align: "", text_position: "", text_max_width: 70, text_nudge: -6 },
    ]) {
        assert.deepEqual(rectToTheme(themeBoxRect(style)), style);
    }
});

test("a dragged rectangle snaps to the nearest zone and keeps the leftover as nudge", () => {
    // Near the left-top corner: left / top, a small nudge.
    assert.deepEqual(rectToTheme({ x: 9, y: 13.4, w: 50.4, h: BOX_H }), { text_align: "left", text_position: "top", text_max_width: 60, text_nudge: 1 });
    // A bit under the middle: middle with a positive nudge.
    const mid = rectToTheme({ x: 24.8, y: 45.5, w: 50.4, h: BOX_H });
    assert.equal(mid.text_position, "");
    assert.equal(mid.text_nudge, 8);
    // Width never goes under the minimum nor over the safe area.
    assert.equal(rectToTheme({ x: 8, y: 12.4, w: 10, h: BOX_H }).text_max_width, MIN_WIDTH);
    assert.equal(rectToTheme({ x: 0, y: 37.5, w: 140, h: BOX_H }).text_max_width, "");
    // Dragged past the screen's edge: back inside the safe area.
    assert.equal(rectToTheme({ x: -20, y: -10, w: 50.4, h: BOX_H }).text_align, "left");
});

test("a band stretches edge to edge: the width is locked", () => {
    assert.equal(themeBoxRect({ text_box: "band", text_max_width: 60 }).w, 100);
    assert.equal(themeBoxRect({ text_box: "band" }).x, 0);
    assert.equal(rectToTheme({ x: 0, y: 12.4, w: 60, h: BOX_H }, { box: "band" }).text_max_width, "");
});

test("the theme's Margem (owner 2026-10-30, M = A): the safe area follows it, 7/8 of it above and below", () => {
    assert.equal(marginOf({}), 8);
    assert.equal(marginOf({ text_margin: "" }), 8);
    assert.equal(marginOf({ text_margin: 0 }), 0);
    assert.equal(marginOf({ text_margin: 40 }), 20, "clamped to 20");
    assert.deepEqual(safeArea(0), { x: 0, y: 0, w: 100, h: 100 });
    const g = safeArea(12);
    assert.equal(g.x, 12);
    assert.equal(g.w, 76);
    assert.equal(Math.round(g.y * 10) / 10, 18.7);
    // A wider Margem moves a left box in and narrows the full width.
    assert.deepEqual(themeBoxRect({ text_margin: 12, text_align: "left", text_max_width: 50 }).x, 12);
    assert.equal(themeBoxRect({ text_margin: 12 }).w, 76);
    // And the round trip holds with it.
    const style = { text_align: "right", text_position: "bottom", text_max_width: 60, text_nudge: "" };
    assert.deepEqual(rectToTheme(themeBoxRect({ ...style, text_margin: 4 }), { margin: 4 }), style);
});

test("marginFromEdge: a handle dragged to either side, whole cqw; the factory 8 writes nothing", () => {
    assert.equal(marginFromEdge(12.4), 12);
    assert.equal(marginFromEdge(88), 12, "the right edge counts from the right");
    assert.equal(marginFromEdge(8.2), "");
    assert.equal(marginFromEdge(-5), 0);
    assert.equal(marginFromEdge(40), 20);
});

// ---- Where the text sits (owner 2026-12-20) ----
import { textAnchors, placeText } from "./themeBox.js";

test("textAnchors: the text's own place in each position, as screen.css puts it", () => {
    const a = textAnchors(20);
    assert.equal(Math.round(a.top.at * 10) / 10, 16, "Alto: the safe area's top + 2cqw");
    assert.equal(a.middle.at, 40, "Meio: centred on the screen");
    assert.equal(Math.round(a.bottom.at * 10) / 10, 65.8, "Baixo: the foot - 1cqw - its height");
    // Never out of the safe area, never more than 20 % from its own place.
    assert.ok(a.middle.lo >= 20 - 0.001 && a.middle.hi <= 60 + 0.001);
    assert.ok(a.top.lo >= a.top.at - 0.001, "Alto cannot go above its own padding");
});

test("placeText: the text lands where it was asked, and on a position's own place within 1,5 %", () => {
    assert.deepEqual(placeText(40, 20), { text_position: "", text_nudge: "", top: 40, limit: false }, "the factory look writes nothing");
    assert.deepEqual(placeText(41, 20), { text_position: "", text_nudge: "", top: 40, limit: false }, "snaps to Meio");
    assert.deepEqual(placeText(45, 20), { text_position: "", text_nudge: 5, top: 45, limit: false });
    const up = placeText(22, 20);
    assert.equal(up.text_position, "top");
    assert.ok(Math.abs(up.top - 22) <= 0.25);
    const down = placeText(60, 20);
    assert.equal(down.text_position, "bottom");
    assert.ok(Math.abs(down.top - 60) <= 0.25, "the nudge is kept in steps of 0,5 %");
});

test("placeText: dragging down a little never moves the text much, across Alto → Meio → Baixo", () => {
    for (const h of [8, 15, 25, 40, 55]) {
        let last = null;
        for (let want = 0; want <= 100; want += 0.25) {
            const { top } = placeText(want, h);
            if (last !== null) assert.ok(Math.abs(top - last) <= 2.1, `h ${h}: from ${last} to ${top} at ${want}`);
            last = top;
        }
    }
});

test("placeText: asked past the safe area, it stops at its edge; the Margem moves the edge", () => {
    const high = placeText(-30, 20);
    assert.equal(high.text_position, "top");
    assert.equal(high.top, Math.round(textAnchors(20).top.lo * 10) / 10);
    const low = placeText(130, 20);
    assert.equal(low.text_position, "bottom");
    assert.equal(low.top, Math.round(textAnchors(20).bottom.hi * 10) / 10);
    assert.ok(placeText(-30, 20, 0).top < high.top, "no Margem: closer to the edge");
});

// ---- What the canvas shows and the keys do (T1–T4 = A) ----
import { snapGuides, boxReadout, stepText, stepColumn, PLACE_DEFAULT } from "./themeBox.js";

test("placeText says when the text was asked past the screen's limit", () => {
    assert.equal(placeText(45, 20).limit, false);
    assert.equal(placeText(-30, 20).limit, true);
    assert.equal(placeText(130, 20).limit, true);
});

test("snapGuides: the text's own places and the columns, lit where the text sits", () => {
    const g = snapGuides({});
    assert.deepEqual(g.rows.map((r) => [r.label, r.on]), [["Alto", false], ["Meio", true], ["Baixo", false]]);
    assert.equal(Math.round(g.rows[0].y * 10) / 10, 16);
    assert.equal(Math.round(g.rows[2].y * 10) / 10, 85.8);
    assert.deepEqual(g.cols.map((c) => [c.x, c.on]), [[8, false], [50, true], [92, false]]);
    // With a nudge nothing is on: the text is between the lines.
    assert.ok(snapGuides({ text_nudge: 3 }).rows.every((r) => !r.on));
    const left = snapGuides({ text_align: "left", text_position: "bottom" });
    assert.equal(left.cols[0].on, true);
    assert.equal(left.rows[2].on, true);
    assert.equal(Math.round(left.zone.y * 10) / 10, 62.5, "the bottom third");
    assert.equal(left.column.x, 8);
    // A band spans the screen: no columns.
    assert.deepEqual(snapGuides({ text_box: "band" }).cols, []);
    assert.equal(snapGuides({ text_box: "band" }).column, null);
});

test("boxReadout: the Posição group's words", () => {
    assert.equal(boxReadout({}), "Meio · Centro");
    assert.equal(boxReadout({ text_position: "top", text_align: "left", text_nudge: 3.5 }), "Alto · Esq. · +3,5 %");
    assert.equal(boxReadout({ text_nudge: -2 }), "Meio · Centro · -2 %");
    assert.equal(boxReadout({ text_position: "top" }, "move", { limit: true }), "Alto · Centro · no limite");
    assert.equal(boxReadout({ text_box: "band" }), "Meio");
    assert.equal(boxReadout({ text_max_width: 80 }, "width"), "Largura 80 %");
    assert.equal(boxReadout({}, "width"), "Largura 100 %");
    assert.equal(boxReadout({ text_margin: 12 }, "margin"), "Margem 12");
    assert.equal(boxReadout({}, "margin"), "Margem 8");
});

test("stepText: the arrows move the text by 0,5 % and never stick to a position", () => {
    assert.deepEqual(stepText({}, 20, 8, 0.5), { text_position: "", text_nudge: 0.5, limit: false }, "off Meio by half a percent");
    assert.deepEqual(stepText({ text_nudge: 0.5 }, 20, 8, -0.5), { text_position: "", text_nudge: "", limit: false });
    assert.deepEqual(stepText({ text_nudge: 2 }, 20, 8, 2.5), { text_position: "", text_nudge: 4.5, limit: false });
    // Held down, the text walks the whole safe area, a step at a time.
    let style = {}, last = null, moved = 0;
    for (let i = 0; i < 400; i++) {
        style = { ...style, ...stepText(style, 20, 8, -0.5) };
        const top = textAnchors(20)[style.text_position || "middle"].at + (Number(style.text_nudge) || 0);
        if (last !== null && Math.abs(top - last) > 0.01) moved++;
        last = top;
    }
    assert.equal(style.text_position, "top", "reached Alto");
    assert.equal(stepText(style, 20, 8, -0.5).limit, true, "and stops at its limit");
    assert.ok(moved > 40);
});

test("stepColumn and the double click's place", () => {
    assert.equal(stepColumn({}, -1), "left");
    assert.equal(stepColumn({}, 1), "right");
    assert.equal(stepColumn({ text_align: "left" }, -1), "left");
    assert.equal(stepColumn({ text_align: "right" }, -1), "");
    assert.deepEqual(PLACE_DEFAULT, { text_align: "", text_position: "", text_nudge: "" });
});

test("resizeWidth: a side handle changes the width and nothing else (DEZ-106)", async () => {
    const { resizeWidth } = await import("./themeBox.js");
    for (const text_align of ["", "left", "right"]) for (const text_position of ["", "top", "bottom"]) for (let n = -20; n <= 20; n += 0.5) {
        const style = { text_align, text_position, text_nudge: n || "", text_max_width: 80 };
        for (const handle of ["e", "w"]) for (const dx of [-30, -0.5, 0, 0.5, 30]) {
            assert.deepEqual(Object.keys(resizeWidth(style, handle, dx)), ["text_max_width"]);
        }
    }
    // Centro: both edges move, so the edge held stays under the pointer.
    assert.equal(resizeWidth({}, "e", -8.4).text_max_width, 80);
    assert.equal(resizeWidth({}, "w", 8.4).text_max_width, 80);
    // Esq. and Dir. keep their own edge: only the free one moves.
    assert.equal(resizeWidth({ text_align: "left", text_max_width: 80 }, "e", -8.4).text_max_width, 70);
    assert.equal(resizeWidth({ text_align: "right", text_max_width: 80 }, "w", 8.4).text_max_width, 70);
    // Out again to the whole area: the factory width; never under the minimum.
    assert.equal(resizeWidth({ text_max_width: 80 }, "e", 30).text_max_width, "");
    assert.equal(resizeWidth({}, "e", -90).text_max_width, MIN_WIDTH);
    // In % of the safe area of the theme's own Margem.
    assert.equal(resizeWidth({ text_margin: 0 }, "e", -10, 0).text_max_width, 80);
    // A band goes edge to edge.
    assert.equal(resizeWidth({ text_box: "band" }, "e", -20).text_max_width, "");
});
