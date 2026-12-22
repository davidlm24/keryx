import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { insertionIndex, quickAddKind, exactFirst, inTurn, insertItem, timerSeconds, timerRow, fileLine } from "./plannerAdd.js";
import { PPTX_HINT } from "../presentation.js";
import { stageFromTool } from "./stage.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";

const items = [{ id: "a" }, { id: "b" }, { id: "c" }];

test("a new item goes after the anchor, else at the end", () => {
    assert.equal(insertionIndex(items, "a"), 1);
    assert.equal(insertionIndex(items, "c"), 3);
    assert.equal(insertionIndex(items, null), 3);
    assert.equal(insertionIndex(items, "gone"), 3, "an anchor taken out appends");
    assert.equal(insertionIndex([], null), 0);
});

test("two adds in a row keep their order: the anchor moves to the one added", () => {
    let list = items.slice();
    let anchor = "a";
    for (const id of ["x", "y"]) {
        list.splice(insertionIndex(list, anchor), 0, { id });
        anchor = id;
    }
    assert.deepEqual(list.map((it) => it.id), ["a", "x", "y", "b", "c"]);
});

const songs = [{ id: "s1", title: "Salmo 91" }, { id: "s2", title: "Grandioso És Tu" }];

test("quickAddKind: a song's own title wins, with or without accents", () => {
    assert.deepEqual(quickAddKind("salmo 91", songs), { kind: "song", song: songs[0] });
    assert.equal(quickAddKind("grandioso es tu", songs).song.id, "s2");
    assert.equal(quickAddKind("Sl 91", songs).kind, "bible", "not a title: the psalm");
});

test("quickAddKind: reference, timer, link, lyrics and a search", () => {
    assert.deepEqual(quickAddKind("Jo 3:16", songs), { kind: "bible", reference: "Jo 3:16" });
    // As the Bíblia itself teaches it (DEZ-201); a duration stays a timer.
    assert.deepEqual(quickAddKind("jo 3 16", songs), { kind: "bible", reference: "jo 3 16" });
    assert.deepEqual(quickAddKind("1co 13 4-7", songs), { kind: "bible", reference: "1co 13 4-7" });
    assert.deepEqual(quickAddKind("2 min", songs), { kind: "timer", seconds: 120 });
    assert.deepEqual(quickAddKind("5 min", songs), { kind: "timer", seconds: 300 });
    assert.deepEqual(quickAddKind("3:30", songs), { kind: "timer", seconds: 210 });
    assert.equal(quickAddKind("https://youtu.be/aBcDeFgHiJk", songs).kind, "youtube");
    const lyric = quickAddKind("[Verso]\nTu és fiel\nSenhor", songs);
    assert.deepEqual([lyric.kind, lyric.title], ["lyrics", "Tu és fiel"], "a paste becomes a new song, its first sung line the title");
    assert.deepEqual(quickAddKind("Tu és fiel", songs), { kind: "search", query: "Tu és fiel" });
    assert.deepEqual(quickAddKind("   ", songs), { kind: "empty" });
    assert.equal(quickAddKind("999 min", songs).kind, "search", "past three hours is not a timer");
});

test("quickAddKind: two songs with the same title open the list to choose, one goes straight in (DEZ-160)", () => {
    const same = [...songs, { id: "a", title: "Santo", artist: "Ana" }, { id: "b", title: "SANTO", artist: "Bento" }];
    assert.deepEqual(quickAddKind("santo", same), { kind: "search", query: "santo" });
    assert.equal(quickAddKind("salmo 91", same).song.id, "s1", "one song with that title still wins over the psalm");
    assert.equal(quickAddKind("Salmo 91", [...songs, { id: "x", title: "Salmo 91" }]).kind, "search", "nor the psalm when there are two");
});

test("the songs whose title is what was typed come first: the list is cut at 30 (DEZ-160)", () => {
    const found = [...Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, title: `Ao Santo ${i}` })), { id: "a", title: "Santo" }, { id: "b", title: "santo" }, { id: "z", title: "Santo Espírito" }];
    const list = exactFirst(found, "Santo");
    assert.deepEqual(list.slice(0, 3).map((s) => s.id), ["a", "b", "c0"]);
    assert.equal(list.length, found.length);
    assert.equal(exactFirst(found, ""), found, "nothing typed: the list as it is");
});

// A setlist in the store: as ServiceItem.filter({ serviceId }, "order") reads it.
function fakeSetlist(ids) {
    const rows = ids.map((id, order) => ({ id, order }));
    return {
        read: async () => rows.map((r) => ({ ...r })).sort((a, b) => a.order - b.order),
        create: async (row) => { rows.push(row); return row; },
        bulkUpdate: async (changes) => changes.map(({ id, ...patch }) => Object.assign(rows.find((r) => r.id === id), patch)),
    };
}

test("a passage still being fetched enters the setlist as it is by then: no two items share a place (DEZ-161)", async () => {
    for (const [anchor, expected] of [[null, "a b song passage"], ["a", "a passage song b"]]) {
        const list = fakeSetlist(["a", "b"]);
        const turns = inTurn(list.read);
        const add = (id, after) => turns((now) => insertItem(list, now, { id }, insertionIndex(now, after)));
        let arrive;
        const chapter = new Promise((ok) => { arrive = ok; });
        const passage = chapter.then(() => add("passage", anchor)); // asked first, with the anchor of then
        await add("song", anchor);
        arrive();
        await passage;
        const rows = await list.read();
        assert.deepEqual(rows.map((r) => r.order), [0, 1, 2, 3], "one order each");
        assert.equal(rows.map((r) => r.id).join(" "), expected);
    }
});

test("two adds at once take turns, and one that failed does not hold the next", async () => {
    const list = fakeSetlist(["a"]);
    const turns = inTurn(list.read);
    const add = (row) => turns((now) => insertItem(list, now, row, insertionIndex(now, null)));
    const bad = turns(() => { throw new Error("sem resposta"); });
    await Promise.all([add({ id: "x" }), assert.rejects(bad), add({ id: "y", order: 9 })]);
    assert.deepEqual(await list.read(), [{ id: "a", order: 0 }, { id: "x", order: 1, enabled: true }, { id: "y", order: 2, enabled: true }]);
});

test("the slot opens in one save, before the item goes in: refused, the setlist stays as it was (DEZ-443)", async () => {
    const list = fakeSetlist(["a", "b", "c"]);
    const full = { ...list, bulkUpdate: async () => { throw new Error("O disco está cheio."); } };
    await assert.rejects(insertItem(full, await list.read(), { id: "x" }, 1), /disco/);
    assert.deepEqual(await list.read(), [{ id: "a", order: 0 }, { id: "b", order: 1 }, { id: "c", order: 2 }]);
    await insertItem(list, await list.read(), { id: "x" }, 1);
    assert.deepEqual((await list.read()).map((r) => `${r.order} ${r.id}`), ["0 a", "1 x", "2 b", "3 c"]);
});

test("the Timer form reads what the quick field reads, and a number alone as minutes (DEZ-163)", () => {
    const form = (text) => timerSeconds(text, { bare: true });
    assert.deepEqual(["10", "10 min", "5:30", "2,5", "2.5", "1", "180", "2,5 min", "0:30"].map(form), [600, 600, 330, 150, 150, 60, 10800, 150, 30]);
    assert.deepEqual(["abc", "0", "", "-5", "181", "5:75", "1:00:00"].map(form), [0, 0, 0, 0, 0, 0, 0], "not one: the form stays open");
    assert.equal(timerSeconds("10"), 0, "in the quick field a number searches the songs");
    assert.equal(quickAddKind("10", songs).kind, "search");
    for (const text of ["10 min", "5:30", "2,5 min"]) assert.equal(quickAddKind(text, songs).seconds, form(text), text);
    assert.deepEqual(timerRow(600), { type: "TIMER", title: "Timer 10 min", duration: 600 });
    assert.deepEqual(timerRow(330), { type: "TIMER", title: "Timer 5:30", duration: 330 });
});

test("a timer of the Setlist counts on air what it says, to the second (DEZ-163)", () => {
    for (const seconds of [30, 150, 330, 600]) {
        const row = timerRow(seconds);
        const stage = stageFromTool("timer", { seconds: row.duration });
        assert.equal(stage.title, row.title);
        const { tool } = applyOp(emptyState(1000), stage.op, stage.args, 1000);
        assert.equal(tool.endsAt - tool.startedAt, seconds * 1000, row.title);
    }
    assert.deepEqual(stageFromTool("timer", { minutes: 5 }), stageFromTool("timer", { seconds: 300 }), "a button's minutes are the same timer");
    assert.equal(stageFromTool("timer").id, "tool:timer::5");
    const build = readFileSync(new URL("../../components/console/useBuildStage.js", import.meta.url), "utf8");
    assert.match(build, /stageFromTool\("timer", \{ seconds: item\.duration \|\| 300 \}\)/, "it was rounded to whole minutes there");
});

test("a PowerPoint or a file that is gone is listed with why, and never becomes an item (DEZ-167)", () => {
    const pptx = fileLine({ type: "powerpoint", title: "Estudo", file_url: "keryx-media://a.pptx" });
    assert.deepEqual(pptx, { note: "Salve como PDF", blocked: PPTX_HINT });
    const gone = fileLine({ type: "video", title: "Clipe", missing: true });
    assert.equal(gone.note, "Arquivo não encontrado");
    assert.match(gone.blocked, /^Arquivo não encontrado: Clipe\. Abra a Mídia e use Localizar…/);
    assert.deepEqual(fileLine({ type: "video", title: "Clipe", missing: true, syncing: true }), { note: "Baixando…", blocked: null }, "on its way: a culto is planned days ahead");
    assert.deepEqual(fileLine({ type: "pdf", title: "Estudo" }), { note: "", blocked: null });
    // The click, Enter and the drag of the list all ask it.
    const planner = readFileSync(new URL("../../components/console/ServicePlanner.jsx", import.meta.url), "utf8");
    assert.match(planner, /if \(r\.blocked\) \{ c\.say\(r\.blocked\); return null; \}/);
    assert.match(planner, /if \(pickList\[0\]\) choose\(pickList\[0\]\); else submitFree\(\);/);
    assert.match(planner, /draggable: !r\.blocked/);
    assert.doesNotMatch(planner, /chooseAddRow\((?:r|pickList\[0\])\.row\)\}/);
});

test("a pasted lyric keeps being one with a link in it; a link comes clean (DEZ-168)", () => {
    const link = "https://www.youtube.com/watch?v=aBcDeFgHiJk";
    assert.deepEqual(quickAddKind("https://youtu.be/aBcDeFgHiJk?si=xyz", songs), { kind: "youtube", url: link });
    assert.deepEqual(quickAddKind("Hino novo\r\nhttps://youtu.be/aBcDeFgHiJk", songs), { kind: "youtube", url: link }, "a title and its link, as the phone shares it");
    assert.deepEqual(quickAddKind("ouve essa https://youtu.be/aBcDeFgHiJk no domingo", songs), { kind: "youtube", url: link });
    assert.deepEqual(quickAddKind("Tu és fiel\nSenhor\n\nhttps://youtu.be/aBcDeFgHiJk", songs), { kind: "lyrics", title: "Tu és fiel", lyrics: "Tu és fiel\nSenhor" });
    assert.deepEqual(quickAddKind("www.letras.mus.br/x\r\nTu és fiel\r\n\r\nSenhor", songs), { kind: "lyrics", title: "Tu és fiel", lyrics: "Tu és fiel\n\nSenhor" }, "another site's address is no line of it either");
    assert.equal(quickAddKind("https://youtu.be/aBcDeFgHiJk\nhttps://youtu.be/BBBBBBBBBBB", songs).url, link);
});
