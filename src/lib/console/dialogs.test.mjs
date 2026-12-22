import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// Every dialog over the console keeps the keyboard inside it and says so to
// a screen reader (DEZ-215: the background library, Atalhos, Novidades, the
// update's question, Procurar letra and Verificar had neither). What is not
// a dialog of its own — a popover that hangs from a button and lets Tab go
// on — is listed here by its name, so a new one is a choice, not a slip.
const POPOVERS = [
    "BibleQuickJump.jsx: Ir para referência", "ColorPop.jsx: {label}", "TextBar.jsx: {label}", "PlaybackPicker.jsx: Vídeo ou playback da Mídia",
    "Popovers.jsx: Saídas", "Popovers.jsx: Notificações", "ReadyPop.jsx: Pronto para o culto", "SyncPop.jsx: Sincronização",
    "Console.jsx: Aviso rápido", "Console.jsx: Mensagem ao palco",
    // Beside its slide, no scrim: it traps the focus all the same (DEZ-018).
    "SlideEditPop.jsx: {`Editar ${heading}`}",
];
const root = new URL("../../", import.meta.url);
const files = ["components/console/", "components/console/settings/", "components/console/library/", "components/editor/", "pages/"]
    .flatMap((dir) => readdirSync(new URL(dir, root)).filter((f) => f.endsWith(".jsx")).map((f) => ({ name: f, src: readFileSync(new URL(dir + f, root), "utf8") })))
    .filter((f) => f.name !== "RemoteView.jsx"); // the phone's own page

test("a dialog is modal and traps the focus, or is a popover by name", () => {
    const loose = [];
    for (const { name, src } of files) {
        const tags = src.match(/role="(?:alert)?dialog"[^\n]*/g) || [];
        const modal = tags.filter((t) => t.includes('aria-modal="true"'));
        for (const t of tags) {
            if (modal.includes(t)) continue;
            const label = /aria-label=(?:"([^"]*)"|(\{(?:[^{}`]|`[^`]*`)*\}))/.exec(t);
            const id = `${name}: ${label ? label[1] || label[2] : "?"}`;
            if (!POPOVERS.includes(id)) loose.push(id);
        }
        const traps = (src.match(/useDialogFocus\(/g) || []).length;
        assert.ok(traps >= modal.length, `${name}: ${modal.length} modal dialogs, ${traps} useDialogFocus`);
    }
    assert.deepEqual(loose, []);
});

// What holds its own open state and is not a dialog is a layer all the same:
// the console cannot see it otherwise, and C, a reference's letter, Enter or
// Esc after a click on its text acted on what is under it (DEZ-399).
test("the small menus and the quick jump are layers over the console", () => {
    const src = (name) => files.find((f) => f.name === name).src;
    assert.ok(src("Menu.jsx").includes("useOpenLayer(pop, open, () => setOpen(false))"));
    assert.ok(src("BibleQuickJump.jsx").includes("useOpenLayer(input, true, onCancel)"));
});

test("a .dialog box says it is one", () => {
    for (const { name, src } of files) {
        for (const line of src.split("\n")) if (/className="dialog[ "]/.test(line)) assert.match(line, /role="(alert)?dialog"/, `${name}: ${line.trim().slice(0, 80)}`);
    }
});
