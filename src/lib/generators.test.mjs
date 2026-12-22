import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GENERATORS, GENERATOR_IDS, PARAM_IDS, PARAM_LABELS, PRESETS, presetsOf, startArgs, matchingPreset, cssFallback, generatorOf, generatorCatalog, presetSwatch } from "./generators.js";
import { BODIES, HELPERS, fragmentSource } from "./generatorShaders.js";
import { canvasSize, tooSlow, PACE_SAMPLE, movingSize, stillSize, pacer } from "./generatorCanvas.js";

const here = path.dirname(fileURLToPath(import.meta.url));

test("every generator has a shader body, params the live state knows, and a preset", () => {
    assert.deepEqual(GENERATORS.map((g) => g.id), GENERATOR_IDS);
    assert.deepEqual(Object.keys(BODIES).sort(), GENERATOR_IDS.slice().sort());
    for (const g of GENERATORS) {
        assert.ok(g.name && g.hint, g.id);
        for (const p of g.params) assert.ok(PARAM_IDS.includes(p), `${g.id} uses ${p}`);
        assert.match(BODIES[g.id], /float v\b/, `${g.id} leaves v`);
        assert.doesNotMatch(BODIES[g.id], /\bkx(Col|G)\b|\bfloat (s|vignetteEdge)\b/, `${g.id} uses a name the coda declares`);
        const src = fragmentSource(g.id);
        assert.match(src, /void main\(\)/);
        assert.match(src, /gl_FragColor/);
        assert.ok(presetsOf(g.id).length >= 1, `${g.id} has a preset`);
    }
    assert.equal(new Set(GENERATORS.map((g) => g.name)).size, GENERATORS.length, "names are unique");
    assert.equal(PARAM_LABELS.length, PARAM_IDS.length);
    assert.equal(generatorOf("zzz").id, "fluid");
});

test("the generator catalog includes every effect and allows reversible hiding and favorites", () => {
    const prefs = [
        { source: "generator:wideglass", favorite: true, hidden: true },
        { source: "generator:caustics", favorite: true },
        { source: "bundled:caustics", hidden: true },
    ];
    const ids = (list) => list.map((item) => item.id);
    assert.deepEqual(ids(generatorCatalog([])).sort(), [...GENERATOR_IDS].sort());
    const visible = generatorCatalog(prefs);
    assert.equal(visible.length, GENERATOR_IDS.length - 1);
    assert.equal(visible[0].id, "caustics");
    assert.deepEqual(ids(generatorCatalog(prefs, { view: "favorites" })), ["caustics"]);
    assert.deepEqual(ids(generatorCatalog(prefs, { view: "hidden" })), ["wideglass"]);
    assert.deepEqual(ids(generatorCatalog(prefs, { query: "refracao cristal", family: "luz" })), ["refraction"]);
    assert.deepEqual(ids(generatorCatalog(prefs, { query: "causticas", family: "ambiente" })), []);
    assert.deepEqual(ids(generatorCatalog([{ ...prefs[0], hidden: false }], { view: "favorites" })), ["wideglass"]);
});

test("presets are complete and matched", () => {
    for (const p of PRESETS) {
        for (const k of PARAM_IDS) assert.equal(typeof p.gen[k], "number", `${p.id}.${k}`);
        assert.ok(p.gen.colors.length >= 1 && p.gen.colors.length <= 5);
        assert.equal(matchingPreset(p.gen), p);
    }
    assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length, "preset ids are unique");
    const lava = startArgs("fluid");
    assert.equal(lava.kind, "generator"); assert.equal(lava.value, "fluid"); assert.equal(lava.title, "Fluido · Lava");
    assert.equal(matchingPreset({ ...lava.gen, speed: 1.5 }), null);
    assert.equal(cssFallback(lava.gen), "linear-gradient(160deg, #3f0000, #ff7600, #5b0000)");
});

test("the worship loops: the owner's first colours, a ramp and degradês each", () => {
    const loops = GENERATOR_IDS.slice(5, 25);
    assert.equal(loops.length, 20);
    for (const id of GENERATOR_IDS.slice(25)) assert.equal(presetsOf(id).length, 2);
    for (const id of loops) {
        const ps = presetsOf(id);
        assert.ok(ps.length >= 5, `${id} has its colourways`);
        assert.ok(ps.some((p) => p.gen.colors.length >= 4), `${id} has a ramp`);
        assert.ok(ps.filter((p) => p.gen.colors2).length >= 2, `${id} has degradês`);
    }
    assert.equal(startArgs("fluted").title, "Vidro canelado · Cobalto");
    assert.equal(startArgs("tunnel").gen.speed, 0.26);
    const grad = presetsOf("tunnel").find((p) => p.gen.colors2);
    assert.equal(matchingPreset(grad.gen), grad);
    assert.equal(matchingPreset({ ...grad.gen, blend: grad.gen.blend === "h" ? "v" : "h" }), null, "the direction counts");
    assert.match(presetSwatch(grad.gen), /left \/ 50% 100% no-repeat/);
    assert.match(presetSwatch(startArgs("fluid").gen), /^linear-gradient\(135deg, #5b0000 0% 33%/);
});

test("the shaders stay out of the outputs' first load", () => {
    // Only GeneratorBackground loads them, with the WebGL that draws them, and only through import().
    const screen = path.join(here, "../components/screen");
    for (const name of fs.readdirSync(screen).filter((f) => /\.jsx?$/.test(f))) {
        const src = fs.readFileSync(path.join(screen, name), "utf8");
        assert.doesNotMatch(src, /from\s+["']@\/lib\/(generators|generatorShaders|generatorRenderer)["']/, `${name} imports the generators statically`);
    }
    const bg = fs.readFileSync(path.join(screen, "GeneratorBackground.jsx"), "utf8");
    assert.match(bg, /import\(["']@\/lib\/generatorRenderer["']\)/);
    assert.match(bg, /import\(["']@\/lib\/generatorCanvas["']\)/);
    assert.doesNotMatch(bg, /from\s+["']@\/lib\/generatorCanvas["']/);
});

test("sharp edges: the derivatives only when the context has them, through kxFw", () => {
    // The extension line must come first, and only when asked for: a
    // context without OES_standard_derivatives compiles the hard edges of before.
    for (const id of GENERATOR_IDS) {
        const sharp = fragmentSource(id, { derivatives: true });
        assert.ok(sharp.startsWith("#extension GL_OES_standard_derivatives : enable\n"), id);
        assert.match(sharp, /#define KX_DERIVATIVES 1/);
        const plain = fragmentSource(id);
        assert.doesNotMatch(plain, /#extension|KX_DERIVATIVES 1/, id);
        // A body or helper never calls fwidth/dFdx itself (only kxFw, which falls back to 0).
        assert.doesNotMatch(BODIES[id] + (HELPERS[id] || ""), /\b(fwidth|dFdx|dFdy)\s*\(/, id);
    }
    for (const id of Object.keys(HELPERS)) assert.ok(GENERATOR_IDS.includes(id), `helper ${id} has a generator`);
    // An unknown id draws the first generator, with its helper.
    assert.equal(fragmentSource("zzz"), fragmentSource(GENERATOR_IDS[0]));
});

test("the canvas is drawn in the screen's pixels, and steps down only to the 960 of before", () => {
    const projector = { width: 1920, height: 1080 };
    assert.deepEqual(canvasSize(projector, 1920, { floorW: 960 }), { w: 1920, h: 1080 });
    // a console at 150 %: the sample's 548 CSS pixels are 822 of the screen's
    assert.deepEqual(canvasSize({ width: 548, height: 308.25 }, 1920, { dpr: 1.5 }), { w: 822, h: 462 });
    // a 4K screen: capped at 1920 (scaled up 2×)
    assert.deepEqual(canvasSize({ width: 1920, height: 1080 }, 1920, { dpr: 2 }), { w: 1920, h: 1080 });
    // a slow GPU: 75 %, then 50 % — and never under min(960, box)
    assert.equal(canvasSize(projector, 1920, { scale: 0.75, floorW: 960 }).w, 1440);
    assert.equal(canvasSize(projector, 1920, { scale: 0.5, floorW: 960 }).w, 960);
    assert.equal(canvasSize({ width: 1200, height: 675 }, 1920, { scale: 0.5, floorW: 960 }).w, 960);
    assert.equal(canvasSize({ width: 600, height: 337.5 }, 1920, { scale: 0.5, floorW: 960 }).w, 600);
    assert.deepEqual(canvasSize({ width: 1, height: 1 }, 1920), { w: 2, h: 2 });
});

test("a GPU is too slow only when the median frame gap stays under ~22 a second", () => {
    const gaps = (ms, n = PACE_SAMPLE) => Array(n).fill(ms);
    assert.equal(tooSlow(gaps(33.3)), false, "60 Hz, every other frame");
    assert.equal(tooSlow(gaps(40)), false, "50 Hz");
    assert.equal(tooSlow(gaps(41.7)), false, "24 Hz");
    assert.equal(tooSlow(gaps(50)), true);
    assert.equal(tooSlow(gaps(50, PACE_SAMPLE - 1)), false, "not before a full sample");
    assert.equal(tooSlow([...gaps(33.3, 30), ...gaps(200, 15)]), false, "a few hitches are not a slow GPU");
});

test("a slow window steps its moving canvases down twice, to the 960 of before, and stays", () => {
    const projector = { width: 1920, height: 1080 };
    assert.equal(stillSize({ width: 800, height: 450 }, 1.5).w, 960, "stills cap at 960 pixels");
    assert.equal(movingSize(projector, 1).w, 1920);
    let slower = 0;
    const pace = pacer(() => { slower += 1; });
    const feed = (ms, n = PACE_SAMPLE) => { for (let i = 0; i < n; i++) pace.add(ms); };
    feed(33.3);
    assert.equal(slower, 0);
    feed(1000, 100);
    assert.equal(slower, 0, "a throttled window (a hidden pane: 1 a second) is not a slow GPU");
    feed(50, PACE_SAMPLE - 1); pace.add(1000);
    assert.equal(slower, 0);
    pace.add(50);
    assert.equal(slower, 1, "nor does one long frame start the sample over (DEZ-206)");
    assert.equal(movingSize(projector, 1).w, 1440);
    feed(50); feed(50);
    assert.equal(slower, 2, "no third step");
    assert.equal(movingSize(projector, 1).w, 960);
    assert.equal(movingSize({ width: 960, height: 540 }, 2).w, 960, "a 2× screen at the last step draws what it drew before");
});

test("the slowest graphics cards step down too, and soon (DEZ-206)", async () => {
    // A module of its own per case: the step is the window's.
    const run = async (tag, gapAt, seconds) => {
        const m = await import(`./generatorCanvas.js?${tag}`);
        const at = [];
        let t = 0;
        const pace = m.pacer(() => at.push(t / 1000));
        for (let i = 0; t < seconds * 1000; i++) { const gap = gapAt(i); t += gap; pace.add(gap); }
        return { at, w: m.movingSize({ width: 1920, height: 1080 }, 1).w };
    };
    const slowest = await run("a", () => 260, 7);
    assert.equal(slowest.w, 960, "under 4 frames a second: both steps");
    assert.ok(slowest.at[1] < 7, `both within seconds, not ${slowest.at}`);
    assert.equal((await run("b", (i) => (i % 40 === 39 ? 260 : 120), 20)).w, 960, "a hitch now and then does not hide a slow GPU");
    assert.equal((await run("c", (i) => (i % 20 === 19 ? 400 : 33.3), 60)).w, 1920, "nor does it make a good one slow");
    assert.equal((await run("d", () => 1000, 60)).w, 1920);
});

test("a window's moving backgrounds share one clock: a copy goes on where the first one was (DEZ-205)", async () => {
    const { makeClock } = await import("./generatorCanvas.js");
    const clock = makeClock();
    clock.take(5_000);
    assert.equal(clock.time(5_000), 0, "the first one starts at 0");
    assert.equal(clock.time(605_000), 600);
    // A picture goes on air: the screen's canvas leaves and the fading copy's comes, in one commit.
    clock.release(605_000);
    clock.take(605_002);
    assert.equal(clock.time(605_002), 600.002);
    // The monitor beside the Prévia: a second canvas, the same moment.
    clock.take(610_000);
    clock.release(611_000);
    assert.equal(clock.time(611_000), 606);
    // Gone for more than a moment: the next one starts over, so the number never grows for a whole day.
    clock.release(612_000);
    clock.take(700_000);
    assert.equal(clock.time(700_000), 0);
    assert.equal(clock.time(699_990), 0, "a frame's time may be a little before its mount");
});
