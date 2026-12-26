import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { pushToast, nextToast, dropToast, dropAirUndo, toastMs, emptyToasts, TOAST_QUEUE, waitsToBeSeen, replaysWave, WAVE_MS, createAirUndo, createToastClock, toastPlace, noticeParts, countOf } from "./toastQueue.js";

const undo = { label: "Desfazer", run: () => {} };

test("toasts last 3 s, 6 s when long, 8 s with an action", () => {
    assert.equal(toastMs("Tema em uso."), 3000);
    assert.equal(toastMs("x".repeat(81)), 6000);
    assert.equal(toastMs("Projeção encerrada.", undo), 8000);
    assert.equal(pushToast(emptyToasts, { id: 1, text: "Oi" }).cur.ms, 3000);
});

test("a plain toast replaces a plain one, as before", () => {
    let s = pushToast(emptyToasts, { id: 1, text: "Um" });
    s = pushToast(s, { id: 2, text: "Dois" });
    assert.equal(s.cur.text, "Dois");
    assert.deepEqual(s.queue, []);
});

test("a plain toast never replaces Desfazer: it waits behind it", () => {
    let s = pushToast(emptyToasts, { id: 1, text: "Projeção encerrada.", action: undo });
    s = pushToast(s, { id: 2, text: "Tema em uso." });
    assert.equal(s.cur.id, 1, "Desfazer stays");
    assert.deepEqual(s.queue.map((t) => t.text), ["Tema em uso."]);
    s = nextToast(s);
    assert.equal(s.cur.text, "Tema em uso.", "it shows when Desfazer is done");
    assert.deepEqual(nextToast(s), emptyToasts);
});

test("the newest action takes the place; the queue keeps its last few", () => {
    let s = pushToast(emptyToasts, { id: 1, text: "Projeção encerrada.", action: undo });
    for (let i = 0; i < TOAST_QUEUE + 2; i++) s = pushToast(s, { id: 10 + i, text: `t${i}` });
    assert.equal(s.queue.length, TOAST_QUEUE);
    assert.equal(s.queue[0].text, "t2", "the oldest waiting ones drop");
    s = pushToast(s, { id: 2, text: "Celular: projeção encerrada.", action: undo });
    assert.equal(s.cur.id, 2);
    assert.equal(s.queue.length, TOAST_QUEUE);
});

test("replace and dropToast: the Setlist automática's countdown answered another way (Rodada N2)", () => {
    const count = pushToast(emptyToasts, { id: 1, text: "Próximo em 5 s: Abertura", action: { label: "Cancelar" }, ms: 5000 });
    assert.equal(count.cur.ms, 5000, "it lasts its pause");
    assert.equal(pushToast(count, { id: 2, text: "Cancelado" }).cur.id, 1, "a plain toast waits behind it");
    assert.equal(pushToast(count, { id: 2, text: "Cancelado", replace: true }).cur.id, 2, "unless it answers it");
    assert.equal(dropToast(count, "Próximo em 5 s: Abertura").cur, null);
    assert.equal(dropToast(count, "outro"), count);
    assert.equal(dropToast(emptyToasts, "x"), emptyToasts);
    // "Buscando João 3:16…" still waiting behind Esc's Desfazer when it arrived.
    const waiting = pushToast(pushToast(emptyToasts, { id: 1, text: "Projeção encerrada.", action: undo }), { id: 2, text: "Buscando João 3:16…" });
    assert.deepEqual([dropToast(waiting, "Buscando João 3:16…").cur.id, dropToast(waiting, "Buscando João 3:16…").queue], [1, []]);
});

test("an important toast shows 6 s at least and is never swallowed by a plain one", () => {
    assert.equal(toastMs("Pedido de Ana", null, true), 6000);
    assert.equal(toastMs("x".repeat(81), null, true), 6000);
    assert.equal(toastMs("Pedido", undo, true), 8000, "an action keeps its longer time");
    const imp = pushToast(emptyToasts, { id: 1, text: "Pedido de Ana: Grande é o Senhor", important: true });
    assert.equal(imp.cur.ms, 6000);
    const after = pushToast(imp, { id: 2, text: "Tema em uso." });
    assert.equal(after.cur.id, 1, "the plain one waits");
    assert.equal(after.queue.length, 1);
    assert.equal(nextToast(after).cur.id, 2, "and shows after it");
    assert.equal(pushToast(imp, { id: 3, text: "Mensagem de Rui", important: true }).cur.id, 3, "a newer important one takes the place");
    assert.equal(pushToast(imp, { id: 4, text: "Cancelado", replace: true }).cur.id, 4);
});

test("an important toast waits to be seen, and its wave plays again if it ran out unseen", () => {
    assert.equal(waitsToBeSeen({ text: "Pedido de Ana", important: true }), true);
    assert.equal(waitsToBeSeen({ text: "Tema em uso." }), false, "a plain toast counts from the start");
    assert.equal(waitsToBeSeen(null), false);
    assert.equal(replaysWave(0, 1000), true, "it never played (the console was hidden): it plays when seen");
    assert.equal(replaysWave(1000, 1000 + 200), false, "the operator is right there: no second wave");
    assert.equal(replaysWave(1000, 1000 + WAVE_MS), true, "it played out unseen: once more");
    assert.ok(WAVE_MS > 4000 && WAVE_MS < 6000, "about five seconds, three rings");
});

test("a Desfazer is taken only by another Desfazer; a pedido waits first in line (audit 2026-11-26, UX-005)", async () => {
    const { pushToast, nextToast, emptyToasts } = await import("./toastQueue.js");
    const undo = { id: 1, text: "Projeção encerrada.", action: { label: "Desfazer", undo: true, air: true } };
    let s = pushToast(emptyToasts, undo);
    s = pushToast(s, { id: 2, text: "Salvo." });
    s = pushToast(s, { id: 3, text: "Pedido de Ana: Romper", action: { label: "Ver" }, important: true });
    assert.equal(s.cur.id, 1, "the Desfazer stays on screen");
    assert.deepEqual(s.queue.map((t) => t.id), [3, 2], "the pedido first, the plain one behind");
    assert.equal(nextToast(s).cur.id, 3);
    // Esc twice: the newest Desfazer still wins.
    const again = pushToast(s, { id: 4, text: "Projeção encerrada.", action: { label: "Desfazer", undo: true, air: true } });
    assert.equal(again.cur.id, 4);
});

test("something new on air ends Esc's Desfazer, never another one (FUNC-010)", async () => {
    const { pushToast, dropAirUndo, emptyToasts } = await import("./toastQueue.js");
    const air = { id: 1, text: "Projeção encerrada.", action: { label: "Desfazer", undo: true, air: true } };
    let s = pushToast(pushToast(emptyToasts, air), { id: 2, text: "Pedido", important: true });
    s = dropAirUndo(s);
    assert.equal(s.cur.id, 2, "the pedido waiting shows");
    assert.deepEqual(s.queue, []);
    const rule = { id: 5, text: "Letras não mostra mais Bíblia.", action: { label: "Desfazer", undo: true } };
    const r = pushToast(emptyToasts, rule);
    assert.equal(dropAirUndo(r), r, "a rule's Desfazer is not about the air: it stays");
    assert.equal(dropAirUndo(emptyToasts), emptyToasts);
});

test("the modo treino beginning or ending also drops the Desfazer of a send that took a video off the screens", () => {
    // Its picture would come back on the church's screens after Sair do treino.
    const video = { id: 1, text: "O vídeo do YouTube parou: ele não toca escondido.", action: { label: "Desfazer", undo: true, sent: true } };
    const s = pushToast(pushToast(emptyToasts, video), { id: 2, text: "Salvo." });
    assert.equal(dropAirUndo(s), s, "another send leaves it: the picture comes back over what is on air since");
    const out = dropAirUndo(s, { training: true });
    assert.equal(out.cur.id, 2, "what waited behind it shows");
    assert.deepEqual(out.queue, []);
    const rule = pushToast(emptyToasts, { id: 3, text: "Letras recebe só avisos.", action: { label: "Desfazer", undo: true } });
    assert.equal(dropAirUndo(rule, { training: true }), rule, "an output's rule is not of one air");
    // The console says which it is: the send's Desfazer, and both ends of the training.
    const src = readFileSync(new URL("../../components/console/useConsole.js", import.meta.url), "utf8");
    assert.match(src, /undo: true, sent: true, run: \(\) => undoVideo\(/);
    assert.equal(src.split("forgetAirUndo({ training: true })").length - 1, 2);
});

test("the way back of Encerrar is kept apart from the toast: the phone's Desfazer never runs another one (DEZ-068)", () => {
    let now = 0;
    const ran = [];
    const back = createAirUndo(() => now);
    assert.equal(back.run(), false, "nothing was ended");
    // The phone ends the projection; its toast has Desfazer.
    const end = () => ran.push("air");
    back.keep(end);
    let s = pushToast(emptyToasts, { id: 1, text: "Celular: projeção encerrada.", action: { label: "Desfazer", undo: true, air: true, run: end } });
    // The operator changes what an output receives: that Desfazer takes the toast.
    s = pushToast(s, { id: 2, text: "Letras recebe só avisos.", action: { label: "Desfazer", undo: true, run: () => ran.push("rule") } });
    assert.equal(s.cur.action.air, undefined);
    now = 7900;
    assert.equal(back.run(), true);
    assert.deepEqual(ran, ["air"], "the projection comes back, the output's rule stays");
    assert.equal(back.run(), false, "once");
    // Something new went on air, or its time is over (and the Wi-Fi's).
    back.keep(end);
    back.forget();
    assert.equal(back.run(), false);
    back.keep(end);
    now += 8000 + 2001;
    assert.equal(back.run(), false);
    assert.deepEqual(ran, ["air"]);
});

// The clock on a time of the test's own: `pass(ms)` runs what is due.
function clockRig() {
    let t = 0;
    let due = null;
    let gone = 0;
    const clock = createToastClock(() => { gone += 1; }, { now: () => t, later: (fn, ms) => (due = { fn, at: t + ms }), drop: (d) => { if (d && d === due) due = null; } });
    return {
        clock,
        gone: () => gone,
        pass(ms) { const end = t + ms; while (due && due.at <= end) { const d = due; due = null; t = d.at; d.fn(); } t = end; },
    };
}

test("a toast's time stands still while the pointer or the focus is on it", () => {
    const r = clockRig();
    r.clock.show({ ms: 8000 });
    r.pass(3000);
    r.clock.hold(true);
    r.pass(60_000);
    assert.equal(r.gone(), 0);
    r.clock.hold(false);
    r.pass(4999);
    assert.equal(r.gone(), 0);
    r.pass(1);
    assert.equal(r.gone(), 1);
    // Let go at its last moment: long enough to read it again.
    r.clock.show({ ms: 3000 });
    r.pass(2900);
    r.clock.hold(true);
    r.clock.hold(false);
    r.pass(1499);
    assert.equal(r.gone(), 1);
    r.pass(1);
    assert.equal(r.gone(), 2);
});

// DEZ-022: Tab to Desfazer and Enter. Its element goes with no blur and no
// mouse leaving, and the one waiting behind it never left the screen.
test("a toast that takes the place of one being held leaves in its own time", () => {
    const r = clockRig();
    r.clock.show({ ms: 8000 });
    r.clock.hold(true);
    r.clock.show({ ms: 3000 });
    r.pass(3000);
    assert.equal(r.gone(), 1);
    // The pointer is on the new one: its own element says so.
    r.clock.show({ ms: 3000 });
    r.clock.hold(true);
    r.pass(10_000);
    assert.equal(r.gone(), 1);
});

test("a hold on the element of a toast that is over never holds the next one", () => {
    const r = clockRig();
    r.clock.show({ ms: 3000 });
    r.pass(3000);
    r.clock.show(null);
    r.clock.hold(true); // it is still fading out under the pointer
    r.clock.show({ ms: 3000 });
    r.pass(3000);
    assert.equal(r.gone(), 2);
    r.clock.show(null);
    r.clock.hold(true);
    r.clock.hold(false);
    r.pass(10_000);
    assert.equal(r.gone(), 2, "nothing shows, nothing to end");
});

test("an important toast counts from the first sign of someone at the console", () => {
    const r = clockRig();
    r.clock.show({ ms: 6000, waits: true });
    r.pass(60_000);
    r.clock.hold(true);
    r.clock.seen();
    r.pass(60_000);
    assert.equal(r.gone(), 0, "seen by the pointer that is on it");
    r.clock.hold(false);
    r.pass(6000);
    assert.equal(r.gone(), 1);
    r.clock.show({ ms: 6000, waits: true });
    r.clock.seen();
    r.clock.seen();
    r.pass(6000);
    assert.equal(r.gone(), 2);
});

// The place (owner 2026-12-22, mark 37 = A): a pedido or a chat message goes in
// the top bar, where the search is, so it covers nothing of the culto.
test("a pedido or a chat message shows in the bar; every other toast, and any while something covers the bar, floats", () => {
    const pedido = { text: "Pedido de Ana: Romper", important: true };
    assert.equal(toastPlace(pedido, true), "bar");
    assert.equal(toastPlace(pedido, false), "float", "under THE window or a question the bar is out of reach: its Ver has to work");
    assert.equal(toastPlace({ text: "Projeção encerrada.", action: undo }, true), "float");
    assert.equal(toastPlace(null, true), "float");
});

test("in the bar the message gives way before its end (the culto, how many more)", () => {
    assert.deepEqual(noticeParts("Pedido de Ana: Romper"), ["Pedido de Ana: Romper", ""]);
    assert.deepEqual(noticeParts("Ana: 1 · 2 · 3 · Culto de Celebração · e mais 2", " · Culto de Celebração · e mais 2"), ["Ana: 1 · 2 · 3", " · Culto de Celebração · e mais 2"]);
    // A message with the same signs in it is all message.
    assert.deepEqual(noticeParts("Ana: Canção · e mais 2"), ["Ana: Canção · e mais 2", ""]);
    assert.deepEqual(noticeParts("Ana: oi", " · e mais 1"), ["Ana: oi", ""], "a tail that is not there");
    // A name with a line break or a run of spaces in it is still one line.
    assert.deepEqual(noticeParts("Pedido de Ana: Romper\n\n  de novo · Culto  da noite", " · Culto  da noite"), ["Pedido de Ana: Romper de novo", " · Culto da noite"]);
});

test("the notice's ending that is only the count says how many", () => {
    assert.equal(countOf(" · e mais 1"), 1);
    assert.equal(countOf(" · e mais 12"), 12);
    for (const t of ["", undefined, " · Culto da noite · e mais 2", " · Culto da noite"]) assert.equal(countOf(t), 0, String(t));
});

// `undo` is Ctrl+Z's, and it takes the place of Esc's way back: the culto's and
// the theme's Desfazer once carried it, and the item Esc took off was lost.
test("only what takes something off the air carries Ctrl+Z's `undo`", () => {
    const root = new URL("../../", import.meta.url);
    const files = readdirSync(root, { recursive: true }).map((f) => String(f).replaceAll("\\", "/"))
        .filter((f) => /\.(js|jsx)$/.test(f) && /label: "Desfazer", undo: true/.test(readFileSync(new URL(f, root), "utf8")));
    assert.deepEqual(files.sort(), [
        "components/console/PanelPage.jsx", // Esc's, in a panel's own window
        "components/console/useConsole.js", // Esc's, and the video turned into sound
        "components/console/useOutputRules.js", // Recebe: the owner's choice (S3 = A)
    ]);
});
