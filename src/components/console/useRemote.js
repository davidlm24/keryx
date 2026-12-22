import { useEffect, useRef } from "react";
import { keryx } from "@/api/keryxClient";
import { createRemoteRunner } from "@/lib/console/remoteRunner";
import { stageFromVerses, stageFromSong, stageFromMedia, stageFromPiece, stageFromMaterial, stageFromTool } from "@/lib/console/stage";
import { LOCKED_SAY } from "@/components/console/useConsole";
import { reportedDuration } from "@/components/console/meterStore";
import { installedVersions } from "@/lib/bibleText";
import { getPrefs } from "@/hooks/useUser";
import { useOutputPref } from "@/hooks/useOutputPref";
import { pagesProgressOf } from "@/hooks/usePagesBackfill";
import { youtubeTitle } from "@/lib/console/youtubeTitle";
import { moveToIndex } from "@/lib/console/dropOrder";
import { placesOf, savePlaces } from "@/lib/console/setlistOrder";

const STAGES = { song: stageFromSong, media: stageFromMedia, piece: stageFromPiece, material: stageFromMaterial, verses: stageFromVerses, tool: stageFromTool };

// Controle remoto (a phone, electron/lan.cjs): the commands main relays
// (`keryx:remote`, { id, action, args, v, role, at }) run through createRemoteRunner
// (remoteRunner.js) with the console's latest state — this render's lists
// through a ref, what is on air from the live client itself — and each
// answer goes back to the phone.
export function useRemote({ c, data, service, items, kept, rows, prefs, playerPick, sendStage, buildStage, referenceVerses, messages, ensureService, addPassage, addToSetlist, alertLeft }) {
    // The KERYX version (state.app: a change reloads the phone's page).
    const app = useRef("");
    // What the Projeção does not receive covers no slide there (coveredStep).
    const { pref: projPref } = useOutputPref("/Projection");
    const deps = useRef(null);
    deps.current = {
        // What main holds (in training the console shows its copy): the phones
        // read the real air, and nothing they send is run while training.
        live: () => keryx.live.real?.() || keryx.live.current() || c.cur,
        training: () => Boolean(keryx.live.training?.()),
        now: () => keryx.live.now(),
        lockedSay: LOCKED_SAY,
        service, items, kept, rows, prefs, projPref, playerPick, alertLeft,
        songs: data.songs, media: data.media, pieces: data.pieces, materials: data.materials, themes: data.themes,
        alertPresets: data.alertPresets, timerPresets: data.timerPresets, loaded: data.loaded,
        app: () => app.current,
        bible: async () => ({ version: getPrefs().bible_version || "", installed: Object.keys(await installedVersions()) }),
        reportedDuration,
        // How far each PDF's pages are: the phone says "Preparando páginas 3/12".
        progressOf: pagesProgressOf,
        callOp: c.callOp, liveOp: c.liveOp, clearText: c.clearText, say: c.say, end: c.end,
        // Desfazer of the last Encerrar, whatever the console's toast says now.
        undo: c.undoAir,
        sendStage, buildStage, ask: c.ask, mayGo: c.mayGo,
        // A 2ª versão that comes late is left out: it may not hold the passage.
        referenceVerses: (ref, version) => referenceVerses(ref, version, { pairMs: 2500 }),
        // A passage from the phone is cut by the Bíblia theme's measure too.
        stages: { ...STAGES, media: (row, options = {}) => stageFromMedia(row, { ...options, songs: data.songs, themes: data.themes }), material: (row) => stageFromMaterial(row, data.materialMedia), verses: (a) => stageFromVerses({ ...a, fit: a.fit ?? c.fitFor?.("bible", a.pair ? (prefs.bible_pair === "stack" ? "stack" : "side") : null) ?? null }) },
        // The culto's Avançar sozinho, written without a toast of its own (the runner says it).
        // No list yet: the shared Setlist is made first (consoleSetlist.js).
        setAutoplay: async (on) => keryx.entities.Service.update(service?.id || await ensureService(), { autoplay: Boolean(on) }),
        // Rodada Q: setlist.add (the plan, never the air) and the Equipe's messages.
        addToSetlist, addPassage, ensureService, messages,
        // The phone's Setlist dragged a row (vistoria 07/11): the rows
        // renumbered as the Setlist panel's drop does (Rundown.jsx).
        moveItem: async (id, to) => {
            const from = items.findIndex((i) => i.id === id);
            if (from < 0) return;
            const next = moveToIndex(items, from, to);
            if (next === items) return;
            await savePlaces(keryx.entities.ServiceItem, placesOf(next));
        },
        createMessage: (fields) => keryx.entities.ServiceMessage.create(fields),
        // A link-only pedido is named by YouTube's oEmbed (electron/youtube.cjs check).
        youtubeTitle: (url) => youtubeTitle(url, 5000),
    };
    useEffect(() => {
        const remote = window.keryxDesktop?.remote;
        if (!remote?.onCommand) return undefined;
        window.keryxDesktop?.system?.call?.("info")?.then((r) => { app.current = String(r?.data?.version || r?.version || ""); }).catch(() => {});
        const runner = createRemoteRunner(() => deps.current);
        return remote.onCommand(async (command) => remote.reply(command.id, await runner.answer(command)));
    }, []);
}
