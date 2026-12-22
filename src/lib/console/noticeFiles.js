// The pictures, clips and music of an aviso, and what goes on air when one of
// them is not on this computer any more (owner 2026-12-22, mark 35b = A: it
// went on air black, DEZ-371): an aviso without its picture does not go, as a
// video without its file does not; of its Sequência only the part that is gone
// is skipped, and of Tocar todos only the aviso without its own. One without
// its music goes on air and does not name it: naming it, the aviso stopped
// the player's (noticeMusic.js) for a sound nobody hears. Pure, tested.
const drawn = (files) => (Array.isArray(files) ? files : []).filter((f) => f?.url && f.type !== "audio");
export const noticeFiles = (p) => [...new Set([p?.background_image, p?.background_video, p?.background_audio, ...drawn(p?.files).map((f) => f.url)].filter(Boolean))];

// The library's rows, those naming a file that is gone with it in `gone`.
// `states`: cultoLooks.js fileStates; one still coming or not looked at yet
// is not gone. The same row (and list) when there is nothing to say.
export function markNotices(pieces, states) {
    let some = false;
    const out = (pieces || []).map((p) => {
        const gone = noticeFiles(p).filter((url) => states.get(url) === "missing");
        some = some || gone.length > 0;
        return gone.length ? { ...p, gone } : p;
    });
    return some ? out : pieces;
}

// A row as it goes on air -> { item, missing }. What covers the screen is its
// Sequência or its clip; with neither, its picture.
export function noticeHere(row) {
    const { gone, ...item } = row || {};
    if (!gone?.length) return { item: gone ? item : row, missing: false };
    const here = (url) => Boolean(url) && !gone.includes(url);
    const files = Array.isArray(item.files) ? item.files.filter((f) => here(f?.url)) : item.files;
    const covers = item.background_video || drawn(item.files).length;
    const heard = item.background_audio && !here(item.background_audio) ? { ...item, background_audio: "" } : item;
    return {
        item: files?.length === item.files?.length ? heard : { ...heard, files },
        missing: covers ? !here(item.background_video) && !drawn(files).length : !here(item.background_image) && Boolean(item.background_image),
    };
}
export const noticeGone = (row) => noticeHere(row).missing;
