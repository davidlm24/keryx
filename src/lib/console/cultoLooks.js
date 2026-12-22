// The files a culto puts on the screens besides its items' own (cultoFiles.js):
// its avisos' pictures, videos and sounds, its materials', the papel de
// parede, the Tela ociosa's picture, the themes' backgrounds and the church's
// logo. Any of them gone was drawn black, and both checks before the service
// said all was well (audit 2026-12-21, DEZ-371). Pure: the console judges
// them by the rows it holds and asks only for the addresses no row has
// (useCultoLooks, useConsoleData.js).
import { isLocalMedia } from "./cultoFiles.js";
import { filesOfMedia, takesOf } from "./mediaTakes.js";
import { materialFile } from "./materialFile.js";
import { bgSpec } from "./backgroundSpec.js";
import { serviceFundo, churchFundo } from "./defaultFundo.js";
import { isConsoleSetlist } from "./consoleSetlist.js";
import { themeForKind, themeName, THEME_KINDS } from "./themes.js";
import { idleLookOf, idleMedia } from "../../../shared/idleLook.mjs";

// Every file of this computer a row names, once each (never a still: a video
// goes on air without it).
const SKIP = new Set(["thumbnail_url", "poster"]);
export function localFiles(value, found = new Set(), depth = 0) {
    if (typeof value === "string") { if (isLocalMedia(value)) found.add(value); }
    else if (value && typeof value === "object" && depth < 8) for (const [k, v] of Object.entries(value)) if (!SKIP.has(k)) localFiles(v, found, depth + 1);
    return [...found];
}

const CFG = (id) => ({ kind: "settings", id, label: "Configurações" });

// -> [{ title, urls, action? }], only the ones that name a file. `ids`: the
// church's themes per kind (themeForKind), `themeId` the theme in use, `media` the library's
// rows: a material is judged by the file it plays now, not the address it kept.
export function cultoLooks({ items = [], pieces = [], materials = [], media = [], service = null, user = null, themes = [], ids = {}, themeId = null } = {}) {
    const out = [];
    const add = (title, value, action) => { const urls = localFiles(value); if (urls.length) out.push({ title, urls, ...(action ? { action } : {}) }); };
    const seen = new Set();
    for (const it of items) {
        const type = String(it?.type || "").toUpperCase();
        const list = type === "ANNOUNCEMENT" ? pieces : type === "MATERIAL" ? materials : null;
        const row = list && !seen.has(it.contentId) ? list.find((r) => r.id === it.contentId) : null;
        if (!row) continue;
        seen.add(row.id);
        if (type === "ANNOUNCEMENT") add(`aviso “${row.title || it.title || ""}”`, row, { kind: "notice", id: row.id, label: "Abrir o aviso" });
        else {
            const now = materialFile(row, media);
            add(`material “${row.title || it.title || ""}”`, now ? { ...row, video_url: now.file_url, image_url: now.file_url } : row);
        }
    }
    const own = serviceFundo(service);
    const church = churchFundo(user);
    if (own) add(`papel de parede ${isConsoleSetlist(service) ? "da Setlist" : "do culto"}`, own.value, { kind: "planner", label: "Planejar o culto" });
    else if (church) add("papel de parede da igreja", church.value, CFG("culto"));
    // The Tela ociosa only shows with no papel de parede.
    else add("Tela ociosa", idleMedia(idleLookOf(user?.idle_look))?.value, CFG("fundos"));
    for (const theme of new Set(THEME_KINDS.map(([kind]) => themeForKind(themes, kind, ids, themeId)).filter(Boolean))) add(`fundo do tema “${themeName(theme)}”`, bgSpec(theme)?.value, CFG("fundos"));
    add("logo da igreja", user?.logo_url, CFG("igreja"));
    return out;
}

// What is known of each address, from rows as useMediaFiles marks them:
// url -> "missing" | "syncing" | "here"; one not answered yet is not in it.
export function fileStates(rows) {
    const map = new Map();
    const put = (url, r) => { if (url && (r.syncing || r.missing !== undefined) && !map.has(url)) map.set(url, r.syncing ? "syncing" : r.missing ? "missing" : "here"); };
    for (const row of rows || []) {
        put(row.file_url, row);
        for (const t of takesOf(row)) put(t.file_url, t);
    }
    return map;
}

// Whether an address is known not to be on this computer, gone or still
// coming by the sync: a papel de parede there is black on the screens, and
// stays black when it arrives (nothing asks for the same address again), so
// it gives way until it is here (defaultFundo.js). Never one nobody looked at.
export const notHere = (states) => (url) => ["missing", "syncing"].includes(states.get(url));

// Whether it is only still coming (fundoWaits: the one before may stay).
export const stillComing = (states) => (url) => states.get(url) === "syncing";

// The addresses no row of the library holds: the ones to ask the disk for.
export function looseFiles(looks, rows) {
    const known = new Set((rows || []).flatMap((m) => filesOfMedia(m)));
    return [...new Set(looks.flatMap((l) => l.urls))].filter((url) => !known.has(url));
}

// Each look with its `state`: "missing" when a file of it is gone, "syncing"
// when one is still coming, else "here" (never a guess before the answer).
export const judgeLooks = (looks, states) => looks.map((l) => {
    const are = l.urls.map((url) => states.get(url));
    return { ...l, state: are.includes("missing") ? "missing" : are.includes("syncing") ? "syncing" : "here" };
});
