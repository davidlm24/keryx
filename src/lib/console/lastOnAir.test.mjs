import test from "node:test";
import assert from "node:assert/strict";
import { airKey, lastFromEnd, lastStays, columnSource, standsIn, behindPrev, prevAfterSend, holdsRestored, restoredSay } from "./lastOnAir.js";

const song = { kind: "lyrics", title: "Santo", ref: { songId: "s1" }, slides: [{ text: "a" }, { text: "b" }, { text: "c" }], index: 1, startedAt: 100 };

test("Esc keeps the song that was on air, at the slide it stopped on", () => {
    const after = { content: null, updatedAt: 200 };
    const last = lastFromEnd({ content: song }, after);
    assert.equal(last.id, "song:s1");
    assert.equal(last.title, "Santo");
    assert.equal(last.stopped, 1);
    assert.equal(last.index, 1);
    assert.equal(last.op, "content.show");
    assert.deepEqual(last.args.slides, song.slides);
    assert.equal(last.key, airKey(after));
});

test("the item's own Fundo goes with it, so sending it again brings its theme's background back", () => {
    const theme = { kind: "image", value: "keryx-media://campo.jpg", title: "Campo" };
    const wall = { kind: "image", value: "keryx-media://nebulosa.jpg", title: "Nebulosa" };
    const last = lastFromEnd({ content: song, background: theme, defaultBackground: wall }, { content: null, background: wall });
    assert.deepEqual(last.args.fundo, theme);
    // Over the papel de parede itself, or with no Fundo: nothing to bring.
    assert.equal(lastFromEnd({ content: song, background: wall, defaultBackground: wall }, { content: null }).args.fundo, undefined);
    assert.equal(lastFromEnd({ content: song }, { content: null }).args.fundo, undefined);
});

test("nothing is kept without slides on air, or when the text stayed", () => {
    assert.equal(lastFromEnd({ media: { kind: "video", shownAt: 5 } }, { content: null }), null);
    assert.equal(lastFromEnd({ content: { ...song, slides: [] } }, {}), null);
    assert.equal(lastFromEnd(null, {}), null);
    assert.equal(lastFromEnd({ content: song }, { content: song }), null);
});

test("an item without a known ref gets an id of its own", () => {
    const last = lastFromEnd({ content: { ...song, ref: {} } }, { updatedAt: 9 });
    assert.equal(last.id, "last:9");
});

test("the kept item goes when something new is on air or the Prévia holds an item", () => {
    const after = { content: null, media: { shownAt: 50 } };
    const last = lastFromEnd({ content: song, media: { shownAt: 50 } }, after);
    assert.equal(lastStays(last, after, false), true);
    // Tela preta, a volume: the same items, still kept.
    assert.equal(lastStays(last, { ...after, screen: "black" }, false), true);
    assert.equal(lastStays(last, after, true), false);
    assert.equal(lastStays(last, { content: { ...song, startedAt: 300 }, media: { shownAt: 50 } }, false), false);
    assert.equal(lastStays(last, { tool: { startedAt: 7 }, media: { shownAt: 50 } }, false), false);
    assert.equal(lastStays(null, after, false), false);
});

test("the column: the Prévia, else the air, else the item kept", () => {
    const last = { slides: [{}] };
    assert.equal(columnSource({ hand: true, air: song, last }), "prev");
    assert.equal(columnSource({ hand: false, air: song, last }), "air");
    assert.equal(columnSource({ hand: false, air: null, last }), "last");
    assert.equal(columnSource({ hand: false, air: null, last: null }), null);
});

test("a 'slide no ar' in the Prévia goes stale with its item (audit 2026-11-26, UX-001)", async () => {
    const { airSlideStale } = await import("./lastOnAir.js");
    const air = { kind: "lyrics", title: "Romper", slides: [{ text: "a" }, { text: "b" }, { text: "c" }, { text: "d" }], index: 0, startedAt: 100 };
    const pick = { kind: "lyrics", id: "song:1", slides: air.slides, index: 3, op: "content.goTo", airSlide: true, airAt: 100 };
    assert.equal(airSlideStale(pick, air), false, "still the same song, another slide");
    assert.equal(airSlideStale(pick, { ...air, startedAt: 200, index: 0 }), true, "another item went on air (the Setlist's footer, the Autoplay, the phone)");
    assert.equal(airSlideStale(pick, null), true, "nothing on air");
    assert.equal(airSlideStale(pick, { ...air, index: 3 }), true, "the air is on that slide now: its job is done");
    assert.equal(airSlideStale({ id: "song:2", slides: [] }, air), false, "an item of its own is never stale");
});

const hino = (id, index = 0) => ({ id: `song:${id}`, title: `Hino ${id}`, index, op: "content.show", slides: [{}, {}, {}], args: {} });
const slideNoAr = (id, index) => ({ ...hino(id, index), op: "content.goTo", airSlide: true, airAt: 5 });

test("the Prévia after a send: only what was sent leaves it (DEZ-017, DEZ-411)", () => {
    const a = hino("a"), b = hino("b");
    assert.equal(prevAfterSend(b, { sent: hino("c"), was: b }), b, "sent from a list: the song prepared next stays");
    assert.equal(prevAfterSend(null, { sent: hino("c"), was: null }), null, "nothing prepared stays nothing");
    assert.equal(prevAfterSend(a, { sent: a, was: a }), null, "the Prévia's own item");
    assert.equal(prevAfterSend(a, { sent: hino("a", 2), was: a }), null, "that item, at another slide");
    assert.equal(prevAfterSend(b, { sent: a, was: a }), b, "prepared while the send was running");
    const other = hino("a", 2);
    assert.equal(prevAfterSend(other, { sent: a, was: a }), other, "the same song, another slide chosen meanwhile");
    assert.equal(prevAfterSend(hino("a"), { sent: a, was: b }), null, "a double click: its first click prepared it");
});

test("a slide no ar sent gives the Prévia back to the song behind it, never to the one sent", () => {
    const b = hino("b"), s = slideNoAr("a", 2);
    assert.equal(prevAfterSend(s, { sent: s, was: s, behind: b }), b);
    assert.equal(prevAfterSend(s, { sent: s, was: s, behind: null }), null);
    assert.equal(prevAfterSend(s, { sent: hino("a"), was: s, behind: hino("a") }), null);
    assert.equal(prevAfterSend(s, { sent: b, was: s, behind: b }), s, "another item sent: the slide goes by itself when the air changes (airSlideStale)");
});

test("the song that came back to the Prévia is not sent by the Enter meant for the slide (DEZ-407)", () => {
    const b = hino("b");
    const sent = { id: b.id, at: 1000, by: "sent" };
    assert.equal(holdsRestored(sent, b, 1200), true, "Enter twice, or a double click on Enviar ao ar");
    assert.equal(holdsRestored(sent, b, 1900), false);
    const air = { id: b.id, at: 1000, by: "air" };
    assert.equal(holdsRestored(air, b, 2200), true, "the letra automática got to the slide first");
    assert.equal(holdsRestored(air, b, 4100), false);
    assert.equal(holdsRestored(null, b, 1200), false, "prepared by hand: never");
    assert.equal(holdsRestored(air, hino("c"), 1200), false);
    assert.equal(restoredSay(b), "Hino b voltou para a Prévia · Enter de novo envia.");
});

test("a theme's example in the Prévia keeps the prepared item behind it, and gives it back (UX-009)", () => {
    const item = { id: "song:b", title: "Hino b", slides: [{ text: "a" }] };
    const sample = { id: "theme:t", theme: { id: "t" }, slides: [{ text: "x" }] };
    const other = { id: "theme:u", theme: { id: "u" }, slides: [{ text: "x" }] };
    const slide = { id: "song:c", airSlide: true };
    assert.deepEqual([sample, slide, item, null].map(standsIn), [true, true, false, false]);
    let behind = behindPrev(sample, item, null);
    assert.equal(behind, item);
    behind = behindPrev(other, sample, behind);
    assert.equal(behind, item, "another theme clicked: still that item");
    assert.equal(prevAfterSend(other, { sent: other, was: other, behind }), item, "Usar o tema");
    assert.equal(behindPrev(item, other, behind), null, "another item prepared: nothing behind");
    assert.equal(behindPrev(slide, item, null), item, "a slide no ar, as before");
    assert.equal(prevAfterSend(item, { sent: item, was: item, behind: sample }), null, "an item sent leaves the Prévia empty");
});
