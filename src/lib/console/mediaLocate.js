// "Localizar…": a Mídia row whose file is gone gets another one. Pure, tested.
import { codecFields } from "../videoCodec.js";

// What was read from the old file goes with it: the still, the codec (the new
// file's, read now, else cleared for the backfill), a PDF's pages (the console
// makes them again: before, a presentation went on air with the lost file's,
// DEZ-375), and the length, when the new one's could be read.
export function locatedPatch(row, { file_url, codec = null, duration = 0 }) {
    return {
        file_url, thumbnail_url: "", video_codec: null, video_bit_depth: null, video_chroma: null, ...codecFields(codec),
        ...(row?.type === "pdf" ? { pages: [] } : {}),
        ...((row?.type === "video" || row?.type === "audio") && duration > 0 ? { duration } : {}),
    };
}

// What else named the lost file and names the one found (the store's relocate,
// DEZ-378), in the toast: the operator learns the aviso of Sunday used it.
const WHERE = [["Song", "música", "músicas"], ["CommunicationVideo", "aviso", "avisos"], ["BibleMaterial", "material", "materiais"], ["ProjectionTheme", "tema", "temas"], ["Service", "culto", "cultos"], ["ServiceTemplate", "modelo de culto", "modelos de culto"], ["OutputPref", "tela", "telas"]];
export function locatedSay(title, moved = {}) {
    const words = WHERE.filter(([k]) => moved[k]).map(([k, one, many]) => `${moved[k]} ${moved[k] === 1 ? one : many}`);
    const last = moved.User ? "nas Configurações" : words.pop();
    const list = [words.join(", "), last].filter(Boolean).join(" e ");
    const also = !list ? "" : ` Trocado também ${words.length || !moved.User ? "em " : ""}${list}.`;
    return `${title || "Arquivo"}: arquivo encontrado.${also}`;
}
