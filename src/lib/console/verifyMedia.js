import { linkNote } from "../youtubeLinks.js";
import { isYouTubeUrl } from "../../utils/youtube.js";

export function verifyMediaState(row, state) {
    if (!row) return { state: "miss", meta: "Item não encontrado na biblioteca." };
    if (row.syncing) return { state: "warn", meta: "Arquivo chegando pela sincronização · verifique de novo quando terminar." };
    if (row.missing) return { state: "miss", meta: "Arquivo não encontrado neste computador · abra a Mídia para localizar." };
    if (state === "net") return { state: "warn", meta: "Arquivo na internet · precisa de conexão durante o culto; acesso ao site não confirmado." };
    if (state === "ok") return { state: "ok", meta: "Arquivo encontrado neste computador." };
    return { state: "miss", meta: "Arquivo não encontrado neste computador." };
}

// One Setlist file (cultoFiles.js setlistFiles) as a line of Verificar tudo.
// `probe`: what its address answered ("ok", "miss", "net" for one outside this
// computer). -> { title, meta, state, net, action }: `net` counts among what
// needs the internet, `action` offers Abrir a Mídia.
export function mediaLine(file, probe, { online = true } = {}) {
    const { title, what, row } = file;
    const refused = linkNote(row);
    if (refused) return { title, meta: `Não toca pelo YouTube · ${refused}`, state: "miss", net: false, action: true };
    if (probe === "net" && !row?.missing) return { title, meta: `${what} · ${isYouTubeUrl(row?.file_url) ? "YouTube" : "na internet"} · precisa de internet durante o culto`, state: online ? "ok" : "warn", net: true, action: false };
    const r = verifyMediaState(row, probe);
    return { title, meta: what === "Playback" ? `${what} · ${r.meta}` : r.meta, state: r.state, net: false, action: r.state !== "ok" };
}

// What else the culto puts on the screens (cultoLooks.js, judged) as a line:
// an aviso's pictures, the papel de parede, a theme's background, the logo.
export function lookLine({ title, state }) {
    return {
        title: title.charAt(0).toUpperCase() + title.slice(1),
        ...(state === "missing" ? { state: "miss", meta: "Arquivo não encontrado neste computador." }
            : state === "syncing" ? verifyMediaState({ syncing: true }) : verifyMediaState({ missing: false }, "ok")),
    };
}
