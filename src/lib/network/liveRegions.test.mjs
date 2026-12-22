import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// What a screen reader hears, read off the source (no browser here): a live
// region has to be on the page before its words are, and must not hold
// something that counts.
const read = (path) => fs.readFileSync(new URL(`../../components/${path}`, import.meta.url), "utf8");
// Every element with that role, from its opening tag to its closing one.
function withRole(source, role) {
    const out = [];
    for (const m of source.matchAll(new RegExp(`<(\\w+)[^\\n<]*role="${role}"[^\\n]*`, "g"))) {
        const line = source.slice(source.lastIndexOf("\n", m.index) + 1, m.index);
        const close = m[0].indexOf(`</${m[1]}>`);
        const end = close > 0 ? m.index + close : source.indexOf(`\n${/^\s*/.exec(line)[0]}</${m[1]}>`, m.index);
        out.push(source.slice(m.index, end));
    }
    return out;
}

test("the phone's toast speaks from a region that is always there; “Na setlist” too (DEZ-225)", () => {
    const parts = read("network/remote/parts.jsx");
    const toast = parts.slice(parts.indexOf("export function Toast("), parts.indexOf("export function TabBar("));
    assert.ok(!/return null/.test(toast), "drawn with no toast too: empty, waiting");
    const [region, ...more] = withRole(toast, "status");
    assert.ok(region && !more.length, "one region");
    assert.match(region, /rm-sr/, "hidden: the toast on screen is only seen");
    assert.match(region, /key=\{toast\.id\}/, "the same words twice are said twice");
    for (const tab of ["MediaTab", "BibleTab"]) {
        const said = withRole(read(`network/remote/${tab}.jsx`), "status").filter((s) => /Na setlist/.test(s));
        assert.equal(said.length, 1, tab);
        assert.match(said[0], /rm-sr/, tab);
        assert.match(said[0], /\? "Na setlist" : ""/, `${tab}: empty until then`);
    }
});

test("nothing that counts is inside a live region (DEZ-224)", () => {
    const cue = withRole(read("network/remote/PulpitView.jsx"), "status").filter((s) => /cue/.test(s));
    assert.equal(cue.length, 1);
    assert.match(cue[0], /cue\.text/);
    assert.doesNotMatch(cue[0], /cue\.clock/, "the message is said once, never its clock");
    assert.match(read("network/remote/PulpitView.jsx"), /role="timer" aria-live="off"[^\n]*cue\.clock/);
    const reading = [...withRole(read("console/VideoCuts.jsx"), "status"), ...withRole(read("console/SyncView.jsx"), "status")];
    assert.ok(reading.length > 3);
    for (const region of reading) assert.doesNotMatch(region, /\.pct|progress|vc\.cancel|cancelAlign/, region.split("\n")[0]);
    assert.match(read("console/VideoCuts.jsx"), /role="progressbar"[^\n]*aria-valuenow=\{vc\.reading\.pct\}/);
});
