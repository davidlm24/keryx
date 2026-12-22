import test from "node:test";
import assert from "node:assert/strict";
import { onAir, hasUpdate, shouldOpenOnLaunch, launchMemory, canInstallNow, screensUsed, nextCount, COUNT_FROM, airForRestart, askInstall, progressText, phaseOf, LAUNCH_WINDOW_MS } from "./updates.js";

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

const NOW = 1_800_000_000_000;
const launched = (ms) => NOW - ms;

test("the popup opens by itself only with auto on, right after launch, once a version", () => {
    const update = { auto: true, status: "downloading", version: "0.2.7", launchedAt: launched(5000) };
    const opens = (more = {}, patch = {}) => shouldOpenOnLaunch({ update: { ...update, ...patch }, now: NOW, ...more });
    assert.equal(opens(), true);
    assert.equal(opens({}, { auto: false }), false);
    assert.equal(opens({}, { launchedAt: launched(LAUNCH_WINDOW_MS + 1) }), false, "later: only the bell");
    assert.equal(opens({}, { launchedAt: undefined }), false, "no launch known");
    assert.equal(opens({}, { launchedAt: launched(-60000) }), false, "the PC's clock went back");
    assert.equal(opens({ dismissed: "0.2.7" }), false, "Agora não holds for the launch");
    assert.equal(opens({ dismissed: "0.2.6" }), true, "a newer version was not answered yet");
    assert.equal(opens({}, { status: "none" }), false);
});

// DEZ-355: measured from the page, a console that came back from a crash was
// "right after opening" again, and counted down in the middle of the culto.
test("a console that comes back from a crash is not a launch, nor is a KERYX that opened again after one", () => {
    const update = { auto: true, status: "downloaded", version: "0.2.7", launchedAt: launched(40 * 60 * 1000) };
    assert.equal(shouldOpenOnLaunch({ update, now: NOW }), false, "the page is 1 s old, KERYX 40 min");
    assert.equal(shouldOpenOnLaunch({ update: { ...update, launchedAt: launched(5000), afterCrash: true }, now: NOW }), false);
});

test("the version answered and the screens used are kept through a reload of the page, never into a new launch", () => {
    const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
    const session = store();
    const first = launchMemory(session);
    assert.equal(first.dismissed(), null);
    assert.equal(first.used(), false);
    first.dismiss("0.2.7");
    first.use();
    const again = launchMemory(session);
    assert.equal(again.dismissed(), "0.2.7");
    assert.equal(again.used(), true);
    assert.equal(launchMemory(store()).dismissed(), null, "a new KERYX");
    // No sessionStorage: the page remembers by itself.
    const none = launchMemory(null);
    none.dismiss("0.2.7");
    assert.equal(none.dismissed(), "0.2.7");
});

// DEZ-323, DEZ-403.
test("the popup never opens by itself once the screens were used, nor over what the operator is doing", () => {
    const update = { auto: true, status: "downloaded", version: "0.2.7", launchedAt: launched(155000) };
    assert.equal(shouldOpenOnLaunch({ update, now: NOW }), true);
    assert.equal(shouldOpenOnLaunch({ update, now: NOW, used: true }), false, "a countdown video is on, or was");
    assert.equal(shouldOpenOnLaunch({ update, now: NOW, busy: true }), false, "a package coming in");
    assert.equal(screensUsed({ screen: "show", media: { url: "contagem.mp4" } }), true);
    assert.equal(screensUsed({ screen: "show", background: { kind: "image", value: "a.jpg" } }, true), true, "Tela preta taken off");
    assert.equal(screensUsed({ screen: "show" }, false), false, "no screen open");
    assert.equal(screensUsed({ screen: "black", audio: { playback: { paused: false } } }), true, "music before the culto");
    assert.equal(screensUsed({ screen: "black", content: { title: "de sábado" } }), false, "left on air when KERYX closed");
    assert.equal(screensUsed(null), false);
});

const update = { status: "downloaded", version: "0.2.7" };
const black = { screen: "black" };

test("install at once only when downloaded and nothing is on air", () => {
    assert.equal(canInstallNow({ update, live: black }), true, "how every normal start opens");
    assert.equal(canInstallNow({ update, live: { ...black, content: { title: "Canto" } } }), false);
    assert.equal(canInstallNow({ update: { ...update, status: "downloading" }, live: black }), false);
    assert.equal(canInstallNow({ update, live: null }), false, "the screens were not read yet");
    // DEZ-024: the 5 s countdown restarted KERYX over an open editor.
    assert.equal(canInstallNow({ update, live: black, unsaved: true }), false, "a page with unsaved changes");
});

// UX-016: isOnAir counts neither the Logo, nor an Aviso rápido, an overlay or
// the papel de parede: the countdown darkened the screens under all of them.
test("with a screen open, the countdown runs only under Tela preta", () => {
    for (const live of [
        { screen: "logo" },
        { screen: "show", background: { kind: "image", value: "a.jpg" } },
        { screen: "show", alert: { message: "Carro ABC-1234" } },
        { screen: "show", overlays: [{ enabled: true, content: "Bem-vindos" }] },
        { screen: "black", stage: { text: "Mais uma vez o refrão" } },
    ]) {
        assert.equal(canInstallNow({ update, live, open: true }), false, JSON.stringify(live));
        assert.equal(canInstallNow({ update, live, open: false }), true, "no screen to see it");
    }
    assert.equal(canInstallNow({ update, live: { screen: "black", alert: { message: "de sábado" } }, open: true }), true, "nobody sees it, and it is kept");
});

// DEZ-323: on air, then over: the gap was the first five seconds of the culto.
test("what was on the screens since the popup opened leaves only the button", () => {
    assert.equal(canInstallNow({ update, live: { ...black, media: { url: "contagem.mp4" } } }), false);
    assert.equal(canInstallNow({ update, live: black, saw: true }), false, "the video ended by itself");
});

test("the countdown is ten whole seconds, and waits while the operator is busy", () => {
    assert.equal(COUNT_FROM, 10);
    assert.equal(nextCount(null), 10);
    assert.equal(nextCount(10), 9);
    assert.equal(nextCount(1), 0);
    assert.equal(nextCount(0), 0);
    assert.equal(nextCount(3, true), null, "typing, a question or an import: it stops");
    assert.equal(nextCount(null, true), null);
    assert.equal(nextCount(null, false), 10, "and starts whole");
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
    assert.equal(canInstallNow({ update, live: black, training: true }), false);
    assert.equal(canInstallNow({ update, live: black, training: false }), true);
});
