import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { escKey, doubleClick, ESC_KEYS, ESC_KEYS_HINT, DOUBLE_CLICK, DOUBLE_CLICK_HINT, liveAction, focusKind, quickJumpKey, bibleKey, slideKey, envKey, escapeTarget, liveKeyPasses, overConsole, escEndsAir, ESC_GRACE_MS, ESC_ORDER, SHORTCUTS, shortcutsFor, LETTER_KEYS, letterKeys, keyHint, LETTER_KEYS_HINT, allowsLiveActionRepeat, HELD_STEP_MS } from "./keys.js";

// A stand-in element: its own selector matches and those of its ancestors.
const el = (tagName, self = [], ancestors = []) => ({
    tagName,
    matches: (sel) => sel.split(",").some((s) => self.includes(s.trim())),
    closest: (sel) => (sel.split(",").some((s) => self.includes(s.trim()) || ancestors.includes(s.trim())) ? {} : null),
});
const key = (k, target, mods = {}, letters) => liveAction({ key: k, target, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods }, letters);
const jump = (k, target, mods = {}, letters) => quickJumpKey({ key: k, target, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods }, letters);

const nothing = el("BODY");
const button = el("BUTTON", ["button"]);
const tab = el("BUTTON", ["button", "[role='tab']"], ["[role='tablist']"]);
const input = el("INPUT", ["input"]);
const liveArea = el("DIV", ["[data-live-keys]"]);
const buttonInLive = el("BUTTON", ["button"], ["[data-live-keys]"]);
const row = el("DIV", ["[role='button']"]);

test("Enter sends only when nothing interactive has focus", () => {
    assert.equal(key("Enter", nothing), "send");
    assert.equal(key("Enter", { tagName: undefined }), "send", "window/document: nothing focused");
    assert.equal(key("Enter", liveArea), "send", "the Program/Preview area itself");
    assert.equal(key("Enter", button), null, "a keyboard-focused button gets its own Enter");
    assert.equal(key("Enter", tab), null, "a focused tab (the Letras bug)");
    assert.equal(key("Enter", row), null, "a focused rundown row prepares, it does not send");
    assert.equal(key("Enter", buttonInLive), null, "a button inside the live area is still a button");
    assert.equal(key("Enter", input), null, "typing");
});

test("Ctrl/Cmd+Enter sends from anywhere but a text field", () => {
    assert.equal(key("Enter", tab, { ctrlKey: true }), "send");
    assert.equal(key("Enter", button, { metaKey: true }), "send");
    assert.equal(key("Enter", input, { ctrlKey: true }), null);
});

test("Esc ends from anywhere; in a text field it first leaves the field", () => {
    assert.equal(key("Escape", nothing), "end");
    assert.equal(key("Escape", button), "end");
    assert.equal(key("Escape", tab), "end");
    assert.equal(key("Escape", input), "blur");
});

test("other live keys", () => {
    assert.equal(key("ArrowRight", nothing), "next");
    assert.equal(key("ArrowRight", button), "next", "a plain button does not use arrows");
    assert.equal(key("ArrowRight", tab), null, "tabs move between themselves");
    assert.equal(key(" ", nothing), "play");
    assert.equal(key(" ", button), null, "Space presses the focused button");
    assert.equal(key("b", tab), "black", "Tela preta works from anywhere");
    assert.equal(key("b", input), null);
    assert.equal(key("c", nothing, { ctrlKey: true }), null, "Ctrl+C is copy");
    assert.equal(key("Escape", nothing, { altKey: true }), null);
    assert.equal(focusKind(input), "text");
});

test("a held live key only repeats the slide directions at a measured pace", () => {
    assert.equal(allowsLiveActionRepeat({ repeat: true }, "black", 0, HELD_STEP_MS), false, "B never strobes the screen");
    assert.equal(allowsLiveActionRepeat({ repeat: true }, "end", 0, HELD_STEP_MS), false, "Esc cannot close then end");
    assert.equal(allowsLiveActionRepeat({ repeat: true }, "send", 0, HELD_STEP_MS), false, "Enter only sends once");
    assert.equal(allowsLiveActionRepeat({ repeat: true }, "next", 0, HELD_STEP_MS - 1), false);
    assert.equal(allowsLiveActionRepeat({ repeat: true }, "next", 0, HELD_STEP_MS), true);
    assert.equal(allowsLiveActionRepeat({ repeat: true }, "prev", 0, HELD_STEP_MS), true);
    assert.equal(allowsLiveActionRepeat({ repeat: false }, "next", 0, 1), true, "the first press is immediate");
    assert.equal(allowsLiveActionRepeat({ repeat: true }, "selDown", 0, 1), true, "a held ↓ walks the selection: it never changes the air");
    assert.equal(allowsLiveActionRepeat({ repeat: true }, "selUp", 0, 1), true);
});

test("Ctrl+Z is Desfazer, except in a text field (design audit C-13)", () => {
    assert.equal(key("z", nothing, { ctrlKey: true }), "undo");
    assert.equal(key("Z", button, { ctrlKey: true }), "undo", "Caps Lock, or a button focused with Tab");
    assert.equal(key("z", nothing, { metaKey: true }), "undo");
    assert.equal(key("z", input, { ctrlKey: true }), null, "the field's own undo");
    assert.equal(key("z", nothing, { ctrlKey: true, shiftKey: true }), null, "Ctrl+Shift+Z is not Desfazer");
    assert.equal(key("z", nothing), null, "z alone types nothing on the console");
});

test("↑/↓ move the selection, ←/→ the air (Holyrics)", () => {
    assert.equal(key("ArrowUp", nothing), "selUp");
    assert.equal(key("ArrowDown", nothing), "selDown");
    assert.equal(key("ArrowDown", button), "selDown", "a plain button does not use them");
    assert.equal(key("ArrowDown", tab), null, "tabs move between themselves");
    assert.equal(key("ArrowDown", input), null, "typing");
    assert.equal(key("ArrowDown", nothing, { ctrlKey: true }), null);
});

test("a presentation clicker's PageDown / PageUp move what is on air, as → / ← (Rodada F3)", () => {
    assert.equal(key("PageDown", nothing), "next");
    assert.equal(key("PageUp", nothing), "prev");
    assert.equal(key("PageDown", button), "next", "a plain button does not use them");
    assert.equal(key("PageDown", liveArea), "next");
    assert.equal(key("PageDown", tab), null, "a tab list keeps its keys");
    assert.equal(key("PageDown", el("SELECT", ["select"], ["select"])), null, "a select keeps them");
    assert.equal(key("PageDown", input), null, "typing");
    assert.equal(key("PageDown", nothing, { ctrlKey: true }), null, "Ctrl+PageDown is not a slide");
});

test("a focused select is a control: it keeps ↑/↓, the console the live keys (audit C-03)", () => {
    // As text it took every key: B was dead and typing "a" switched the Bíblia's edition.
    const select = el("SELECT", ["select"], ["select"]);
    const option = el("OPTION", [], ["select"]);
    assert.equal(focusKind(select), "control");
    for (const k of ["ArrowUp", "ArrowDown", "PageUp", "PageDown"]) assert.equal(key(k, select), null, `${k} walks it`);
    assert.equal(key(" ", select), null, "Space opens its list");
    assert.equal(key("Home", select), null);
    assert.equal(key("a", select), null, "a letter the console does not use is its type-ahead");
    assert.equal(key("Enter", select), "send", "a closed select does nothing with Enter on Windows");
    assert.equal(key("Enter", select, { ctrlKey: true }), "send");
    assert.equal(key("ArrowRight", select), "next", "←/→ move the air, not the select");
    assert.equal(key("ArrowLeft", select), "prev");
    assert.equal(key("b", select), "black");
    assert.equal(key("l", select), "logo");
    assert.equal(key("c", select), "clear");
    assert.equal(key("Escape", select), "end", "as from a button: it is not a field to leave");
    assert.equal(key("/", select), "search");
    assert.equal(key("ArrowDown", option), null, "an option is its select");
    assert.equal(jump("a", select), "a", "the Bíblia's quick jump, never the type-ahead (C-03)");
    assert.equal(jump("j", select), "j");
    assert.equal(jump("b", select), null, "B stays Tela preta");
    assert.equal(jump("j", select, { ctrlKey: true }), null);
    assert.equal(key("Enter", button), null, "a button keeps its own Enter, as before");
});

test("a splitter focused with Tab keeps the arrows: nothing moves on air", () => {
    // <div class="kx-split" role="separator" tabindex="0">
    const splitter = el("DIV", ["[tabindex]:not([data-live-keys])", "[role='separator']"]);
    assert.equal(focusKind(splitter), "control");
    assert.equal(key("ArrowRight", splitter), null);
    assert.equal(key("ArrowLeft", splitter), null);
    assert.equal(key("ArrowUp", splitter), null);
    assert.equal(key("ArrowDown", splitter), null);
    assert.equal(key("Enter", splitter), null, "Enter restores the size; it never sends");
    assert.equal(key("Enter", splitter, { ctrlKey: true }), "send", "Ctrl+Enter still sends from anywhere");
    assert.equal(key("b", splitter), "black", "the screen keys still work");
    assert.equal(key("Escape", splitter), "end");
});

test("the player's progress bar focused with Tab keeps the arrows: the slide on air stays (Rodada F1)", () => {
    // <span class="pl-seek" role="slider" tabindex="0">
    const seek = el("SPAN", ["[tabindex]:not([data-live-keys])", "[role='slider']"]);
    assert.equal(focusKind(seek), "control");
    for (const k of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"]) assert.equal(key(k, seek), null, k);
    assert.equal(key(" ", seek), null, "Space is the control's");
    assert.equal(key("Enter", seek), null, "a focused control never sends");
    assert.equal(key("b", seek), "black", "the screen keys still work");
    assert.equal(key("Escape", seek), "end");
    // A child of the bar (the thumb, a tick) is the bar.
    assert.equal(key("ArrowRight", el("B", [], ["[tabindex]:not([data-live-keys])", "[role='slider']"])), null);
});

test("AltGr (Ctrl+Alt with a character) is typing, not a shortcut", () => {
    assert.equal(key("/", nothing, { ctrlKey: true, altKey: true }), "search", "ABNT2: AltGr+Q gives /");
    assert.equal(key("?", nothing, { ctrlKey: true, altKey: true }), "help");
    assert.equal(key("ArrowRight", nothing, { ctrlKey: true, altKey: true }), null, "Ctrl+Alt+arrow is not AltGr");
});

test("Bible quick jump works from a keyboard-focused control without firing L/C", () => {
    assert.equal(jump("j", nothing), "j");
    assert.equal(jump("1", nothing), "1");
    assert.equal(jump("l", nothing), "l", "L starts Lucas/Levítico here");
    assert.equal(jump("b", nothing), null, "B stays Tela preta");
    assert.equal(jump("j", input), null, "typing in a field");
    assert.equal(jump("j", button), "j", "a Tab-focused button has no letter input");
    assert.equal(jump("l", tab), "l", "L starts Lucas instead of showing the logo");
    assert.equal(jump("c", row), "c", "C starts Colossenses instead of clearing the screens");
    assert.equal(jump("j", nothing, { ctrlKey: true }), null);
    assert.equal(jump("ArrowRight", nothing), null);
    assert.equal(jump("/", nothing), null);
});

test("Esc closes the topmost thing open, one per press; with nothing open it ends", () => {
    assert.equal(escapeTarget({}), "end");
    assert.equal(escapeTarget(), "end");
    assert.equal(escapeTarget({ drawer: true }), "drawer");
    assert.equal(escapeTarget({ window: true, drawer: true }), "window");
    assert.equal(escapeTarget({ popover: "verificar", window: true, drawer: true }), "popover");
    assert.equal(escapeTarget({ menu: true, popover: "outs", window: true }), "menu");
    // The background library opens over a popover or any window page: it goes first.
    assert.equal(escapeTarget({ library: true, popover: "outs", window: true }), "library");
    assert.equal(escapeTarget({ menu: true, library: true }), "menu");
    assert.equal(escapeTarget({ popover: null, window: false, drawer: false }), "end");
    // The Setlist automática's countdown goes before the air (Rodada N2).
    assert.equal(escapeTarget({ countdown: true }), "countdown");
    assert.equal(escapeTarget({ countdown: true, drawer: true, edit: true }), "countdown");
    assert.equal(escapeTarget({ window: true, countdown: true }), "window");
    // Items marked in a console list: cleared before the air ends (M7), after
    // what is over the list (the drawer, the window, a countdown).
    assert.equal(escapeTarget({ selection: true }), "selection");
    assert.equal(escapeTarget({ selection: true, edit: true }), "selection");
    assert.equal(escapeTarget({ drawer: true, selection: true }), "drawer");
    assert.equal(escapeTarget({ window: true, selection: true }), "window");
    assert.equal(escapeTarget({ countdown: true, selection: true }), "countdown");
    // The edit mode: left before the projection ends, after everything over it.
    assert.equal(escapeTarget({ edit: true }), "edit");
    assert.equal(escapeTarget({ drawer: true, edit: true }), "drawer");
    // The order is the visual stacking: a context menu over the background
    // library over a popover over the ONE window (Rodada C: Configurações,
    // the views and the editors are its pages — Esc there pops one level,
    // the first closes) over Camadas over the edit mode.
    assert.deepEqual(ESC_ORDER, ["menu", "confirm", "library", "popover", "dialog", "window", "countdown", "drawer", "selection", "edit"], "one window since Rodada C: the editor, settings and view layers folded into it; the countdown since Rodada N2; a list's selection since 2026-10-21; a panel's own dialog since DEZ-400");
    assert.equal(escapeTarget({ library: true, window: true }), "library", "the library picks over the window");
    assert.equal(escapeTarget({ confirm: true, library: true, window: true }), "confirm", "the Excluir? question first");
    // The console routes "window" to the TOP page's own close request, so
    // an unsaved guard can ask instead of popping.
    assert.equal(escapeTarget({ window: true }), "window");
    assert.equal(escapeTarget({ window: true, drawer: true, edit: true }), "window");
});

// DEZ-399 (a question with a text field), DEZ-400 (Exportar vídeo com a
// letra) and DEZ-018 (Editar este slide…): with any of them open the arrows,
// Enter, C and Espaço reached the screens, and Esc ended the projection.
test("with anything open over the console only Tela preta and Logo reach the screens", () => {
    const live = ["send", "next", "prev", "selUp", "selDown", "clear", "play", "search", "help", "undo", "end"];
    for (const layer of ["menu", "confirm", "library", "popover", "dialog"]) {
        const over = { [layer]: { some: "thing" } };
        assert.equal(overConsole(over), true, layer);
        assert.equal(escapeTarget(over), layer, `Esc closes ${layer}, it never ends the air`);
        for (const a of live) assert.equal(liveKeyPasses(a, over), false, `${a} with ${layer} open`);
        for (const a of ["black", "logo"]) assert.equal(liveKeyPasses(a, over), true, `${a} with ${layer} open`);
    }
    for (const a of [...live, "black", "logo"]) assert.equal(liveKeyPasses(a, {}), true, `${a} with nothing open`);
    // Behind THE window too (the Escola's page is not passed as one).
    assert.equal(liveKeyPasses("send", { window: true }), false);
    assert.equal(liveKeyPasses("black", { window: true }), true);
    // What does not sit over the console takes no key: a drawer, a selection,
    // the Autoplay's count, the edit mode.
    const beside = { drawer: true, selection: true, countdown: true, edit: true };
    assert.equal(overConsole(beside), false);
    assert.equal(liveKeyPasses("next", beside), true);
});

test("the console and a detached window read one list of what is open (DEZ-399)", () => {
    for (const page of ["Console", "Janela"]) {
        const src = readFileSync(new URL(`../../pages/${page}.jsx`, import.meta.url), "utf8");
        const list = src.match(/const over = \{[^}]*\}/g) || [];
        assert.equal(list.length, 1, page);
        for (const held of ["ctxMenu", "confirmReq", "ask", "reporting", "pkg.open", "libReq", "openLayers.any()"]) assert.ok(list[0].includes(held), `${page}: ${held}`);
        assert.ok(src.includes("escapeTarget({ ...over"), `${page}: Esc reads it`);
        assert.ok(/liveKeyPasses\(action, (over|\{ \.\.\.over)/.test(src), `${page}: the live keys read it`);
        assert.ok(!src.includes('["black", "logo"].includes(action)'), `${page}: no second list of what passes`);
        // The version question (a native <dialog>) lets Tela preta and Logo
        // through wherever the focus is, and keeps the rest (DEZ-404).
        assert.ok(!src.includes('closest?.("dialog[open]")'), `${page}: no key is dropped by where the focus is`);
        assert.ok(/asking && !liveKeyPasses\(/.test(src), `${page}: the native question passes the emergency keys`);
        // A click inside Editar este slide… leaves its focus there (DEZ-018).
        assert.ok(/KEEPS_FOCUS = "[^"]*\.sedit/.test(src), `${page}: .sedit`);
    }
});

test("a panel's own dialog closes before the window's page or the air, after what the console asks over it", () => {
    assert.equal(escapeTarget({ dialog: true }), "dialog");
    assert.equal(escapeTarget({ dialog: true, window: true, selection: true, countdown: true }), "dialog");
    for (const k of ["menu", "confirm", "library", "popover"]) assert.equal(escapeTarget({ dialog: true, [k]: true }), k);
});

test("Teclas de uma letra: ligadas (Holyrics), com Shift, desligadas", () => {
    assert.deepEqual(LETTER_KEYS.map(([k]) => k), ["on", "shift", "off"]);
    assert.equal(letterKeys(null), "on", "null = ligadas, the default");
    assert.equal(letterKeys("bogus"), "on");
    // Ligadas: as always, Shift or not, and Caps Lock.
    for (const [k, a] of [["b", "black"], ["B", "black"], ["l", "logo"], ["c", "clear"], ["/", "search"], ["?", "help"]]) {
        assert.equal(key(k, nothing), a, k);
        assert.equal(key(k, nothing, {}, "on"), a, k);
    }
    // Com Shift: only Shift+B/L/C; "?" is Shift+/ already; "/" has no key.
    assert.equal(key("b", nothing, {}, "shift"), null, "a stray b does nothing");
    assert.equal(key("B", nothing, {}, "shift"), null, "Caps Lock is not Shift");
    assert.equal(key("B", nothing, { shiftKey: true }, "shift"), "black");
    assert.equal(key("L", nothing, { shiftKey: true }, "shift"), "logo");
    assert.equal(key("C", button, { shiftKey: true }, "shift"), "clear", "from a focused button too");
    assert.equal(key("C", input, { shiftKey: true }, "shift"), null, "typing a capital C");
    assert.equal(key("?", nothing, { shiftKey: true }, "shift"), "help");
    assert.equal(key("/", nothing, {}, "shift"), null);
    // Desligadas: no letter acts.
    for (const k of ["b", "B", "l", "L", "c", "C", "/", "?"]) {
        assert.equal(key(k, nothing, {}, "off"), null, k);
        assert.equal(key(k, nothing, { shiftKey: true }, "off"), null, `Shift ${k}`);
    }
    // The rest never changes.
    for (const letters of ["on", "shift", "off"]) {
        assert.equal(key("Escape", nothing, {}, letters), "end");
        assert.equal(key("Enter", nothing, {}, letters), "send");
        assert.equal(key("ArrowRight", nothing, {}, letters), "next");
        assert.equal(key(" ", nothing, {}, letters), "play");
        assert.equal(key("f", nothing, { ctrlKey: true }, letters), "search", "Ctrl+F searches in every choice");
        assert.equal(key("f", input, { ctrlKey: true }, letters), null, "not from a text field");
    }
    assert.equal(key("f", nothing), null, "a plain f is nothing");
    assert.equal(key("f", nothing, { ctrlKey: true, shiftKey: true }), null);
});

test("the keys named in menus and tooltips follow the choice", () => {
    assert.equal(keyHint("black"), "B");
    assert.equal(keyHint("logo", "shift"), "Shift+L");
    assert.equal(keyHint("clear", "off"), null);
    assert.equal(keyHint("search"), "/");
    assert.equal(keyHint("search", "shift"), "Ctrl+F");
    assert.equal(keyHint("search", "off"), "Ctrl+F");
    assert.equal(keyHint("help", "shift"), "?");
    assert.equal(keyHint("help", "off"), null);
    assert.equal(keyHint("send"), "Enter");
    assert.equal(keyHint("nada"), null);
    for (const [k] of LETTER_KEYS) assert.ok(LETTER_KEYS_HINT[k], k);
});

test("Bible quick jump: com Shift, Shift+B/L/C are the screen keys", () => {
    assert.equal(jump("L", nothing, { shiftKey: true }), "L", "ligadas: L starts Lucas");
    assert.equal(jump("L", nothing, { shiftKey: true }, "shift"), null);
    assert.equal(jump("C", nothing, { shiftKey: true }, "shift"), null);
    assert.equal(jump("l", nothing, {}, "shift"), "l", "a plain l types");
    assert.equal(jump("J", nothing, { shiftKey: true }, "shift"), "J");
    assert.equal(jump("l", nothing, {}, "off"), "l");
});

// UX-011: in the Bíblia L and C start a reference (Lucas, Colossenses), yet
// its own Limpar button's tooltip said "C" and the list had no exception.
test("a key is named only where it works: in the Bíblia, with the letters on, L and C type a reference", () => {
    const bible = { bible: true };
    for (const [action, k] of [["logo", "l"], ["clear", "c"]]) {
        assert.equal(jump(k, nothing), k, `${k} starts a reference there`);
        assert.equal(keyHint(action, "on", bible), null, action);
        assert.equal(keyHint(action, "on"), k.toUpperCase(), `${action} in the culto`);
        assert.equal(keyHint(action, "shift", bible), `Shift+${k.toUpperCase()}`, "com Shift it works there too");
        assert.equal(keyHint(action, "off", bible), null);
        const row = shortcutsFor("on").find((s) => s.action === action);
        assert.match(row.label, /na Bíblia/, `${action}: the list says it`);
        assert.doesNotMatch(shortcutsFor("shift").find((s) => s.action === action).label, /na Bíblia/);
    }
    assert.equal(keyHint("black", "on", bible), "B", "no book starts with B");
    assert.equal(keyHint("search", "on", bible), "/");
    assert.doesNotMatch(shortcutsFor("on").find((s) => s.action === "black").label, /Bíblia/);
});

test("with something open over the Bíblia a reference's letter does nothing: never the Logo, never the quick jump", () => {
    const on = (key, letters, over) => bibleKey({ key, target: { tagName: "BODY", closest: () => null } }, letters, over);
    assert.deepEqual(on("l", "on", false), { jump: "l" });
    for (const k of ["l", "c", "j", "3"]) assert.deepEqual(on(k, "on", true), { held: true }, k);
    // Tela preta passes over everything, there too; so does what is no letter.
    for (const k of ["b", "Enter", "Escape", "ArrowRight", "/"]) assert.equal(on(k, "on", true), null, k);
    assert.equal(bibleKey({ key: "L", shiftKey: true, target: { tagName: "BODY", closest: () => null } }, "shift", true), null, "com Shift it is the Logo's");
});

// Mark 16 (owner 2026-12-22, UX-018): 1 to 9 and R jump on the song on air,
// under the same choice as B, L and C.
test("1 to 9 and R: ligadas, com Shift, desligadas; never typing, never with Ctrl or Alt", () => {
    const at = (k, target = nothing, mods = {}, letters = "on") => slideKey({ key: k, target, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods }, letters);
    for (let n = 1; n <= 9; n++) assert.equal(at(String(n)), n);
    assert.equal(at("0"), null);
    assert.deepEqual([at("r"), at("R")], ["chorus", "chorus"], "Caps Lock too, as B");
    assert.equal(at("5", button), 5, "from a focused button, as B");
    assert.equal(at("5", tab), 5);
    assert.equal(at("5", input), null, "typing");
    assert.equal(at("r", input), null);
    assert.equal(at("r", el("SELECT", ["select"], ["select"])), null, "a select keeps its type-ahead");
    for (const mod of ["ctrlKey", "altKey", "metaKey"]) { assert.equal(at("1", nothing, { [mod]: true }), null, mod); assert.equal(at("r", nothing, { [mod]: true }), null, mod); }
    // Com Shift: the row's digit is a sign there (Shift+1 = "!"), so the key itself says it.
    assert.equal(at("!", nothing, { shiftKey: true, code: "Digit1" }, "shift"), 1);
    assert.equal(at("(", nothing, { shiftKey: true, code: "Digit9" }, "shift"), 9);
    assert.equal(at(")", nothing, { shiftKey: true, code: "Digit0" }, "shift"), null);
    assert.equal(at("R", nothing, { shiftKey: true, code: "KeyR" }, "shift"), "chorus");
    assert.equal(at("R", nothing, { code: "KeyR" }, "shift"), null, "Caps Lock is not Shift");
    assert.equal(at("3", nothing, { code: "Digit3" }, "shift"), null, "a stray 3 does nothing");
    assert.equal(at("!", nothing, { shiftKey: true, code: "Digit1" }), null, "ligadas: Shift+1 is a sign");
    for (const k of ["1", "r"]) for (const shiftKey of [false, true]) assert.equal(at(k, nothing, { shiftKey, code: k === "1" ? "Digit1" : "KeyR" }, "off"), null);
    // Not the outputs' (screenKeys.js) nor the phone's: the console alone.
    for (const k of ["1", "r"]) assert.equal(key(k, nothing), null);
    assert.equal(liveKeyPasses("slide", { popover: "outs" }), false);
    assert.equal(liveKeyPasses("slide", { window: true }), false);
    // Named where it works, and off with the letters.
    const listed = (letters) => shortcutsFor(letters).filter((s) => s.action === "slide" || s.action === "chorus").map((s) => s.keys);
    assert.deepEqual(listed("on"), ["1 a 9", "R"]);
    assert.deepEqual(listed("shift"), ["Shift+1 a 9", "Shift+R"]);
    assert.deepEqual(listed("off"), []);
    for (const letters of ["on", "shift"]) assert.match(LETTER_KEYS_HINT[letters], /1 a 9/);
});

test("Ctrl+B goes to the Bíblia and back, whatever the letter keys; never from a field nor under something open (UX-013)", () => {
    const at = (k, target = nothing, mods = { ctrlKey: true }) => envKey({ key: k, target, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });
    assert.deepEqual([at("b"), at("B"), at("b", tab), at("b", button), at("b", nothing, { metaKey: true })], [true, true, true, true, true]);
    assert.equal(at("b", input), false, "typing");
    for (const mods of [{}, { shiftKey: true }, { ctrlKey: true, shiftKey: true }, { ctrlKey: true, altKey: true }]) assert.equal(at("b", nothing, mods), false, JSON.stringify(mods));
    assert.equal(at("c"), false);
    // B alone stays Tela preta, and Ctrl+B is never it nor a reference's letter.
    assert.equal(key("b", nothing, { ctrlKey: true }), null);
    assert.equal(jump("b", nothing, { ctrlKey: true }), null);
    for (const over of [{ menu: {} }, { popover: "outs" }, { confirm: {} }, { window: true }]) assert.equal(liveKeyPasses("env", over), false);
    assert.equal(keyHint("env", "off"), "Ctrl+B", "named by the tabs");
    const src = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
    assert.match(src("../../pages/Console.jsx"), /envKey\(e\) && !e\.repeat && liveKeyPasses\("env", \{ \.\.\.over, window: winOpen \}\)/);
    assert.match(src("../../components/console/TopBar.jsx"), /keyHint\("env"\)/);
});

test("the shortcut list and the keys never drift apart, for every choice of the letter keys", () => {
    const body = { tagName: "BODY", closest: () => null };
    for (const [letters] of LETTER_KEYS) {
        const press = (probe) => {
            const e = { target: body, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...probe };
            const jump = slideKey(e, letters);
            return liveAction(e, letters) || (envKey(e) && "env") || (jump && (jump === "chorus" ? "chorus" : "slide"));
        };
        const listed = new Set();
        for (const s of shortcutsFor(letters)) {
            for (const [action, probe] of [[s.action, s.probe], ...(s.also || [])]) {
                if (!probe) continue;
                assert.equal(press(probe), action, `${letters}: ${s.keys}: ${action}`);
                listed.add(action);
            }
        }
        // Every action the console handles is in the list ("blur" is only
        // leaving a text field): sweep the keys.
        const handled = new Set();
        for (const k of ["Enter", "Escape", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "b", "B", "l", "L", "c", "C", "/", "?", "f", "z", "1", "9", "r", "R"]) {
            for (const mods of [{}, { shiftKey: true }, { ctrlKey: true }]) {
                const a = press({ key: k, ...mods });
                if (a) handled.add(a);
            }
        }
        for (const action of handled) assert.ok(listed.has(action), `${letters}: ${action} is not in the shortcut list`);
        if (letters === "on") for (const a of ["send", "next", "prev", "selUp", "selDown", "black", "logo", "clear", "end", "undo", "search", "help", "play", "slide", "chorus", "env"]) assert.ok(handled.has(a), a);
        if (letters === "off") for (const a of ["black", "logo", "clear", "help", "slide", "chorus"]) assert.ok(!listed.has(a), `off: ${a} listed`);
    }
    assert.deepEqual(SHORTCUTS, shortcutsFor("on"));
    assert.ok(shortcutsFor("on").some((s) => s.keys.startsWith("Ctrl+=")), "the console's zoom is listed");
});

test("Esc right after leaving a field never ends the air (audit 2026-11-26, UX-004)", () => {
    assert.equal(escEndsAir(null, 5000), true, "no field left: Esc ends");
    assert.equal(escEndsAir(1000, 1000 + 300), false, "a second Esc 0.3 s after leaving the search: nothing ends");
    assert.equal(escEndsAir(1000, 1000 + ESC_GRACE_MS - 1), false);
    assert.equal(escEndsAir(1000, 1000 + ESC_GRACE_MS), true, "past the grace: Esc ends again");
    assert.equal(escEndsAir(9000, 1000), true, "a clock that went back never holds Esc");
});

test("the shortcut list follows the church's Esc and double click choices", () => {
    const esc = (mode) => shortcutsFor("on", { esc: mode }).find((x) => x.keys === "Esc").label;
    assert.match(esc("end"), /na hora/);
    assert.match(esc("ask"), /perguntar/);
    assert.match(esc("off"), /não encerra/);
    assert.equal(esc("nope"), esc("end"), "an unknown choice is the default");
    assert.ok(shortcutsFor("on").some((x) => x.keys === "Duplo clique"));
    assert.ok(!shortcutsFor("on", { dbl: "prepare" }).some((x) => x.keys === "Duplo clique"), "a double click that only prepares is not a shortcut");
    assert.deepEqual([escKey("ask"), escKey("off"), escKey(""), escKey(null)], ["ask", "off", "end", "end"]);
    assert.deepEqual([doubleClick("prepare"), doubleClick(""), doubleClick("x")], ["prepare", "send", "send"]);
    for (const [k] of ESC_KEYS) assert.ok(ESC_KEYS_HINT[k]);
    for (const [k] of DOUBLE_CLICK) assert.ok(DOUBLE_CLICK_HINT[k]);
});

// The keys of the lists, the pages and the search are not liveAction's, but
// the menus name them: the ? list says them too (UX-108).
test("the list has every key a menu names and the lists' own", () => {
    for (const [letters] of LETTER_KEYS) {
        const rows = shortcutsFor(letters);
        const keys = rows.map((s) => s.keys);
        for (const action of ["send", "end", "undo", "delete", "rename"]) assert.ok(keys.includes(keyHint(action, letters)), `${letters}: ${action}`);
        for (const k of ["Ctrl+S", "Ctrl+A", "Alt+↑  Alt+↓", "Alt+letra", "Shift+Enter"]) assert.ok(keys.includes(k), `${letters}: ${k}`);
        assert.equal(new Set(keys).size, keys.length, "one row per key (React's key)");
    }
});
