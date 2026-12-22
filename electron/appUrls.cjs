// Which addresses are KERYX's own pages, and which leave for the system's
// browser. The media library is served on the pages' origin
// (electron/server.cjs), and its files come from anywhere — a .keryx package
// of another church too —, so a file opened there as a window would get the
// preload bridge and pass every "is it our page" check (DEZ-074): the media's
// space is never a page. Pure, tested.

const { MEDIA_PREFIX } = require("./server.cjs");

// The path as the server reads it (decoded), so "/%6dedia/" is no way around;
// nor is a doubled slash, which can be read as the name of another computer
// ("//x/media/a.html" is "/media/a.html" of x). No page of ours has one.
function isAppPage(url, appOrigin) {
    try {
        const u = new URL(url);
        const pathname = decodeURIComponent(u.pathname);
        return u.origin === appOrigin && !pathname.startsWith("//") && !pathname.startsWith(MEDIA_PREFIX);
    } catch {
        return false;
    }
}

// A link for the system's browser: http(s), and never an address of KERYX's
// own servers (`own`: their origins).
function opensOutside(url, own) {
    try {
        const u = new URL(url);
        return /^https?:$/.test(u.protocol) && !own.includes(u.origin);
    } catch {
        return false;
    }
}

module.exports = { isAppPage, opensOutside };
