import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { setDragStage, getDragStage, getDragStages, clearDragStage, dragSource, STAGE_MIME } from "./dragStage.js";

test("dragStage: one stage, or several in order (Rodada O2)", () => {
    setDragStage({ id: "song:a" });
    assert.equal(getDragStage().id, "song:a");
    assert.deepEqual(getDragStages().map((s) => s.id), ["song:a"]);
    setDragStage([{ id: "song:a" }, null, { id: "song:b" }]);
    assert.equal(getDragStage().id, "song:a", "the Prévia and the Programa take the first");
    assert.deepEqual(getDragStages().map((s) => s.id), ["song:a", "song:b"]);
    clearDragStage();
    assert.equal(getDragStage(), null);
    assert.deepEqual(getDragStages(), []);
    setDragStage([]);
    assert.equal(getDragStage(), null, "an empty list carries nothing");
});

// The Biblioteca made every song's slides at every render of the console (a
// slide, a volume step, a toast) for a drag that seldom comes.
test("a row's stage is made as its drag starts, never as the row is drawn (PERF-001)", () => {
    clearDragStage();
    const made = [];
    const make = (id) => () => { made.push(id); return { id, title: id }; };
    const rows = Array.from({ length: 1000 }, (_, i) => dragSource(make(`song:${i}`)));
    assert.deepEqual(made, [], "drawing the list makes none");
    assert.equal(rows[7].draggable, true);

    const data = {};
    const cards = [];
    const ghost = (_e, stage, count) => cards.push([stage.id, count]);
    const drag = () => ({ dataTransfer: { setData: (type, v) => { data[type] = v; }, effectAllowed: "" } });
    const e = drag();
    dragSource(make("song:7"), { ghost }).onDragStart(e);
    assert.deepEqual(made, ["song:7"], "the one dragged, once");
    assert.equal(getDragStage().id, "song:7");
    assert.equal(data[STAGE_MIME], "song:7");
    assert.equal(e.dataTransfer.effectAllowed, "copyMove");
    assert.deepEqual(cards, [["song:7", 0]]);

    // Marked with others: all of them go, the card is the one grabbed.
    const several = dragSource(make("song:2"), { many: () => [{ id: "song:1" }, { id: "song:2" }], ghost });
    several.onDragStart(drag());
    assert.deepEqual(getDragStages().map((s) => s.id), ["song:1", "song:2"]);
    assert.deepEqual(cards.at(-1), ["song:2", 2]);
    several.onDragEnd();
    assert.equal(getDragStage(), null);
    // Not marked with others: only itself.
    dragSource(make("song:3"), { many: () => null }).onDragStart(drag());
    assert.deepEqual(getDragStages().map((s) => s.id), ["song:3"]);
    clearDragStage();
});

test("every list that drags a stage hands over how to make it, never the stage (PERF-001)", () => {
    const dir = new URL("../../components/console/", import.meta.url);
    const users = [];
    const built = [];
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".jsx"))) {
        const source = fs.readFileSync(new URL(file, dir), "utf8");
        const name = /\bstageDragProps(?: as (\w+))?/.exec(source);
        if (!name) continue;
        users.push(file);
        const calls = [...source.matchAll(new RegExp(`(?<![.\\w])${name[1] || "stageDragProps"}\\(([^\\n]*)`, "g"))];
        assert.ok(calls.length, file);
        for (const [, args] of calls) if (!/^(?:\(\) => |make\w+[),])/.test(args)) built.push(`${file}: ${args.slice(0, 60)}`);
    }
    assert.ok(users.includes("Library.jsx") && users.includes("AvisosTab.jsx"), users.join());
    assert.deepEqual(built, []);
});

// The palette ranks the whole library at each key typed: every song, file,
// aviso and Escola material found is a row, only the one used is a stage.
test("the palette makes the stage of the row that is used, not of every one found (PERF-001)", () => {
    const source = fs.readFileSync(new URL("../../components/console/Popovers.jsx", import.meta.url), "utf8");
    for (const from of ["Song", "Media", "Piece", "Material"]) assert.match(source, new RegExp(`const st = \\(\\) => stageFrom${from}\\(`), from);
    assert.doesNotMatch(source, /=\s*stageFrom(?:Song|Media|Piece|Material)\(|\badd: toSetlist\(/);
});
