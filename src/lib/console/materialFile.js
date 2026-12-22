// The file of an Escola bíblica material (a video or a picture). The material
// keeps the address it was made with; the Mídia's row of that file is what
// knows it now: downloaded from YouTube since, on this computer or not, its
// Início, its default version (audit DEZ-338: the class saw no video offline,
// and a file that was gone went on air black). Pure, tested.
import { mediaOfFile } from "./mediaTakes.js";
import { youtubeRow } from "../mediaRepeats.js";

export const materialUrl = (m) => String((m?.type === "video" ? m.video_url : m?.type === "image" ? m.image_url : "") || "");

// The row an address names: by the file, else by the YouTube video.
export const rowOfAddress = (url, media) => mediaOfFile(media, url) || youtubeRow(url, media);

// The material's file as a Mídia row under the material's own id and name;
// null when it has none. `media`: the Mídia's rows and what the disk said of
// the files no row holds (useLibrary's materialMedia).
export function materialFile(m, media = []) {
    const url = materialUrl(m);
    if (!url) return null;
    return { type: m.type, file_url: url, ...rowOfAddress(url, media), id: m.id, title: m.title || "" };
}
