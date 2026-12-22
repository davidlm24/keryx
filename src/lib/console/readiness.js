// "Pronto para o culto" (owner 2026-11-30, mockup "Ensaiar, checklist,
// monitores…", quadro 2 = C): a list that checks itself from what KERYX
// already knows — the screens, the culto and its Setlist, the files the
// Setlist needs, a Bíblia installed — each pendência with the button that
// fixes it. It never says "pronto" without being so: no box to tick.
import { filesOfMedia, mediaOfFile, withTake } from "./mediaTakes.js";

const MEDIA_TYPES = new Set(["VIDEO", "AUDIO", "IMAGE", "PDF", "POWERPOINT"]);

// `outputs` the local outputs (useOutputs: { key, label, open, removed }),
// `service` the culto on the consoles (null with none), `shared` whether it
// is the shared Setlist, `items` its ServiceItems, `media` the Mídia's rows
// (decorated: `missing`, `syncing`), `bibles` the editions installed here.
export function readiness({ outputs = [], service = null, shared = false, items = [], media = [], songs = [], bibles = [] } = {}) {
    const rows = [];
    const local = outputs.filter((o) => !o.removed && o.local !== false);
    const open = local.filter((o) => o.open);
    const projector = local.find((o) => o.key === "/Projection");
    rows.push(projector?.open
        ? { id: "telas", ok: true, title: "Telas", text: `${open.map((o) => o.label).join(" e ")} ${open.length === 1 ? "aberta" : "abertas"}` }
        : { id: "telas", ok: false, title: "Telas", text: "A Projeção está fechada", action: { kind: "open", key: "/Projection", label: "Abrir" } });

    const playable = items.filter((it) => it.type !== "SECTION" && it.enabled !== false);
    const name = shared ? "Setlist" : service?.title || "Culto";
    rows.push(playable.length
        ? { id: "culto", ok: true, title: shared ? "Setlist" : "Culto ativo", text: `${name} · ${playable.length} ${playable.length === 1 ? "item" : "itens"}` }
        : { id: "culto", ok: false, title: shared ? "Setlist" : "Culto ativo", text: shared ? "A Setlist está vazia" : service ? `${name} está vazio` : "Nenhum culto ativo", action: { kind: "planner", label: "Planejar o culto" } });

    const byId = new Map(media.map((m) => [m.id, m]));
    const multiple = playable.filter((item) => {
        if (!["VIDEO", "AUDIO"].includes(item.type)) return false;
        const files = filesOfMedia(byId.get(item.contentId));
        return files.length > 0 && songs.filter((song) => files.includes(song.audio_url)).length > 1;
    });
    if (multiple.length) rows.push({ id: "versoes", ok: false, title: "Escolha a letra na Setlist", text: multiple.map((item) => item.title).join(", ") });
    // Each item with the file it plays: the version it picked (ServiceItem.take_id,
    // mediaTakes.js), else the row's default.
    const needs = playable.filter((it) => MEDIA_TYPES.has(it.type) && it.contentId).map((it) => { const row = byId.get(it.contentId); return { ...it, file: row && withTake(row, it.take_id || "") }; });
    for (const it of playable.filter((entry) => entry.type === "SONG" && entry.contentId)) {
        const song = songs.find((entry) => entry.id === it.contentId);
        if (!song?.audio_url || /^https?:.*(?:youtube\.com|youtu\.be)/i.test(song.audio_url)) continue;
        const row = mediaOfFile(media, song.audio_url);
        const file = row ? withTake(row, it.take_id || "") : song.mediaMissing !== undefined ? { missing: song.mediaMissing, syncing: song.mediaSyncing } : null;
        needs.push({ ...it, contentId: row?.id || `song-media:${it.contentId}`, songId: it.contentId, file });
    }
    const gone = needs.filter((it) => !it.file || (it.file.missing && !it.file.syncing));
    const coming = needs.filter((it) => it.file?.syncing);
    if (gone.length) rows.push({ id: "arquivos", ok: false, title: gone.length === 1 ? "1 arquivo faltando" : `${gone.length} arquivos faltando`, text: gone.map((it) => it.title).join(", "), action: String(gone[0].contentId).startsWith("song-media:")
        ? { kind: "song", id: gone[0].songId, label: "Escolher arquivo…" }
        : { kind: "media", id: gone[0].contentId, label: "Localizar…" } });
    else if (coming.length) rows.push({ id: "arquivos", ok: false, title: coming.length === 1 ? "1 arquivo chegando" : `${coming.length} arquivos chegando`, text: `${coming.map((it) => it.title).join(", ")} · pela sincronização` });
    else if (needs.length) rows.push({ id: "arquivos", ok: true, title: "Arquivos", text: `${needs.length === 1 ? "o arquivo" : `os ${needs.length} arquivos`} da Setlist neste computador` });

    rows.push(bibles.length
        ? { id: "biblia", ok: true, title: "Bíblia", text: `${bibles.slice(0, 3).join(", ")}${bibles.length > 3 ? ` e mais ${bibles.length - 3}` : ""} ${bibles.length === 1 ? "instalada" : "instaladas"}` }
        : { id: "biblia", ok: false, title: "Bíblia", text: "Nenhuma instalada neste computador", action: { kind: "bibles", label: "Escolher as Bíblias…" } });

    return { rows, problems: rows.filter((r) => !r.ok).length };
}

// Whether the list opens by itself: from 30 min before the culto's time to
// its start, once, and only with something to fix. busy: the operator is
// typing or has something open (DEZ-212): it waits for the next look, and
// has not been shown yet (DEZ-326).
export const OPEN_BEFORE_MS = 30 * 60 * 1000;
export function opensByItself({ startAt, now, problems, shown, busy = false }) {
    if (!problems || shown || busy || !Number.isFinite(startAt)) return false;
    return now >= startAt - OPEN_BEFORE_MS && now < startAt;
}
