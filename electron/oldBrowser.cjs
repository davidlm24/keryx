// A browser too old for the network screens (audit DEZ-450, DEZ-451,
// DEZ-454; owner 2026-12-22, mark 12 = A): a TV of 2021 drew the lyrics in
// tiny letters, one of 2018 a black page, and the console said "Conectada".
// The page served (electron/lan.cjs) checks the browser before anything of
// the app is asked for:
//   - what the page needs is there but it is below the minimum (Chrome 111,
//     Safari 16.4): it draws, and its stream says &old=1 (network.js) — but
//     for the OBS caption, made for OBS 28 (Chromium 103): nothing is missing;
//   - the app would not run, or the page's sizes are container units it does
//     not know: the notice is the page, the app never runs and the stream
//     says &old=2.
// `check` runs in the device's own browser: ES5 only, no app code, and never
// the end of a script (it is written inside one).

const TITLE = "Este navegador é antigo demais";
const TV = "Use um Chrome de 2023 ou mais novo, ou ligue um computador nesta TV.";
const PHONE = "Use um Chrome de 2023 ou mais novo.";
// The pages that read without container units: the start page and the phone
// (px), a video full screen, and the OBS caption (vw).
const NO_CQ = ["/", "/Remote", "/VideoProjection", "/StreamView"];

/* global window */
/* eslint-disable no-unused-vars -- ES5 has no catch without a name */
function check(words, cq) {
    var w = window, place = w.location, sizes, runs, id, picked, source;
    function has(prop, value) { return Boolean(w.CSS && w.CSS.supports && w.CSS.supports(prop, value)); }
    // This screen's id and this window's, as network.js keeps them.
    function own(storage) {
        var id;
        try {
            id = w[storage].getItem("keryx.screenId") || "";
            if (!/^[a-z0-9]{12,32}$/.test(id)) {
                id = "";
                while (id.length < 16) id += Math.floor(Math.random() * 36).toString(36);
                w[storage].setItem("keryx.screenId", id);
            }
            return id;
        } catch (err) { return ""; }
    }
    // One that knows the units reads the app's code for sure.
    sizes = runs = has("width", "1cqw");
    if (!sizes) try { w.Function("a", "return a?.b ?? a"); runs = true; } catch (err) { runs = false; }
    if (runs && (sizes || !cq)) {
        if (words && !has("color", "color-mix(in srgb, red, red)")) w.keryxOld = "&old=1";
        return;
    }
    // <plaintext> turns the rest of the page, the app's scripts included, into
    // hidden text. (Stopping the page here left Chrome with nothing painted.)
    w.document.write((words
        ? '<body style="margin:0;background:#0d0d0c"><div role="alert" style="position:fixed;top:0;right:0;bottom:0;left:0;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-justify-content:center;justify-content:center;padding:0 8vw;text-align:center;color:#f3f1ee;font-family:system-ui,-apple-system,Roboto,sans-serif;line-height:1.3">'
            + '<div style="font-size:5vw;font-weight:600">' + words[0] + '</div><div style="margin-top:1.4vw;font-size:3.6vw;color:#b9b6b1">' + words[1] + "</div></div>"
        : "<body>") + '<plaintext style="display:none">');
    if (!w.EventSource) return;
    id = own("localStorage");
    picked = /[?&]pick=1/.test(place.search);
    if (picked) w.history.replaceState(null, "", place.pathname);
    source = new w.EventSource("/api/events?screen=" + encodeURIComponent(place.pathname) + (id ? "&id=" + id + "&win=" + own("sessionStorage") : "") + (picked ? "&picked=1" : "") + "&old=2");
    source.addEventListener("nav", function (event) {
        var to = JSON.parse(event.data).path;
        if (/^\/[A-Za-z]*$/.test(to) && to !== place.pathname) place.assign(to);
    });
    // Closed for good is a refusal (the PIN changed): the page asks for it.
    source.onerror = function () { if (source.readyState === 2) w.setTimeout(function () { place.reload(); }, 5000); };
}
/* eslint-enable no-unused-vars */

// What goes in the served page's <head>, before the app's own scripts.
function headScript(route) {
    const words = route === "/StreamView" ? null : [TITLE, route === "/Remote" ? PHONE : TV];
    return `window.keryxLan=true;(${check})(${JSON.stringify(words)},${!NO_CQ.includes(route)});`;
}

module.exports = { headScript, TITLE, TV, PHONE };
