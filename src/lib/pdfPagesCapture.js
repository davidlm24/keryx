import { keryx } from "@/api/keryxClient";
import { needsPages, pageScale } from "@/lib/presentation";
import { stillKey } from "@/lib/mediaPoster";
import { createKept, makePages } from "@/lib/pdfPages";
// The worker ships in the build (Vite copies it, ?url gives its address):
// no CDN, the console reads PDFs offline.
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// pdf.js is loaded the first time a PDF is read, never with the console.
let lib = null;
const pdfjs = () => {
    lib ||= import("pdfjs-dist").then((m) => {
        m.GlobalWorkerOptions.workerSrc = workerUrl;
        return m;
    });
    return lib;
};

// pdf.js's data files (character maps, standard fonts, image decoders and
// colour profiles), served at /pdfjs/ by the build and the dev server
// (vite.config.js, pdfjsAssets).
const assets = () => {
    const base = `${window.location.origin}/pdfjs/`;
    return { cMapUrl: `${base}cmaps/`, cMapPacked: true, standardFontDataUrl: `${base}standard_fonts/`, wasmUrl: `${base}wasm/`, iccUrl: `${base}iccs/` };
};

const jpeg = (canvas) => new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Sem imagem da página."))), "image/jpeg", 0.9);
});

// Each page of a PDF (its bytes) as a JPEG about 1920 px wide, one at a
// time, on a white page as printed: onCount(total) first, then
// onPage({ n, total, blob, w, h }) for each from page `from` on, awaited before
// the next (false = stop there).
export async function renderPdfPages(data, { from = 1, onCount, onPage } = {}) {
    const { getDocument } = await pdfjs();
    const task = getDocument({ data, ...assets() });
    try {
        const doc = await task.promise;
        const total = doc.numPages;
        onCount?.(total);
        for (let n = from; n <= total; n++) {
            const page = await doc.getPage(n);
            const size = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: pageScale(size.width, size.height) });
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(viewport.width));
            canvas.height = Math.max(1, Math.round(viewport.height));
            // "print": the page as a document, drawn straight through. The
            // display intent paces itself on requestAnimationFrame, which stops
            // while the console is minimized or hidden (the pages never came).
            const drawing = page.render({ canvas, viewport, intent: "print", background: "#ffffff" });
            // And it never lets go of the thread by itself: a heavy page held
            // the console long enough to be taken for frozen (DEZ-359).
            drawing.onContinue = (go) => setTimeout(go, 0);
            await drawing.promise;
            const blob = await jpeg(canvas);
            const w = canvas.width;
            const h = canvas.height;
            // Let the pixels go before the next page (a long PDF on an old PC).
            canvas.width = 0;
            canvas.height = 0;
            page.cleanup();
            if (await onPage?.({ n, total, blob, w, h }) === false) break;
        }
    } finally {
        // The document, its worker and what it held go (pdf.js 6: the task's).
        await task.destroy();
    }
}

// A PDF row's pages saved as media files of their own (UploadFile: the
// adapter stores them as keryx-media://, never the http form) and listed in
// Media.pages, the first one as its thumbnail. onProgress({ done, total }).
// The pages of a try that failed are kept (pdfPages.js); `rest`: asked between
// pages, true leaves the others for later.
// -> the updated row, or null when it stopped to rest
export async function savePages(row, { onProgress, rest } = {}) {
    if (!needsPages(row)) return row;
    const res = await fetch(row.file_url);
    if (!res.ok) throw new Error("Não foi possível abrir o PDF.");
    const data = new Uint8Array(await res.arrayBuffer());
    const kept = createKept(window.localStorage);
    const pages = await makePages(row, {
        kept, rest, onProgress,
        render: (opts) => renderPdfPages(data, opts),
        upload: async (blob, n) => (await keryx.integrations.Core.UploadFile({ file: new File([blob], `${row.id || "pdf"}-pagina-${n}.jpg`, { type: "image/jpeg" }) })).file_url,
        alive: (url) => fetch(url, { method: "HEAD" }).then((r) => r.ok, () => false),
    });
    if (!pages) return null;
    const saved = await keryx.entities.Media.update(row.id, { pages, thumbnail_url: pages[0].url });
    kept.clear(stillKey(row));
    return saved;
}
