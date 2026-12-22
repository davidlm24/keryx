// "Localizar…" of a Mídia row whose file is gone, the same in the Mídia and in
// the background library: the file picked takes its place, and every song,
// aviso, theme, culto… that names the lost one follows it (the store's
// relocate). Answers the new address. A row with versions is MediaTakes.jsx's.
import { keryx } from "@/api/keryxClient";
import { uploadFile, rememberMadeHere } from "@/lib/mediaImport";
import { mediaLength } from "@/lib/mediaLength";
import { locatedPatch, locatedSay } from "@/lib/console/mediaLocate";

export async function locateFile(m, file, say) {
    // A video that may freeze is refused here too (uploadFile).
    const { file_url, codec } = await uploadFile(file);
    const duration = m.type === "video" || m.type === "audio" ? await mediaLength(file_url) : 0;
    const patch = locatedPatch(m, { file_url, codec, duration });
    const { moved } = await keryx.entities.Media.relocate(m.id, patch, { from: m.file_url, to: file_url });
    // Its pages are made again now, with something on air too, as those of a PDF sent here.
    if (m.type === "pdf") rememberMadeHere(m.id);
    say(locatedSay(m.title, moved));
    return file_url;
}
