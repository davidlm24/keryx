// "Pronto para o culto" (owner 2026-11-30, mockup "Ensaiar, checklist,
// monitores…", quadro 2 = C): a list that checks itself from what KERYX
// already knows — the screens, the culto and its Setlist, the files the
// Setlist needs, a Bíblia installed — each pendência with the button that
// fixes it. It never says "pronto" without being so: no box to tick.
import { filesOfMedia } from "./mediaTakes.js";
import { setlistFiles, blockWord, goneItems } from "./cultoFiles.js";
import { outputHealth } from "./outputs.js";
import { gerarPage } from "./gerarView.js";

// The GERAR on this computer, from its status (useGerar). Only a refused
// connection is something to fix: with no internet the church has nothing to do
// here, and Receber off is a choice. Never connected, or not known yet: no row.
function gerarRow(st) {
    const row = (more) => ({ id: "gerar", title: "GERAR", ...more });
    const page = gerarPage(st);
    if (page === "needs") return row({ ok: false, text: "O GERAR desconectou este computador", action: { kind: "settings", id: "conexoes", label: "Conexões" } });
    if (page !== "on" && !(page === "offline" && st.error)) return null;
    if (st.receive === false) return row({ note: true, text: "Este computador não recebe os pedidos" });
    if (page === "offline") return row({ note: true, text: "Sem contato com o GERAR · o KERYX tenta de novo sozinho" });
    return row({ ok: true, text: "Os pedidos e o chat chegam neste computador" });
}

// `outputs` the local outputs (useOutputs: { key, label, open, removed,
// placement, failure }),
// `service` the culto on the consoles (null with none), `shared` whether it
// is the shared Setlist, `items` its ServiceItems, `media` the Mídia's rows
// (decorated: `missing`, `syncing`), `songs`, `pieces` (the avisos) and
// `materials` the lists its items name, `read` which of them were read, `looks` what else the culto puts on the
// screens, judged (cultoLooks.js), `bibles` the editions installed here, `gerar` the
// GERAR's status on this computer (none = no row).
// A row is `ok`, a pendência, or a `note`: said, and never counted.
export function readiness({ outputs = [], service = null, shared = false, items = [], media = [], songs = [], pieces = [], materials = [], read = {}, looks = [], bibles = [], gerar = null } = {}) {
    const rows = [];
    // The state the top bar and Saídas say (outputHealth): a window waiting for
    // its monitor, or one that stopped responding, is open and shows nothing.
    const screens = outputHealth({ outputs }).rows;
    const open = screens.filter((o) => o.state === "connected");
    const projector = screens.find((o) => o.key === "/Projection");
    rows.push(projector?.state === "connected"
        ? { id: "telas", ok: true, title: "Telas", text: `${open.map((o) => o.name).join(" e ")} ${open.length === 1 ? "aberta" : "abertas"}` }
        : projector?.state === "failed" ? { id: "telas", ok: false, title: "Telas", text: "A Projeção parou de responder", action: { kind: "open", key: "/Projection", label: "Reabrir" } }
        : projector?.state === "reconnecting" ? { id: "telas", ok: false, title: "Telas", text: "A tela da Projeção está desligada", action: { kind: "settings", id: "telas", label: "Telas e saídas" } }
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
    // Items naming what no longer exists (never counted again as a file).
    const empty = goneItems(playable, { songs, pieces, materials, media, read });
    if (empty.length) rows.push({ id: "conteudo", ok: false, title: empty.length === 1 ? "1 item sem conteúdo" : `${empty.length} itens sem conteúdo`, text: `${empty.map((it) => it.title).join(", ")} · ${empty.length === 1 ? "não existe" : "não existem"} mais no KERYX`, action: { kind: "planner", label: "Planejar o culto" } });
    // Each item with the file it plays (cultoFiles.js, the same list Verificar
    // tudo reads). One nobody looked at yet counts for neither side.
    const files = setlistFiles(playable, { media, songs });
    const are = (...states) => files.filter((f) => states.includes(f.state));
    const gone = [...are("missing"), ...looks.filter((l) => l.state === "missing")];
    const coming = [...are("syncing"), ...looks.filter((l) => l.state === "syncing")];
    const here = are("here");
    const online = are("online");
    // Here, but the screens cannot play it: a refused link, a PowerPoint, a PDF without its pages.
    const stuck = are("refused", "blocked");
    if (stuck.length) rows.push({ id: "naotoca", ok: false, title: stuck.length === 1 ? "1 item não vai ao ar" : `${stuck.length} itens não vão ao ar`, text: stuck.map((f) => `${f.title} (${blockWord(f.row)})`).join(", "), ...(stuck[0].mediaId ? { action: { kind: "media", id: stuck[0].mediaId, label: "Abrir a Mídia" } } : {}) });
    if (gone.length) rows.push({ id: "arquivos", ok: false, title: gone.length === 1 ? "1 arquivo faltando" : `${gone.length} arquivos faltando`, text: gone.map((it) => it.title).join(", "), action: gone[0].mediaId
        ? { kind: "media", id: gone[0].mediaId, label: "Localizar…" }
        : gone[0].songId ? { kind: "song", id: gone[0].songId, label: "Escolher arquivo…" } : gone[0].action });
    else if (coming.length) rows.push({ id: "arquivos", ok: false, title: coming.length === 1 ? "1 arquivo chegando" : `${coming.length} arquivos chegando`, text: `${coming.map((it) => it.title).join(", ")} · pela sincronização` });
    else if (here.length || online.length) rows.push({ id: "arquivos", ok: true, title: "Arquivos", text: [
        here.length && `${here.length === 1 ? "o arquivo" : `os ${here.length} arquivos`} da Setlist neste computador`,
        online.length && (online.length === 1 ? "1 link precisa de internet" : `${online.length} links precisam de internet`),
    ].filter(Boolean).join(" · ") });

    rows.push(bibles.length
        ? { id: "biblia", ok: true, title: "Bíblia", text: `${bibles.slice(0, 3).join(", ")}${bibles.length > 3 ? ` e mais ${bibles.length - 3}` : ""} ${bibles.length === 1 ? "instalada" : "instaladas"}` }
        : { id: "biblia", ok: false, title: "Bíblia", text: "Nenhuma instalada neste computador", action: { kind: "bibles", label: "Escolher as Bíblias…" } });

    const desk = gerarRow(gerar);
    if (desk) rows.push(desk);

    return { rows, problems: rows.filter((r) => !r.ok && !r.note).length };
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
