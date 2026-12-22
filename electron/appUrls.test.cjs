const test = require("node:test");
const assert = require("node:assert/strict");
const { isAppPage, opensOutside } = require("./appUrls.cjs");

const APP = "http://127.0.0.1:7700";

test("a page of the app is a page, never a file of the media library", () => {
    assert.equal(isAppPage(`${APP}/Console`, APP), true);
    assert.equal(isAppPage(`${APP}/Janela?page=media`, APP), true);
    assert.equal(isAppPage(`${APP}/Projection`, APP), true);
    // DEZ-074: a .keryx package's file opened as a window ran with the bridge.
    for (const path of ["/media/pagina.html", "/media/bundled/logo.svg", "/media/a.svg?x=1#y", "/%6dedia/a.html", "/media%2Fa.html", "/Console/../media/a.html", "//media/media/a.html", "//x/media/a.html", "/\\media/media/a.html", "/%2Fmedia/a.html"]) {
        assert.equal(isAppPage(APP + path, APP), false, path);
    }
    for (const url of ["http://127.0.0.1:7701/Console", "https://exemplo.org/Console", "file:///C:/x.html", "/Console", "", null, undefined, `${APP}/%E0%A4%A`]) {
        assert.equal(isAppPage(url, APP), false, String(url));
    }
    assert.equal(isAppPage("http://127.0.0.1:7700/Console", ""), false, "before the server is up nothing is the app");
});

test("only a link of the internet goes to the system's browser", () => {
    assert.equal(opensOutside("https://www.youtube.com/watch?v=abc", [APP]), true);
    assert.equal(opensOutside("http://exemplo.org/", [APP]), true);
    // The library's own files: neither a window nor the browser.
    assert.equal(opensOutside(`${APP}/media/pagina.html`, [APP]), false);
    // Under the dev server the media is another origin of this computer.
    assert.equal(opensOutside(`${APP}/media/pagina.html`, ["http://localhost:5173", APP]), false);
    for (const url of ["javascript:alert(1)", "file:///C:/x.html", "ms-settings:", "", null]) assert.equal(opensOutside(url, [APP]), false, String(url));
});
