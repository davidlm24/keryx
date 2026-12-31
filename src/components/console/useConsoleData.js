import { playbackItems, songsForPlayback } from "@/lib/console/videoSound";
import { filesOfMedia, takesHere } from "@/lib/console/mediaTakes";
import { materialUrl } from "@/lib/console/materialFile";
import { pageFile, pagesGone } from "@/lib/presentation";
import { isLocalMedia, askedWhile, comingFiles, markLost } from "@/lib/console/cultoFiles";
import { markNotices, noticeFiles } from "@/lib/console/noticeFiles";
import { cultoLooks, localFiles, fileStates, looseFiles, judgeLooks, notHere, stillComing } from "@/lib/console/cultoLooks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { keryx } from "@/api/keryxClient";
import { remember, forget, localId, sameAnswer } from "@/lib/console/outputs";
import { bundledBackgrounds } from "@/lib/backgrounds";
import { useOutputLooks } from "@/hooks/useOutputPref";
import { backgroundList, sourceOf } from "@/lib/console/backgroundPrefs";
import { tileUrl } from "@/lib/mediaPoster";
import { useUser } from "@/hooks/useUser";
import { usePendingMedia } from "@/hooks/usePendingMedia";
import { useFontRows } from "@/hooks/useFonts";
import { isFontMedia, fontFamilies } from "@/lib/fonts";
import { visibleService } from "@/lib/console/consoleSetlist";
import { followList, followSetlists } from "@/lib/console/listCache";
import { plannedCultos, unsureCultos } from "@/lib/console/bulkDelete";

// What the console reads: the library (songs, media, communication pieces),
// the services and the chosen service's items, the themes. Each list follows
// its table through keryx.entities.<Name>.subscribe. Nothing here writes.

// No initialData: with a staleTime, an empty initial list would count as
// fresh data and never be fetched.
const EMPTY = [];
// The changes go into the list as they come (listCache.js): it is read whole
// again only for a burst (an import, a sync's first pass).
const useList = (name, [sort] = []) => {
    const client = useQueryClient();
    useEffect(() => followList(client, name, (cb) => keryx.entities[name].subscribe(cb), sort), [name, sort, client]);
    const q = useQuery({ queryKey: ["console", name], queryFn: () => keryx.entities[name].list(sort), staleTime: 60_000 });
    return { ...q, data: q.data ?? EMPTY };
};

// Which media files are on disk (desktop): a row whose file is gone gets
// missing: true (the console warns before sending it), and every row its size.
// A file the sync has not brought yet (usePendingMedia) is missing too, with
// syncing: true — the lists say "Baixando…", not "Arquivo não encontrado" —
// and a video's still not here yet is posterSyncing (no broken picture).
function useMediaFiles(rows) {
    // Every file of a row: one that holds several versions (mediaTakes.js)
    // gets each of them marked, so a Setlist item on a version not here yet
    // is refused like any missing file (a song's lyrics go without it).
    // And a PDF's first page: pictures gone are made again (presentation.js pagesGone).
    const urls = useMemo(() => [...new Set(rows.flatMap((m) => [...filesOfMedia(m), pageFile(m)]).filter(Boolean))], [rows]);
    const key = useMemo(() => urls.join("|"), [urls]);
    const pending = usePendingMedia();
    const client = useQueryClient();
    // A file that arrives is on disk now: ask again.
    const seen = useRef(pending);
    useEffect(() => {
        if (seen.current === pending) return;
        seen.current = pending;
        client.invalidateQueries({ queryKey: ["console", "mediaFiles"] });
    }, [pending, client]);
    const info = useQuery({
        queryKey: ["console", "mediaFiles", key],
        queryFn: async () => {
            const asked = keryx.pendingMedia.current();
            return askedWhile(await keryx.integrations.Core.FileInfo({ urls }), asked);
        },
        enabled: urls.length > 0,
        staleTime: 30_000,
        // A file added or taken out asks for the whole list again: what is
        // known of the others holds meanwhile (a playback that is gone read
        // as here for a moment, and a papel de parede gone went back up).
        placeholderData: (was) => was,
    }).data;
    return useMemo(() => {
        const coming = comingFiles(info, pending);
        return rows.map((m) => {
            const i = info?.[m.file_url];
            const syncing = coming.has(m.file_url);
            const posterSyncing = Boolean(m.thumbnail_url) && pending.has(m.thumbnail_url);
            const takes = takesHere(m, info, coming);
            const pagesMissing = pagesGone(m, info, coming);
            if (!i && !syncing && !posterSyncing && !takes) return m;
            return {
                ...m,
                ...(i ? { missing: !i.exists, size: i.size } : {}),
                ...(syncing ? { missing: true, syncing: true } : {}),
                ...(posterSyncing ? { posterSyncing: true } : {}),
                ...(pagesMissing ? { pagesMissing: true } : {}),
                ...(takes ? { takes } : {}),
            };
        });
    }, [rows, info, pending]);
}

// What the culto puts on the screens besides its items' own files, each
// judged (cultoLooks.js), and whether an address is known not to be here (the
// papel de parede gives way, defaultFundo.js). `media`: the Mídia and the
// fundos in one list (an item may name either). `library`: useLibrary's.
export function useCultoLooks({ items, service, user, ids, themeId, library }) {
    const { media, backgroundMedia, pieces, materials, themes } = library;
    const rows = useMemo(() => [...media, ...backgroundMedia], [media, backgroundMedia]);
    const looks = useMemo(() => cultoLooks({ items, pieces, materials, media: rows, service, user, themes, ids, themeId }), [items, pieces, materials, rows, service, user, themes, ids, themeId]);
    // The church's papel de parede too, while the culto has its own: it is the one that takes its place.
    const loose = useMemo(() => looseFiles([...looks, { urls: localFiles([user?.default_background, user?.standby_background]) }], rows).map((file_url) => ({ file_url })), [looks, rows, user]);
    const checked = useMediaFiles(loose);
    const states = useMemo(() => fileStates([...rows, ...checked]), [rows, checked]);
    return useMemo(() => ({ looks: judgeLooks(looks, states), gone: notHere(states), coming: stillComing(states), media: rows }), [looks, states, rows]);
}

// The projection themes (the same list and cache as useLibrary's).
export const useThemes = () => useList("ProjectionTheme", ["name"]).data;
// The Mídia's rows and the songs as they are stored (the same lists and cache
// too): where a file or a song's playback starts, for a Desfazer (useConsole.js).
export const useMediaRows = () => useList("Media", ["-created_date"]).data;
export const useSongRows = () => useList("Song", ["title"]).data;
// The service templates (their look: papel de parede and theme, serviceLook.js).
export const useServiceTemplates = () => useList("ServiceTemplate", ["name"]).data;
// The cultos (the same list and cache as useRundown's), and whether the list
// has been read: Planejar o culto's tabs close only for a culto really gone
// (a failed read is an empty list, never "every culto was deleted").
export function useServices() {
    const q = useList("Service", ["-date"]);
    return { services: q.data, loaded: q.isSuccess };
}

// The cultos without the GERAR's that nobody planned here (plannedCultos): what
// Duplicar copies from and what Relatórios counts. All of them while it reads.
// It hears the items by itself: a page in a window of its own has no useRundown.
// And its key is not under "serviceItems", which is read again at every item.
export function usePlannedCultos(services, sent) {
    const client = useQueryClient();
    const ids = useMemo(() => unsureCultos(services, sent), [services, sent]);
    const queryKey = ["console", "plannedCultos", ids];
    const asked = useRef(queryKey);
    asked.current = queryKey;
    useEffect(() => followSetlists(client, () => asked.current, (cb) => keryx.entities.ServiceItem.subscribe(cb)), [client]);
    const { data: held } = useQuery({
        queryKey,
        queryFn: async () => [...new Set((await keryx.entities.ServiceItem.filter({ serviceId: { $in: ids } })).map((it) => it.serviceId))],
        enabled: ids.length > 0,
        // One culto more or less asks again: what is known of the others holds meanwhile.
        placeholderData: (was) => was,
    });
    return useMemo(() => (held ? plannedCultos(services, held, sent) : services), [services, held, sent]);
}

// Mídia and the background library are separate (owner's decision
// 2026-10-13): files sent as backgrounds are Media rows of category
// "background", listed only in the background library (useBackgrounds);
// `media` is everything else — the Biblioteca's Imagens and Vídeos, the
// media library, the aviso and layout editors. The church's fonts (Rodada
// HF1, category "font", src/lib/fonts.js) are out of every media list the
// same way: the Editor de temas' Fonte picker and Configurações › Temas e
// fundos › Fontes da igreja list them (useChurchFonts).
export const isBackgroundMedia = (m) => m?.category === "background";

// The church's fonts with their files' state (missing, syncing, size):
// the families for the picker and the settings list, and the rows for the
// copy (findFontRow). The rows themselves come from the same query every
// window has (useFontRows, src/hooks/useFonts.js).
export function useChurchFonts() {
    const rows = useMediaFiles(useFontRows());
    return useMemo(() => ({ rows, families: fontFamilies(rows) }), [rows]);
}

// A list has answered (or failed): before that, an empty list is not
// "nothing yet" and the Biblioteca shows no empty state (POL-03).
const answered = (q) => !q.isPending;

export function useLibrary() {
    const songsQ = useList("Song", ["title"]);
    const materialsQ = useList("BibleMaterial", ["-created_date"]);
    const materials = materialsQ.data;
    const mediaQ = useList("Media", ["-created_date"]);
    const piecesQ = useList("CommunicationVideo", ["title"]);
    const allMedia = useMediaFiles(mediaQ.data);
    // Older songs can point to an imported local file without a Media row, a
    // material's "Do computador…" makes none, and an aviso's picture may outlive its row.
    // Probe the actual file without adding phantom entries to the library.
    const orphanFiles = useMemo(() => {
        const known = new Set(allMedia.flatMap((m) => filesOfMedia(m)));
        const urls = new Set([...songsQ.data.map((s) => s.audio_url), ...materials.map(materialUrl), ...piecesQ.data.flatMap(noticeFiles)].filter((url) => isLocalMedia(url) && !known.has(url)));
        return [...urls].map((file_url) => ({ file_url }));
    }, [songsQ.data, materials, piecesQ.data, allMedia]);
    const checkedFiles = useMediaFiles(orphanFiles);
    const songs = useMemo(() => songsForPlayback(songsQ.data, [...allMedia, ...checkedFiles]), [songsQ.data, allMedia, checkedFiles]);
    const media = useMemo(() => songsQ.isPending ? EMPTY : allMedia.filter((m) => !isBackgroundMedia(m) && !isFontMedia(m)), [allMedia, songsQ.isPending]);
    const backgroundMedia = useMemo(() => allMedia.filter(isBackgroundMedia), [allMedia]);
    // Where the Escola's materials find their file (materialFile.js).
    const materialMedia = useMemo(() => [...media, ...backgroundMedia, ...checkedFiles], [media, backgroundMedia, checkedFiles]);
    // An aviso naming a file that is gone: what is said, and what goes on air (noticeFiles.js).
    const pieces = useMemo(() => markNotices(piecesQ.data, fileStates([...allMedia, ...checkedFiles])), [piecesQ.data, allMedia, checkedFiles]);
    const themes = useList("ProjectionTheme", ["name"]).data;
    const alertPresets = useList("AlertPreset", ["created_date"]).data;
    const timerPresets = useList("TimerPreset", ["minutes"]).data;
    const loaded = { songs: answered(songsQ), media: answered(mediaQ) && answered(songsQ), pieces: answered(piecesQ) };
    // Really read: a list that failed is empty too, and nothing is "gone" by it (goneItems).
    const read = { songs: songsQ.isSuccess, media: mediaQ.isSuccess && songsQ.isSuccess, pieces: piecesQ.isSuccess, materials: materialsQ.isSuccess };
    return { songs, rawSongs: songsQ.data, media, backgroundMedia, pieces, themes, materials, materialMedia, alertPresets, timerPresets, loaded, read };
}

// Every background the galleries can offer, with the church's settings
// (BackgroundPref, src/lib/console/backgroundPrefs.js): the ones that ship
// with KERYX by factory category, then the church's own backgrounds (Media
// rows of category "background": sent or brought in through the library).
const BUNDLED = bundledBackgrounds();
// Whether the church wants the planned hours (each item's and "termina às",
// setlist.js plan) and the forecast of the service's end and the delay
// ("termina ~", "passou N min"): Configurações › Culto, off by default.
export function useShowForecast() {
    return useUser((u) => u?.show_forecast === true);
}

export function useBackgroundPrefs() {
    return useList("BackgroundPref", []).data;
}
// The same, and whether it was read: before that the empty list is no change
// of anyone's settings. `asked`: read, or it failed.
export function useBackgroundSettings() {
    const q = useList("BackgroundPref", []);
    return { prefs: q.data, read: q.isSuccess, asked: answered(q) };
}
export function useBackgrounds() {
    const lib = useLibrary();
    const prefs = useBackgroundPrefs();
    // Before the libraries were separate, the Mídia's pictures were the
    // backgrounds: one the church set up as a background (it has a
    // BackgroundPref row) stays in the background library too.
    // Its origin says how it leaves the library (backgroundActions).
    const media = useMemo(() => {
        const set = new Set(prefs.map((p) => p?.source).filter(Boolean));
        return [...lib.backgroundMedia.map((m) => [m, "own"]), ...lib.media.filter((m) => set.has(sourceOf(m.file_url))).map((m) => [m, "media"])];
    }, [lib.backgroundMedia, lib.media, prefs]);
    return useMemo(() => {
        // A file the sync is still bringing stays listed (the tile says Baixando…),
        // and one that is gone too (Arquivo não encontrado, with Localizar…).
        const of = (type) => media.filter(([m]) => m.type === type && m.file_url && !(type === "video" && /youtu/.test(m.file_url)))
            .map(([m, origin]) => ({ id: m.id, url: m.file_url, title: m.title, origin, thumb: m.type === "image" ? tileUrl(m) : null, missing: Boolean(m.missing && !m.syncing) }));
        return backgroundList({ bundled: BUNDLED, images: of("image"), videos: of("video"), prefs });
    }, [media, prefs]);
}

// The services, newest first, the one every console shows (the church's
// active culto, else the shared Setlist: consoleSetlist.js) and its items.
export function useRundown(activeId, library) {
    const client = useQueryClient();
    const servicesQ = useList("Service", ["-date"]);
    const services = servicesQ.data;
    const view = useMemo(() => visibleService(services, activeId), [services, activeId]);
    const serviceId = view.service?.id || null;
    useEffect(() => keryx.entities.ServiceItem.subscribe(() => client.invalidateQueries({ queryKey: ["console", "serviceItems"] })), [client]);
    const itemsQ = useQuery({
        queryKey: ["console", "serviceItems", serviceId],
        queryFn: () => keryx.entities.ServiceItem.filter({ serviceId }, "order"),
        enabled: Boolean(serviceId),
    });
    const items = itemsQ.data ?? EMPTY;
    // The Setlist's empty state waits for the services and its items (POL-03).
    const loaded = answered(servicesQ) && (!serviceId || answered(itemsQ));
    const shown = useMemo(() => items.filter((i) => i.enabled !== false).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [items]);
    const { songs, media, backgroundMedia, pieces, materials } = library;
    const { songs: songsRead, media: mediaRead, pieces: piecesRead, materials: materialsRead } = library.read;
    const resolved = useMemo(() => markLost(playbackItems(shown, media, songs), {
        songs, media: [...media, ...backgroundMedia], pieces, materials, read: { songs: songsRead, media: mediaRead, pieces: piecesRead, materials: materialsRead },
    }), [shown, songs, media, backgroundMedia, pieces, materials, songsRead, mediaRead, piecesRead, materialsRead]);
    return { services, view, items: resolved, loaded };
}

// The team's chat and song requests of the chosen culto (ServiceMessage,
// Rodada Q), in the order they came: Pedidos e chat lists them.
export function useServiceMessages(serviceId) {
    const client = useQueryClient();
    useEffect(() => keryx.entities.ServiceMessage.subscribe(() => client.invalidateQueries({ queryKey: ["console", "serviceMessages"] })), [client]);
    const q = useQuery({
        queryKey: ["console", "serviceMessages", serviceId],
        queryFn: () => keryx.entities.ServiceMessage.filter({ serviceId }, "sentAt"),
        enabled: Boolean(serviceId),
    });
    return serviceId ? q.data ?? EMPTY : EMPTY;
}

// The outputs: the windows the main process places (desktop) and the
// screens on the church network (each says which page it shows;
// electron/lan.cjs). Polled, since window state has no event. The session
// memory (src/lib/console/outputs.js) keeps the ones that dropped, so a
// screen that leaves shows as Desconectada instead of vanishing.
export function useOutputs() {
    const [local, setLocal] = useState({ displays: [], outputs: [] });
    const [seen, setSeen] = useState({});
    // The pages a network screen may show, with the operator's names (the
    // Saídas rows' "Mostra ▾", 2026-11-15).
    const [netScreens, setNetScreens] = useState([]);
    // The operator's own names (Telas e saídas › Ajustes) go onto every row
    // here, so the popover, the banner and Verificar all say them.
    const look = useOutputLooks();
    const lookRef = useRef(look);
    lookRef.current = look;
    const readRef = useRef(null);
    useEffect(() => {
        const bridge = window.keryxDesktop;
        if (!bridge) return undefined;
        let alive = true;
        // The bridge answers { data, error }; data = { displays, outputs }.
        // Both reads land before the memory is updated, so a window and the
        // network are judged from the same poll.
        const read = async () => {
            const [d, n] = await Promise.all([
                bridge.displays.list().catch(() => null),
                bridge.network ? bridge.network.call("info").catch(() => null) : null,
            ]);
            if (!alive) return;
            const name = (path, fallback) => (path && lookRef.current(path).custom) || fallback;
            const data = d?.data ? { ...d.data, outputs: (d.data.outputs || []).map((o) => ({ ...o, label: name(o.key, o.label) })) } : null;
            // The same answer keeps the old object: no re-render every 5 s.
            if (data) setLocal((prev) => (sameAnswer(prev, data) ? prev : data));
            const clients = n?.data ? (n.data.clients || []).map((cl) => ({ ...cl, label: name(cl.screen, cl.label) })) : null;
            if (n?.data?.screens) {
                const list = n.data.screens.map((s) => ({ path: s.path, label: name(s.path, s.label) }));
                setNetScreens((prev) => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
            }
            // A removed output leaves the session memory too: a window closed
            // by removal is no "Fechada" nag, and re-adding starts clean.
            setSeen((prev) => {
                const outs = data ? data.outputs : [];
                let next = remember(prev, { outputs: outs.filter((o) => !o.removed), clients }, Date.now());
                for (const o of outs) if (o.removed) next = forget(next, localId(o.key));
                return next;
            });
        };
        readRef.current = read;
        read();
        const id = setInterval(read, 5000);
        return () => { alive = false; readRef.current = null; clearInterval(id); };
    }, []);
    // Opening or closing an output reads again at once: waiting for the next
    // poll left the Saídas switch up to 5 s behind the window.
    const refresh = useCallback(() => readRef.current?.(), []);
    // The shape Verificar and the player use: one entry per network screen,
    // online or not (lastSeen: when it dropped).
    const network = useMemo(() => Object.values(seen).filter((v) => v.kind === "net").map((v) => ({
        id: v.key,
        name: v.name,
        ip: v.ip,
        kind: /iPad|Tablet|Android(?!.*Mobile)/i.test(v.agent || "") ? "tablet" : "tv",
        online: !v.droppedAt,
        lastSeen: v.droppedAt,
        role: v.screen === "/VideoProjection" ? "media" : "lyrics",
    })), [seen]);
    const forgetOutput = useCallback((id) => setSeen((prev) => forget(prev, id)), []);
    // "Mostra ▾" (R1 = A): the screen with this id goes to `path` ("/" its
    // start page), now and whenever it connects again. -> the error message, or "".
    const showOnScreen = useCallback(async (id, path) => {
        const bridge = window.keryxDesktop;
        if (!bridge?.network) return "As telas na rede só funcionam no aplicativo.";
        const res = await bridge.network.call("screenShow", { id, path }).catch((err) => ({ error: { message: err?.message } }));
        if (res?.error) return res.error.message || "Não foi possível trocar a tela.";
        // The screen reloads on its new page and says so in a moment.
        setTimeout(() => readRef.current?.(), 1500);
        return "";
    }, []);
    return { displays: local.displays, outputs: local.outputs, network, seen, forgetOutput, refresh, netScreens, showOnScreen };
}
