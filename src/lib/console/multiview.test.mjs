import test from "node:test";
import assert from "node:assert/strict";
import { MV_PAGES, DEFAULT_TILES, MV_COUNTS, normalizeCount, normalizeTiles, pickTile, tileStatus, motionTile } from "./multiview.js";

test("four known outputs by default, all of them pickable", () => {
    assert.equal(DEFAULT_TILES.length, 4);
    assert.ok(DEFAULT_TILES.every((p) => MV_PAGES.includes(p)));
    assert.deepEqual(MV_PAGES, ["/Projection", "/LyricProjection", "/VideoProjection", "/CommunicationProjection", "/StageView", "/PastorView"]);
});

test("a saved list keeps what it can and fills the whole order, never twice", () => {
    const FULL = [...DEFAULT_TILES, "/VideoProjection", "/PastorView"];
    assert.deepEqual(normalizeTiles(null), FULL);
    assert.deepEqual(normalizeTiles("x"), FULL);
    assert.deepEqual(normalizeTiles(["/PastorView", "/Nope", "/PastorView", "/VideoProjection"]),
        ["/PastorView", "/VideoProjection", "/Projection", "/LyricProjection", "/StageView", "/CommunicationProjection"]);
    // Quantas telas (P4 = A): 1, 2, 4 or 6; anything else is 4.
    assert.deepEqual(MV_COUNTS, [1, 2, 4, 6]);
    assert.equal(normalizeCount(6), 6);
    assert.equal(normalizeCount("2"), 2);
    for (const bad of [0, 3, 5, 9, null, "x"]) assert.equal(normalizeCount(bad), 4);
});

test("picking an output shown elsewhere swaps the two quadrants", () => {
    const t = normalizeTiles(DEFAULT_TILES); // Projeção, Letras, Palco, Avisos, Vídeo, Pastor
    assert.deepEqual(pickTile(t, 1, "/PastorView"), ["/Projection", "/PastorView", "/StageView", "/CommunicationProjection", "/VideoProjection", "/LyricProjection"]);
    assert.deepEqual(pickTile(t, 0, "/StageView"), ["/StageView", "/LyricProjection", "/Projection", "/CommunicationProjection", "/VideoProjection", "/PastorView"]);
    assert.deepEqual(pickTile(t, 0, "/Projection"), t);
    assert.deepEqual(pickTile(t, 7, "/PastorView"), t);
    assert.deepEqual(pickTile(t, 1, "/Nope"), t);
});

test("where each output is on screen now: problems first, nothing open said plainly", () => {
    const rows = [
        { local: true, key: "/Projection", state: "connected", problem: false },
        { local: false, screen: "/Projection", state: "connected", problem: false },
        { local: true, key: "/StageView", state: "closed", problem: true },
        { local: false, screen: "/StageView", state: "connected", problem: false },
        { local: true, key: "/LyricProjection", state: "unused", problem: false },
        { local: true, key: "/VideoProjection", state: "reconnecting", problem: true },
    ];
    assert.deepEqual(tileStatus("/Projection", rows), { text: "em 2 telas", state: "" });
    assert.deepEqual(tileStatus("/StageView", rows), { text: "1 com problema", state: "warn" });
    assert.deepEqual(tileStatus("/LyricProjection", rows), { text: "sem tela aberta", state: "idle" });
    assert.deepEqual(tileStatus("/VideoProjection", rows), { text: "1 com problema", state: "warn" });
    assert.deepEqual(tileStatus("/PastorView", []), { text: "sem tela aberta", state: "idle" });
    assert.deepEqual(tileStatus("/Projection", [rows[0]]), { text: "em 1 tela", state: "" });
    // A TV behind the notice of a browser too old shows nothing of it (mark 12).
    const tv = (old) => ({ local: false, screen: "/Projection", state: "connected", problem: false, old });
    assert.deepEqual(tileStatus("/Projection", [rows[0], tv(2)]), { text: "em 1 tela", state: "" });
    assert.deepEqual(tileStatus("/Projection", [tv(2)]), { text: "sem tela aberta", state: "idle" });
    assert.deepEqual(tileStatus("/Projection", [rows[0], tv(1)]), { text: "em 2 telas", state: "" });
});

test("in the modo treino no quadrant says a real screen shows the practice (DEZ-300)", () => {
    const rows = [{ local: true, key: "/Projection", state: "connected" }, { local: false, screen: "/Projection", state: "connected" }, { local: true, key: "/StageView", state: "wrong", problem: true }];
    assert.deepEqual(tileStatus("/Projection", rows, true), { text: "treino", state: "" });
    assert.deepEqual(tileStatus("/Projection", rows, true, true), { text: "treino", state: "" });
    assert.deepEqual(tileStatus("/Projection", rows, false, true), { text: "Texto oculto", state: "" }, "Camadas' eye: this quadrant shows the Fundo alone");
    assert.deepEqual(tileStatus("/LyricProjection", rows, false, true), { text: "sem tela aberta", state: "idle" });
    assert.deepEqual(tileStatus("/StageView", rows, true), { text: "1 com problema", state: "warn" }, "a problem is a real screen's");
    assert.deepEqual(tileStatus("/LyricProjection", rows, true), { text: "sem tela aberta", state: "idle" });
});

test("one quadrant plays videos: Projeção, else Vídeo", () => {
    assert.equal(motionTile(DEFAULT_TILES), 0);
    assert.equal(motionTile(["/StageView", "/VideoProjection", "/PastorView", "/LyricProjection"]), 1);
    assert.equal(motionTile(["/StageView", "/PastorView", "/LyricProjection", "/CommunicationProjection"]), -1);
});
