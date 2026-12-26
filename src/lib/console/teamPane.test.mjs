import test from "node:test";
import assert from "node:assert/strict";
import { PANE_GAP, PANE_MIN, setlistMin, teamNeeds, teamFit, foldForTeam, openTeamLayout, areaOf, teamHost, awaySay, openingTab, countLabel, teamTitle, emptyFieldStep } from "./teamPane.js";
import { fromArrangement, fromBibleArrangement, bibleStepped, fitDock, moveModules, normalizeDock, pathOf } from "./dock.js";
import { frontModules } from "./panelFront.js";
import { foldedList } from "./layout.js";

test("the area it needs: three rows of the Setlist and the pane", () => {
    assert.equal(setlistMin("compact"), 195);
    assert.equal(teamNeeds("compact"), 441);
    assert.equal(teamNeeds("comfortable"), 463);
});

test("below: 45 % of the area at first, between 240 and 380 px", () => {
    // The Setlist's areas of the default docks (1366×768, 960×600, 1440×900, 1920×1032).
    assert.deepEqual(teamFit({ w: 260, h: 678, density: "compact" }), { mode: "below", size: 305, min: 180, max: 477 });
    assert.equal(teamFit({ w: 252, h: 510, density: "compact" }).size, 240);
    assert.equal(teamFit({ w: 320, h: 662, density: "compact" }).size, 298);
    assert.equal(teamFit({ w: 320, h: 900, density: "comfortable" }).size, 380);
});

test("the height kept on this computer wins, and the Setlist keeps three rows", () => {
    const fit = (teamH, h = 678) => teamFit({ w: 260, h, density: "compact", teamH });
    assert.equal(fit(420).size, 420);
    assert.equal(fit(900).size, 678 - PANE_GAP - setlistMin("compact"));
    assert.equal(fit(20).size, PANE_MIN);
    for (const bad of [null, undefined, NaN, "300", 0, -4]) assert.equal(fit(bad).size, 305, String(bad));
});

test("a short area: the pane goes down to 180, then the Setlist to two rows and one", () => {
    const rows = (h) => { const f = teamFit({ w: 260, h, density: "compact" }); return f.mode === "below" ? Math.floor((h - PANE_GAP - f.size - setlistMin("compact", 0)) / 42) : f.mode; };
    assert.equal(rows(441), 3);
    assert.equal(rows(381), 3);
    assert.equal(rows(380), 2);
    assert.equal(rows(339), 2);
    assert.equal(rows(338), 1);
    assert.equal(rows(297), 1);
    assert.equal(rows(296), "cover");
    // Never more than the area: the two and the splitter always add up.
    for (let h = 297; h < 1000; h += 7) { const f = teamFit({ w: 260, h, density: "compact", teamH: 5000 }); assert.ok(h - PANE_GAP - f.size >= setlistMin("compact", 1)); }
});

test("beside: only a Setlist low and wide", () => {
    assert.deepEqual(teamFit({ w: 1228, h: 220, density: "compact" }), { mode: "beside", size: 300, min: 260, max: 1228 - 6 - 260 });
    assert.equal(teamFit({ w: 1228, h: 220, density: "compact", teamW: 420 }).size, 420);
    assert.equal(teamFit({ w: 1228, h: 500, density: "compact" }).mode, "below", "high enough");
    assert.equal(teamFit({ w: 559, h: 220, density: "compact" }).mode, "cover", "too narrow");
    assert.equal(teamFit({ w: 560, h: 220, density: "compact", teamW: 900 }).size, 294);
});

// ---- the folds, over the real dock ----
const FIT = { playerIdle: true, gone: ["onair"], head: 32 };
const dockAt = (w, h) => {
    const dock = fromArrangement({}, { width: w, height: h, tier: "wide" });
    const boxOf = (folded) => areaOf(fitDock(dock, w, h, { ...FIT, locked: { camadas: 232, temas: 232 }, folded: Object.keys(folded) }), "setlist");
    return { boxOf };
};

test("a short area folds Camadas, then Temas, and only as far as it needs", () => {
    const { boxOf } = dockAt(1428, 810);
    const open = boxOf({});
    assert.ok(open.h < teamNeeds("compact"), `Setlist ${open.h}`);
    const one = foldForTeam({}, { density: "compact", boxOf });
    assert.deepEqual(one, { camadas: true });
    assert.ok(boxOf(one).h >= teamNeeds("compact"));
    // Lower: both.
    const low = dockAt(1428, 640);
    assert.deepEqual(foldForTeam({}, { density: "compact", boxOf: low.boxOf }), { camadas: true, temas: true });
    // Already folded, or high enough: the very same object (nothing to save).
    const shut = { camadas: true, temas: true };
    assert.equal(foldForTeam(shut, { density: "compact", boxOf: low.boxOf }), shut);
    const high = dockAt(1428, 1000);
    const none = {};
    assert.equal(foldForTeam(none, { density: "compact", boxOf: high.boxOf }), none);
});

test("a fold that gives the Setlist no height is not made (another column's panels)", () => {
    const none = {};
    assert.equal(foldForTeam(none, { density: "compact", boxOf: () => ({ w: 260, h: 300 }) }), none);
    assert.equal(foldForTeam(none, { density: "compact", boxOf: () => ({ w: 900, h: 300 }) }), none, "beside it needs no height");
    assert.equal(foldForTeam(none, { density: "compact", boxOf: () => null }), none, "no Setlist on screen");
});

// The right column abas | camadas | temas | setlist, seven themes, low: a panel
// more over the Setlist, and folding one makes the window's size join others.
const crowded = (w, h, camadas = 144, temas = 272) => {
    const base = fromArrangement({}, { width: w, height: h, tier: "wide" });
    const dock = normalizeDock(moveModules(base, ["abas"], { kind: "group", path: pathOf(base.tree, "camadas"), zone: "top" }));
    const fit = (l) => fitDock(dock, w, h, { ...FIT, locked: { camadas, temas }, folded: foldedList(l.folded) });
    const open = (folded = {}) => {
        const layout = { folded, dock };
        const to = openTeamLayout(layout, { dock, density: "compact", fit });
        return { layout, ...to, frame: fit(to.layout), box: areaOf(fit(to.layout), "setlist") };
    };
    return { fit, open };
};

test("opening never leaves the Setlist behind another tab, whatever the folds join", () => {
    for (let h = 480; h <= 720; h += 6) {
        for (const folded of [{}, { camadas: true }, { temas: true }, { abas: true }]) {
            const to = crowded(1524, h).open(folded);
            assert.ok(frontModules(to.frame, to.shown || {}).includes("setlist"), `${h} ${JSON.stringify(folded)} -> ${JSON.stringify(to.layout.folded)}`);
        }
    }
    // The reviewers' case: alone at first, so no fold may join it to others.
    const { fit, open } = crowded(1524, 548);
    const before = areaOf(fit({ folded: {} }), "setlist");
    const after = open();
    assert.ok(after.box.others <= before.others, "still not joined");
});

test("Camadas and Temas joined as tabs: both fold where one alone gives nothing", () => {
    const { open } = crowded(1524, 600);
    const to = open();
    assert.deepEqual(to.layout.folded, { camadas: true, temas: true });
    assert.equal(teamFit({ ...to.box, density: "compact" }).mode, "below");
});

test("folds that do not get the pane below the list are not made", () => {
    const none = {};
    const boxOf = (f) => ({ w: 260, h: 200 + 30 * Object.keys(f).length, others: 0 });
    assert.equal(foldForTeam(none, { density: "compact", boxOf }), none);
    // One that joins the Setlist with other panels is not made either.
    const joins = (f) => (f.camadas ? { w: 260, h: 600, others: 1 } : { w: 260, h: 300, others: 0 });
    assert.equal(foldForTeam(none, { density: "compact", boxOf: joins }), none);
    // Camadas shares its tabs with another panel, so its fold does nothing: only Temas.
    const onlyTemas = (f) => ({ w: 260, h: f.temas ? 500 : 300, others: 0 });
    assert.deepEqual(foldForTeam(none, { density: "compact", boxOf: onlyTemas }), { temas: true });
});

test("the area of a group of tabs is without its strip; a folded one has none", () => {
    const g = (over) => ({ kind: "group", path: [0], tabs: ["setlist"], active: "setlist", w: 260, h: 600, ...over });
    assert.equal(areaOf(g(), "setlist").h, 600);
    assert.equal(areaOf(g({ tabs: ["camadas", "setlist"] }), "setlist").h, 568);
    assert.equal(areaOf(g({ fold: { on: true } }), "setlist"), null);
    assert.equal(areaOf(g(), "lib"), null);
    assert.equal(areaOf({ kind: "split", children: [{ gone: true, frame: g() }] }, "setlist"), null);
    assert.equal(areaOf(null, "setlist"), null);
});

test("it opens on what a menu asked for, else on the news, else on the last tab", () => {
    assert.equal(openingTab({ ask: "chat", unread: { pedidos: true } }), "chat");
    assert.equal(openingTab({ last: "pedidos", unread: { chat: true } }), "chat");
    assert.equal(openingTab({ last: "chat", unread: { pedidos: true, chat: true } }), "chat");
    assert.equal(openingTab({ last: "chat", unread: {} }), "chat");
    assert.equal(openingTab({}), "pedidos");
});

test("the balloon: the number inside it, and its name", () => {
    assert.deepEqual([0, 1, 9, 10, 40].map(countLabel), ["", "1", "9", "9+", "9+"]);
    assert.equal(teamTitle(), "Pedidos e chat");
    assert.equal(teamTitle({ count: 1, open: 2 }), "Pedidos e chat · 1 novo · 2 pedidos em aberto");
    assert.equal(teamTitle({ open: 1 }), "Pedidos e chat · 1 pedido em aberto");
});

test("the empty chat field gives the slides their keys, and nothing else", () => {
    const k = (key, over) => ({ key, ...over });
    assert.deepEqual(["ArrowRight", "PageDown", "ArrowLeft", "PageUp"].map((x) => emptyFieldStep(k(x), "")), [1, 1, -1, -1]);
    assert.equal(emptyFieldStep(k("ArrowRight"), "a"), null, "typing");
    assert.equal(emptyFieldStep(k("ArrowLeft"), " "), null, "a space is text");
    for (const m of ["ctrlKey", "altKey", "metaKey", "shiftKey", "isComposing"]) assert.equal(emptyFieldStep(k("ArrowLeft", { [m]: true }), ""), null, m);
    for (const x of ["Enter", "Escape", "ArrowUp", "ArrowDown", " ", "b", "Home"]) assert.equal(emptyFieldStep(k(x), ""), null, x);
});

test("it opens where the Setlist is; in the Bíblia, under the Texto", () => {
    assert.equal(teamHost({ env: "culto" }), "setlist");
    assert.equal(teamHost({ env: "biblia" }), "reading");
    for (const env of ["culto", "biblia"]) assert.equal(teamHost({ env, detached: true }), "window");
});

test("in the Bíblia it fits under the Texto in every default window, and never takes its place", () => {
    for (const [w, h] of [[948, 510], [1228, 630], [1354, 678], [1428, 810], [1908, 910]]) {
        const dock = fromBibleArrangement({});
        const steps = bibleStepped(dock, h);
        const area = areaOf(fitDock(dock, w, h, { merged: steps ? ["chapters", "verses"] : [], head: 28 }), "reading");
        const fit = teamFit({ ...area, density: "compact" });
        assert.equal(fit.mode, "below", `${w}×${h}: ${JSON.stringify(area)}`);
        assert.ok(area.h - 6 - fit.size >= 195, `${w}×${h}: the Texto keeps ${area.h - 6 - fit.size}`);
    }
});

test("Pôr na prévia from the Bíblia says where it went, never over what was already said", () => {
    assert.equal(awaySay({ stage: { title: "Grande é o Senhor" }, said: null }), "Grande é o Senhor na prévia do Console.");
    assert.equal(awaySay({ stage: { title: "Vídeo" }, said: "Vídeo ainda está baixando" }), null);
    assert.equal(awaySay({ stage: { title: "Aula", blocked: "Preparando as páginas…" }, said: null }), "Preparando as páginas…");
    assert.equal(awaySay(undefined), null, "the question of the versions was answered Cancelar");
    assert.equal(awaySay({ stage: null, said: null }), null);
});
