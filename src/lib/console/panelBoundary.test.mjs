import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// A page small enough for React to draw in (no browser here): elements that
// hold their children and their text, nothing else.
class El {
    constructor(tag, doc) { this.tagName = this.nodeName = tag.toUpperCase(); this.nodeType = 1; this.namespaceURI = "http://www.w3.org/1999/xhtml"; this.ownerDocument = doc; this.childNodes = []; this.style = {}; this.attrs = {}; }
    get firstChild() { return this.childNodes[0] || null; }
    get lastChild() { return this.childNodes.at(-1) || null; }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(""); }
    set textContent(v) { this.childNodes = v === "" ? [] : [text(v)]; }
    appendChild(n) { return this.insertBefore(n, null); }
    insertBefore(n, at) { n.parentNode?.removeChild(n); this.childNodes.splice(at ? this.childNodes.indexOf(at) : this.childNodes.length, 0, n); n.parentNode = this; return n; }
    removeChild(n) { this.childNodes.splice(this.childNodes.indexOf(n), 1); n.parentNode = null; return n; }
    setAttribute(k, v) { this.attrs[k] = v; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener() {}
    removeEventListener() {}
}
const text = (v) => ({ nodeType: 3, nodeName: "#text", nodeValue: String(v), get textContent() { return this.nodeValue; } });
const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {}, createElement: (t) => new El(t, doc), createElementNS: (_ns, t) => new El(t, doc), createTextNode: text, activeElement: null };
doc.defaultView = globalThis;
doc.documentElement = new El("html", doc);
globalThis.document = doc;
globalThis.window = globalThis;
globalThis.HTMLIFrameElement = class {};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { default: React, act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { PanelBoundary } = await import("./panelBoundary.js");
const h = React.createElement;

// Mounts what `draw(state)` gives and returns it with its text; React's own
// console.error on a caught error stays out of the test's output.
function screen(t, draw) {
    const logs = [];
    const real = console.error;
    console.error = (...a) => logs.push(a.map(String).join(" "));
    const box = new El("div", doc);
    const root = createRoot(box);
    const show = (state) => act(() => root.render(draw(state)));
    t.after(() => { act(() => root.unmount()); console.error = real; });
    return { show, text: () => box.textContent, said: () => logs.filter((l) => l.startsWith("[keryx]")) };
}
const guard = (name, resetOn, child, onRetry) => h(PanelBoundary, { name, resetOn, fallback: (retry) => { onRetry?.(retry); return "falhou"; } }, child);

test("a monitor that throws leaves its sibling mounted and draws again when what is on air changes", (t) => {
    let mounts = 0;
    const Monitor = ({ live }) => { if (live.bad) throw new Error("aviso malformado"); return `no ar ${live.rev}`; };
    const Keys = () => { React.useEffect(() => { mounts += 1; }, []); return " · teclas"; };
    const s = screen(t, (live) => h("div", null, guard("Programa", [live], h(Monitor, { live })), h(Keys)));
    s.show({ rev: 1 });
    assert.equal(s.text(), "no ar 1 · teclas");
    s.show({ rev: 2, bad: true });
    assert.equal(s.text(), "falhou · teclas", "only the monitor says so");
    s.show({ rev: 3 });
    assert.equal(s.text(), "no ar 3 · teclas", "Encerrar, or the next item: drawn again by itself");
    assert.equal(mounts, 1, "what holds the keys and the phones never left");
    assert.equal(s.said().length, 1);
    assert.match(s.said()[0], /Programa/, "the log says which");
});

test("a change that does not help is tried once, never in a loop", (t) => {
    let draws = 0;
    const Lista = () => { draws += 1; throw new Error("linha"); };
    const s = screen(t, (rows) => guard("Biblioteca", [rows, null], h(Lista)));
    const rows = [1];
    s.show(rows);
    const first = draws;
    s.show(rows);
    assert.equal(draws, first, "the same rows: nothing to try");
    s.show([1, 2]);
    assert.equal(s.text(), "falhou");
    assert.ok(draws > first && draws <= first * 2, "tried again once");
});

test("Tentar de novo draws it again; a thrown null counts too", (t) => {
    let bad = true;
    let retry = null;
    const Painel = () => { if (bad) throw null; return "painel"; };
    const s = screen(t, () => guard("Setlist", [], h(Painel), (r) => { retry = r; }));
    s.show();
    assert.equal(s.text(), "falhou");
    act(() => retry());
    assert.equal(s.text(), "falhou");
    bad = false;
    act(() => retry());
    assert.equal(s.text(), "painel");
});

// A page's own close request (escRef) goes in an effect's cleanup, which React
// runs after onFail: the cleanup must leave what onFail put there.
test("what onFail leaves for Esc outlives the page that failed", (t) => {
    const escRef = { current: null };
    const Page = ({ bad }) => {
        React.useEffect(() => {
            const mine = () => "page";
            escRef.current = mine;
            return () => { if (escRef.current === mine) escRef.current = null; };
        }, []);
        if (bad) throw new Error("painel");
        return "painel";
    };
    const s = screen(t, (bad) => h(PanelBoundary, { name: "a janela", resetOn: [], onFail: () => { escRef.current = () => "failed"; }, fallback: () => "falhou" }, h(Page, { bad })));
    s.show(false);
    assert.equal(escRef.current(), "page");
    s.show(true);
    assert.equal(s.text(), "falhou");
    assert.equal(escRef.current?.(), "failed");
    // The dock panel in a window (PanelPage.jsx), whose Esc never closes it.
    assert.match(src("components/console/PanelPage.jsx"), /return \(\) => \{ if \(escRef\.current === mine\) escRef\.current = null; \};/);
});

// Where the boundaries are. The hooks that hold the keys, the phones and the
// Autoplay stay in Console.jsx, above every one of them.
const src = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("every dock module, monitor, page of THE window and row of the Biblioteca has its own", () => {
    const dock = src("components/console/Dock.jsx");
    assert.match(dock, /<PanelGuard key=\{active\}[^\n]*resetOn=\{resetOn\}[^\n]*>\{render\(active, fold\)\}<\/PanelGuard>/);
    // No ar (76 px) and Temas (61) hold two lines and the button, no more.
    assert.match(dock, /frame=\{\(body\) => <Panel [^\n]*className="fail-panel">/);
    assert.match(src("components/console/console.css"), /\.fail-panel > \.kx-panel-b \{ container-type: size; \}\s*@container \(max-height: 139px\)/);
    const page = src("pages/Console.jsx");
    assert.match(page, /const drawnFrom = \[c\.live, c\.prev, data\.songs, data\.media/, "a list that failed draws again when its rows change");
    assert.equal(page.match(/resetOn(=\{|: )drawnFrom/g).length, 4, "the culto's dock, the Bíblia and its dock, the Camadas drawer");
    // What draws what is on air, or the Prévia, never without one.
    for (const file of ["kx.jsx", "CenterPanel.jsx", "BibleEnv.jsx"]) {
        const lines = src(`components/console/${file}`).split("\n").filter((l) => /<(Screen|Layout)Renderer /.test(l));
        assert.ok(lines.length, file);
        for (const line of lines) assert.match(line, /<PanelGuard [^\n]*><(Screen|Layout)Renderer /, `${file}: ${line.trim()}`);
    }
    const multi = src("components/console/MultiView.jsx");
    assert.match(multi, /<div className="mx-fit"><PanelGuard [^\n]*>\{body\}<\/PanelGuard><\/div>/);
    assert.match(multi, /<PanelGuard key=\{page\}[^\n]*\n\s*<Tile /);
    const win = src("components/console/WinPages.jsx");
    assert.match(win, /export function winPage\(entry, ctl, h\) \{[\s\S]*<PanelGuard [\s\S]*\{pageOf\(entry, ctl, h\)\}\s*<\/PanelGuard>/);
    assert.match(src("components/console/PanelPage.jsx"), /<PanelGuard [^\n]*>\{body\}<\/PanelGuard>/);
    const lib = src("components/console/Library.jsx");
    for (const row of ["SongRow", "MediaRow"]) assert.match(lib, new RegExp(`const ${row} = React\\.memo\\(function ${row}\\(props\\) \\{ return <RowGuard `));
});

test("the console's error page is a chunk apart, and no other page's", () => {
    const boundary = src("components/ErrorBoundary.jsx");
    assert.match(boundary, /const ConsoleError = lazy\(\(\) => import\("@\/components\/console\/ConsoleError"\)\)/);
    assert.match(boundary, /resetKey === "\/Console"\) return <Boundary><Suspense fallback=\{null\}><ConsoleError \/>/, "one that fails too falls to the plain page");
    const page = src("components/console/ConsoleError.jsx");
    // The real screens, a training included.
    assert.match(page, /keryx\.live\.untrain\?\.\(\)/);
    assert.match(page, /leaveAir\(\{ call: keryx\.live\.call, reload \}/);
});
