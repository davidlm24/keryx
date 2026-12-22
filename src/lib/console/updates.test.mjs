import test from "node:test";
import assert from "node:assert/strict";
import { onAir, hasUpdate, shouldOpenOnLaunch, canInstallNow, airForRestart, askInstall, progressText, phaseOf, LAUNCH_WINDOW_MS } from "./updates.js";

test("on air: anything seen or heard; a paused song or an empty screen is not", () => {
    assert.equal(onAir(null), false);
    assert.equal(onAir({ screen: "logo", content: null, media: null }), false);
    assert.equal(onAir({ content: { title: "Canto" } }), true);
    assert.equal(onAir({ communication: { id: "a" } }), true);
    assert.equal(onAir({ audio: { playback: { paused: false } } }), true);
    assert.equal(onAir({ audio: { playback: { paused: true } } }), false);
    // Music that played out stays on its channel and nobody hears it (DEZ-391).
    const audio = { url: "a.mp3", playback: { paused: false, at: 10 } };
    assert.equal(onAir({ audio, ended: { layer: "audio", url: "a.mp3", at: 90 } }), false);
    assert.equal(onAir({ audio, ended: { layer: "audio", url: "a.mp3", at: 9 } }), true, "played again since");
    assert.equal(onAir({ audio, ended: { layer: "media", url: "a.mp3", at: 90 } }), true);
});

test("the popup opens by itself only with auto on, right after launch, once", () => {
    const update = { auto: true, status: "downloading", version: "0.2.7" };
    assert.equal(shouldOpenOnLaunch({ update, sinceMountMs: 5000, dismissed: false }), true);
    assert.equal(shouldOpenOnLaunch({ update: { ...update, auto: false }, sinceMountMs: 5000, dismissed: false }), false);
    assert.equal(shouldOpenOnLaunch({ update, sinceMountMs: LAUNCH_WINDOW_MS + 1, dismissed: false }), false, "later: only the bell");
    assert.equal(shouldOpenOnLaunch({ update, sinceMountMs: 5000, dismissed: true }), false, "Agora não holds for the session");
    assert.equal(shouldOpenOnLaunch({ update: { ...update, status: "none" }, sinceMountMs: 5000, dismissed: false }), false);
});

test("install at once only when downloaded and nothing is on air", () => {
    const update = { status: "downloaded", version: "0.2.7" };
    assert.equal(canInstallNow({ update, live: { screen: "logo" } }), true);
    assert.equal(canInstallNow({ update, live: { content: { title: "Canto" } } }), false);
    assert.equal(canInstallNow({ update: { ...update, status: "downloading" }, live: null }), false);
    // DEZ-024: the 5 s countdown restarted KERYX over an open editor.
    assert.equal(canInstallNow({ update, live: { screen: "logo" }, unsaved: true }), false, "a page with unsaved changes");
});

test("the popup waits for the answer, however long the question stays up, and only then counts the 20 s of a restart that did not happen", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const asked = [];
    let answer;
    const call = (op, args) => { asked.push([op, args]); return new Promise((resolve) => { answer = resolve; }); };
    let end = null;
    const flow = askInstall(call, { auto: true }).then((e) => { end = e; });
    const settle = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };
    assert.deepEqual(asked, [["updateInstall", { auto: true }]]);
    t.mock.timers.tick(60_000);
    await settle();
    assert.equal(end, null, "the question is still on screen: no second one behind it");
    answer({ status: "downloaded" });
    await settle();
    t.mock.timers.tick(19_999);
    await settle();
    assert.equal(end, null);
    t.mock.timers.tick(1);
    await flow;
    assert.equal(end, "here");
    assert.equal(await askInstall(async () => ({ kept: true })), "kept", "at once, with no wait");
    await assert.rejects(askInstall(async () => { throw new Error("x"); }));
});

test("an update to act on, and what the popup says", () => {
    assert.equal(hasUpdate({ status: "available", version: "0.2.7" }), true);
    assert.equal(hasUpdate({ status: "none", version: null }), false);
    assert.equal(hasUpdate({ status: "error", version: null }), false, "a failed check is not an update");
    assert.equal(progressText({ status: "downloading", total: 0 }), "Baixando…");
    assert.equal(progressText({ status: "downloading", transferred: 9e6, total: 140e6, bytesPerSecond: 2e6 }), "9 de 140 MB · 2 MB/s · falta 1 min");
    assert.equal(progressText({ status: "downloading", transferred: 130e6, total: 140e6, bytesPerSecond: 2e6 }), "130 de 140 MB · 2 MB/s · faltam 5 s");
    assert.equal(phaseOf({ status: "downloaded", version: "0.2.7" }).title, "Versão 0.2.7 pronta");
});

test("a restart is judged by the church's screens, never by the practice of the modo treino (DEZ-179)", () => {
    const real = { content: { title: "Contagem" } };
    const practice = { screen: "show", content: null };
    const client = { real: () => real, current: () => practice };
    assert.equal(airForRestart(client, practice), real);
    assert.equal(onAir(airForRestart(client, practice)), true, "Restaurar asks first");
    assert.equal(airForRestart({ real: () => null }, practice), practice, "nothing read yet: what the page shows");
    assert.equal(airForRestart(null, null), null);
});

test("in the modo treino the update never installs by itself: the button only", () => {
    const update = { status: "downloaded", version: "0.2.7" };
    assert.equal(canInstallNow({ update, live: { screen: "logo" }, training: true }), false);
    assert.equal(canInstallNow({ update, live: { screen: "logo" }, training: false }), true);
});
