// Versões de um playback (owner 2026-12-19, mockup "Mídia · soltar arquivos e
// versões", V1–V4 = A): ONE Media row holds several files of the same
// playback — its keys, with or without backing vocals — instead of one row
// per file. In the code they are `takes` ("versions" already means several
// lyrics on one file: stage.versions, chooseSongVersion); on screen, Versões.
//
//   Media.takes   = [{ id, key, vocal: "" | "back" | "noback", file_url, duration, title }]
//                   (title: the file's own name, as a Media row's: it finds the
//                   file picked again, mediaRepeats.js; none before 2026-12-22)
//   Media.take_id = the default one (the one that plays when nobody picks)
//   Media.file_url stays the DEFAULT take's file, so everything that reads one
//   file per row keeps working; a row with no takes is as it always was.
//   ServiceItem.take_id = the take this Setlist item plays ("" = the default).
//
// The owner's rules: every take shares the row's one lyric, its marks, its
// Início and its Fim (the same recording in another key keeps its time); the
// default plays everywhere but in a Setlist item that picked another; and the
// Palco shows the take's key and transposes the chords by itself.
// Pure; console only (never in the outputs' path).
import { readKey, transposeKey, transposeChords, transposeInline } from "../chords.js";

export const TAKE_KEYS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
export const TAKE_VOCALS = [["", "Sem dizer"], ["back", "Com back"], ["noback", "Sem back"]];
const VOCAL_WORD = { back: "com back", noback: "sem back" };

const str = (v) => (typeof v === "string" ? v : "");
// A take as the code reads it; null for one with no file.
function cleanTake(t) {
    if (!t || !str(t.file_url)) return null;
    const d = Number(t.duration);
    return {
        ...t,
        id: str(t.id) || str(t.file_url),
        key: str(t.key).trim(),
        vocal: t.vocal === "back" || t.vocal === "noback" ? t.vocal : "",
        file_url: t.file_url,
        duration: Number.isFinite(d) && d > 0 ? d : 0,
    };
}

// A KERYX that knows no versions (0.2.37's Localizar…) changes the row's file
// alone, and no take has it any more: the default one takes it, with its
// length and what is known of it here; its key and vocals stay, and the lost
// file's name goes (nobody knows the new one's) (DEZ-421).
// Before, the lost file went on playing, and the next edit put it back.
function withRowFile(m) {
    const file = str(m.file_url);
    const at = !file || m.takes.some((t) => t?.file_url === file) ? -1 : m.takes.findIndex((t) => str(t?.id) && t.id === m.take_id);
    if (at < 0) return m.takes;
    const { missing: _m, syncing: _s, size: _z, title: _t, ...own } = m.takes[at];
    for (const k of ["missing", "syncing", "size"]) if (m[k] !== undefined) own[k] = m[k];
    const healed = { ...own, file_url: file, duration: Number(m.duration) || own.duration };
    return m.takes.map((t, i) => (i === at ? healed : t));
}

// The row's takes ([] = a row with one file, as always).
export const takesOf = (m) => (Array.isArray(m?.takes) ? withRowFile(m).map(cleanTake).filter(Boolean) : []);
export const hasTakes = (m) => takesOf(m).length > 1;

// The default take: the one `take_id` names, else the one whose file is the
// row's, else the first.
export function defaultTake(m) {
    const takes = takesOf(m);
    return takes.find((t) => t.id === m.take_id) || takes.find((t) => t.file_url === m.file_url) || takes[0] || null;
}

// The take a Setlist item plays: the one it picked, else the default.
export function takeFor(m, takeId = "") {
    const takes = takesOf(m);
    return (takeId && takes.find((t) => t.id === takeId)) || defaultTake(m);
}

// Every file of the row (its own first), and the row that holds a file.
export const filesOfMedia = (m) => [...new Set([str(m?.file_url), ...takesOf(m).map((t) => t.file_url)].filter(Boolean))];
export const mediaOfFile = (media, url) => (url ? (media || []).find((m) => m && (m.file_url === url || takesOf(m).some((t) => t.file_url === url))) || null : null);

// The row's takes with whether each one's file is here, as useMediaFiles marks
// the row's own (`info`: FileInfo's answer by url; `pending`: the files the
// sync is bringing). null = nothing to say of any. An entry with no file is no
// take (one in a .keryx package took the console down: DEZ-152).
export function takesHere(m, info, pending) {
    if (!takesOf(m).length) return null;
    let said = false;
    const takes = m.takes.filter((t) => str(t?.file_url)).map((t) => {
        const file = info?.[t.file_url];
        const syncing = pending.has(t.file_url);
        if (!file && !syncing) return t;
        said = true;
        return { ...t, ...(file ? { missing: !file.exists, size: file.size } : {}), ...(syncing ? { missing: true, syncing: true } : {}) };
    });
    return said ? takes : null;
}

// The row as a take plays it: that take's file and length, and whether THAT
// file is here (useMediaFiles marks each take). The default (or a row with no
// takes) is the row itself.
export function withTake(m, takeId = "") {
    const t = takeFor(m, takeId);
    if (!t || t.file_url === m.file_url) return m;
    return {
        ...m, file_url: t.file_url, duration: t.duration || m.duration, take: t.id,
        missing: Boolean(t.missing), syncing: Boolean(t.syncing), ...(t.size != null ? { size: t.size } : {}),
    };
}

// "A · sem back", "G", "com back"; "" for a take that says neither.
export const takeLabel = (t) => [str(t?.key).trim(), VOCAL_WORD[t?.vocal]].filter(Boolean).join(" · ");
// The row's line in a list: "4 versões" ("" for one file).
export const takesCount = (m) => { const n = takesOf(m).length; return n > 1 ? `${n} versões` : ""; };
// Every take in words, the default marked: the row's tooltip.
export function takesTip(m) {
    const def = defaultTake(m);
    return takesOf(m).map((t) => `${takeLabel(t) || "sem tom"}${def && t.id === def.id ? " (padrão)" : ""}`).join(" · ");
}

// ---- The key ----
const noteOf = (key) => { const k = readKey(str(key)); return k && (((k.root * 7) % 12) + 12) % 12; };
// How far the take's key is from the song's, the short way round (−5…+6);
// null when either is not a key.
export function semitonesBetween(from, to) {
    const a = noteOf(from), b = noteOf(to);
    if (a === null || b === null) return null;
    const d = (b - a + 12) % 12;
    return d > 6 ? d - 12 : d;
}

// What a song puts on the Palco, in the key its playback is in (`playKey`,
// the take's): the key, the chords block and each slide's chorded twin
// transposed. A song with no key of its own only shows the take's key (there
// is nothing to measure the distance from). The content's slides and marks
// are untouched: the take keeps the recording's time.
export function contentInKey(content, playKey) {
    const key = str(playKey).trim();
    if (!key || !content?.stage) return content;
    const n = semitonesBetween(content.stage.song_key, key);
    if (n === null) return content.stage.song_key ? content : { ...content, stage: { ...content.stage, song_key: key } };
    if (n === 0) return content;
    const stage = content.stage;
    // The chords spelled as the take's Tom is ("C#", "Db").
    const acc = readKey(key).acc;
    return {
        ...content,
        stage: {
            ...stage,
            song_key: transposeKey(stage.song_key, n, acc),
            chords: transposeChords(stage.chords || "", n, stage.song_key, acc),
            ...(stage.chordedSlides ? { chordedSlides: stage.chordedSlides.map((s) => (typeof s === "string" ? transposeInline(s, n, stage.song_key, acc) : s)) } : {}),
        },
    };
}

// The song as a take plays it: that take's file as its playback (so the
// follow, the Início and the Fim all name the file that plays) and its key.
// `take`: the version asked for by name (the stage keeps it: stage.takeId).
export function songForTake(song, m, takeId = "") {
    const t = m ? takeFor(m, takeId) : null;
    if (!song || !t) return song;
    return {
        ...song, audio_url: t.file_url, playKey: t.key, ...(takeId && t.id === takeId ? { take: t.id } : {}),
        ...(t.missing !== undefined || t.syncing !== undefined ? { mediaMissing: Boolean(t.missing), mediaSyncing: Boolean(t.syncing) } : {}),
    };
}

// ---- Adding a file as a take ----
// The key and the backing vocals a file's name suggests ("Santo - A - sem
// back.mp3", "Santo (Tom Bb)", "Santo_G"): the operator still confirms. A key
// is read only where it stands alone at the end, in brackets or after "tom"
// (so "A Ele a Glória" is not in A).
export function guessTake(fileName) {
    const name = str(fileName).replace(/\.[^.]+$/, "");
    const flat = name.normalize("NFD").replace(/[̀-ͯ]/g, "");
    const vocal = /\b(sem|s\/)\s*(back|bv|vocal|voz)/i.test(flat) ? "noback" : /\bcom\s*(back|bv|vocal|voz)/i.test(flat) ? "back" : "";
    // Without the words about the vocals, so "… - A - sem back" ends in its key.
    // ("·" too: Separar versão names a row "Santo · A · sem back".)
    const bare = flat.replace(/[\s_\-–·([]*\b(sem|com|s\/)\s*(back(ing)?(\s*vocals?)?|bv|vocal|voz)\b[\s)\]]*/gi, " ").replace(/[\s_\-–·]+$/, "");
    const K = "([A-G](?:#|b)?)m?";
    const m = new RegExp(`\\btom\\s*(?:de\\s+|em\\s+)?${K}(?![\\w#])`, "i").exec(bare)
        || new RegExp(`[([]\\s*${K}\\s*[)\\]]`).exec(bare)
        || new RegExp(`(?:^|[\\s_\\-–·])${K}$`).exec(bare);
    const raw = m ? m[1] : "";
    const key = raw ? raw[0].toUpperCase() + raw.slice(1) : "";
    return { key: noteOf(key) === null ? "" : key, vocal };
}

// ---- Editing the takes of a row (what the screens write) ----
// Every change returns the patch for the Media row: `takes`, `take_id` and,
// when the default changes, the row's `file_url` and `duration` with it.
const newId = () => `t_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const stored = ({ id, key, vocal, file_url, duration, title }) => ({ id, key, vocal, file_url, duration, ...(str(title) ? { title } : {}) });
function patchOf(m, takes, defId) {
    const list = takes.map(cleanTake).filter(Boolean);
    // One file left: the row is a plain row again.
    if (list.length <= 1) {
        const only = list[0];
        return { takes: [], take_id: "", ...(only && only.file_url !== m.file_url ? { file_url: only.file_url, duration: only.duration || 0 } : {}) };
    }
    const def = list.find((t) => t.id === defId) || list.find((t) => t.file_url === m.file_url) || list[0];
    return {
        takes: list.map(stored), take_id: def.id,
        ...(def.file_url !== m.file_url ? { file_url: def.file_url, duration: def.duration || m.duration || 0 } : {}),
    };
}
// A row that came from outside, its takes as this church can play them: only
// the ones whose file came, the default one of them, and a plain row when one
// file is left.
export const settledTakes = (m) => patchOf(m, takesOf(m), m.take_id);
// The row's takes to edit: a row with one file starts with that file as its
// first (and default) take.
function editable(m) {
    const takes = takesOf(m);
    if (takes.length) return takes;
    return m?.file_url ? [{ id: newId(), key: "", vocal: "", file_url: m.file_url, duration: Number(m.duration) || 0, title: m.title }] : [];
}
// `first`: what the row's own file is called when this is its second one
// ({ key, vocal }, read from its name or the lyric's key by the screen).
export function addTake(m, { file_url, key = "", vocal = "", duration = 0, title = "" }, first = {}) {
    const had = takesOf(m).length > 0;
    const takes = editable(m).map((t, i) => (!had && i === 0 ? { ...t, key: str(first.key), vocal: first.vocal || "" } : t));
    if (!file_url || takes.some((t) => t.file_url === file_url)) return null;
    const def = defaultTake({ ...m, takes }) || takes[0];
    return patchOf(m, [...takes, { id: newId(), key, vocal, file_url, duration, title }], def?.id);
}
export function setTake(m, takeId, change) {
    const def = defaultTake(m);
    return patchOf(m, takesOf(m).map((t) => (t.id === takeId ? { ...t, ...change, id: t.id, file_url: change.file_url || t.file_url } : t)), def?.id);
}
export const setDefaultTake = (m, takeId) => patchOf(m, takesOf(m), takeId);
// Taking a take out of the row (its file is not deleted here): the default
// taken out hands the place to the first one left.
export function removeTake(m, takeId) {
    const def = defaultTake(m);
    const left = takesOf(m).filter((t) => t.id !== takeId);
    return patchOf(m, left, def && def.id !== takeId ? def.id : left[0]?.id);
}

// ---- What the screens ask (2026-12-19, V1–V4) ----
const YOUTUBE = /(?:youtube\.com|youtu\.be)\//i;
// A row that may hold versions: a video or an audio file of the computer.
export const canHaveTakes = (m) => Boolean(m && (m.type === "audio" || m.type === "video") && str(m.file_url) && !YOUTUBE.test(m.file_url) && m.category !== "background");
// The group's one line while closed: "4 versões · padrão G · com back".
export function takesSummary(m) {
    const n = takesOf(m).length;
    if (n < 2) return "um arquivo só";
    const label = takeLabel(defaultTake(m));
    return `${n} versões${label ? ` · padrão ${label}` : ""}`;
}
// A take in a menu or a select: "A · sem back", the default as "Padrão · G · com back".
export const takeChoice = (t, isDefault) => `${isDefault ? "Padrão · " : ""}${takeLabel(t) || "sem tom"}`;

// The versions a Setlist item may play: its media row's, or the row of its
// song's playback. null for an item with nothing to choose. `own`: it picked
// one that is not the default (the tag on its row, V3 = A).
export function itemTakes(item, { songs = [], media = [] } = {}) {
    const type = str(item?.type).toUpperCase();
    let row = null;
    if (type === "VIDEO" || type === "AUDIO") row = media.find((m) => m && String(m.id) === String(item.contentId)) || null;
    else if (type === "SONG") {
        const song = songs.find((s) => s && String(s.id) === String(item.contentId));
        row = song?.audio_url ? mediaOfFile(media, song.audio_url) : null;
    }
    if (!row || !hasTakes(row)) return null;
    const def = defaultTake(row);
    const cur = takeFor(row, str(item.take_id));
    // The default first, as the menu and the select list them.
    return { row, takes: [def, ...takesOf(row).filter((t) => t.id !== def.id)], def, cur, own: cur.id !== def.id };
}

// Juntar como versões… (V4 = A): the files of the marked rows as the dialog
// lists them, the main row's first, each with the key and the vocals its
// take says or its name suggests. -> [{ rowId, takeId, file_url, title, key, vocal, duration }]
export function joinRows(rows, mainId) {
    const main = rows.find((r) => String(r.id) === String(mainId)) || rows[0];
    const out = [];
    for (const r of [main, ...rows.filter((x) => x !== main)]) {
        if (!r) continue;
        const takes = takesOf(r);
        const list = takes.length ? takes : [{ id: "", key: "", vocal: "", file_url: r.file_url, duration: Number(r.duration) || 0 }];
        for (const t of list) {
            if (!t.file_url || out.some((x) => x.file_url === t.file_url)) continue;
            const guess = takes.length ? {} : guessTake(r.title);
            out.push({ rowId: r.id, takeId: t.id, file_url: t.file_url, title: takes.length ? `${r.title || ""}${takeLabel(t) ? ` · ${takeLabel(t)}` : ""}` : r.title || "", key: t.key || guess.key || "", vocal: t.vocal || guess.vocal || "", duration: t.duration });
        }
    }
    return out;
}
// The join itself. `marks`: { [file_url]: { key, vocal } } as the dialog left
// them. -> { patch, remove, moves }: the main row's patch (its own default
// stays the default), the rows that stop being rows (their files stay), and
// for each of them `{ [its take id, "" = its default]: the take's id in the
// main row }`, so a Setlist item that pointed at one goes on playing its file.
export function joinTakes(rows, mainId, marks = {}) {
    const main = rows.find((r) => String(r.id) === String(mainId));
    if (!main || rows.length < 2) return null;
    const others = rows.filter((r) => r !== main);
    const list = [];
    const moves = {};
    const idOf = {};
    for (const r of [main, ...others]) {
        const takes = takesOf(r);
        const own = takes.length ? takes : [{ id: "", key: "", vocal: "", file_url: r.file_url, duration: Number(r.duration) || 0 }];
        const def = takes.length ? defaultTake(r) : own[0];
        const map = {};
        for (const t of own) {
            if (!t.file_url) continue;
            if (!idOf[t.file_url]) {
                const mark = marks[t.file_url] || {};
                const id = r === main && t.id ? t.id : newId();
                idOf[t.file_url] = id;
                list.push({ id, key: str(mark.key ?? t.key), vocal: mark.vocal ?? t.vocal ?? "", file_url: t.file_url, duration: t.duration, title: t.title || (t.id === def.id ? r.title : "") });
            }
            map[t.id] = idOf[t.file_url];
        }
        map[""] = idOf[def.file_url];
        if (r !== main) moves[r.id] = map;
    }
    return { patch: patchOf(main, list, idOf[main.file_url]), remove: others.map((r) => r.id), moves };
}
// The songs a join touches, by the files they name (`songs` with their own
// audio_url): `lose` are those on another row's file while the main row has
// a lyric of its own — after the join the main's lyric is the row's, and
// they are left with no playback (the dialog warns first).
export function joinSongs(rows, mainId, songs = []) {
    const main = rows.find((r) => String(r.id) === String(mainId));
    if (!main) return { keep: [], lose: [] };
    const mine = filesOfMedia(main);
    const theirs = rows.filter((r) => r !== main).flatMap(filesOfMedia).filter((url) => !mine.includes(url));
    const keep = songs.filter((s) => mine.includes(s.audio_url));
    const other = songs.filter((s) => theirs.includes(s.audio_url));
    return keep.length ? { keep, lose: other } : { keep: other, lose: [] };
}
// Rows that can be joined: two or more files of the computer of one kind.
export const canJoin = (rows) => rows.length > 1 && rows.every((r) => canHaveTakes(r) && !r.missing && r.type === rows[0].type);

// Separar versão: the take becomes a Media row of its own (the join's way
// back). -> { patch, row }: the row's patch and the new row's fields.
export function splitTake(m, takeId) {
    const t = takesOf(m).find((x) => x.id === takeId);
    if (!t || takesOf(m).length < 2) return null;
    const label = takeLabel(t);
    // The versions share the row's Início and Fim: the row it becomes keeps them.
    const cut = Object.fromEntries(["start_at", "end_at", "end_fade"].filter((k) => m[k] !== null && m[k] !== undefined && m[k] !== "").map((k) => [k, m[k]]));
    return {
        patch: removeTake(m, takeId),
        row: { title: `${m.title || "Arquivo"}${label ? ` · ${label}` : ""}`, type: m.type, file_url: t.file_url, duration: t.duration || 0, category: m.category || "Outros", ...cut },
    };
}
