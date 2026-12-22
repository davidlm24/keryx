import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";

// What the console's stylesheets really give an element. One class name used
// for two things, or a rule that wins only because it comes later, leaves the
// file looking right and the page wrong (audit 2026-12-22: Editar vídeo's
// Corte rows at 0 × 0 under the ruler's triangles). So these tests read the
// class names the JSX draws, run the cascade over bundle.css and console.css
// (in App.jsx's order) and look at the value that wins.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const jsx = (name) => read(`src/components/console/${name}.jsx`);

// ---- a small cascade: compounds, descendant/child/sibling combinators, :is, :where, :not and the states given ----
const splitTop = (text, sep) => {
    const out = [];
    let depth = 0, from = 0;
    for (let i = 0; i < text.length; i++) {
        if ("([".includes(text[i])) depth += 1;
        else if (")]".includes(text[i])) depth -= 1;
        else if (text[i] === sep && !depth) { out.push(text.slice(from, i)); from = i + 1; }
    }
    return [...out, text.slice(from)].map((s) => s.trim()).filter(Boolean);
};
// "a > b c" → [["", "a"], [">", "b"], [" ", "c"]]
const parsed = new Map();
const compounds = (selector) => {
    if (parsed.has(selector)) return parsed.get(selector);
    const out = [];
    let depth = 0, cur = "", comb = "";
    const push = () => { if (cur) { out.push([comb, cur]); cur = ""; comb = ""; } };
    for (const ch of selector.trim()) {
        if ("([".includes(ch)) depth += 1;
        if (")]".includes(ch)) depth -= 1;
        if (!depth && /[\s>+~]/.test(ch)) { push(); if (ch.trim()) comb = ch; else if (!comb) comb = " "; } else cur += ch;
    }
    push();
    parsed.set(selector, out);
    return out;
};
const add = (a, b) => a.map((n, i) => n + b[i]);
const higher = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };

// The specificity of `compound` where it matches `el` (null: only weigh it), else null.
function matchCompound(el, compound) {
    let spec = [0, 0, 0], rest = compound;
    const tag = rest.match(/^(\*|[a-z][\w-]*)/i);
    if (tag) { if (tag[1] !== "*") { if (el && tag[1] !== el.tag) return null; spec = add(spec, [0, 0, 1]); } rest = rest.slice(tag[1].length); }
    while (rest) {
        let m;
        if ((m = rest.match(/^\.([\w-]+)/))) { if (el && !el.classes.has(m[1])) return null; spec = add(spec, [0, 1, 0]); rest = rest.slice(m[0].length); continue; }
        if ((m = rest.match(/^\[([\w-]+)[^\]]*\]/))) { if (el && !el.attrs.has(m[1])) return null; spec = add(spec, [0, 1, 0]); rest = rest.slice(m[0].length); continue; }
        m = rest.match(/^:([\w-]+)(\()?/);
        if (!m) return null; // a pseudo-element, an id: not the element itself
        let args = "";
        if (m[2]) { let depth = 1, i = m[0].length; for (; depth; i++) depth += rest[i] === "(" ? 1 : rest[i] === ")" ? -1 : 0; args = rest.slice(m[0].length, i - 1); rest = rest.slice(i); } else rest = rest.slice(m[0].length);
        if (["is", "where", "not"].includes(m[1])) {
            const list = splitTop(args, ",");
            if (el && list.some((s) => matches(el, s)) === (m[1] === "not")) return null;
            if (m[1] !== "where") spec = add(spec, list.map(weight).reduce((a, b) => (higher(b, a) ? b : a)));
            continue;
        }
        if (el && !el.states.has(m[1])) return null;
        spec = add(spec, [0, 1, 0]);
    }
    return spec;
}
// :is and :not weigh as the heaviest thing they name, whichever one matched.
const weight = (selector) => compounds(selector).reduce((sum, [, c]) => add(sum, matchCompound(null, c) || [0, 0, 0]), [0, 0, 0]);
function matches(el, selector) {
    const parts = compounds(selector);
    const walk = (at, i) => {
        const own = at && matchCompound(at, parts[i][1]);
        if (!own) return null;
        if (!i) return own;
        const comb = parts[i][0];
        const before = comb === ">" || comb === " " ? "parent" : "prev";
        for (let next = at[before]; next; next = next[before]) {
            const up = walk(next, i - 1);
            if (up) return add(own, up);
            if (comb === ">" || comb === "+") return null;
        }
        return null;
    };
    return walk(el, parts.length - 1);
}

// The rules that always count (no @media, @container or @supports around them).
const RULES = [];
for (const file of ["docs/design-system/components/bundle.css", "src/components/console/console.css"]) {
    postcss.parse(read(file)).each((node) => {
        if (node.type !== "rule") return;
        const decls = {};
        node.walkDecls((d) => { decls[d.prop] = d.value; });
        for (const selector of splitTop(node.selector, ",")) RULES.push({ selector, decls, at: `${file.split("/").pop()}:${node.source.start.line}` });
    });
}
const BY_PROP = {};
RULES.forEach((r, order) => { for (const prop of Object.keys(r.decls)) (BY_PROP[prop] ||= []).push({ ...r, order }); });
// Every rule that gives `prop` to `el`, the winner last.
const givers = (el, prop) => (BY_PROP[prop] || []).flatMap((r) => {
    const spec = matches(el, r.selector);
    return spec ? [{ value: r.decls[prop], spec, order: r.order, at: r.at }] : [];
}).sort((a, b) => (higher(a.spec, b.spec) ? 1 : higher(b.spec, a.spec) ? -1 : a.order - b.order));
const won = (el, prop) => givers(el, prop).at(-1)?.value;

// "div.kx.console" → an element inside `parent` ("button.kx-slide:hover": with that state; "html[data-keying]").
const elem = (text, parent = null, prev = null) => ({
    tag: text.match(/^[\w-]+/)?.[0] || "div",
    classes: new Set([...text.matchAll(/\.([\w-]+)/g)].map((m) => m[1])),
    attrs: new Set([...text.matchAll(/\[([\w-]+)\]/g)].map((m) => m[1])),
    states: new Set([...text.matchAll(/:([\w-]+)/g)].map((m) => m[1])),
    parent, prev,
});
const inside = (...path) => path.reduce((parent, text) => elem(text, parent), null);
const CONSOLE = ["html", "div.kx.console"];

test("the small cascade reads selectors as a browser does", () => {
    const el = inside("html[data-keying]", "div.kx.console", "button.kx-slide.is-prev:hover");
    assert.deepEqual(matches(el, "html[data-keying] .console .kx-slide:hover:not(.is-air, .is-next)"), [0, 5, 1]);
    assert.deepEqual(matches(el, ".kx.console > .kx-slide.is-prev"), [0, 4, 0]);
    assert.deepEqual(matches(el, ".console :where(.kx-slide)"), [0, 1, 0]);
    assert.deepEqual(matches(el, ".console :is(.kx-slide, .a .b:not(.c, .d.e))"), [0, 5, 0]);
    assert.equal(matches(el, ".kx .kx-slide:not(.is-prev)"), null);
    assert.equal(matches(el, ".kx .kx-slide::before"), null);
    const hint = elem("span.kx-meta", el, elem("button.kx-switch"));
    assert.ok(matches(hint, ".kx-switch + .kx-meta"));
    assert.equal(matches(hint, ".kx-seg + .kx-meta"), null);
});

// DEZ-119: PR 543 named the ruler's cut triangle `.sync-cut`, already the
// Corte rows' class: the whole group fell to 0 × 0 and took no click.
test("Marcar os tempos: no list of rows wears a mark's shape", () => {
    const lists = [...new Set([...jsx("SyncView").matchAll(/className="(sync-list[^"]*)"/g)].map((m) => m[1]))];
    assert.ok(lists.includes("sync-list") && lists.length > 1, "the Corte group and the plain lists are read from SyncView.jsx");
    for (const cls of lists) {
        const el = inside(...CONSOLE, "div.win-body.sync", `div.${cls.trim().split(/\s+/).join(".")}`);
        for (const [prop, ok] of [["position", ["static", "relative"]], ["width", ["auto", "100%"]], ["height", ["auto"]], ["pointer-events", ["auto"]]]) {
            const value = won(el, prop);
            assert.ok(value === undefined || ok.includes(value), `.${cls}: ${prop}: ${value} (${givers(el, prop).at(-1)?.at})`);
        }
    }
});
test("Marcar os tempos: a class the timeline draws as a mark is no row's", () => {
    const marks = new Set([...jsx("SyncTimeline").matchAll(/<(?:i|b) [^>]*?className=(?:"([^"]+)"|\{`([^`$]+))/g)].flatMap((m) => (m[1] || m[2]).trim().split(/\s+/)));
    assert.ok(marks.size > 5, "the timeline's marks are read from SyncTimeline.jsx");
    const rows = new Set([...jsx("SyncView").matchAll(/className=(?:"([^"]+)"|\{`([^`]+)`\})/g)].flatMap((m) => (m[1] || m[2]).replace(/\$\{[^}]*\}/g, " ").trim().split(/\s+/)));
    assert.deepEqual([...marks].filter((c) => rows.has(c)), []);
});

// DEZ-394: 0.2.37 gave the lists a container of their own, and on the Setlist
// (`rund kx-acts-list`) it took the name the countdown's short form asks for.
test("an element two rules make a container keeps every name a query asks for", () => {
    const asked = new Set();
    for (const file of ["docs/design-system/components/bundle.css", "src/components/console/console.css"]) {
        postcss.parse(read(file)).walkAtRules("container", (r) => { const name = r.params.match(/^(?!not\b|style\b)([\w-]+)\s/)?.[1]; if (name) asked.add(name); });
    }
    assert.ok(asked.has("rund") && asked.has("console-items"));
    const names = (value) => value.split("/")[0].trim().split(/\s+/).filter((n) => asked.has(n));
    const lost = [], seen = new Set();
    const dir = path.join(root, "src/components");
    for (const file of fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".jsx"))) {
        for (const m of fs.readFileSync(path.join(dir, file), "utf8").matchAll(/className=(?:"([^"]+)"|\{`([^`]+)`\})/g)) {
            const cls = (m[1] || m[2]).replace(/\$\{[^}]*\}/g, " ").trim().split(/\s+/).filter((c) => /^[a-z][\w-]*$/i.test(c));
            const key = [...cls].sort().join(".");
            if (!cls.length || seen.has(key)) continue;
            seen.add(key);
            const all = givers(inside(...CONSOLE, `div.${cls.join(".")}`), "container");
            if (all.length < 2) continue;
            const kept = names(all.at(-1).value);
            // The kit's own name gives way to the console's on purpose (kx-acts → console-items): only names of the same weight must both stay.
            for (const r of all) for (const n of names(r.value)) if (!kept.includes(n) && !higher(all.at(-1).spec, r.spec)) lost.push(`${file}: .${cls.join(".")} loses "${n}" (${r.at}) to ${all.at(-1).at}`);
        }
    }
    assert.deepEqual(lost, []);
    const rund = givers(inside(...CONSOLE, "div.rund.kx-acts-list"), "container").at(-1).value;
    assert.deepEqual(names(rund).sort(), ["console-items", "rund"]);
});

// DEZ-396: `.rp-bar` was both the Período row and a chart's row.
test("one class never lays out two things: no selector gets two displays in console.css", () => {
    const first = new Map(), twice = [];
    for (const r of RULES) {
        if (!r.at.startsWith("console.css") || !("display" in r.decls)) continue;
        const was = first.get(r.selector);
        if (was && was.decls.display !== r.decls.display) twice.push(`${r.selector}: ${was.decls.display} (${was.at}), ${r.decls.display} (${r.at})`);
        first.set(r.selector, r);
    }
    assert.deepEqual(twice, []);
});

// DEZ-397: the Mensagem ao palco's strip is neutral, its button wore the
// Aviso rápido's orange under light text.
test("the Mensagem ao palco's Tirar is neutral and readable, at rest and under the pointer", () => {
    const TOKENS = Object.fromEntries([...read("docs/design-system/tokens.css").matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(([, k, v]) => [k, v]));
    const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const strip = jsx("AvisosTab").match(/className="(kx-alert is-stage)"/)?.[1];
    assert.ok(strip, "AvisosTab.jsx draws the strip");
    for (const state of ["", ":hover"]) {
        const btn = inside(...CONSOLE, `div.${strip.replace(" ", ".")}`, `button.kx-btn${state}`);
        const [fg, bg] = [won(btn, "color"), won(btn, "background")].map((v) => TOKENS[v.match(/^var\((--[\w-]+)\)$/)?.[1]]);
        assert.ok(fg && bg, `${state || "rest"}: plain tokens (${won(btn, "color")} on ${won(btn, "background")})`);
        assert.notEqual(bg, TOKENS["--warn"], `${state || "rest"}: not a warning`);
        const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
        assert.ok((hi + 0.05) / (lo + 0.05) >= 4.5, `${state || "rest"}: ${((hi + 0.05) / (lo + 0.05)).toFixed(2)}:1`);
    }
});

// DEZ-398: while the keys walk the list the hover is taken off the slide under
// a resting pointer; the slide's own state is never part of it.
test("the slide's state ring survives a resting pointer while the keys walk", () => {
    const states = [...new Set([...jsx("SlidesPanel").matchAll(/"(is-(?:prev|next|stopped))"/g)].map((m) => m[1]))];
    assert.deepEqual([...states].sort(), ["is-next", "is-prev", "is-stopped"]);
    for (const cls of [...states, "is-air"]) {
        const rest = won(inside(...CONSOLE, `button.kx-slide.${cls}`), "box-shadow");
        const keyed = won(inside("html[data-keying]", "div.kx.console", `button.kx-slide.${cls}:hover`), "box-shadow");
        assert.match(rest, /^var\(--(live|prev|next)-ring\)$/, cls);
        assert.equal(keyed, rest, cls);
    }
});

// PERF-001: a row of the Biblioteca not drawn yet has the height its lines
// will have; taken at two lines, a library of imported songs (no key, no
// length) shrank by a fifth as it was scrolled.
test("a row of the Biblioteca off screen is as tall as it will be, in both densities", () => {
    assert.match(jsx("Library"), /className=\{`\$\{className\} \$\{meta \? "" : "lib-line"\}`\}/);
    assert.equal(jsx("Library").match(/className="kx-acts-list lib-list"/g)?.length, 2, "Letras and the media tabs");
    for (const [density, two] of [["is-compact", "auto 40px"], ["is-comfortable", "auto 46px"]]) {
        const list = inside("html", `div.kx.console.${density}`, "div.kx-acts-list.lib-list");
        assert.equal(won(elem("div.kx-row", list), "content-visibility"), "auto");
        assert.equal(won(elem("div.kx-row", list), "contain-intrinsic-size"), two);
        assert.equal(won(elem("div.kx-row.lib-line", list), "contain-intrinsic-size"), "auto 0px");
        assert.match(won(elem("div.kx-row.lib-line", list), "min-height"), /^var\(--row/);
    }
    // The Setlist's rows stay whole: they are sorted by their heights.
    assert.equal(won(elem("div.kx-row", inside(...CONSOLE, "div.rund.kx-acts-list")), "content-visibility"), undefined);
});

// DEZ-460: a closed group's title is read before its summary: the summary
// takes only the room the title and the actions leave.
test("a group's summary never takes room from its title", () => {
    const head = inside(...CONSOLE, "section.kx-group", "h3.kx-group-h");
    assert.equal(won(elem("span.kx-group-s", head), "flex"), "1 1 0");
    assert.equal(won(elem("span.kx-group-s", head), "min-width"), "0");
    assert.equal(won(elem("button.kx-group-t", head), "max-width"), "100%"); // alone too long, it still ends in "…"
});

// DEZ-461: a long hint wraps its words beside the switch; it does not fall
// under it — in Configurações and the Ajustes (frm-v) and in the editors' forms
// (nv-inline: the Palco's elements, the aviso's bell off). Only the row's last
// thing: with a button after it the hint keeps its own width.
test("the hint of a switch stays beside it in a form's row", () => {
    for (const path of [["div.cfg", "div.frm", "div.frm-v"], ["div.nv-scroll.cfg", "div.frm", "div.frm-v"], ["div.frm.nv-frm", "span.nv-inline"]]) {
        const row = inside(...CONSOLE, ...path);
        assert.equal(won(row, "flex-wrap"), "wrap");
        const sw = elem("button.sw2.kx-switch", row);
        for (const words of ["span.kx-meta", "span.kx-warn"]) assert.equal(won(elem(`${words}:last-child`, row, sw), "flex"), "1 1 0", `${path.at(-1)} ${words}`);
        assert.equal(won(elem("span.kx-meta", row, sw), "flex"), undefined);
        assert.equal(won(elem("span.kx-meta:last-child", row, elem("div.kx-seg", row)), "flex"), undefined);
    }
});
