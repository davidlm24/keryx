import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PAGE_TITLES, pageTitle, isEditorPage, winSize, openStack, push, pop, top, backLabel, replaceTop, stackFromParams, detachSpec, staysPut, janelaName, createLeaving, configFromOutside, panelClosing } from "./nav.js";

test("openStack: one level, no Voltar", () => {
    const s = openStack({ page: "media" });
    assert.equal(s.length, 1);
    assert.equal(top(s).page, "media");
    assert.equal(backLabel(s), null);
    assert.equal(winSize(s), "standard");
});

test("push: the Voltar chip carries where it came from", () => {
    // Configurações › Temas → Editor de temas: the chip says the section.
    let s = openStack({ page: "config" });
    s = push(s, { page: "theme", props: { id: "new" } }, "Temas");
    assert.equal(s.length, 2);
    assert.equal(backLabel(s), "Temas");
    assert.equal(winSize(s), "editor", "an editor on top grows the window");
    // Editor da tela › Ajustes › Editar tema… → three levels.
    s = pop(s);
    s = push(s, { page: "screen", props: { path: "/StageView" } }, "Telas e saídas");
    s = push(s, { page: "theme", props: { id: "t1" } });
    assert.equal(backLabel(s), PAGE_TITLES.screen, "no label given: the page below names the chip");
    assert.equal(s.length, 3);
});

test("pop: one level up, back to the page below", () => {
    let s = openStack({ page: "config" });
    s = push(s, { page: "screen", props: { path: "/Projection" } }, "Telas e saídas");
    const below = top(pop(s));
    assert.equal(below.page, "config");
    assert.equal(winSize(pop(s)), "standard", "leaving the editor shrinks the window");
    assert.equal(pop(openStack({ page: "media" })).length, 0, "the first level pops to empty: the caller closes");
});

test("replaceTop: other props; keep retitles without remounting", () => {
    let s = openStack({ page: "notice", props: { id: "new" } });
    const was = top(s).key;
    // The first save of a new aviso re-points the entry at the row: same key.
    s = replaceTop(s, { id: "n1" }, { keep: true });
    assert.equal(top(s).key, was);
    assert.equal(top(s).props.id, "n1");
    // Trocar de tema remounts: a new key.
    s = replaceTop(s, { id: "n2" });
    assert.notEqual(top(s).key, was);
    // The Voltar label survives a replace.
    let d = push(openStack({ page: "config" }), { page: "theme", props: { id: "a" } }, "Temas");
    d = replaceTop(d, { id: "b" });
    assert.equal(backLabel(d), "Temas");
});

test("keys are distinct, so hidden pages keep their state apart", () => {
    let s = openStack({ page: "config" });
    s = push(s, { page: "theme", props: { id: "new" } }, "Temas");
    assert.notEqual(s[0].key, s[1].key);
});

test("every page has a title; only the editors (and Sincronizar) take the big window", () => {
    for (const page of Object.keys(PAGE_TITLES)) assert.ok(PAGE_TITLES[page].length > 2);
    assert.deepEqual(Object.keys(PAGE_TITLES).filter(isEditorPage), ["sync", "mediaedit", "theme", "screen"]);
    // Pushed from the song editor, the window grows to the Editor size.
    assert.equal(winSize(push(openStack({ page: "song", props: { id: "s1" } }), { page: "sync" })), "editor");
    assert.throws(() => openStack({ page: "visual" }), /unknown window page/);
});

test("stackFromParams: the old desktop routes still open their page", () => {
    const q = (s) => new URLSearchParams(s);
    assert.equal(stackFromParams(q("")), null);
    assert.equal(top(stackFromParams(q("config=telas"))).page, "config");
    assert.deepEqual(top(stackFromParams(q("song=new"))).props, { id: "new" });
    assert.equal(top(stackFromParams(q("planner=1"))).page, "planner");
    assert.deepEqual(top(stackFromParams(q("notice=abc"))).props, { id: "abc" });
    assert.equal(top(stackFromParams(q("school=1"))).page, "school");
    assert.equal(top(stackFromParams(q("reports=1"))).page, "reports");
    assert.equal(top(stackFromParams(q("media=1"))).page, "media");
    assert.equal(backLabel(stackFromParams(q("media=1"))), null);
});

test("stackFromParams: the detached pages' params (Rodada F5)", () => {
    const q = (s) => new URLSearchParams(s);
    assert.deepEqual(top(stackFromParams(q("config=culto"))).props, { section: "culto" });
    assert.deepEqual(top(stackFromParams(q("config=1"))).props, {}, "1: no section in particular");
    assert.deepEqual(top(stackFromParams(q("planner=s9"))).props, { serviceId: "s9" });
    assert.deepEqual(top(stackFromParams(q("planner=new"))).props, {});
    assert.deepEqual(top(stackFromParams(q("song=s1&sync=1"))).props, { id: "s1", sync: true }, "Sincronizar opens over the Editor de música");
    assert.deepEqual(top(stackFromParams(q("material=m1&class=k1"))).props, { id: "m1", classId: "k1" });
    assert.deepEqual(top(stackFromParams(q("material=new"))).props, { id: null, classId: "" });
    // The old /Editor window's deep links.
    assert.deepEqual(top(stackFromParams(q("theme=new"))).props, { id: "new" });
    assert.deepEqual(top(stackFromParams(q("screen=/StageView"))).props, { path: "/StageView" });
    assert.equal(stackFromParams(q("page=media")), null, "page= alone opens nothing: it only names the window");
});

test("detachSpec: every page of the window can leave for its own, and comes back the same", () => {
    const back = (spec) => stackFromParams(new URLSearchParams(spec.query));
    const cases = [
        [openStack({ page: "config" }), { section: "temas" }, "config", { section: "temas" }],
        // The planner carries the culto of its tab in front (O9), never the console's.
        [openStack({ page: "planner", props: { serviceId: "s9" } }), { serviceId: "other" }, "planner", { serviceId: "s9" }],
        [openStack({ page: "planner" }), { serviceId: "other" }, "planner", {}],
        [openStack({ page: "media", props: { intent: "upload" } }), {}, "media", {}],
        [openStack({ page: "notice", props: { id: "n1" } }), {}, "notice", { id: "n1" }],
        [openStack({ page: "song", props: { id: "s1" } }), {}, "song", { id: "s1" }],
        // Editar vídeo: the file, and the lyric in front when there is one.
        [openStack({ page: "mediaedit", props: { id: "m1" } }), {}, "mediaedit", { id: "m1" }],
        [openStack({ page: "mediaedit", props: { id: "m1", song: "s1" } }), {}, "mediaedit", { id: "m1", song: "s1" }],
        [openStack({ page: "school" }), {}, "school", {}],
        [openStack({ page: "reports" }), {}, "reports", {}],
        [openStack({ page: "theme", props: { id: "t1" } }), {}, "theme", { id: "t1" }],
        [openStack({ page: "screen", props: { path: "/LyricProjection" } }), {}, "screen", { path: "/LyricProjection" }],
    ];
    for (const [stack, at, page, props] of cases) {
        const spec = detachSpec(stack, at);
        assert.equal(spec.pop, 1, page);
        assert.equal(spec.page, page);
        assert.equal(new URLSearchParams(spec.query).get("page"), page, "the window says which page it is");
        const s = back(spec);
        assert.equal(top(s).page, page);
        assert.deepEqual(top(s).props, props, page);
        assert.equal(backLabel(s), null, "detached, the page is a first level");
    }
    // The Mídia's intent (Do computador…) already ran in the console.
    assert.equal(new URLSearchParams(detachSpec(openStack({ page: "media", props: { intent: "upload" } })).query).get("media"), "1");
});

test("detaching the timeline inside the Editor de música: one window, on the timeline, nothing pending (DEZ-141)", async () => {
    // The editor's entry says its timeline is open (WinPages onTimeline).
    const stack = replaceTop(openStack({ page: "song", props: { id: "s1" } }), { id: "s1", sync: true }, { keep: true });
    const spec = detachSpec(stack);
    assert.equal(spec.pop, 1);
    assert.deepEqual(top(stackFromParams(new URLSearchParams(spec.query))).props, { id: "s1", sync: true });
    const key = top(stack).key;
    // The page left (the console popped its level): nothing to drop here.
    const left = { spec, keys: [key] };
    assert.equal(await staysPut(left, key, Promise.resolve().then(() => { left.keys.pop(); })), false);
    // It answered and is still there: the request is over.
    assert.equal(await staysPut({ spec, keys: [key] }, key, Promise.resolve()), true);
    // The page below asks next: its own answer counts, not the one that left.
    assert.equal(await staysPut({ spec, keys: ["below"] }, key, Promise.resolve()), false);
    // A page that says nothing back keeps the request while its question is open.
    assert.equal(await staysPut({ spec, keys: [key] }, key, undefined), false);
});

// The console's window in small: pages by key, each with its guard ("yes",
// "no" or a promise of one); leaving pops the page and says so (`left`).
const pagesOf = (guards) => {
    const s = { open: Object.keys(guards), asked: [] };
    s.leaving = createLeaving((key) => {
        s.asked.push(key);
        const close = () => s.leaving.left(key, () => { s.open = s.open.filter((k) => k !== key); });
        const g = guards[key];
        if (g === "yes") { close(); return undefined; }
        return Promise.resolve(g).then((yes) => { if (yes) close(); });
    });
    return s;
};
const settled = () => new Promise((r) => setTimeout(r, 0));

test("levels leave one by one, each through its own guard, before what asked runs (DEZ-174, DEZ-175)", async () => {
    const said = [];
    const asks = { run: () => said.push("run"), stay: () => said.push("stay") };
    // Nothing to save: all of them at once, then the run.
    let s = pagesOf({ a: "yes", b: "yes" });
    s.leaving.start(s.open, asks);
    assert.deepEqual([s.open, s.asked, said], [[], ["b", "a"], ["run"]]);
    // The page below holds a draft: it is asked too, and Continuar stops there.
    said.length = 0;
    s = pagesOf({ a: false, b: "yes" });
    s.leaving.start(s.open, asks);
    await settled();
    assert.deepEqual([s.open, said], [["a"], ["stay"]]);
    assert.equal(s.leaving.left("a", () => { s.open = []; }), false, "left later on its own: nothing runs by surprise");
    assert.deepEqual(said, ["stay"]);
    // A draft on top saved or dropped: the rest follows.
    said.length = 0;
    s = pagesOf({ a: "yes", b: true });
    s.leaving.start(s.open, asks);
    assert.deepEqual(said, [], "waiting for the answer");
    await settled();
    assert.deepEqual([s.open, said], [[], ["run"]]);
    // Nothing open: at once. Another request, or Esc: the one waiting is over.
    said.length = 0;
    s = pagesOf({ a: new Promise(() => {}) });
    s.leaving.start([], asks);
    s.leaving.start(["a"], asks);
    s.leaving.drop();
    s.leaving.drop();
    assert.deepEqual(said, ["run", "stay"]);
});

test("Configurações asked from a detached window never takes the place of a page being edited (DEZ-174)", () => {
    const fresh = configFromOutside([]);
    assert.deepEqual([fresh.leave, fresh.stack.map((e) => e.page)], [[], ["config"]]);
    // Over an editor: a level above it, and Voltar goes back to the draft.
    const theme = openStack({ page: "theme", props: { id: "t1" } });
    const over = configFromOutside(theme);
    assert.deepEqual([over.leave, over.stack.map((e) => e.page), backLabel(over.stack)], [[], ["theme", "config"], "Editor de temas"]);
    assert.equal(over.stack[0].key, theme[0].key, "the same page, its draft with it");
    // Already there: only the section changes.
    const cfg = openStack({ page: "config" });
    assert.deepEqual(configFromOutside(cfg), { leave: [], stack: cfg });
    // Under an editor it opened (one section for both): the pages above leave
    // through their guards, never a second Configurações.
    const under = push(cfg, { page: "theme", props: { id: "t1" } }, "Temas");
    assert.deepEqual(configFromOutside(under), { leave: [top(under).key], stack: cfg });
});

test("a panel called back to the console asks first when a page is open over it (DEZ-175)", () => {
    const panel = openStack({ page: "panel", props: { module: "abas" } });
    assert.equal(panelClosing(panel), "close");
    assert.equal(panelClosing(push(panel, { page: "notice", props: { id: "new" } }, "Painel")), "ask");
    assert.equal(panelClosing([]), "close");
});

test("detachSpec: a level pushed from another leaves alone; Sincronizar takes its editor along", () => {
    // Escola bíblica › Material: only the material leaves; the Escola stays.
    const mat = push(openStack({ page: "school" }), { page: "material", props: { id: "m1", classId: "k1" } }, "Escola bíblica");
    const m = detachSpec(mat);
    assert.equal(m.pop, 1);
    assert.deepEqual(top(stackFromParams(new URLSearchParams(m.query))).props, { id: "m1", classId: "k1" });
    // A new material, unsaved: a new one in the window.
    assert.equal(new URLSearchParams(detachSpec(push(openStack({ page: "school" }), { page: "material", props: { id: null, classId: "" } })).query).get("material"), "new");
    // Planejar › Editor de música: the editor leaves, the planner stays.
    const song = push(openStack({ page: "planner" }), { page: "song", props: { id: "s1" } }, "Planejar o culto");
    assert.deepEqual([detachSpec(song).pop, detachSpec(song).page], [1, "song"]);
    // Sincronizar answers to the editor below (its Aplicar fills that
    // draft): both leave, and the window opens the editor with it on top.
    const sync = push(openStack({ page: "song", props: { id: "s1" } }), { page: "sync", props: { title: "x", onApply: () => {} } }, "Editor de música");
    const d = detachSpec(sync);
    assert.equal(d.pop, 2);
    assert.equal(d.page, "song");
    assert.deepEqual(top(stackFromParams(new URLSearchParams(d.query))).props, { id: "s1", sync: true });
    // A song never saved has no marks to open: no ⧉.
    assert.equal(detachSpec(push(openStack({ page: "song", props: { id: "new" } }), { page: "sync" })), null);
    assert.equal(detachSpec([]), null);
    assert.equal(janelaName("song"), "keryx-janela-song");
});

test("detached, a new page still knows the culto it was opened for (DEZ-180)", () => {
    const back = (spec) => top(stackFromParams(new URLSearchParams(spec.query)));
    const from = (spec) => push(openStack({ page: "planner", props: { serviceId: "s9" } }), spec, "Planejar o culto");
    const culto = { serviceId: "s9" };
    for (const page of ["notice", "song"]) assert.deepEqual(back(detachSpec(from({ page, props: { id: "new", addTo: culto } }))).props, { id: "new", addTo: culto }, page);
    assert.deepEqual(back(detachSpec(from({ page: "media", props: { addTo: culto } }))).props, { addTo: culto });
    // The Setlist's (+) › Aviso: the Setlist on screen.
    assert.deepEqual(back(detachSpec(openStack({ page: "notice", props: { id: "new", addTo: "setlist" } }))).props, { id: "new", addTo: "setlist" });
    // A lyric pasted in the planner lives in the page only: no ⧉ until it is saved.
    assert.equal(detachSpec(from({ page: "song", props: { id: "new", addTo: culto, draft: { lyrics: "Linha um" } } })), null);
});

test("detached with Salvar on the way: the window opens the row just saved, not a blank page (DEZ-180, DEZ-351)", () => {
    const opens = (spec) => top(stackFromParams(new URLSearchParams(spec.query)));
    for (const page of ["material", "song", "notice", "theme"]) {
        const stack = push(openStack({ page: "planner" }), { page, props: { id: "new", classId: "k1", addTo: { serviceId: "s9" } } }, "Planejar o culto");
        // Discarded, nothing was saved: a new one, as asked.
        assert.equal(new URLSearchParams(detachSpec(stack, { saved: null }).query).get(page), "new", page);
        const spec = detachSpec(stack, { saved: { key: top(stack).key, props: { id: "r9" } } });
        assert.deepEqual([opens(spec).page, opens(spec).props.id, opens(spec).props.addTo, spec.pop], [page, "r9", undefined, 1], `${page}: and it does not enter the culto twice`);
        // What another page saved says nothing of this one.
        assert.equal(new URLSearchParams(detachSpec(stack, { saved: { key: "w0", props: { id: "zz" } } }).query).get(page), "new", page);
    }
});

test("a page whose row was gone, saved anew on its way out, opens on the row it made (DEZ-442)", () => {
    const opens = (spec) => top(stackFromParams(new URLSearchParams(spec.query))).props;
    // On its open timeline: Salvar says only the new row (WinPages.jsx), and the window opens there still.
    const stack = openStack({ page: "song", props: { id: "s1", sync: true } });
    const saved = (props) => ({ saved: { key: top(stack).key, props } });
    assert.deepEqual(opens(detachSpec(stack, saved({ id: "s2" }))), { id: "s2", sync: true });
    // The timeline closed before: said by the page, so not there any more.
    assert.deepEqual(opens(detachSpec(stack, saved({ id: "s1", sync: undefined }))), { id: "s1" });
    // Nothing saved: the row it had.
    assert.deepEqual(opens(detachSpec(stack)), { id: "s1", sync: true });
});

test("a new material saved by the question on ⧉ opens as the row it became (DEZ-180)", () => {
    const stack = push(openStack({ page: "school" }), { page: "material", props: { id: null, classId: "k1" } }, "Escola bíblica");
    const saved = { key: top(stack).key, props: { id: "m1", classId: "k1" } };
    assert.deepEqual(top(stackFromParams(new URLSearchParams(detachSpec(stack, { saved }).query))).props, { id: "m1", classId: "k1" });
    // Every page that may be new says what it became (WinPages.jsx).
    const pages = readFileSync(new URL("../../components/console/WinPages.jsx", import.meta.url), "utf8");
    for (const page of ["notice", "song", "material", "theme"]) assert.match(pages.split(`case "${page}":`)[1].split("case \"")[0], /onSaved=\{.*h\.replaceTop\(/, page);
    // Before it leaves: its save says so, and only then the page closes.
    const material = readFileSync(new URL("../../components/console/MaterialView.jsx", import.meta.url), "utf8");
    assert.match(material.split("const save = async")[1].split("const saveAndClose")[0], /onSaved\?\.\(saved, /);
    assert.match(material, /const saveAndClose = async \(\) => \{ if \(await save\(\)\) onClose\(\); \};/);
});

test("a dock panel's window (Painéis em janela): its params, its title, F5 keeps it", () => {
    const s = stackFromParams(new URLSearchParams("page=panel&module=setlist"));
    assert.deepEqual([top(s).page, top(s).props, top(s).back], ["panel", { module: "setlist" }, null]);
    assert.equal(pageTitle(top(s)), "Setlist");
    assert.equal(pageTitle({ page: "media" }), "Mídia");
    assert.equal(stackFromParams(new URLSearchParams("page=panel&module=programa")), null, "the Programa never leaves");
    // The window's URL follows its first level (Janela.jsx): the same params back.
    const spec = detachSpec(s);
    assert.deepEqual([spec.pop, spec.page], [1, "panel"]);
    assert.deepEqual(top(stackFromParams(new URLSearchParams(spec.query))).props, { module: "setlist" });
    assert.equal(isEditorPage("panel"), false);
});
