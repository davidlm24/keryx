// A file the GERAR attached to a request, handed over by the main process
// (electron/gerarFiles.cjs): its Media row, made once — the same file comes
// again when the first answer was late, and is known by its file_url — and
// the first video or audio tied to the pedido that has none. The row is made
// before its codec is read (a HEVC one wears its mark), so a slow file is
// never made twice. `media`: the Media entity; `tie(pedido, mediaId)`;
// `codecOf(url)`: the codec's fields | null. Tested.
// -> { key: the attachment, id: the row } | null (not a file of the Mídia).
import { gerarMediaRow } from "./gerarImport.js";

export async function importGerarFile(it, { base = "", pedidos = [], media, tie, codecOf }) {
    const fileUrl = `${base}${it.fileName}`;
    const fields = gerarMediaRow({ name: it.name, fileUrl }, pedidos[0]);
    if (!fields) return null;
    const have = await media.filter({ file_url: fileUrl });
    let row = Array.isArray(have) ? have[0] : null;
    if (!row) {
        row = await media.create(fields);
        const codec = row?.id && fields.type === "video" ? await codecOf(fileUrl).catch(() => null) : null;
        if (codec) await media.update(row.id, codec);
    }
    if (!row?.id) return null;
    if (fields.type === "video" || fields.type === "audio") {
        for (const p of pedidos) if (!p.mediaId && !p.songId) await tie(p, row.id);
    }
    return { key: String(it.attachmentId || ""), id: row.id };
}
