// What an output loads only when it first draws it (DEZ-414). A TV keeps its
// page through an update of KERYX, and the new version serves none of the old
// files: a part fetched then is gone, and React.lazy throws, so the whole
// screen went black. Every such part is fetched soon after the page opens
// (ScreenStart.jsx), and a lazy one that still fails draws something else.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("..", import.meta.url));
const read = (f) => fs.readFileSync(path.join(SRC, f), "utf8");
// "@/…" and "./…" as a path under src/, no extension.
const target = (from, spec) => (spec.startsWith("@/") ? spec.slice(2) : path.posix.join(path.posix.dirname(from), spec));
const importsIn = (file) => [...read(file).matchAll(/\bimport\("([^"]+)"\)(\.catch\()?/g)].map((m) => ({ file, to: target(file, m[1]), caught: Boolean(m[2]) }));
const files = ["components/screen", "components/projection"].flatMap((dir) => fs.readdirSync(path.join(SRC, dir)).filter((f) => /\.jsx?$/.test(f)).map((f) => `${dir}/${f}`));

test("a part of a screen that did not come never takes the screen down", () => {
    const lazies = files.flatMap((f) => [...read(f).matchAll(/\blazy\(\(\) => import\("[^"]+"\)(\.catch\()?/g)].map((m) => ({ f, caught: Boolean(m[1]) })));
    assert.ok(lazies.length >= 2);
    assert.deepEqual(lazies.filter((l) => !l.caught), []);
});

test("a screen on the network fetches every late part while its files are still there", () => {
    const late = new Set(files.flatMap(importsIn).map((i) => i.to));
    assert.ok(late.has("components/screen/ActivityView") && late.has("lib/generatorRenderer"));
    const fetched = importsIn("components/network/ScreenStart.jsx").map((i) => i.to);
    assert.deepEqual([...late].filter((to) => !fetched.includes(to)), []);
});

test("a song in Karaokê is drawn slide by slide until its drawing is here, and when it cannot come", () => {
    const renderer = read("components/screen/ScreenRenderer.jsx");
    assert.match(renderer, /import\("\.\/Karaoke"\)\.then\(.*\)\.catch\(\(\) => \{ karaokeComing = null; \}\)/, "asked for again at the next slide");
    assert.match(renderer, /if \(!on \|\| !Karaoke \|\| .*\) return <Content \{\.\.\.props\} \/>;/);
    // The slide on the screen when it came is taken over as it stands; the title
    // before it, or a song sent after it, never: their first line came with no fade.
    assert.match(renderer, /redraw\(\{ key: drawn\.current\.key, /);
    assert.match(renderer, /late=\{late\.key === key \? late\.ms : 0\}/);
    // Never a static import: the first load of every screen would carry it.
    for (const f of files.filter((x) => x !== "components/screen/Karaoke.jsx")) assert.doesNotMatch(read(f), /from "[^"]*(Karaoke|lib\/karaoke)"/, f);
    // A change of the live state brings the same song in new objects: the column
    // that glides is not laid out again for it (the glide was cut).
    assert.match(read("components/screen/Karaoke.jsx"), /const words = useMemo\(\(\) => JSON\.stringify\(/);
    assert.doesNotMatch(read("components/screen/Karaoke.jsx"), /\[[^\]\n]*content\.slides[^\]\n]*\]\);/);
});
