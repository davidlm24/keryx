// A file's length in whole seconds, read from the file itself (0 when it
// cannot be read): a version of a playback, a file found with Localizar…, a
// clip of an aviso's Sequência.
export const mediaLength = (url) => new Promise((resolve) => {
    const el = document.createElement("video");
    let done = false;
    const end = (v) => { if (done) return; done = true; el.removeAttribute("src"); el.load(); resolve(v); };
    el.preload = "metadata";
    el.muted = true;
    el.onloadedmetadata = () => end(Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration) : 0);
    el.onerror = () => end(0);
    setTimeout(() => end(0), 8000);
    el.src = url;
});
