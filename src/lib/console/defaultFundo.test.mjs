import test from "node:test";
import assert from "node:assert/strict";
import { defaultFundo, defaultFundoArgs, defaultFundoFrom, fundoGoesOnNow, fundoGone, fundoNow, fundoOpNow, fundoWaits, padraoAtOpen, FUNDO_TITLES } from "./defaultFundo.js";
import { givenTo } from "./training.js";
import { wallpaperWords } from "./consoleSetlist.js";
import { applyOp, emptyState, restoreState, LIVE_VERSION } from "../../../shared/live-state.mjs";

const T = new Date(2026, 9, 11, 19, 0).getTime();
const user = {
    default_background: { kind: "image", value: "keryx-media://igreja.webp" },
    // No longer read: the service (and its template) took the day's place.
    weekday_backgrounds: { 0: { kind: "generator", value: "aurora" } },
};

test("the service's background first, then the church's", () => {
    const svc = defaultFundo({ service: { background: { kind: "video", value: "v.mp4" } }, user });
    assert.deepEqual([svc.from, svc.title], ["culto", "Papel de parede do culto"]);
    const church = defaultFundo({ service: { date: "2026-10-11" }, user });
    assert.deepEqual([church.from, church.spec.value], ["igreja", "keryx-media://igreja.webp"], "a weekday background no longer counts");
    assert.equal(defaultFundo({ service: null, user: {} }), null);
    assert.equal(defaultFundo(), null);
});

test("a papel de parede whose file is gone gives way: the church's, then none (the Tela ociosa) — DEZ-371", () => {
    const service = { background: { kind: "image", value: "keryx-media://culto.jpg" } };
    const gone = (...names) => (url) => names.some((n) => url === `keryx-media://${n}`);
    assert.equal(defaultFundo({ service, user, gone: gone() }).from, "culto", "nothing known to be gone: as always");
    assert.equal(defaultFundo({ service, user, gone: gone("culto.jpg") }).from, "igreja");
    assert.equal(defaultFundo({ service, user, gone: gone("culto.jpg", "igreja.webp") }), null);
    assert.equal(defaultFundo({ service: { background: { kind: "generator", value: "aurora" } }, user, gone: () => true }).from, "culto", "a generated one has no file");

    // On the screens now, with nothing on air: the new one goes on; with none
    // left, the gone picture leaves (it was black) and the Tela ociosa shows.
    const live = applyOp(emptyState(T), "background.set", { kind: "image", value: "keryx-media://culto.jpg" }, T);
    const args = defaultFundoArgs(defaultFundo({ service, user, gone: gone("culto.jpg") }));
    assert.deepEqual(fundoOpNow(live, args, gone("culto.jpg")), ["background.set", args]);
    assert.deepEqual(fundoOpNow(live, null, gone("culto.jpg")), ["background.clear", {}]);
    assert.equal(fundoOpNow(live, null, gone()), null, "a Fundo that is here stays");
    assert.equal(fundoOpNow(applyOp(live, "content.show", { title: "x", slides: [{ text: "a" }] }, T), args, gone("culto.jpg")), null, "never under what is on air");
    assert.equal(fundoOpNow(applyOp(live, "screens.lock", { locked: true }, T), null, gone("culto.jpg")), null);
});

test("a Fundo found gone under a song, or with the telas travadas, goes as soon as nothing is over it", () => {
    const gone = (url) => url === "keryx-media://some.jpg";
    const song = ["content.show", { title: "x", slides: [{ text: "a" }] }];
    const run = (...ops) => ops.reduce((s, [op, args], i) => applyOp(s, op, args, T + i), emptyState(T));
    const bg = ["background.set", { kind: "image", value: "keryx-media://some.jpg" }];
    assert.equal(fundoGone(run(bg, song), gone), false, "the song is on air: nothing moves under it");
    const after = run(bg, song, ["clear", {}]);
    assert.equal(after.background.value, "keryx-media://some.jpg", "Esc with no papel de parede leaves the Fundo as it is");
    assert.equal(fundoGone(after, gone), true, "it was black until something else was sent");
    assert.deepEqual(fundoOpNow(after, null, gone), ["background.clear", {}]);
    const locked = run(bg, ["screens.lock", { locked: true }]);
    assert.equal(fundoGone(locked, gone), false);
    assert.equal(fundoGone(applyOp(locked, "screens.lock", { locked: false }, T + 9), gone), true);
    assert.equal(fundoGone(run(bg, ["layers.lock", { layer: "background", locked: true }]), gone), false, "the padlock holds it");
    assert.equal(fundoGone(run(["background.set", { kind: "image", value: "keryx-media://aqui.jpg" }]), gone), false);
    assert.equal(fundoGone(emptyState(T), () => true), false);
    assert.equal(fundoGone(null, gone), false);
});

test("a papel de parede the sync is still bringing waits while the one before can stay, else gives way", () => {
    const service = { background: { kind: "image", value: "keryx-media://nova.jpg" } };
    const files = (states) => ({ service, user, gone: (url) => ["missing", "syncing"].includes(states[url]), coming: (url) => states[url] === "syncing" });
    const coming = files({ "keryx-media://nova.jpg": "syncing" });
    const before = (value, bg = value) => [["background.default", { background: { kind: "image", value } }], ["background.set", { kind: "image", value: bg }]].reduce((s, [op, args]) => applyOp(s, op, args, T), emptyState(T));
    const old = before("keryx-media://velha.jpg");
    assert.equal(fundoWaits(old, coming), true, "from the old one to the new, never by the church's");
    assert.equal(fundoWaits(old, files({})), false, "it is here: it goes now");
    assert.equal(fundoWaits(old, files({ "keryx-media://nova.jpg": "missing" })), false, "gone: the church's takes its place");
    // None before, or one the screens cannot draw either: it gives way.
    assert.equal(fundoWaits(emptyState(T), coming), false);
    assert.equal(fundoWaits(before("keryx-media://nova.jpg"), coming), false, "the very one still coming, black on the screens");
    assert.equal(fundoWaits(before("keryx-media://velha.jpg", "keryx-media://some.jpg"), files({ "keryx-media://nova.jpg": "syncing", "keryx-media://some.jpg": "missing" })), false);
    assert.equal(fundoWaits(null, coming), false);
    // Nothing of its own: the church's still coming waits the same way.
    assert.equal(fundoWaits(old, { ...files({ "keryx-media://igreja.webp": "syncing" }), service: null }), true);
});

test("rows from before: the standby picture still counts", () => {
    assert.equal(defaultFundo({ service: { standby_background: "keryx-media://antigo.webp" }, user }).spec.value, "keryx-media://antigo.webp");
    assert.equal(defaultFundo({ service: null, user: { standby_background: "keryx-media://padrao.webp" } }).spec.value, "keryx-media://padrao.webp");
});

test("background.default takes it", () => {
    const args = defaultFundoArgs(defaultFundo({ service: { background: { kind: "color", value: "#203040" } }, user }));
    const s = applyOp(emptyState(T), "background.default", { background: args }, T);
    assert.equal(s.defaultBackground.value, "#203040");
    assert.equal(s.defaultBackground.title, "Papel de parede do culto");
    assert.equal(defaultFundoFrom(s), "culto", "the UI that warns on the fallback row reads whose it is");
    assert.equal(defaultFundoFrom(emptyState(T)), null);
    assert.equal(defaultFundoArgs(null), null);
});

test("fundoNow names whose background the Fundo holds (culto, igreja, the item's own)", () => {
    const empty = emptyState(T);
    assert.equal(fundoNow(empty), null, "nothing on the Fundo");
    assert.equal(fundoNow(null), null);
    // The default-fundo plumbing titles what it sends (defaultFundoArgs).
    const culto = applyOp(applyOp(empty,
        "background.default", { background: { kind: "color", value: "#405060", title: FUNDO_TITLES.culto } }, T),
        "background.set", { kind: "color", value: "#405060", title: FUNDO_TITLES.culto }, T);
    assert.deepEqual(fundoNow(culto), { from: "culto", title: "Papel de parede do culto" });
    const igreja = applyOp(applyOp(empty,
        "background.default", { background: { kind: "image", value: "keryx-media://igreja.webp", title: FUNDO_TITLES.igreja } }, T),
        "background.set", { kind: "image", value: "keryx-media://igreja.webp", title: FUNDO_TITLES.igreja }, T);
    assert.deepEqual(fundoNow(igreja), { from: "igreja", title: "Papel de parede da igreja" });
    // A live state from before the rename (the old titles) is still named.
    const antigo = applyOp(empty, "background.set", { kind: "color", value: "#405060", title: "Fundo do culto" }, T);
    assert.deepEqual(fundoNow(antigo), { from: "culto", title: "Papel de parede do culto" });
    assert.equal(fundoNow(applyOp(empty, "background.set", { kind: "color", value: "#101010", title: "Fundo padrão" }, T)).from, "igreja");
    // With no culto active it is the shared Setlist's, as the library's title says (EXT-007).
    const own = defaultFundo({ service: { service_type: "console", background: { kind: "color", value: "#405060" } } });
    const setlist = applyOp(applyOp(empty, "background.default", { background: defaultFundoArgs(own) }, T), "background.set", defaultFundoArgs(own), T);
    assert.deepEqual([own.from, fundoNow(setlist), defaultFundoFrom(setlist)], ["setlist", { from: "setlist", title: "Papel de parede da Setlist" }, "setlist"]);
    assert.equal(FUNDO_TITLES.setlist, wallpaperWords(null).title);
    assert.equal(FUNDO_TITLES.culto, wallpaperWords({ service_type: "culto" }).title);
    // An untitled Fundo that matches the Fundo padrão is still named by it.
    const untitled = applyOp(culto, "background.set", { kind: "color", value: "#405060" }, T);
    assert.equal(fundoNow(untitled).from, "culto");
    // A song's own background (fundoOps titles it with the item).
    const song = applyOp(culto, "background.set", { kind: "generator", value: "aurora", title: "Oceans" }, T);
    assert.deepEqual(fundoNow(song), { from: "item", title: "Oceans" });
});

test("a new Fundo padrão goes on at once with nothing on air, under Tela preta too, never past a lock", () => {
    const empty = emptyState(T);
    assert.equal(fundoGoesOnNow(empty), true);
    // KERYX reopens with the screens black (restoreState): the Fundo is set under it.
    const black = restoreState({ ...empty, version: LIVE_VERSION }, T);
    assert.equal(black.screen, "black");
    assert.equal(fundoGoesOnNow(black), true);
    const song = applyOp(empty, "content.show", { title: "Canto", slides: [{ text: "a" }] }, T);
    assert.equal(fundoGoesOnNow(song), false, "something on air keeps its Fundo");
    assert.equal(fundoGoesOnNow(restoreState({ ...song, version: LIVE_VERSION }, T)), false, "and so does what reopens under Tela preta");
    assert.equal(fundoGoesOnNow(applyOp(empty, "screens.lock", { locked: true }, T)), false, "Travar telas");
    assert.equal(fundoGoesOnNow(applyOp(empty, "layers.lock", { layer: "background", locked: true }, T)), false, "Camadas' padlock");
    assert.equal(fundoGoesOnNow(null), false);
});

// The console's effect (Console.jsx) on the first run of its page: `again` when
// this window's page had already run (a reload, a crash of the page).
function opens(live, args, again) {
    const { was } = givenTo(padraoAtOpen(live, args, again), JSON.stringify(args), false);
    if (was === JSON.stringify(args)) return live;
    const next = applyOp(live, "background.default", { background: args }, T);
    const now = fundoOpNow(next, args);
    return now ? applyOp(next, ...now, T) : next;
}

test("KERYX opening puts the papel de parede on the Fundo; its page opening again keeps what the operator left (DEZ-357)", () => {
    const wall = defaultFundoArgs(defaultFundo({ user }));
    const other = defaultFundoArgs(defaultFundo({ service: { background: { kind: "color", value: "#203040" } }, user }));
    let live = opens(emptyState(T), wall, false);
    assert.equal(live.background.value, "keryx-media://igreja.webp");
    // Limpar at the end of a song: its Fundo stays behind the prayer.
    const left = applyOp(live, "background.set", { kind: "image", value: "keryx-media://hino.jpg" }, T);
    assert.equal(opens(left, wall, true), left, "nothing sent");
    // The Fundo hidden by the eye stays hidden.
    const hidden = applyOp(live, "layers.hide", { layer: "background" }, T);
    assert.deepEqual(opens(hidden, wall, true).hiddenLayers, ["background"]);
    // Changed while the page was away: that one goes on, as a change always does.
    live = opens(left, other, true);
    assert.deepEqual([live.defaultBackground.value, live.background.value], ["#203040", "#203040"]);
    // KERYX opening on last week's song background: the papel de parede.
    assert.equal(opens(restoreState({ ...left, version: LIVE_VERSION }, T), wall, false).background.value, "keryx-media://igreja.webp");
    // With none, before and now: nothing.
    const none = emptyState(T);
    assert.equal(opens(none, null, true), none);
});
