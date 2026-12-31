import { backgroundActions } from "./backgroundPrefs.js";
import { filesOfMedia, defaultTake, takeLabel, takesOf } from "./mediaTakes.js";
import { isGerarCulto } from "../../../shared/cultoTime.mjs";

// Deleting several items at once (owner 2026-10-21, the "Seleção múltipla"
// mockup, M5 = A): ONE question (useConfirm), opening on Cancelar, that names
// what goes and warns what is in use — and still lets it go. Before, nothing
// checked: a song deleted from the Biblioteca left its Setlist item pointing
// at nothing.
//
// What "in use" means, by kind:
//   song, media, notice, material   a Setlist item points at it (contentId);
//                                   those items leave the setlist too, and
//                                   the modelos de culto (DEZ-379)
//   theme                           songs (theme_id or a part's), cultos,
//                                   modelos, the per-kind defaults, outputs,
//                                   the theme marked padrão: they fall back
//                                   to the default, as one theme always did
// A Mídia row deleted keeps its file in the media folder, so a song or a
// theme that uses the file as audio or background keeps working: only the
// Setlist, which points at the row, needs saying — and a playback's versions,
// which are the row's alone (versionLines).

// pt-BR nouns: [singular, plural, feminine].
export const NOUNS = Object.freeze({
    song: ["música", "músicas", true],
    media: ["arquivo", "arquivos", false],
    notice: ["aviso", "avisos", false],
    material: ["material", "materiais", false],
    theme: ["tema", "temas", false],
    background: ["fundo", "fundos", false],
    item: ["item", "itens", false],
});

const LIST_MAX = 5;
// backgroundUse.js: a list that could be using the background did not read.
export const UNREAD_USE = "Não deu para conferir tudo o que pode usar o fundo: tente de novo";
const plural = (n, [one, many]) => (n === 1 ? one : many);

// The names shown in the question: up to 5, then "e mais n".
export function nameList(names, max = LIST_MAX) {
    const clean = names.map((n) => String(n || "").trim() || "Sem nome");
    if (clean.length <= max) return clean;
    return [...clean.slice(0, max - 1), `e mais ${clean.length - (max - 1)}`];
}

// "Domingo 20/10" — a culto by its name, else its date.
export function serviceName(service) {
    if (!service) return "outro culto";
    const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(service.date || ""));
    const day = date ? `${date[3]}/${date[2]}` : "";
    const name = String(service.title || service.name || "").trim();
    if (name && day && !name.includes(day)) return `${name} ${day}`;
    return name || day || "um culto";
}

// The Setlist items that point at any of `ids`.
export const itemsUsing = (ids, serviceItems = []) => {
    const set = ids instanceof Set ? ids : new Set(ids);
    return serviceItems.filter((it) => it && it.contentId && set.has(it.contentId));
};

// The warning lines for rows a Setlist uses ("2 estão na setlist de Domingo 20/10").
export function setlistLines(ids, { serviceItems = [], services = [] } = {}, noun = NOUNS.song) {
    const using = itemsUsing(ids, serviceItems);
    if (!using.length) return [];
    const rows = new Set(using.map((it) => it.contentId));
    const byService = new Map();
    for (const it of using) byService.set(it.serviceId, (byService.get(it.serviceId) || 0) + 1);
    const where = [...byService.keys()].map((sid) => services.find((s) => s.id === sid));
    const n = rows.size;
    const total = ids instanceof Set ? ids.size : ids.length;
    const verb = n === 1 ? "está" : "estão";
    const subject = total === 1 ? `${noun[2] ? "Ela" : "Ele"} ${verb}` : `${n} ${verb}`;
    const places = where.length === 1 ? `na setlist de ${serviceName(where[0])}` : `em ${where.length} setlists`;
    return [`${subject} ${places}: ${using.length === 1 ? "o item sai" : "os itens saem"} de lá também.`];
}

// The modelos de culto that hold any of `ids`, as they are left without them:
// [{ id, items }] (a modelo applied later brought the deleted item back).
const listOf = (v) => (Array.isArray(v) ? v : []);
export function templatesWithout(ids, templates = []) {
    const set = new Set(ids);
    return templates.filter((t) => itemsUsing(set, listOf(t?.items)).length)
        .map((t) => ({ id: t.id, items: t.items.filter((it) => !set.has(it?.contentId)).map((it, order) => ({ ...it, order })) }));
}
export function templateLines(ids, templates = [], noun = NOUNS.song) {
    const n = new Set(templates.flatMap((t) => itemsUsing(ids, listOf(t?.items)).map((it) => it.contentId))).size;
    if (!n) return [];
    const many = templatesWithout(ids, templates).length;
    const subject = ids.length === 1 ? `${noun[2] ? "Ela" : "Ele"} está` : `${n} ${n === 1 ? "está" : "estão"}`;
    return [`${subject} em ${many} ${plural(many, ["modelo de culto", "modelos de culto"])}: ${n === 1 ? "sai" : "saem"} de lá também.`];
}

// A playback's versions (mediaTakes.js) live in its Mídia row alone: deleted,
// the songs on it keep one file and the Setlist items that had picked another
// version go back to it, with nothing on the row to show it (DEZ-381).
// The rows with versions, each with the songs on any of its files.
const withVersions = (rows, songs) => rows.filter((m) => takesOf(m).length > 1)
    .map((m) => { const files = new Set(filesOfMedia(m)); return { m, def: defaultTake(m), songs: songs.filter((s) => s?.audio_url && files.has(s.audio_url)) }; });
export function versionLines(rows, { songs = [], serviceItems = [], services = [], templates = [] } = {}) {
    const picks = [];
    const using = [];
    const places = [...serviceItems.map((it) => [it, () => `na setlist de ${serviceName(services.find((s) => s.id === it.serviceId))}`]),
        ...templates.flatMap((t) => listOf(t?.items).map((it) => [it, () => `no modelo de culto ${t.name || "sem nome"}`]))];
    for (const { m, def, songs: on } of withVersions(rows, songs)) {
        using.push(...on);
        const ids = new Set(on.map((s) => s.id));
        for (const [it, where] of places) {
            const t = it?.take_id && it.take_id !== def.id && String(it.type || "").toUpperCase() === "SONG" && ids.has(it.contentId) ? takesOf(m).find((x) => x.id === it.take_id) : null;
            if (t) picks.push({ it, t, where });
        }
    }
    const lines = [];
    if (picks.length === 1) lines.push(`“${picks[0].it.title || "Sem título"}” está ${takeLabel(picks[0].t) ? `na versão ${takeLabel(picks[0].t)}` : "em outra versão"} ${picks[0].where()}: volta para a padrão.`);
    else if (picks.length) lines.push(`${picks.length} itens de setlist escolheram outra versão: voltam para a padrão.`);
    if (using.length) lines.push(`${using.length === 1 ? `“${using[0].title || "Sem título"}” usa` : `${using.length} músicas usam`} este playback: ${using.length === 1 ? "fica" : "ficam"} só com a versão padrão, as outras saem.`);
    return lines;
}
// The songs on another version's file take the default's, which is what they
// played while the row was there (songsForPlayback): [{ id, audio_url }].
export const songsToDefault = (rows, songs = []) => withVersions(rows, songs).flatMap(({ m, def, songs: on }) => on.filter((s) => s.audio_url !== (def?.file_url || m.file_url)).map((s) => ({ id: s.id, audio_url: def?.file_url || m.file_url })));

// Where themes are named (`data`: the rows the console holds). -> lines.
// Deleting the default leaves none: what used it goes to the factory look
// (themeForKind), so nothing "volta ao padrão" (DEZ-382).
export const noDefaultLeft = (ids, themes = []) => themes.some((t) => t.is_default && ids.includes(t.id)) && !themes.some((t) => t.is_default && !ids.includes(t.id));
export function themeLines(ids, { songs = [], services = [], templates = [], outputPrefs = [], user = null, themes = [] } = {}) {
    const set = new Set(ids);
    const lines = [];
    const defaults = themes.filter((t) => set.has(t.id) && t.is_default);
    if (defaults.length) lines.push(`${defaults.map((t) => t.name || "Tema sem nome").join(", ")} é o tema padrão${noDefaultLeft(ids, themes) ? ": sem ele, as músicas saem no estilo de fábrica até você marcar outro" : ""}.`);
    // None is the default afterwards (`themes` empty: not read).
    const none = themes.length > 0 && !themes.some((t) => t.is_default && !set.has(t.id));
    const counts = [
        [services.filter((s) => set.has(s.theme_id)).length, ["culto", "cultos"]],
        [templates.filter((t) => set.has(t.theme_id)).length, ["modelo de culto", "modelos de culto"]],
        [outputPrefs.filter((p) => set.has(p.theme_id)).length, ["saída", "saídas"]],
        [user ? ["bible_theme_id", "text_theme_id", "timer_theme_id"].filter((k) => set.has(user[k])).length : 0, ["tema padrão de um tipo", "temas padrão de um tipo"]],
    ].filter(([n]) => n > 0);
    if (counts.length) {
        const words = counts.map(([n, w]) => `${n} ${plural(n, w)}`);
        const who = words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} e ${words[words.length - 1]}`;
        // "1 música usa", "2 músicas usam", "1 música e 1 culto usam".
        const one = counts.length === 1 && counts[0][0] === 1;
        lines.push(`${who} ${one ? "usa" : "usam"} ${set.size === 1 ? "este tema" : "algum deles"}: ${none ? `${one ? "fica" : "ficam"} no estilo de fábrica` : `${one ? "volta" : "voltam"} ao padrão`}.`);
    }
    return lines;
}

// The question (ConfirmDialog: title, list, warn, text, ok). One row asks
// the way a single Excluir always did; several, by count.
export function bulkDeleteQuestion({ noun = NOUNS.item, names = [], warn = [], text = "", ok = "Excluir" } = {}) {
    const n = names.length;
    const [one, many, fem] = noun;
    if (n === 1) {
        return { title: `Excluir ${fem ? "a" : "o"} ${one}?`, text: [`"${String(names[0] || "").trim() || "Sem nome"}" sai do KERYX de vez.`, text].filter(Boolean).join(" "), warn, ok };
    }
    return { title: `Excluir ${n} ${many}?`, list: nameList(names), warn, text, ok: `${ok} ${n}` };
}

// After a bulk take-out: the order each remaining item of each touched culto
// takes (only the ones that change). `rest`: the items still in the store.
export function renumberPlan(rest = []) {
    const byService = new Map();
    for (const it of rest) {
        if (!byService.has(it.serviceId)) byService.set(it.serviceId, []);
        byService.get(it.serviceId).push(it);
    }
    const plan = [];
    for (const list of byService.values()) {
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        list.forEach((it, i) => { if (it.order !== i) plan.push({ id: it.id, order: i }); });
    }
    return plan;
}

// "3 excluídas", "1 excluído" — the toast after, by the noun's gender.
export function deletedSay(n, noun = NOUNS.item, failed = 0) {
    const [one, many, fem] = noun;
    const done = n === 1 ? `${fem ? "Excluída" : "Excluído"}: 1 ${one}` : `${n} ${many} ${fem ? "excluídas" : "excluídos"}`;
    return failed ? `${done} · ${failed} não ${failed === 1 ? "pôde" : "puderam"} ser ${fem ? (failed === 1 ? "excluída" : "excluídas") : (failed === 1 ? "excluído" : "excluídos")}.` : `${done}.`;
}

// Taking several backgrounds out at once (owner 2026-10-21, the "Seleção
// múltipla" mockup, M3 = A): each goes as its origin says (backgroundActions),
// split for ONE question — factory photos out of the library for good
// (hidden; the file is the app's, never deleted; owner 2026-10-23: no
// Excluídos), files sent here deleted (their Media row; their BackgroundPref
// after, prefsAfterDelete), Mídia pictures out of the backgrounds only (their
// BackgroundPref goes, the Mídia keeps them). One already excluded has
// nowhere further to go: `skipped`.
// One something still uses stays (owner 2026-12-27): `used`, [entry, names].
//   entries  the marked backgrounds (backgroundList entries)
//   by(url)  who uses it (backgroundUse.js)
// -> { exclude, delete, untrack, skipped, used }
export function backgroundRemoval(entries = [], by = () => []) {
    const plan = { exclude: [], delete: [], untrack: [], skipped: [], used: [] };
    for (const b of entries) {
        const out = backgroundActions(b)[0];
        const names = out ? by(b.url) : [];
        if (names.length) { plan.used.push([b, names]); continue; }
        (out ? plan[out] : plan.skipped).push(b);
    }
    return plan;
}

// After the files were deleted: what happens to their BackgroundPref rows —
// only of rows whose Media delete went through, and nothing while another copy
// of the file is still a background row (it would lose its look and category).
//   deleted          the entries whose Media row is gone
//   backgroundMedia  every background row of the Media table, as it was
//   inUse(url)       whether something still shows it (backgroundUse.js)
// -> { drop, hide }: the ids to delete, and the ones that stay hidden: the file
// was free when it was asked (backgroundRemoval) and something took it since,
// here or on another computer, which keeps its dim and blur.
export function prefsAfterDelete(deleted = [], backgroundMedia = [], inUse = () => false) {
    const gone = new Set(deleted.map((b) => b.mediaId));
    const ids = { drop: new Set(), hide: new Set() };
    for (const b of deleted) {
        const kept = backgroundMedia.some((m) => !gone.has(m.id) && m.file_url === b.url);
        if (b.pref?.id && !kept) ids[inUse(b.url) ? "hide" : "drop"].add(b.pref.id);
    }
    return { drop: [...ids.drop], hide: [...ids.hide] };
}

// The action for the marked backgrounds (owner 2026-10-22, "use excluir"):
// with any factory photo or file sent here among them — both leave for good
// (owner 2026-10-23) — it is Excluir… with the trash (Excluir = apaga);
// otherwise, Mídia pictures only, Tirar dos fundos… with the x (they stay in
// the Mídia). `plan`: backgroundRemoval.
export function backgroundAction(plan = {}) {
    return plan.delete?.length || plan.exclude?.length ? { label: "Excluir…", icon: "trash", verb: "Excluir" } : { label: "Tirar dos fundos…", icon: "x", verb: "Tirar" };
}

const usedBy = ([b, names]) => `${b.name} (${nameList(names, 3).join(", ")})`;

// In the question's place when nothing can go: who uses it, and what to do.
export function inUseNotice(used = []) {
    const one = used.length === 1;
    const stays = one ? "O fundo continua na biblioteca." : "Eles continuam na biblioteca.";
    // A list that would not read: nobody to name.
    if (used.every(([, names]) => names.length === 1 && names[0] === UNREAD_USE)) return { info: true, no: "Fechar", title: "Não deu para tirar da biblioteca", text: `${UNREAD_USE}. ${stays}` };
    return {
        info: true, no: "Fechar",
        title: one ? `"${used[0][0].name}" está em uso` : `Os ${used.length} fundos estão em uso`,
        list: one ? nameList(used[0][1], 8) : nameList(used.map(usedBy)),
        text: `${stays} Para tirar, escolha antes outro fundo ${one && used[0][1].length === 1 ? "ali" : "em cada um desses lugares"}.`,
    };
}

// The one question for several backgrounds (backgroundRemoval in
// backgroundPrefs.js): it says where each origin goes. What leaves for good
// is the amber line, the verb is Excluir, and it opens on Cancelar.
// The ones in use stay, named with who uses them. null = nothing goes
// (inUseNotice says why when they are in use).
export function backgroundQuestion({ exclude = [], delete: del = [], untrack = [], skipped = [], used = [] } = {}) {
    const going = [...exclude, ...del, ...untrack];
    const n = going.length;
    if (!n) return null;
    const count = (list, one, many) => `${list.length === 1 ? `1 ${one}` : `${list.length} ${many}`}`;
    const text = [
        untrack.length && `${count(untrack, "é da Mídia e sai", "são da Mídia e saem")} só dos fundos: a Mídia continua com ${untrack.length === 1 ? "ele" : "eles"}.`,
        skipped.length && `${count(skipped, "já saiu", "já saíram")} da biblioteca.`,
        used.length && `${count(used, "está em uso e fica", "estão em uso e ficam")}: ${nameList(used.map(usedBy)).join("; ")}.`,
    ].filter(Boolean).join(" ");
    const warn = [
        exclude.length && `${count(exclude, "vem com o KERYX e sai", "vêm com o KERYX e saem")} da biblioteca de vez: para usar de novo, traga a imagem do computador.`,
        del.length && `${count(del, "foi enviado para a biblioteca e é excluído", "foram enviados para a biblioteca e são excluídos")} de vez.`,
    ].filter(Boolean);
    const { verb } = backgroundAction({ delete: del, exclude });
    return {
        title: n === 1 ? `${verb} o fundo?` : `${verb} ${n} fundos?`,
        list: nameList(going.map((b) => b.name)),
        warn, text,
        ok: n === 1 ? verb : `${verb} ${n}`,
        danger: del.length + exclude.length > 0,
    };
}

// The toast after: what went where.
export function backgroundSay({ exclude = 0, delete: del = 0, untrack = 0, failed = 0 } = {}) {
    const gone = exclude + del;
    const parts = [
        gone && `${gone} ${gone === 1 ? "excluído" : "excluídos"}`,
        untrack && `${untrack} só fora dos fundos`,
    ].filter(Boolean);
    const n = exclude + del + untrack;
    const head = `${n === 1 ? "1 fundo saiu" : `${n} fundos saíram`} da biblioteca`;
    return `${head}${parts.length ? ` · ${parts.join(" · ")}` : ""}${failed ? ` · ${failed} não ${failed === 1 ? "pôde" : "puderam"} sair` : ""}.`;
}

// Taking several items out of one culto's setlist (the Setlist and Planejar
// o culto): "Tirar", never "Excluir" (the songs and files stay in the
// KERYX), so it opens on the action, as the one-item question does.
export function takeOutManyQuestion(names = []) {
    const n = names.length;
    return {
        title: `Tirar ${n} ${n === 1 ? "item" : "itens"} da setlist?`,
        list: nameList(names),
        text: `${n === 1 ? "Ele sai" : "Eles saem"} da setlist deste culto e ${n === 1 ? "continua" : "continuam"} no KERYX.`,
        ok: `Tirar ${n}`,
    };
}
// The toast after (takeOutMany's count of the ones that would not go).
export function takenOutSay(total, failed = 0) {
    const n = total - failed;
    if (n <= 0) return "Não foi possível tirar os itens.";
    const done = `${n} ${n === 1 ? "item tirado" : "itens tirados"} da setlist`;
    return failed ? `${done} · ${failed} não ${failed === 1 ? "pôde ser tirado" : "puderam ser tirados"}.` : `${done}.`;
}

// What a culto of the GERAR holds of the KERYX's own (its look, its notes, the
// Escala, the Autoplay, its state), as before anyone used it. The rest is the
// event's. A new column of Service goes here too (bulkDelete.test.mjs).
const EMPTY_CULTO = Object.freeze({
    theme_id: null, kind_themes: null, background: null, standby_background: null, templateId: null,
    worship_team: null, notes: null, operator_notes: null, service_type: "culto", event_description: null,
    autoplay: false, autoplay_gap: null, status: "DRAFT",
});

// The cultos with something of them here. One of the GERAR that was emptied, or
// only opened, stays in the lists, but it has nothing to copy and was no culto
// of its month: as one made here, which is gone once it is excluded. `sent`: the
// songs sent in them (SongHistory); `held`: which of unsureCultos have an item.
const blank = (v) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);
const untouched = (s) => Object.entries(EMPTY_CULTO).every(([k, v]) => blank(s[k]) || s[k] === v);
export function plannedCultos(services, held, sent) {
    const out = new Set(unsureCultos(services, sent).filter((id) => !held.includes(id)));
    return services.filter((s) => !out.has(s.id));
}
// The ones only their setlist can tell: the ids to ask the items of.
export function unsureCultos(services, sent = []) {
    const used = new Set(sent.map((h) => h.service_id));
    return services.filter((s) => isGerarCulto(s.id) && !used.has(s.id) && untouched(s)).map((s) => s.id);
}

// Excluir culto (Planejar o culto): the culto first, so one that is refused
// (it throws) keeps its whole setlist; then its items, read from the store —
// the page's list may lag. An item left behind belongs to no culto: no screen
// shows it (audit DEZ-444). `entities`: keryx.entities.
// A culto of the GERAR is emptied, never deleted: the event is still there, and
// a delete here would take it from a computer that uses it. Its items stay on
// screen when they would not go, so the first refusal is thrown, after the rest.
// -> true when the culto went, false when it is still there: its tab stays, and
// the church's active culto too.
export async function deleteCulto(entities, id) {
    if (isGerarCulto(id)) {
        const items = (await entities.ServiceItem.filter({ serviceId: id })) || [];
        await entities.Service.update(id, EMPTY_CULTO);
        let refused = null;
        for (const it of items) await entities.ServiceItem.delete(it.id).catch((err) => { refused ||= err; });
        if (refused) throw refused;
        return false;
    }
    await entities.Service.delete(id);
    const items = (await entities.ServiceItem.filter({ serviceId: id }).catch(() => [])) || [];
    for (const it of items) await entities.ServiceItem.delete(it.id).catch(() => {});
    return true;
}
