import { test } from "node:test";
import assert from "node:assert/strict";
import { insertionIndex, quickAddKind, exactFirst } from "./plannerAdd.js";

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
