// A media file found again under another name (Localizar… copies the file in,
// and every copy gets a name of its own): every row that names the lost one
// names the new one, or the aviso, the theme and the papel de parede that used
// it went on over black while the Mídia said it was found (audit DEZ-378).
// The store runs it inside one transaction (store.cjs relocate). Pure.

// The media folder's file an address is, in the store's form or the pages'
// (an old row may have kept it), or null.
const mediaNameOf = (s) => (typeof s === "string" && /^(?:keryx-media:\/\/|https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/media\/)([^/?#]+)$/i.exec(s)?.[1]) || null;

// `value` with the address changed wherever it is; the same object when it is
// nowhere in it.
function swapped(value, file, to) {
    if (typeof value === "string") return mediaNameOf(value) === file ? to : value;
    if (!value || typeof value !== "object") return value;
    let out = value;
    for (const [k, v] of Object.entries(value)) {
        const next = swapped(v, file, to);
        if (next === v) continue;
        if (out === value) out = Array.isArray(value) ? [...value] : { ...value };
        out[k] = next;
    }
    return out;
}

// What changes in a row, or null. A Mídia row that played the lost file loses
// what was read from it (the still, the codec, a PDF's pages: the console reads
// the new one), and a version that had it loses its name (`title`: the file
// picked again is then known by its size, src/lib/mediaRepeats.js).
function relocated(entity, row, file, to) {
    const patch = {};
    for (const [k, v] of Object.entries(row)) {
        const next = swapped(v, file, to);
        if (next !== v) patch[k] = next;
    }
    if (!Object.keys(patch).length) return null;
    if (entity === "Media" && patch.file_url) Object.assign(patch, { thumbnail_url: "", video_codec: null, video_bit_depth: null, video_chroma: null, ...(row.pages?.length ? { pages: [] } : {}) });
    if (entity === "Media" && Array.isArray(patch.takes)) patch.takes = patch.takes.map((t, i) => (t === row.takes[i] ? t : { ...t, title: undefined }));
    return patch;
}

module.exports = { mediaNameOf, relocated };
