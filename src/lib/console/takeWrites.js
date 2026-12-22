// What a change of a playback's versions writes, all in ONE edit of the store
// (audit of December 2026, DEZ-147 to 150 and DEZ-446; Tirar, Separar and
// Juntar through saveTimeline, Localizar… through relocate): the Media row, the
// songs on its files and everything that names it or one of its versions —
// Setlist items (the file's own and its song's, `take_id`), the items of the
// modelos de culto and the pedidos (`mediaId`). Each was a write of its own:
// a stop in the middle left one file in two places, and what was forgotten
// changed key, or pointed at nothing, without a word. mediaTakes.js says what
// the row becomes; here is who follows. Pure; console only.
import { takesOf, defaultTake, takeFor, takeLabel, filesOfMedia, setTake, removeTake, splitTake, joinTakes, joinSongs } from "./mediaTakes.js";
import { cutFor } from "./mediaEdit.js";
import { serviceName } from "./bulkDelete.js";
import { isConsoleSetlist } from "./consoleSetlist.js";

// `now`, as the store has it: { songs: the ones on any file of the rows,
// items: the Setlist items that name the rows or those songs, templates,
// messages (the pedidos that name the rows), services (for the questions) }.
const same = (a, b) => String(a ?? "") === String(b ?? "");
const isSong = (it) => String(it?.type || "").toUpperCase() === "SONG";
const songsOf = (row, songs = []) => songs.filter((s) => filesOfMedia(row).includes(s.audio_url));
// The Início and Fim its versions play with: the row's, else its lyric's (a
// song cut before the timeline wrote the file's too, as cutFor plays it).
function cutOf(row, songs) {
    const own = songsOf(row, songs);
    const { start, end, endFade } = cutFor(row, own.length === 1 ? own[0] : null);
    return { start_at: start, end_at: end, end_fade: endFade };
}

// A video's still and codec are its file's: a new file's are made again
// (usePosterBackfill, useCodecBackfill).
export const fileReset = (m, patch) => (m.type === "video" && patch.file_url ? { thumbnail_url: "", video_codec: null, video_bit_depth: null, video_chroma: null } : {});

const change = (entity, row, patch) => ({ entity, id: row.id, stamp: row.updated_date, patch });
const mediaEdit = (row, patch) => change("Media", row, { ...patch, ...fileReset(row, patch) });
const songEdits = (songs, audio_url) => songs.map((s) => change("Song", s, { audio_url }));

// The Setlist items and the modelos' items that `move` changes: it answers
// what an item names now ({ contentId, take_id }), or null to leave it.
function itemEdits(move, { items = [], templates = [] }) {
    const patchOf = (it) => {
        const next = (it && move(it)) || {};
        const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => !same(it[k], v)));
        return Object.keys(patch).length ? patch : null;
    };
    const out = items.map((it) => [it, patchOf(it)]).filter(([, p]) => p).map(([it, p]) => change("ServiceItem", it, p));
    for (const t of templates) {
        const list = Array.isArray(t.items) ? t.items : [];
        const patches = list.map(patchOf);
        if (patches.some(Boolean)) out.push(change("ServiceTemplate", t, { items: list.map((it, i) => (patches[i] ? { ...it, ...patches[i] } : it)) }));
    }
    return out;
}

// Whether an item plays this row: the file itself, or a song on one of its files.
function onRow(row, songs) {
    const ids = new Set(songsOf(row, songs).map((s) => String(s.id)));
    return (it) => (isSong(it) ? ids.has(String(it.contentId)) : same(it?.contentId, row.id));
}

// Localizar…: another file in the version's place (`file`: file_url, duration,
// title). Whatever named the lost one — its songs, an aviso, another row of
// the Mídia — follows inside the store (Media.relocate, store.cjs), in the
// same edit. -> relocate's arguments | null.
export function locateEdit(row, takeId, file) {
    const t = takesOf(row).find((x) => x.id === takeId);
    if (!t) return null;
    const patch = setTake(row, takeId, { ...file, duration: file.duration || t.duration });
    return [row.id, { ...patch, ...fileReset(row, patch) }, { from: t.file_url, to: file.file_url, stamp: row.updated_date }];
}

// Tirar da mídia…: the songs on its file go to the row's; the items that
// picked it play the default, and none keeps the id of a version that is gone.
export function removeEdits(row, takeId, now = {}) {
    const t = takesOf(row).find((x) => x.id === takeId);
    if (!t) return null;
    const patch = removeTake(row, takeId);
    const here = onRow(row, now.songs);
    return [
        mediaEdit(row, patch),
        ...songEdits((now.songs || []).filter((s) => s.audio_url === t.file_url), patch.file_url || row.file_url),
        ...itemEdits((it) => (it.take_id === takeId && here(it) ? { take_id: "" } : null), now),
    ];
}

// Separar versão: the Media row it becomes (`id`, chosen here so the items can
// name it), the file's own items that picked it following it. The lyric stays
// with the row, so a song's item stays the song, on the default.
export function splitEdits(row, takeId, now = {}, id) {
    const t = takesOf(row).find((x) => x.id === takeId);
    const plan = splitTake({ ...row, ...cutOf(row, now.songs) }, takeId);
    if (!t || !plan) return null;
    const here = onRow(row, now.songs);
    return [
        { entity: "Media", op: "create", id, patch: plan.row },
        mediaEdit(row, plan.patch),
        ...songEdits((now.songs || []).filter((s) => s.audio_url === t.file_url), plan.patch.file_url || row.file_url),
        ...itemEdits((it) => (it.take_id !== takeId || !here(it) ? null : isSong(it) ? { take_id: "" } : { contentId: id, take_id: "" }), now),
    ];
}

// Juntar como versões…: who named a row that goes names the version its file
// became — the row's own items, the modelos', the pedidos and the items of
// the song that came with it. The main row's items are never touched: its
// default stays, whatever file its song names (DEZ-147). `lengths`: { [url]:
// seconds } read for the files that never had one.
export function joinEdits(rows, mainId, marks = {}, now = {}, lengths = {}) {
    const plan = joinTakes(rows, mainId, marks);
    const main = rows.find((r) => same(r.id, mainId));
    if (!plan || !main) return null;
    const { keep, lose } = joinSongs(rows, mainId, now.songs || []);
    const takes = plan.patch.takes.map((t) => (t.duration ? t : { ...t, duration: lengths[t.file_url] || 0 }));
    // The version an item's own became; "" for the default, as the Setlist writes it.
    const became = (moves, takeId) => {
        const id = moves[takeId || ""] || moves[""];
        return id !== plan.patch.take_id && takes.some((t) => t.id === id) ? id : "";
    };
    const mine = filesOfMedia(main);
    const cameWith = new Map(); // a song's id -> the moves of the row it was on
    for (const s of keep) if (!mine.includes(s.audio_url)) cameWith.set(String(s.id), plan.moves[rows.find((r) => r !== main && filesOfMedia(r).includes(s.audio_url)).id]);
    const left = new Set(lose.map((s) => String(s.id)));
    const move = (it) => {
        if (isSong(it)) {
            const id = String(it.contentId);
            return cameWith.has(id) ? { take_id: became(cameWith.get(id), it.take_id) } : left.has(id) ? { take_id: "" } : null;
        }
        return plan.moves[it.contentId] ? { contentId: main.id, take_id: became(plan.moves[it.contentId], it.take_id) } : null;
    };
    return [
        mediaEdit(main, { ...plan.patch, takes }),
        ...songEdits(lose, ""),
        ...itemEdits(move, now),
        ...(now.messages || []).filter((m) => plan.moves[m.mediaId]).map((m) => change("ServiceMessage", m, { mediaId: main.id })),
        ...rows.filter((r) => r !== main).map((r) => ({ entity: "Media", op: "delete", id: r.id, stamp: r.updated_date })),
    ];
}

// ---- What is said before ----
// "na setlist de Domingo 27/12 e em 1 modelo de culto", "em 3 setlists".
function places({ items, templates }, services = []) {
    const ids = [...new Set(items.map((it) => it.serviceId))];
    const one = services.find((s) => same(s.id, ids[0]));
    return [
        ids.length > 1 ? `em ${ids.length} setlists` : ids.length ? (isConsoleSetlist(one) ? "na Setlist" : `na setlist de ${serviceName(one)}`) : "",
        templates.length && `em ${templates.length} ${templates.length === 1 ? "modelo" : "modelos"} de culto`,
    ].filter(Boolean).join(" e ");
}
// "Está na setlist de …: o item passa a tocar …", for the items `test` keeps;
// [] when there is none. `say(one, songs)`: the rest of the line, for one item
// or several; `songs`: they are all a song's.
function useLine(test, now, say) {
    const items = (now.items || []).filter(test);
    const templates = (now.templates || []).map((t) => (Array.isArray(t.items) ? t.items : []).filter((it) => it && test(it))).filter((l) => l.length);
    const all = [...items, ...templates.flat()];
    return all.length ? [`Está ${places({ items, templates }, now.services)}: ${say(all.length === 1, all.every(isSong))}`] : [];
}
// What plays instead of a version that leaves: "a versão padrão, G · com back".
function instead(row, takeId) {
    const left = takesOf(row).filter((t) => t.id !== takeId);
    const next = left.find((t) => t.id === removeTake(row, takeId).take_id) || left[0];
    const label = takeLabel(next);
    return `${left.length === 1 ? "a versão que fica" : defaultTake(row)?.id === takeId ? "a nova versão padrão" : "a versão padrão"}${label ? `, ${label}` : ""}.`;
}
const named = (row, takeId) => { const label = takeLabel(takesOf(row).find((t) => t.id === takeId)); return label ? `"${label}"` : "A versão"; };
const plays = (row, takeId) => (it) => takeFor(row, it.take_id || "")?.id === takeId;

// Tirar da mídia…: it names the Setlists whose items change key (DEZ-149).
export function removeQuestion(row, takeId, now = {}) {
    const here = onRow(row, now.songs);
    const uses = plays(row, takeId);
    return {
        title: "Tirar esta versão?",
        text: `${named(row, takeId)} sai de "${row.title || "Arquivo"}". O arquivo continua na pasta de mídia do computador.`,
        warn: useLine((it) => here(it) && uses(it), now, (one) => `${one ? "o item passa" : "os itens passam"} a tocar ${instead(row, takeId)}`),
        ok: "Tirar",
    };
}

// Separar versão asks only when a Setlist item (or a modelo's) will play
// something else, or lose its lyric (DEZ-148). -> the question | null.
export function splitQuestion(row, takeId, now = {}) {
    const here = onRow(row, now.songs);
    const uses = plays(row, takeId);
    const lyric = songsOf(row, now.songs).length > 0;
    const follows = (it) => !isSong(it) && it.take_id === takeId;
    const warn = [
        ...useLine((it) => here(it) && uses(it) && !follows(it), now, (one, songs) => `${one ? "o item" : "os itens"}${songs ? " da música" : ""} ${one ? "passa" : "passam"} a tocar ${instead(row, takeId)}`),
        ...(lyric ? useLine((it) => here(it) && follows(it), now, (one) => `${one ? "o item do arquivo continua" : "os itens do arquivo continuam"} com esta versão, mas sem a letra.`) : []),
    ];
    if (!warn.length) return null;
    const { start_at, end_at } = cutOf(row, now.songs);
    const cut = start_at > 0 || end_at > 0;
    return {
        title: "Separar esta versão?",
        text: `${named(row, takeId)} volta a ser uma mídia própria${cut ? ", com o mesmo corte" : ""}.${lyric ? ` A letra continua em "${row.title || "Arquivo"}".` : ""}`,
        warn, ok: "Separar",
    };
}

// The edit built from rows read just now, sent once (`write`: the store's
// saveTimeline, or its relocate). A row written meanwhile (a still, another computer) refuses
// the whole edit (409): read and built again, once. -> what `write` answers,
// or null when there is nothing to do.
export async function writeTogether(build, write) {
    for (let again = true; ; again = false) {
        const edits = await build();
        if (!edits) return null;
        try { return await write(edits); } catch (err) { if (!again || err?.status !== 409) throw err; }
    }
}
