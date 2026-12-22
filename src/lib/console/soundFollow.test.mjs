import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSinkFollow } from "./soundFollow.js";
import { WAKE_GAP_MS } from "./meterRetry.js";

// The computer's outputs, and an element as Chromium has it: a device that
// is not there refuses it and it stays where it was; asked for the one it
// says it is on already, nothing happens.
function room(...here) {
    const devices = new Set(here);
    const element = (sinkId = "") => ({
        sinkId,
        asked: [],
        setSinkId(id) {
            this.asked.push(id);
            if (id && !devices.has(id)) return Promise.reject(Object.assign(new Error("not found"), { name: "NotFoundError" }));
            this.sinkId = id;
            return Promise.resolve();
        },
    });
    const list = async () => [...devices].map((deviceId) => ({ kind: "audiooutput", deviceId }));
    return { devices, element, list };
}
const MIXER = "mesa-usb";

test("a sound that started before the mixer was on goes to it when it comes on (DEZ-325)", async () => {
    const { devices, element, list } = room();
    const music = element();
    const follow = createSinkFollow({ sink: () => MIXER, elements: () => [music], devices: list });
    await follow.look();
    assert.equal(music.sinkId, "", "refused: it plays on, on Windows' default");
    devices.add(MIXER);
    await follow.look();
    assert.equal(music.sinkId, MIXER);
    const asked = music.asked.length;
    devices.add("tv-hdmi");
    await follow.look();
    await follow.tick();
    assert.equal(music.asked.length, asked, "another device coming on never touches a sound that is right");
});

test("with no event at all, the next look finds it (the hidden window missed it)", async () => {
    const { devices, element, list } = room();
    const music = element();
    const follow = createSinkFollow({ sink: () => MIXER, elements: () => [music, { }], devices: list });
    await follow.tick();
    devices.add(MIXER);
    await follow.tick();
    assert.equal(music.sinkId, MIXER);
});

test("unplugged and back: the element that still says it is there is sent there again", async () => {
    const { devices, element, list } = room(MIXER);
    const music = element(MIXER);
    const follow = createSinkFollow({ sink: () => MIXER, elements: () => [music], devices: list });
    await follow.look();
    assert.deepEqual(music.asked, []);
    devices.delete(MIXER);
    await follow.gone();
    devices.add(MIXER);
    await follow.look();
    assert.deepEqual([music.asked, music.sinkId], [["", MIXER], MIXER], "asked for the same id, Chromium would do nothing");
    await follow.look();
    assert.equal(music.asked.length, 2, "once");
});

test("the PC woke: the USB may be another connection now, so every element is sent again", async () => {
    const { element, list } = room(MIXER);
    const music = element(MIXER);
    let now = 0;
    const follow = createSinkFollow({ sink: () => MIXER, elements: () => [music], devices: list, now: () => now });
    now = 5000;
    await follow.tick();
    assert.deepEqual(music.asked, []);
    now += WAKE_GAP_MS + 1;
    await follow.tick();
    assert.deepEqual(music.asked, ["", MIXER]);
});

test("the computer's clock put right is no sleep: the music never passes by Windows' default for it", async (t) => {
    const { element, list } = room(MIXER);
    const music = element(MIXER);
    let wall = 1_000_000;
    t.mock.method(Date, "now", () => wall);
    const follow = createSinkFollow({ sink: () => MIXER, elements: () => [music], devices: list });
    wall += 10 * 60_000;
    await follow.tick();
    assert.deepEqual(music.asked, []);
});

test("Windows' default is Windows' business; another choice starts over; a list that cannot be read changes nothing", async () => {
    const { devices, element, list } = room();
    let sink = "";
    const music = element();
    const follow = createSinkFollow({ sink: () => sink, elements: () => [music], devices: list });
    await follow.look();
    await follow.tick();
    assert.deepEqual(music.asked, []);
    sink = MIXER;
    await follow.look();
    sink = "tv-hdmi";
    devices.add("tv-hdmi");
    await music.setSinkId(sink);
    music.asked.length = 0;
    await follow.look();
    assert.deepEqual(music.asked, [], "the TV was never away");
    const blind = createSinkFollow({ sink: () => sink, elements: () => [music], devices: async () => { throw new Error("no"); } });
    await blind.look();
    assert.deepEqual(music.asked, []);
});

test("the sound engine follows the devices", () => {
    const src = readFileSync(new URL("../../pages/SoundEngine.jsx", import.meta.url), "utf8");
    assert.match(src, /createSinkFollow\(/);
    assert.match(src, /"devicechange"/);
});
