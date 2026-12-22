// Excluir, one row or several: ONE question with what uses them (the words are
// bulkDelete.js), then the rows go one by one, and what pointed at them is put
// right from what the store holds THEN: the question may have been open while
// the phone or another computer added the item to a setlist (DEZ-406). The
// store comes in (`entities`, `me`, `takeOutMany`: bulkActions.js), so it runs
// under node --test (deleteRows.test.mjs).
import { NOUNS, bulkDeleteQuestion, setlistLines, templateLines, templatesWithout, versionLines, songsToDefault, themeLines, noDefaultLeft, itemsUsing, deletedSay } from "./bulkDelete.js";

// Kinds a Setlist item can point at (ServiceItem.contentId).
const IN_SETLISTS = new Set(["song", "media", "notice", "material"]);
const USED_BY = {
    setlists: { serviceItems: "ServiceItem", services: "Service", templates: "ServiceTemplate" },
    theme: { songs: "Song", services: "Service", templates: "ServiceTemplate", outputPrefs: "OutputPref", themes: "ProjectionTheme" },
};

// A list that could not be read is left out: it warns of nothing, and no item
// is "acabou de entrar" by it.
async function usageOf({ entities, me }, kind) {
    const tables = kind === "theme" ? USED_BY.theme : IN_SETLISTS.has(kind) ? { ...USED_BY.setlists, ...(kind === "media" ? { songs: "Song" } : {}) } : {};
    const names = Object.keys(tables);
    const lists = await Promise.all(names.map((k) => entities[tables[k]].list().then((r) => r || []).catch(() => undefined)));
    const data = Object.fromEntries(names.map((k, i) => [k, lists[i]]));
    return kind === "theme" ? { ...data, user: await me().catch(() => null) } : data;
}

// rows: the marked rows (each with an id); kind: a key of NOUNS; text: an
// extra line ("Os arquivos continuam na pasta de mídia."); remove: how one
// row goes (default: the entity's delete); after: the toast's tail.
// -> the rows that went ([] when the answer was no).
export async function deleteRows(store, { confirm, say, entity, kind, rows, nameOf = (r) => r.title, text = "", remove = null, after = "" }) {
    if (!rows?.length) return [];
    const { entities, takeOutMany } = store;
    const noun = NOUNS[kind] || NOUNS.item;
    const ids = rows.map((r) => r.id);
    let data = {};
    try { data = await usageOf(store, kind); } catch { /* the question still asks, without the warning */ }
    const inSetlists = IN_SETLISTS.has(kind);
    const warn = inSetlists ? [...setlistLines(ids, data, noun), ...templateLines(ids, data.templates, noun), ...(kind === "media" ? versionLines(rows, data) : [])]
        : kind === "theme" ? themeLines(ids, data) : [];
    const ok = await confirm(bulkDeleteQuestion({ noun, names: rows.map(nameOf), warn, text }));
    if (!ok) return [];
    const gone = [];
    for (const r of rows) {
        try {
            await (remove ? remove(r) : entities[entity].delete(r.id));
            gone.push(r);
        } catch { /* counted below */ }
    }
    const failed = rows.length - gone.length;
    let late = 0;
    if (inSetlists && gone.length) {
        const goneIds = gone.map((r) => r.id);
        const again = (name, was) => entities[name].list().then((r) => r || was || []).catch(() => was || []);
        const using = itemsUsing(goneIds, await again("ServiceItem", data.serviceItems));
        const known = new Set((data.serviceItems || []).map((it) => it.id));
        late = data.serviceItems ? using.filter((it) => !known.has(it.id)).length : 0;
        if (using.length) await takeOutMany(using).catch(() => {});
        for (const { id, items } of templatesWithout(goneIds, await again("ServiceTemplate", data.templates))) await entities.ServiceTemplate.update(id, { items }).catch(() => {});
        if (kind === "media") for (const { id, audio_url } of songsToDefault(gone, await again("Song", data.songs))) await entities.Song.update(id, { audio_url }).catch(() => {});
    }
    const lateSay = late ? ` ${late} ${late === 1 ? "item que acabou de entrar na setlist saiu" : "itens que acabaram de entrar na setlist saíram"} também.` : "";
    const noDefault = kind === "theme" && noDefaultLeft(gone.map((r) => r.id), data.themes) ? " Sem tema padrão: vale o estilo de fábrica." : "";
    say?.(`${deletedSay(gone.length, noun, failed)}${lateSay}${noDefault}${after && gone.length ? ` ${after}` : ""}`);
    return gone;
}
