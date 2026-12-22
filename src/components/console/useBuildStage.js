import { chooseSongVersion } from "@/components/console/chooseSongVersion";
// A Setlist item as a stage: the row it points at, with the item's id in its
// ref (what Pôr na prévia and Enviar ao ar take). Shared by the console and a
// Setlist in a window of its own (PanelPage.jsx, "Painéis em janela").
import { useCallback } from "react";
import { keryx } from "@/api/keryxClient";
import { stageFromSong, stageFromPassage, stageFromMedia, stageFromPiece, stageFromMaterial, stageFromText, stageFromTool } from "@/lib/console/stage";
import { mediaOfFile, songForTake } from "@/lib/console/mediaTakes";
import { goneSay } from "@/lib/console/cultoFiles";

export function useBuildStage({ serviceId, themes, fitFor, loaded, songs = [], media = [], pieces = [], materialMedia = media }) {
    return useCallback(async (item, index, { interactive = true } = {}) => {
        const ref = { serviceItemId: item.id, serviceItemIndex: index, serviceId };
        const type = String(item.type || "").toUpperCase();
        if (["SONG", "AUDIO", "VIDEO", "MATERIAL"].includes(type) && (loaded?.songs === false || loaded?.media === false)) {
            throw new Error("Aguarde a leitura das músicas e dos arquivos.");
        }
        if (type === "SECTION") throw new Error(`"${item.title}" é uma seção da setlist.`);
        // The row it points at; one deleted meanwhile is said by the item's name.
        const rowOf = (entity) => keryx.entities[entity].get(item.contentId).catch((err) => { throw err?.status === 404 ? new Error(goneSay(item)) : err; });
        if (type === "MATERIAL") { const s = stageFromMaterial(await rowOf("BibleMaterial"), materialMedia); return { ...s, args: { ...s.args, ref: { ...(s.args.ref || {}), ...ref } } }; }
        if (type === "ANNOUNCEMENT" && item.contentId) { const s = stageFromPiece(pieces.find((entry) => entry.id === item.contentId) || await rowOf("CommunicationVideo")); return { ...s, args: { ...s.args, ref } }; }
        if (type === "SONG") {
            const song = songs.find((entry) => entry.id === item.contentId) || await rowOf("Song");
            // The version of its playback this item picked (ServiceItem.take_id; none = the default).
            const file = item.take_id ? mediaOfFile(media, song?.audio_url) : null;
            return stageFromSong(file ? songForTake(song, file, item.take_id) : song, ref, themes);
        }
        if (type === "BIBLE") return stageFromPassage(await rowOf("BiblePassage"), ref);
        // A PDF's presentation keeps its own ref (mediaId: the lists mark it on air).
        if (["VIDEO", "IMAGE", "PDF", "POWERPOINT", "AUDIO"].includes(type)) {
            const row = media.find((entry) => entry.id === item.contentId) || await rowOf("Media");
            const s = stageFromMedia(row, { songs, themes, ref, takeId: item.take_id || "" });
            if (s.versions) {
                if (!interactive) throw new Error(s.blocked);
                const chosen = await chooseSongVersion(s);
                if (!chosen) throw new Error("Escolha cancelada.");
                await keryx.entities.ServiceItem.update(item.id, { type: "SONG", contentId: chosen.id.slice(5), title: chosen.title });
                return chosen;
            }
            return { ...s, args: { ...s.args, ref: { ...(s.args.ref || {}), ...ref } } };
        }
        if (type === "TIMER") { const s = stageFromTool("timer", { seconds: item.duration || 300 }); return { ...s, args: { ...s.args, ref } }; }
        const s = stageFromText(item.title || "Texto", item.notes || item.title || "", fitFor("text"));
        return { ...s, args: { ...s.args, ref } };
    }, [serviceId, themes, fitFor, loaded?.songs, loaded?.media, songs, media, pieces, materialMedia]);
}
