// Músicas repetidas (docs/desktop-architecture.md §8b, the first join): when
// two computers that each had their own copy of a song start syncing, both
// copies stay (the join merges, it never replaces), and the operator is told
// which look like the same song. Configurações › Sincronização shows
// them and runs the plan; the main process rings the bell once after a
// join (electron/syncControl.cjs). Shared, pure: no Node, no DOM.
//
// Likely the same: the same title and the same lyrics once case, accents,
// punctuation, chords ([G], [Am7]) and spacing are set aside.

import { CHORD_BODY } from "./chord.mjs";

const fold = (text) => String(text ?? "")
    .normalize("NFD").replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR");

const words = (text) => fold(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// The text a song is compared by: a part's name alone on its row goes, and a
// chord leaves the word it is in whole ("Pri[G]meira" is "Primeira").
export function songKey(song) {
    const lyrics = String(song?.lyrics ?? "").replace(/^\s*\[[^\][\n]+\]\s*$/gm, "\n").replace(/\[[^\]\n]{1,12}\]/g, "");
    return `${words(song?.title)}\u0000${words(lyrics)}`;
}

// A pair the operator said to keep, as stored: the two ids in order.
export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

const newestFirst = (a, b) => String(b.updated_date || "").localeCompare(String(a.updated_date || "")) || (a.id < b.id ? -1 : 1);

// -> [{ key, title, songs }]: groups of 2+ songs that look the same, each
// newest first, the groups by title. `kept`: pairKeys to leave out ("Manter
// as duas"); a group shows while any of its pairs is not kept. A song with
// no title is never grouped.
export function duplicateSongs(songs, kept = []) {
    const skip = new Set(kept);
    const groups = new Map();
    for (const song of songs || []) {
        if (!song?.id || !words(song.title)) continue;
        const key = songKey(song);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(song);
    }
    const out = [];
    for (const [key, list] of groups) {
        if (list.length < 2) continue;
        const pairs = keepPairs(list);
        if (pairs.every((p) => skip.has(p))) continue;
        const sorted = [...list].sort(newestFirst);
        out.push({ key, title: sorted[0].title, songs: sorted });
    }
    return out.sort((a, b) => fold(a.title).localeCompare(fold(b.title), "pt-BR"));
}

// The pairKeys of every two songs in a group ("Manter as duas" keeps them all).
export function keepPairs(songs) {
    const ids = songs.map((s) => s.id);
    const out = [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) out.push(pairKey(ids[i], ids[j]));
    return out;
}

// What a copy may have that the other lacks ("mesma letra" says nothing of it).
const CHORD = new RegExp(`\\[(${CHORD_BODY})\\]`, "g"); // a chord in the lyrics
const chordsOf = (s) => [...String(s.lyrics ?? "").matchAll(CHORD)].map((m) => m[1]).join(" ");
const numbers = (list) => (Array.isArray(list) ? list : []).filter((n) => typeof n === "number").join(" ");
// The slides' times are what goes on air; line_starts alone may be an old copy
// of them (src/lib/console/lyricSync.js, savedMarks).
const slidesOf = (s) => (Array.isArray(s.slides) ? s.slides : []);
const marksOf = (s) => (s.follow_mode === "time" ? `time ${s.slide_seconds ?? ""}` : numbers(slidesOf(s).length ? slidesOf(s).map((x) => x?.start) : s.line_starts));
// The times of a slide's repetitions ("//5x"), by the slide's own mark.
const repeatsOf = (s) => {
    const at = slidesOf(s).map((x) => x?.start).filter((n) => typeof n === "number");
    const live = (Array.isArray(s.repeat_starts) ? s.repeat_starts : []).filter((r) => numbers(r?.again) && at.some((n) => Math.abs(n - r.of) < 0.011));
    return live.length ? JSON.stringify(live.map((r) => [r.of, r.again])) : "";
};
const HAS = {
    chords: chordsOf,
    marks: marksOf,
    repeats: repeatsOf,
    audio: (s) => s.audio_url || "",
    notes: (s) => String(s.musician_notes ?? "").trim(),
    sheet: (s) => String(s.chords ?? "").trim(),
    key: (s) => s.song_key || "",
};
// [the word when one copy alone has it, when each has its own].
const SAY = {
    chords: ["a cifra", "outra cifra"],
    marks: ["os tempos marcados", "outros tempos marcados"],
    repeats: ["os tempos das repetições", "outros tempos das repetições"],
    audio: ["o playback", "outro playback"],
    notes: ["as notas para os músicos", "outras notas para os músicos"],
    sheet: ["a cifra separada", "outra cifra separada"],
    key: ["o tom", "outro tom"],
};
// The repetitions' times go and stay with the marks: said apart only alone.
const saidOnce = (keys) => keys.filter((k) => k !== "repeats" || !keys.includes("marks"));
// Fields that only mean something together: the lyrics as they are broken into
// slides and lines, with the times of those lines; the file with what was set
// on it; and how the lyrics follow it.
const TEXT = ["lyrics", "slides", "line_starts", "lines_per_slide"];
const SOUND = ["audio_url", "playback_mode", "start_at", "end_at", "end_fade"];
const FOLLOW = ["follow_mode", "slide_seconds", "intro_mode", "karaoke", "repeat_starts"];
const ALONE = ["artist", "song_key", "bpm", "chords", "musician_notes", "ccli_number", "copyright", "category"];
const blank = (v) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);

// What the copy that stays takes from the others, or null. The lyrics and the
// sound each come whole from one copy — both from the same one when it has
// marks, which belong to its file and its lines —, the most complete (chords,
// marks, a playback), the newest of two as complete. Marks with no file of
// their own take a playback another copy has without marks (as when a song's
// playback is swapped: the marks stay). The times of the repetitions may come
// from a copy with the same marks on the same file. The length is that sound's, else the
// one a copy had; the single fields it left empty are filled, and the plays
// added up.
function patchFor(copies) {
    const [keep, ...rest] = copies;
    const worth = (s) => ["chords", "marks", "audio"].filter((k) => HAS[k](s)).length;
    const base = copies.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    let text = base;
    let sound = base;
    if (!marksOf(base) && !chordsOf(base)) text = copies.find((s) => chordsOf(s) && !marksOf(s)) || base;
    if (!base.audio_url) sound = copies.find((s) => s.audio_url && !marksOf(s)) || base;
    const follow = marksOf(base) ? base : sound;
    const patch = {};
    const put = (field, value) => {
        if (blank(value) && blank(keep[field])) return;
        if (JSON.stringify(value ?? null) !== JSON.stringify(keep[field] ?? null)) patch[field] = value ?? null;
    };
    for (const f of TEXT) put(f, text[f]);
    for (const f of SOUND) put(f, sound[f]);
    for (const f of FOLLOW) put(f, follow[f]);
    if (!repeatsOf(follow)) {
        const other = copies.find((s) => repeatsOf(s) && marksOf(s) === marksOf(text) && HAS.audio(s) === HAS.audio(sound));
        if (other) put("repeat_starts", other.repeat_starts);
    }
    put("duration", [sound, ...copies].map((s) => s.duration).find((n) => Number(n) > 0) ?? keep.duration);
    for (const f of ALONE) if (blank(keep[f])) put(f, rest.find((s) => !blank(s[f]))?.[f]);
    if (!keep.is_favorite && rest.some((s) => s.is_favorite)) patch.is_favorite = true;
    const plays = copies.reduce((n, s) => n + (Number(s.play_count) || 0), 0);
    if (plays !== (Number(keep.play_count) || 0)) patch.play_count = plays;
    const last = copies.map((s) => s.last_played_at || "").sort().at(-1);
    if (last && last !== keep.last_played_at) patch.last_played_at = last;
    return Object.keys(patch).length ? patch : null;
}

// "Juntar em uma": the newest copy stays, with what only the others had
// (`patch`, written first); every setlist item, template item, history row and
// pedido that points at another copy points at it instead; then the others are
// deleted. -> { keep, patch, lost, remove, items, templates, history, messages }
// where lost names what two copies had differently and only one keeps (HAS),
// items / history / messages are [{ id, patch }] and templates [{ id, patch:
// { items } }].
export function mergePlan(group, { serviceItems = [], templates = [], history = [], messages = [] } = {}) {
    const copies = [...group.songs].sort(newestFirst);
    const [keep, ...rest] = copies;
    const patch = patchFor(copies);
    const after = { ...keep, ...patch };
    const lost = saidOnce(Object.keys(HAS).filter((k) => copies.some((s) => HAS[k](s) && HAS[k](s) !== HAS[k](after))));
    const remove = rest.map((s) => s.id);
    const gone = new Set(remove);
    const items = serviceItems
        .filter((it) => it.type === "SONG" && gone.has(it.contentId))
        .map((it) => ({ id: it.id, patch: { contentId: keep.id } }));
    const tpl = [];
    for (const t of templates) {
        if (!Array.isArray(t.items) || !t.items.some((it) => it && it.type === "SONG" && gone.has(it.contentId))) continue;
        tpl.push({ id: t.id, patch: { items: t.items.map((it) => (it && it.type === "SONG" && gone.has(it.contentId) ? { ...it, contentId: keep.id } : it)) } });
    }
    const hist = history
        .filter((h) => gone.has(h.song_id))
        .map((h) => ({ id: h.id, patch: { song_id: keep.id } }));
    const asked = messages
        .filter((m) => gone.has(m.songId))
        .map((m) => ({ id: m.id, patch: { songId: keep.id } }));
    return { keep, patch, lost, remove, items, templates: tpl, history: hist, messages: asked };
}

// The question before it, saying what really stays. `when`: the date of the
// copy that stays, as the list shows it.
export function mergeText(plan, when) {
    const { keep, patch, lost, remove } = plan;
    const after = { ...keep, ...patch };
    const one = remove.length === 1;
    const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} e ${words.at(-1)}` : words[0]);
    const came = saidOnce(Object.keys(HAS).filter((k) => !HAS[k](keep) && HAS[k](after))).map((k) => SAY[k][0]);
    const left = lost.map((k) => SAY[k][HAS[k](after) ? 1 : 0]);
    return `Fica a mais recente (${when})${came.length ? `, com ${list(came)} ${one ? "da outra" : "das outras"}` : ""}.`
        + ` As setlists e os modelos de culto passam a usar ela, e ${one ? "a outra cópia é excluída" : `as outras ${remove.length} cópias são excluídas`}.`
        + (left.length ? ` Não ${left.length === 1 && !/^(os|as|outros|outras) /.test(left[0]) ? "fica" : "ficam"}: ${list(left)}.` : "");
}
