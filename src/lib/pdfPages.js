// Making a PDF's pages (pdfPagesCapture.js) without losing the ones made:
// Media.pages is only written after the last page, so a PDF that failed on
// page 90, or a console closed half way, left 89 pictures in the media folder
// that no row names, once more on every try (DEZ-095). The pages already
// saved are kept on this computer by row and file, and the next try goes on
// from the page after them. Pure (pdfPages.test.mjs).
import { stillKey } from "./mediaPoster.js";

const NAME = "keryx.pages.kept.v1";
const KEEP = 20; // files

// { read(key), write(key, pages), clear(key) } over localStorage: [{ file, w, h }].
export function createKept(storage, name = NAME) {
    const all = () => {
        try { const v = JSON.parse(storage.getItem(name) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
    };
    const save = (v) => { try { storage.setItem(name, JSON.stringify(Object.fromEntries(Object.entries(v).slice(-KEEP)))); } catch { /* no storage: from page 1 next time */ } };
    return {
        read: (key) => { const list = all()[key]; return Array.isArray(list) ? list.filter((p) => p?.file) : []; },
        write: (key, pages) => { const { [key]: _, ...rest } = all(); save({ ...rest, [key]: pages }); },
        clear: (key) => { const { [key]: _, ...rest } = all(); save(rest); },
    };
}

const fileOf = (url) => String(url || "").split("/").pop();

// The pages of a Media row, the ones kept first. render({ from, onCount,
// onPage }) draws from page `from` on and stops when onPage answers false;
// upload(blob, n) -> the picture's url; alive(url): that file is still there;
// rest(): called between pages, true = leave the others for later.
// -> [{ url, w, h }], or null when it stopped to rest.
export async function makePages(row, { render, upload, alive, kept, rest = () => false, onProgress }) {
    const key = stillKey(row);
    const folder = String(row.file_url || "").slice(0, -fileOf(row.file_url).length);
    let pages = kept.read(key).map(({ file, w, h }) => ({ url: folder + file, w, h }));
    if (pages.length && !(await alive(pages.at(-1).url))) pages = [];
    let count = 0;
    await render({
        from: pages.length + 1,
        onCount: (total) => { count = total; onProgress?.({ done: pages.length, total }); },
        onPage: async ({ n, total, blob, w, h }) => {
            pages.push({ url: await upload(blob, n), w, h });
            kept.write(key, pages.map((p) => ({ file: fileOf(p.url), w: p.w, h: p.h })));
            onProgress?.({ done: n, total });
            return n >= total || !rest();
        },
    });
    if (!pages.length) throw new Error("O PDF não tem páginas.");
    return pages.length < count ? null : pages;
}
