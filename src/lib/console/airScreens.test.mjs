import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { airKind, leavesOut, leftOutNow, outputsLeavingAir, ruleDrops, pagesOfAir, outputsLeavingAlert, alertNowhere, alertLeftWords, alertTeller } from "./airScreens.js";
import { outputHealth, remember } from "./outputs.js";
import { pillState } from "./caption.js";
import { alertCovered } from "./airActions.js";
import { emptyToasts, pushToast, dropToast } from "./toastQueue.js";
import { defaultRule, normalizePref, prefState, ruleWithShortcut } from "../outputPrefs.js";
import { applyOp, emptyState, mainLayer } from "../../../shared/live-state.mjs";
import { RULE_KIND_IDS, TEXT_KINDS } from "../contentKinds.js";

const run = (ops) => ops.reduce((s, [op, args], i) => applyOp(s, op, args, 1000 + i), { ...emptyState(0), screen: "show" });
const song = ["content.show", { title: "Hino", kind: "lyrics", slides: [{ text: "a" }, { text: "b" }] }];
const picture = ["media.show", { title: "Foto", kind: "image", url: "keryx-media://a.jpg" }];
const film = ["media.show", { title: "Filme", kind: "video", url: "keryx-media://a.mp4" }];
const clip = ["video.show", { title: "Clipe", kind: "youtube", url: "https://youtu.be/abcdefghijk" }];
const timer = ["tool.show", { mode: "timer", durationMs: 60000 }];
const aviso = ["communication.show", { item: { title: "Ceia", main_text: "Domingo" } }];
const over = { Foto: picture, Filme: film, Clipe: clip, Timer: timer, Ceia: aviso };

const row = (page, kinds, more = {}) => ({ screen_path: page, content_rule: { kinds, top: { alert: true, logo: true }, empty: "wall", ...more } });
const noText = RULE_KIND_IDS.filter((k) => !TEXT_KINDS.includes(k));

const local = (key, label, open = true) => ({ key, label, open, placement: { mode: "fullscreen", displayId: 2, missing: false } });
const PROJ = local("/Projection", "Projeção");
const LETRAS = local("/LyricProjection", "Letras");
const AVISOS = local("/CommunicationProjection", "Avisos");
const PALCO = local("/StageView", "Palco");
const PASTOR = local("/PastorView", "Pastor");
const healthOf = (live, outputs, rows = [], clients = []) => outputHealth({
    outputs, seen: remember({}, { outputs, clients }, 0), air: "x",
    leaving: outputsLeavingAir(live, rows), screens: pagesOfAir(live, rows),
});

test("what is on air is one thing: what covers the song, never the song under it (DEZ-286)", () => {
    assert.equal(airKind(run([song])), "lyrics");
    assert.deepEqual(Object.values(over).map((op) => airKind(run([song, op]))), ["image", "video", "youtube", "tool", "notice"]);
    assert.equal(airKind(run([song, ["screen.set", { mode: "black" }]])), null, "Tela preta: every screen shows it");
    assert.equal(airKind(run([])), null);
    assert.equal(airKind(null), null);
});

test("a screen that takes everything but the lyrics shows what covers a song: no warning anywhere (DEZ-286)", () => {
    const rows = [row("/Projection", noText)];
    const rule = normalizePref(rows[0]).rule;
    for (const [title, op] of Object.entries(over)) {
        const live = run([song, op]);
        assert.equal(leftOutNow("/Projection", rule, live), null, title);
        assert.deepEqual(outputsLeavingAir(live, rows), [], title);
        const h = healthOf(live, [PROJ], rows);
        assert.deepEqual([h.onAir.short, h.onAir.warn], ["1 tela", false], title);
        assert.equal(pillState({ doc: live, where: h.onAir }).word, "No ar", title);
    }
    // The song alone it does leave out.
    assert.deepEqual(leftOutNow("/Projection", rule, run([song])), { kind: "lyrics", label: "Letras", instead: "o papel de parede" });
    assert.deepEqual(outputsLeavingAir(run([song]), rows), [{ page: "/Projection", name: "Projeção", kind: "Letras", receives: "Personalizado" }]);
});

test("a screen that leaves out what covers a song says what it does show: the song, not the papel de parede (DEZ-286)", () => {
    const rows = [row("/Projection", TEXT_KINDS)];
    const live = run([song, picture]);
    assert.equal(mainLayer(prefState("/Projection", live, normalizePref(rows[0]))), "content");
    assert.deepEqual(leftOutNow("/Projection", normalizePref(rows[0]).rule, live), { kind: "image", label: "Imagens", instead: "Letras" });
    assert.equal(healthOf(live, [PROJ], rows).rows[0].shows, "Hino · 1/2");
    assert.equal(leftOutNow("/Projection", { ...normalizePref(rows[0]).rule, empty: "black" }, run([picture])).instead, "a tela preta");
});

test("a rule just changed: what left the screen is what it was showing, never what was covered (DEZ-286)", () => {
    const all = defaultRule("/Projection");
    const videos = ruleWithShortcut(all, "videos");
    assert.deepEqual(ruleDrops("/Projection", all, videos, run([song])), ["Letras"]);
    assert.deepEqual(ruleDrops("/Projection", all, videos, run([song, film])), [], "the film is still there");
    assert.deepEqual(ruleDrops("/Projection", all, videos, run([song, aviso])), ["Avisos"]);
    // Letras never showed the picture: the song is what it loses.
    const letters = defaultRule("/LyricProjection");
    assert.deepEqual(ruleDrops("/LyricProjection", letters, videos, run([song, picture])), ["Letras"]);
    assert.deepEqual(ruleDrops("/LyricProjection", letters, videos, run([song, clip])), [], "a clip covers Letras whatever it receives");
    assert.deepEqual(ruleDrops("/Projection", all, all, run([song])), []);
});

test("a screen that never shows the kind on air is no screen of it, without a warning (DEZ-292)", () => {
    let h = healthOf(run([picture]), [PROJ, LETRAS]);
    assert.deepEqual([h.connected, h.onAir.text, h.onAir.short, h.onAir.warn, h.onAir.filtered], [2, "em 1 tela", "1 tela", false, false]);
    assert.deepEqual(h.rows.map((r) => r.shows), ["Foto", "papel de parede"]);
    h = healthOf(run([song, picture]), [PROJ, LETRAS]);
    assert.deepEqual(h.rows.map((r) => r.shows), ["Foto", "Hino · 1/2"], "the song goes on there");
    // The clip covers Letras too, as its page does.
    h = healthOf(run([song, clip]), [PROJ, LETRAS]);
    assert.deepEqual([h.onAir.short, h.rows[1].shows], ["2 telas", "Clipe"]);
});

test("no screen that shows the item: Nenhuma tela, never a green No ar (DEZ-292)", () => {
    const live = run([song]);
    const h = healthOf(live, [local("/Projection", "Projeção", false)], [], [{ ip: "192.168.0.9", screen: "/CommunicationProjection", label: "Avisos" }]);
    assert.deepEqual([h.connected, h.onAir.text, h.onAir.short, h.onAir.warn, h.onAir.filtered], [1, "em nenhuma tela", "nenhuma tela", true, false]);
    const pill = pillState({ doc: live, where: h.onAir });
    assert.deepEqual([pill.state, pill.word], ["warn", "Nenhuma tela"]);
    assert.equal(h.rows.find((r) => !r.local).shows, "papel de parede");
    // The aviso is its own, and it says which.
    const on = healthOf(run([song, aviso]), [AVISOS]);
    assert.deepEqual([on.onAir.short, on.rows[0].shows], ["1 tela", "Ceia"]);
    // Nothing on air, or a cover: every screen follows, as ever.
    assert.equal(healthOf(run([]), [PROJ, AVISOS]).onAir.short, "2 telas");
    assert.equal(healthOf(run([song, ["screen.set", { mode: "black" }]]), [PROJ, AVISOS]).onAir.short, "2 telas");
});

test("the text hidden in Camadas: the church's screens and the Transmissão say so, the Palco and the Pastor go on (owner 2026-12-27)", () => {
    const hide = ["layers.hide", { layer: "content" }];
    const shown = (ops, rows) => healthOf(run(ops), [PROJ, LETRAS, PALCO, PASTOR], rows).rows.map((r) => r.shows);
    const [proj, letras, palco, pastor] = shown([song]);
    assert.deepEqual(shown([song, hide]), ["Texto oculto", "Texto oculto", palco, pastor]);
    assert.deepEqual([proj, letras], ["Hino · 1/2", "Hino · 1/2"]);
    // The Projeção shows a picture over it; the Letras, with no pictures, still has the text under it. A Palco turned into a view of the church hides it too.
    assert.deepEqual(shown([song, hide, picture]).slice(0, 2), ["Foto", "Texto oculto"]);
    assert.equal(pagesOfAir(run([song, hide]), [{ screen_path: "/StageView", content: "lyrics" }])["/StageView"].words, "Texto oculto");
    assert.equal(pagesOfAir(run([song, hide]))["/StreamView"].words, "Texto oculto");
    assert.equal(pagesOfAir(run([song]))["/StreamView"].words, undefined);
    // One whose rule leaves the lyrics out says what it shows instead.
    assert.equal(shown([song, hide], [row("/Projection", noText)])[0], "papel de parede");
});

test("a screen that leaves the item out by its rule still says how many of those that would show it", () => {
    const rows = [row("/Projection", noText)];
    const h = healthOf(run([song]), [PROJ, LETRAS, AVISOS], rows);
    assert.deepEqual([h.onAir.short, h.onAir.warn, h.onAir.filtered], ["1 de 2 telas", true, true]);
    assert.equal(h.rows[0].shows, "papel de parede");
});

test("the Palco, the Pastor and the Transmissão count by what they draw", () => {
    const count = (ops, outputs, rows) => healthOf(run(ops), outputs, rows).onAir.short;
    assert.equal(count([song], [PALCO, PASTOR]), "2 telas");
    assert.equal(count([film], [PALCO, PASTOR]), "2 telas", "the Palco plays the video");
    assert.equal(count([film], [PALCO, PASTOR], [{ screen_path: "/StageView", options: { video: false } }]), "1 tela");
    // A picture, an aviso, a timer: only their title, or the song, on the Palco.
    for (const op of [picture, aviso, timer]) assert.equal(count([song, op], [PALCO, PASTOR]), "1 tela");
    // A timer with no lyrics under it is big on the Palco (DEZ-290).
    assert.equal(count([timer], [PALCO, PASTOR]), "2 telas");
    // A song sent with its own clip: the band reads its lyrics.
    const own = applyOp(applyOp({ ...emptyState(0), screen: "show" }, "video.show", clip[1], 1000), "content.show", song[1], 1000);
    assert.equal(healthOf(own, [PALCO]).onAir.short, "1 tela");
    const obs = [{ ip: "192.168.0.8", screen: "/StreamView", label: "Transmissão" }];
    assert.equal(healthOf(run([song]), [], [], obs).onAir.short, "1 tela");
    assert.equal(healthOf(run([song, picture]), [], [], obs).onAir.short, "nenhuma tela");
    // A Palco an old Conteúdo turned into the avisos view.
    assert.equal(count([song], [PALCO], [{ screen_path: "/StageView", content: "notices" }]), "nenhuma tela");
});

test("a screen with a drawing of its own shows what the drawing has a place for (DEZ-292)", () => {
    const drawn = (page, elements, more = {}) => [{ screen_path: page, design: { elements }, ...more }];
    const words = [{ id: "a", type: "current", x: 5, y: 5, w: 90, h: 80 }];
    const of = (ops, rows) => { const h = healthOf(run(ops), [PROJ], rows); return [h.onAir.short, h.rows[0].shows]; };
    // Only the lyrics: a picture has nowhere to be, the song under it goes on.
    assert.deepEqual(of([song], drawn("/Projection", words)), ["1 tela", "Hino · 1/2"]);
    assert.deepEqual(of([song, picture], drawn("/Projection", words)), ["nenhuma tela", "Hino · 1/2"]);
    assert.deepEqual(of([picture], drawn("/Projection", words)), ["nenhuma tela", "papel de parede"]);
    // The clip covers any drawing, and the Projeção element shows it all.
    assert.deepEqual(of([song, clip], drawn("/Projection", words)), ["1 tela", "Clipe"]);
    assert.deepEqual(of([song, picture], drawn("/Projection", [{ id: "s", type: "screen", x: 0, y: 0, w: 100, h: 100 }])), ["1 tela", "Foto"]);
    // A timer "sem letra" in it: under Camadas' eye the lyrics are not there for the church, so it is drawn.
    const alone = drawn("/Projection", [...words, { id: "t", type: "timer", when: "tool_only", x: 5, y: 5, w: 90, h: 80 }]);
    assert.equal(of([timer], alone)[0], "1 tela");
    assert.equal(of([song, timer], alone)[0], "nenhuma tela");
    assert.equal(of([song, timer, ["layers.hide", { layer: "content" }]], alone)[0], "1 tela");
    // An old save whose drawing is still a ScreenLayout row (layout_id).
    const old = [{ screen_path: "/StageView", layout_id: "row1" }];
    const palco = (layoutRows) => pagesOfAir(run([film]), old, layoutRows)["/StageView"].shows;
    assert.equal(palco([{ id: "row1", name: "Palco antigo", elements: words }]), false, "no video in that drawing");
    assert.equal(palco([]), true, "the row is gone: the factory drawing");
    // A Palco an old Conteúdo turned into a renderer view plays no clip over it.
    const videos = [{ screen_path: "/StageView", content: "video" }];
    assert.equal(pagesOfAir(run([film]), videos)["/StageView"].shows, true);
    assert.equal(pagesOfAir(run([clip]), videos)["/StageView"].shows, false);
});

test("the screens left out of an aviso are said once: by the line that tells of it already, else by the console (DEZ-298)", () => {
    let now = 100000;
    const teller = alertTeller(() => now);
    assert.equal(teller.console("Projeção não recebe o Aviso rápido", 20), "Projeção não recebe o Aviso rápido.");
    assert.equal(teller.console("", 20), "");
    assert.equal(teller.console("Projeção não recebe o Aviso rápido", 60000), "", "one found already up");
    assert.equal(teller.inLine("Letras não recebe o Aviso rápido"), "Letras não recebe o Aviso rápido");
    now += 40;
    assert.equal(teller.console("Letras não recebe o Aviso rápido", 40), "", "the phone's line is not taken off by it");
    now += 6000;
    assert.equal(teller.console("Letras não recebe o Aviso rápido", 10), "Letras não recebe o Aviso rápido.");
});

test("an aviso under Tela preta is one toast, which names them too (DEZ-298, DEZ-390)", () => {
    const left = "Projeção não recebe o Aviso rápido";
    const line = { text: `${alertCovered({ screen: "black" }).say} ${left}.`, action: { label: "Tirar a tela preta" } };
    // As Console.jsx does it: its own toast on the change of the air, the box's
    // on the answer, whichever comes first, over a toast that keeps its place.
    for (const start of [emptyToasts, pushToast(emptyToasts, { text: "Tema aplicado.", action: { label: "Desfazer" } })]) {
        for (const airFirst of [true, false]) {
            const teller = alertTeller(() => 1000);
            let toasts = start;
            const air = () => { const text = teller.console(left, 20); if (text) toasts = pushToast(toasts, { text }); };
            const box = () => { toasts = dropToast(toasts, `${left}.`); assert.equal(teller.inLine(left), left); toasts = pushToast(toasts, line); };
            for (const step of airFirst ? [air, box] : [box, air]) step();
            assert.equal(toasts.cur.text, line.text);
            assert.deepEqual(toasts.queue, []);
        }
    }
    const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    const page = read("pages/Console.jsx");
    assert.equal((page.match(/alertLeft(=\{|: )alertLeftInLine/g) || []).length, 3, "the phone, Ferramentas › Avisos and Ferramentas › Aviso rápido…");
    assert.match(read("components/console/TabsPanel.jsx"), /<AvisosTab [^>]*alertLeft=\{alertLeft\}/);
    assert.match(read("components/console/AvisosTab.jsx"), /<QuickAlert [^>]*alertLeft=\{alertLeft\}/);
});

test("a TV still on the network's start page shows nothing of the air", () => {
    const h = healthOf(run([song]), [PROJ], [], [{ ip: "192.168.0.7", screen: "" }]);
    assert.deepEqual([h.connected, h.onAir.short, h.rows[1].shows], [2, "1 tela", "página inicial"]);
});

test("an Aviso rápido no screen of the church shows (DEZ-298, owner 2026-12-27)", () => {
    const alert = ["alert.show", { message: "Carro com o farol aceso" }];
    const off = (page) => ({ screen_path: page, content_rule: { kinds: RULE_KIND_IDS, top: { alert: false, logo: true }, empty: "wall" } });
    const at = (outputs, rows = [], clients = [], ops = [song, alert]) => alertNowhere(run(ops), rows, healthOf(run(ops), outputs, rows, clients).rows);
    assert.equal(at([PROJ, PALCO]), false);
    assert.equal(at([PROJ, PALCO], [off("/Projection")]), true, "the Palco is the musicians': the church reads it nowhere");
    assert.equal(at([PROJ, LETRAS], [off("/Projection")]), false, "one of the church's still shows it");
    assert.equal(at([PALCO]), true, "none open");
    assert.equal(at([local("/Projection", "Projeção", false)]), true);
    const tv = { ip: "192.168.0.9", screen: "/Projection", label: "TV" };
    assert.equal(at([], [], [tv]), false, "a TV on the network counts");
    assert.equal(at([], [], [{ ...tv, old: 2 }]), true);
    assert.equal(at([], [], [], [song]), false, "no aviso, nothing to say");
});

test("the open screens whose rule leaves the Aviso rápido out are named (DEZ-298)", () => {
    const off = (page, more = {}) => ({ screen_path: page, content_rule: { kinds: RULE_KIND_IDS, top: { alert: false, logo: true }, empty: "wall" }, ...more });
    const rowsOf = (outputs, clients = []) => healthOf(run([song]), outputs, [], clients).rows;
    const all = [off("/Projection"), off("/StageView"), off("/PastorView"), off("/StreamView")];
    const names = (live, rows, open) => outputsLeavingAlert(live, rows, open).map((o) => o.name);
    const obs = [{ ip: "192.168.0.8", screen: "/StreamView", label: "Transmissão" }];
    // The Pastor and the Transmissão never show it: nothing to say of them.
    assert.deepEqual(names(run([song]), all, rowsOf([PROJ, LETRAS, PALCO, PASTOR], obs)), ["Projeção", "Palco"]);
    // The Palco shows it only while a song is on air.
    assert.deepEqual(names(run([picture]), all, rowsOf([PROJ, PALCO])), ["Projeção"]);
    // Only what is open or connected, once however many screens show the page.
    const tv = [{ ip: "192.168.0.9", screen: "/Projection", label: "TV" }];
    assert.deepEqual(names(run([song]), [off("/Projection", { name: "Telão" })], rowsOf([PROJ], tv)), ["Telão"]);
    assert.deepEqual(names(run([song]), all, rowsOf([local("/Projection", "Projeção", false), LETRAS])), []);
    // A TV behind the notice of a browser too old draws no page (mark 12).
    assert.deepEqual(names(run([song]), all, rowsOf([], [{ ...tv[0], old: 2 }])), []);
    assert.deepEqual(names(run([song]), all, rowsOf([], [{ ...tv[0], old: 1 }])), ["Projeção"]);
    assert.deepEqual(names(run([song]), [], rowsOf([PROJ, PALCO])), [], "no row: every screen as ever");
    // The old Mostrar left it out the same way.
    assert.deepEqual(names(run([song]), [{ screen_path: "/Projection", hidden_kinds: ["alert"] }], rowsOf([PROJ])), ["Projeção"]);
    assert.equal(alertLeftWords([]), "");
    assert.equal(alertLeftWords([{ name: "Projeção" }]), "Projeção não recebe o Aviso rápido");
    assert.equal(alertLeftWords([{ name: "Telão" }, { name: "Letras" }, { name: "Palco" }]), "Telão, Letras e Palco não recebem o Aviso rápido");
});
