"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const acorn = require("acorn");
const { headScript, TITLE, TV, PHONE } = require("./oldBrowser.cjs");

// A browser that opened `route`: `css` what CSS.supports knows, `js` whether
// its engine reads today's syntax.
function browser(route, { css = [], js = true, search = "", storage = true } = {}) {
    const box = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
    const out = { streams: [], went: null, written: "", reloads: 0, later: [] };
    const window = {
        document: { write: (html) => { out.written += html; } },
        location: { pathname: route, search, assign: (to) => { out.went = to; }, reload: () => { out.reloads += 1; } },
        history: { replaceState: (_s, _t, to) => { window.location.search = to.slice(route.length); } },
        setTimeout: (fn) => out.later.push(fn),
        CSS: css === null ? undefined : { supports: (prop, value) => css.some((k) => String(value).includes(k)) },
        EventSource: function EventSource(url) { this.url = new URL(url, "http://pc"); this.on = {}; this.readyState = 1; this.addEventListener = (k, fn) => { this.on[k] = fn; }; out.streams.push(this); },
        Function: js ? Function : function () { throw new SyntaxError("Unexpected token ?"); },
        encodeURIComponent, JSON, Math, Boolean, String,
    };
    if (storage) Object.assign(window, { localStorage: box(), sessionStorage: box() });
    window.window = window;
    vm.runInNewContext(headScript(route), window);
    out.window = window;
    out.said = out.written.replace(/<[^>]*>/g, "|").split("|").filter(Boolean).join("|");
    return out;
}
const NEW = ["cqw", "color-mix"];

test("the check itself is read by any browser: ES5 (DEZ-450)", () => {
    for (const route of ["/", "/Remote", "/StageView", "/StreamView"]) {
        assert.doesNotThrow(() => acorn.parse(headScript(route), { ecmaVersion: 5 }), route);
        assert.doesNotMatch(headScript(route), /<\/?script|<!--/i, "it lives inside a <script>");
    }
});

test("a browser of today: the app, and not a word", () => {
    for (const route of ["/", "/Remote", "/StageView", "/Projection", "/StreamView"]) {
        const b = browser(route, { css: NEW });
        assert.deepEqual([b.window.keryxLan, b.window.keryxOld, b.streams.length, b.written], [true, undefined, 0, ""], route);
    }
    assert.equal(browser("/StageView", { css: NEW, js: false }).written, "", "code from a string refused is no old browser");
});

test("one below the minimum that still draws the page: it goes on, and its stream says so", () => {
    // Chrome 105 to 110: every size right, a few tints plain.
    const b = browser("/StageView", { css: ["cqw"] });
    assert.deepEqual([b.window.keryxOld, b.written], ["&old=1", ""]);
    // The pages that need no container units (the start page, the phone, a
    // video full screen, the OBS caption) are never covered while they run.
    for (const route of ["/", "/Remote", "/VideoProjection"]) {
        const old = browser(route, { css: [] });
        assert.deepEqual([old.window.keryxOld, old.written], ["&old=1", ""], route);
    }
    // The caption is whole on OBS 28 to 30 (Chromium 103), as the documents
    // say: the console has nothing to warn of there.
    const obs = browser("/StreamView", { css: [] });
    assert.deepEqual([obs.window.keryxOld, obs.written, obs.streams.length], [undefined, "", 0]);
});

test("letters with no size, or a page that would stay black: the screen says it and tells the console (DEZ-451, DEZ-454)", () => {
    assert.equal(TITLE, "Este navegador é antigo demais");
    assert.equal(TV, "Use um Chrome de 2023 ou mais novo, ou ligue um computador nesta TV.");
    for (const how of [{ css: [] }, { css: null }, { css: [], js: false }]) {
        const b = browser("/StageView", how);
        assert.match(b.written, /^<body.*<plaintext style="display:none">$/, "what comes after it, the app's scripts, is text");
        assert.equal(b.said, `${TITLE}|${TV}`);
        assert.equal(b.streams.length, 1);
        const q = b.streams[0].url.searchParams;
        assert.deepEqual([b.streams[0].url.pathname, q.get("screen"), q.get("old"), q.get("picked")], ["/api/events", "/StageView", "2", null]);
        assert.match(q.get("id"), /^[a-z0-9]{12,32}$/);
        assert.match(q.get("win"), /^[a-z0-9]{12,32}$/);
    }
    // The start page and the phone only when nothing of them would run.
    assert.equal(browser("/", { css: [], js: false }).said, `${TITLE}|${TV}`);
    const phone = browser("/Remote", { css: [], js: false });
    assert.equal(phone.said, `${TITLE}|${PHONE}`);
    assert.doesNotMatch(PHONE, /TV/);
    // OBS draws its page over the broadcast: never a cover there.
    const obs = browser("/StreamView", { css: null, js: false });
    assert.deepEqual([obs.said, obs.streams.length], ["", 1]);
});

test("the covered screen follows the console and the PIN like any other", () => {
    const b = browser("/Projection", { css: [], search: "?pick=1" });
    const [s] = b.streams;
    assert.equal(s.url.searchParams.get("picked"), "1");
    assert.equal(b.window.location.search, "", "said once: a reload is not another pick");
    s.on.nav({ data: '{"path":"/Projection"}' });
    s.on.nav({ data: '{"path":"//fora.com"}' });
    assert.equal(b.went, null);
    s.on.nav({ data: '{"path":"/VideoProjection"}' });
    assert.equal(b.went, "/VideoProjection", "a page this browser can draw");
    s.onerror();
    assert.equal(b.later.length, 0, "the link dropped: the stream comes back by itself");
    s.readyState = 2;
    s.onerror();
    b.later[0]();
    assert.equal(b.reloads, 1, "refused (the PIN changed): the page again");
    // Storage closed: known by its address, as every screen.
    assert.equal(browser("/Projection", { css: [], storage: false }).streams[0].url.search, "?screen=%2FProjection&old=2");
});
