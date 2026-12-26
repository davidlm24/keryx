import test from "node:test";
import assert from "node:assert/strict";
import { JANELA_MESSAGES, MAX_BYTES, checkMessage } from "./janelaRelay.js";
import { stageFromAudioList, stageFromMediaList, stageFromPieceList } from "./console/stage.js";

const stage = { id: "media:v1", kind: "media", title: "Vídeo", args: { url: "keryx-media://v.mp4" } };

test("a detached page sends what goes to the Prévia or on air; the console runs it", () => {
    assert.deepEqual(checkMessage({ type: "prev.set", stage }, "janela"), { type: "prev.set", stage });
    assert.ok(checkMessage({ type: "prev.set", stage: null }, "janela"), "null empties the Prévia");
    assert.ok(checkMessage({ type: "stage.send", stage }, "janela"));
    assert.ok(checkMessage({ type: "prev.send" }, "janela"));
    assert.ok(checkMessage({ type: "prev.step", d: -1 }, "janela"));
    assert.ok(checkMessage({ type: "song.saved", song: { id: "s1", title: "Hino", slides: [] } }, "janela"));
    assert.ok(checkMessage({ type: "material.saved", material: { id: "m1", type: "quiz" }, restyled: false }, "janela"));
    assert.equal(checkMessage({ type: "material.saved", material: { title: "sem id" }, restyled: true }, "janela"), null);
    assert.equal(checkMessage({ type: "material.saved", material: { id: "m1" }, restyled: "sim" }, "janela"), null);
    assert.ok(checkMessage({ type: "setlist.material", material: { id: "m1", title: "Lição 1" } }, "janela"));
    assert.ok(checkMessage({ type: "setlist.notice", notice: { id: "n1", title: "Retiro", duration: 20 } }, "janela"));
    assert.equal(checkMessage({ type: "setlist.notice", notice: { id: "n1" } }, "janela"), null, "an aviso has its title");
    assert.equal(checkMessage({ type: "setlist.notice", notice: { id: "n1", title: "Cronômetro", type: "timer", duration: 0 } }, "janela").notice.type, "timer", "its kind goes along (a cronômetro with no limit, DEZ-428)");
    assert.equal(checkMessage({ type: "setlist.notice", notice: { id: "n1", title: "x" } }, "console"), null, "only from a page");
    assert.ok(checkMessage({ type: "console.open", what: "novidades" }, "janela"));
    assert.ok(checkMessage({ type: "console.open", what: "settings", section: "console" }, "janela"));
    assert.ok(checkMessage({ type: "console.hello" }, "janela"));
    // The active culto is the church's (User.active_service_id), not a message.
    assert.equal(checkMessage({ type: "service.use", id: "s1" }, "janela"), null);
    assert.equal(checkMessage({ type: "console.service", id: "s1" }, "console"), null);
    // The console answers with its Prévia.
    assert.ok(checkMessage({ type: "console.prev", stage }, "console"));
    assert.ok(checkMessage({ type: "console.prev", stage: null }, "console"));
});

test("a sequence crosses the relay whatever its size: its id names every row (DEZ-422)", () => {
    const uuid = (i) => `3f2b8c1e-5a0d-4a47-9d13-${String(i).padStart(12, "0")}`;
    const rows = (n, type) => Array.from({ length: n }, (_, i) => ({ id: uuid(i), type, title: `Arquivo ${i}`, file_url: `http://127.0.0.1:7700/media/${i}.${type === "audio" ? "mp3" : "jpg"}` }));
    for (const n of [2, 6, 50]) {
        for (const list of [stageFromAudioList(rows(n, "audio")), stageFromMediaList(rows(n, "image")), stageFromPieceList(rows(n, "announcement"))]) {
            assert.ok(checkMessage({ type: "stage.send", stage: list }, "janela"), `${n} × ${list.op}: Enviar ao ar`);
            assert.ok(checkMessage({ type: "prev.set", stage: list }, "janela"), `${n} × ${list.op}: Pôr na prévia`);
            assert.ok(checkMessage({ type: "console.prev", stage: list }, "console"), `${n} × ${list.op}: the console's Prévia`);
        }
    }
    assert.equal(checkMessage({ type: "stage.send", stage: { ...stage, id: "" } }, "janela"), null, "a stage still has an id");
    assert.equal(checkMessage({ type: "pages.retry", id: "x".repeat(201) }, "janela"), null, "a row's id stays short");
});

test("Pedidos e chat in the Setlist's own window: the console opens it there, the window says what is read", () => {
    assert.ok(checkMessage({ type: "team.open" }, "console"), "the balloon: on the tab with news");
    assert.ok(checkMessage({ type: "team.open", tab: "chat" }, "console"));
    assert.equal(checkMessage({ type: "team.open", tab: "avisos" }, "console"), null);
    assert.equal(checkMessage({ type: "team.open", tab: "chat" }, "janela"), null, "only the console asks");
    // Ferramentas may be in a window of its own at the same time: each says its own.
    for (const module of ["setlist", "abas"]) {
        assert.ok(checkMessage({ type: "team.reading", module, tab: "pedidos" }, "janela"));
        assert.ok(checkMessage({ type: "team.reading", module, tab: null }, "janela"), "nobody reads there now");
    }
    for (const bad of [{ module: "setlist" }, { module: "setlist", tab: "" }, { module: "abas", tab: "timers" }, { tab: "chat" }, { module: "lib", tab: "chat" }].map((m) => ({ type: "team.reading", ...m }))) assert.equal(checkMessage(bad, "janela"), null, JSON.stringify(bad));
    assert.equal(checkMessage({ type: "team.reading", module: "setlist", tab: "chat" }, "console"), null);
    // The height of the pane there goes to the console's layout.
    assert.ok(checkMessage({ type: "layout.patch", patch: { teamH: 300 } }, "janela"));
    assert.ok(checkMessage({ type: "layout.patch", patch: { teamW: null } }, "janela"));
});

test("the list is closed: an unknown type, or one from the wrong side, is dropped", () => {
    assert.equal(checkMessage({ type: "live.call", op: "clear" }, "janela"), null);
    assert.equal(checkMessage({ type: "__proto__" }, "janela"), null);
    assert.equal(checkMessage({ type: "toString" }, "janela"), null);
    assert.equal(checkMessage({ type: "console.prev", stage }, "janela"), null, "only the console says what its Prévia holds");
    assert.equal(checkMessage({ type: "stage.send", stage }, "console"), null, "the console never sends on a page's behalf");
    assert.equal(checkMessage(null, "janela"), null);
    assert.equal(checkMessage("prev.send", "janela"), null);
    assert.equal(checkMessage([{ type: "prev.send" }], "janela"), null);
    for (const [type, spec] of Object.entries(JANELA_MESSAGES)) assert.ok(spec.from === "janela" || spec.from === "console", type);
});

test("each message carries what it says", () => {
    assert.equal(checkMessage({ type: "prev.set" }, "janela"), null, "no stage");
    assert.equal(checkMessage({ type: "stage.send", stage: { kind: "media" } }, "janela"), null, "a stage has an id");
    assert.equal(checkMessage({ type: "stage.send", stage: { id: "x" } }, "janela"), null, "and a kind");
    assert.equal(checkMessage({ type: "stage.send", stage: { ...stage, slides: "a" } }, "janela"), null, "slides are a list");
    assert.equal(checkMessage({ type: "prev.step", d: 3 }, "janela"), null);
    assert.equal(checkMessage({ type: "song.saved", song: { title: "sem id" } }, "janela"), null);
    assert.equal(checkMessage({ type: "setlist.material", material: { id: "m1" } }, "janela"), null, "a material has its title");
    assert.equal(checkMessage({ type: "console.open", what: "telas-pretas" }, "janela"), null);
    assert.equal(checkMessage({ type: "console.open", what: "settings", section: 5 }, "janela"), null);
});

test("what arrives is a plain copy, and never too big", () => {
    const sent = { type: "stage.send", stage: { ...stage, at: new Date(0), run: () => 1 } };
    const got = checkMessage(sent, "janela");
    assert.notEqual(got.stage, sent.stage, "a copy");
    assert.equal(got.stage.run, undefined, "functions stay behind");
    assert.equal(got.stage.at, "1970-01-01T00:00:00.000Z");
    const big = { type: "stage.send", stage: { ...stage, slides: [{ text: "x".repeat(MAX_BYTES) }] } };
    assert.equal(checkMessage(big, "janela"), null);
    const loop = { id: "a", kind: "text" };
    loop.self = loop;
    assert.equal(checkMessage({ type: "stage.send", stage: loop }, "janela"), null, "a cycle cannot travel");
});

test("the console tells detached pages how far each PDF's pages are; a page asks it to try again", () => {
    const pages = { m1: { done: 3, total: 12 }, m2: { done: 0, total: 0 }, m3: { error: { cause: "o arquivo está corrompido ou incompleto", retryable: true } } };
    assert.deepEqual(checkMessage({ type: "pages.progress", pages }, "console"), { type: "pages.progress", pages });
    assert.ok(checkMessage({ type: "pages.progress", pages: {} }, "console"), "nothing being made");
    assert.ok(checkMessage({ type: "pages.progress", pages: { m4: { error: { cause: "x", retryable: false, terminal: "PDF protegido por senha." } } } }, "console"));
    assert.equal(checkMessage({ type: "pages.progress", pages }, "janela"), null, "only the console makes pages");
    assert.equal(checkMessage({ type: "pages.progress" }, "console"), null, "a map");
    assert.equal(checkMessage({ type: "pages.progress", pages: [] }, "console"), null);
    assert.equal(checkMessage({ type: "pages.progress", pages: { m1: { done: 5, total: 2 } } }, "console"), null, "done never passes total");
    assert.equal(checkMessage({ type: "pages.progress", pages: { m1: { done: "1", total: 2 } } }, "console"), null);
    assert.equal(checkMessage({ type: "pages.progress", pages: { m1: { error: "falhou" } } }, "console"), null, "a failure is the console's own shape");
    const many = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`m${i}`, { done: 0, total: 1 }]));
    assert.equal(checkMessage({ type: "pages.progress", pages: many }, "console"), null, "200 at most");
    assert.deepEqual(checkMessage({ type: "pages.retry", id: "m3" }, "janela"), { type: "pages.retry", id: "m3" });
    assert.equal(checkMessage({ type: "pages.retry", id: "m3" }, "console"), null);
    assert.equal(checkMessage({ type: "pages.retry" }, "janela"), null);
});

test("a dock panel in a window of its own (Painéis em janela): its messages, each from its side", () => {
    assert.ok(checkMessage({ type: "stage.send", stage, keepPrev: true }, "janela"), "on air without touching the Prévia");
    assert.equal(checkMessage({ type: "stage.send", stage, keepPrev: "yes" }, "janela"), null);
    assert.ok(checkMessage({ type: "layout.patch", patch: { libShowKey: false, tabs: { lib: ["letras"] } } }, "janela"));
    assert.equal(checkMessage({ type: "layout.patch", patch: { dock: null } }, "janela"), null, "never the arrangement itself");
    assert.equal(checkMessage({ type: "layout.patch", patch: {} }, "janela"), null);
    assert.equal(checkMessage({ type: "layout.patch", patch: JSON.parse('{"__proto__":{"x":1}}') }, "janela"), null);
    assert.ok(checkMessage({ type: "panel.closed", module: "setlist" }, "janela"));
    assert.equal(checkMessage({ type: "panel.closed", module: "onair" }, "janela"), null, "the No ar strip never leaves");
    assert.equal(checkMessage({ type: "panel.closed", module: "programa" }, "janela"), null);
    assert.ok(checkMessage({ type: "autoplay.cancel" }, "janela"));
    assert.ok(checkMessage({ type: "console.autoplay", pending: null }, "console"));
    assert.ok(checkMessage({ type: "console.autoplay", pending: { kind: "count", nextId: "i2", fromId: "i1", until: 5, since: 1 } }, "console"));
    assert.ok(checkMessage({ type: "console.autoplay", pending: { kind: "paused", nextId: "i2", why: "projector" } }, "console"));
    assert.ok(checkMessage({ type: "console.autoplay", pending: { kind: "held", nextId: "i2", cover: "Tela preta" } }, "console"));
    assert.equal(checkMessage({ type: "console.autoplay", pending: { kind: "go" } }, "console"), null);
    assert.equal(checkMessage({ type: "console.autoplay", pending: null }, "janela"), null, "only the console counts down");
    assert.ok(checkMessage({ type: "panel.focus", module: "abas", tab: "pedidos" }, "console"));
    assert.ok(checkMessage({ type: "panel.close", module: "lib" }, "console"));
    assert.equal(checkMessage({ type: "panel.close", module: "lib" }, "janela"), null);
});

test("a panel called back while a page is open there: its window says it asks, or that it stays (DEZ-175)", () => {
    assert.deepEqual(checkMessage({ type: "panel.keep", module: "abas", asking: true }, "janela"), { type: "panel.keep", module: "abas", asking: true });
    assert.ok(checkMessage({ type: "panel.keep", module: "abas" }, "janela"));
    assert.equal(checkMessage({ type: "panel.keep", module: "programa" }, "janela"), null);
    assert.equal(checkMessage({ type: "panel.keep", module: "abas", asking: "yes" }, "janela"), null);
    assert.equal(checkMessage({ type: "panel.keep", module: "abas" }, "console"), null, "only the window knows");
});

test("a send the console refused is answered to the window that asked (DEZ-182)", () => {
    assert.deepEqual(checkMessage({ type: "stage.send", stage, by: "w1" }, "janela"), { type: "stage.send", stage, by: "w1" });
    assert.ok(checkMessage({ type: "stage.send", stage, keepPrev: true, by: "w1" }, "janela"));
    assert.ok(checkMessage({ type: "prev.send", by: "w1" }, "janela"));
    assert.ok(checkMessage({ type: "prev.send" }, "janela"), "a page from before the answer existed");
    assert.equal(checkMessage({ type: "prev.send", by: 7 }, "janela"), null);
    assert.equal(checkMessage({ type: "stage.send", stage, by: "" }, "janela"), null);
    assert.ok(checkMessage({ type: "console.refused", to: "w1", message: "Telas travadas." }, "console"));
    assert.equal(checkMessage({ type: "console.refused", message: "Telas travadas." }, "console"), null, "to one window, never to all");
    assert.equal(checkMessage({ type: "console.refused", to: "w1", message: "" }, "console"), null);
    assert.equal(checkMessage({ type: "console.refused", to: "w1", message: "Telas travadas." }, "janela"), null);
});

test("Camadas, Temas and the Slides in a window, and Esc there (Painéis em janela, PR 2)", () => {
    assert.ok(checkMessage({ type: "panel.closed", module: "camadas" }, "janela"));
    assert.ok(checkMessage({ type: "layout.patch", patch: { temasThumb: "large", temasNames: false } }, "janela"));
    assert.ok(checkMessage({ type: "console.panels", placed: ["programa", "previa", "onair", "temas"] }, "console"));
    assert.equal(checkMessage({ type: "console.panels", placed: ["zz"] }, "console"), null);
    assert.equal(checkMessage({ type: "console.panels", placed: ["toString"] }, "console"), null);
    assert.ok(checkMessage({ type: "air.end" }, "janela"));
    assert.ok(checkMessage({ type: "air.undo" }, "janela"));
    assert.equal(checkMessage({ type: "air.end" }, "console"), null, "only a panel's window asks");
    assert.ok(checkMessage({ type: "console.ended", undo: true }, "console"));
    assert.equal(checkMessage({ type: "console.ended", undo: "yes" }, "console"), null);
    assert.ok(checkMessage({ type: "console.last", last: null }, "console"));
    assert.ok(checkMessage({ type: "console.last", last: { key: "k", slides: [{ text: "a" }], stopped: 0, index: 0 } }, "console"));
    assert.equal(checkMessage({ type: "console.last", last: { slides: "x" } }, "console"), null);
    assert.ok(checkMessage({ type: "last.move", d: -1 }, "janela"));
    assert.equal(checkMessage({ type: "last.move", d: 2 }, "janela"), null);
});

test("Simular numa janela: the training window's messages", () => {
    assert.ok(checkMessage({ type: "simulation.open", path: "/StageView" }, "janela"));
    assert.ok(checkMessage({ type: "simulation.open" }, "janela"));
    assert.equal(checkMessage({ type: "simulation.open", path: "javascript:alert(1)" }, "janela"), null);
    assert.ok(checkMessage({ type: "simulation.state", live: { rev: 1 }, now: 5 }, "console"));
    assert.equal(checkMessage({ type: "simulation.state", live: { rev: 1 }, now: "x" }, "console"), null);
    assert.equal(checkMessage({ type: "simulation.state", live: { rev: 1 } }, "janela"), null, "only the console sends the copy");
    assert.ok(checkMessage({ type: "simulation.op", op: "content.next", args: {} }, "janela"));
    assert.equal(checkMessage({ type: "simulation.op", op: "content.next" }, "janela"), null);
    assert.equal(checkMessage({ type: "simulation.op", op: "bad op!", args: {} }, "janela"), null);
});

test("the console says when it trains, so a detached window stops changing the church's screens (DEZ-171)", () => {
    assert.deepEqual(checkMessage({ type: "console.training", on: true }, "console"), { type: "console.training", on: true });
    assert.ok(checkMessage({ type: "console.training", on: false }, "console"), "leaving, or a console that opened again");
    assert.equal(checkMessage({ type: "console.training" }, "console"), null, "on or off");
    assert.equal(checkMessage({ type: "console.training", on: false }, "janela"), null, "only the console trains");
});
