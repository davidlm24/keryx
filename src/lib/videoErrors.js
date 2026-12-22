// A <video> that fails (audit 2026-11-28, FUNC-003): a format the player does
// not open, a file gone from the folder, one broken half way. It stood on air
// as a black screen and nobody was told. It is loaded once more first — a
// hiccup of the disk or of the sound device is no fault of the file's — and
// one that fails again within AGAIN_MS is reported (`report(code)`, its
// MediaError code). Not the sound's way out alone: the picture may be fine
// on the screens. -> stops listening.
export const AGAIN_MS = 10_000;
// One that failed says nothing more by itself: asked for again (the same file
// next in a list, sent again, Tocar), it is loaded again and then plays or
// fails anew.
export const reloadFailed = (el) => { if (el?.error) el.load(); };
export function watchErrors(el, report, now = () => performance.now()) {
    let until = 0;
    const onError = () => {
        const t = now();
        if (t > until) { until = t + AGAIN_MS; el.load(); return; }
        if (!/^AUDIO_/.test(el.error?.message)) report(el.error?.code || 0);
    };
    el.addEventListener("error", onError);
    // From the pool, already failed: no error would come again.
    reloadFailed(el);
    return () => el.removeEventListener("error", onError);
}
