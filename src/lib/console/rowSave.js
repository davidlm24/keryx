// An editor's draft saved over a row that may have moved (audit 2026-12-22,
// DEZ-159, DEZ-279, DEZ-442). The aviso, the Escola material and the theme
// editors read their row once and sent every field back: what another window or
// computer had changed meanwhile was undone, and a row deleted there refused
// every Salvar. Here only what was changed in this editor is written, over the
// row read again; the same field changed on both sides asks, and a row that is
// gone can be saved as a new one. The song and the Mídia's file have their own
// (songRevision.js, mediaEdit.js). Pure, tested (rowSave.test.mjs). Console only.
import { songRevision } from "./songRevision.js";

const blank = (v) => v === undefined || v === null || v === "";
export const sameValue = (a, b) => (blank(a) && blank(b)) || JSON.stringify(a) === JSON.stringify(b);

// A row that was deleted reads as null; any other error is thrown (the store
// answers a missing row with a 404, never with null: DEZ-424).
export const orGone = (job) => Promise.resolve(job).catch((err) => { if (err?.status === 404) return null; throw err; });

// What a draft is stamped with (draftRecovery.js): the editor's own fields,
// never the row's date nor what other pages write on it.
export const draftStamp = (fields) => songRevision(fields);

// The fields of `now` that are not what `was` says. `groups`: fields that only
// mean something together (a background's kind, value and dim) go together.
export function changedFields(was, now, groups = []) {
    const out = Object.keys(now || {}).filter((k) => !sameValue(was?.[k], now[k]));
    for (const g of groups) if (g.some((k) => out.includes(k))) out.push(...g.filter((k) => !out.includes(k)));
    return out;
}

// The draft over the row as it is now: what was not touched here takes the row's.
export function draftOver(was, draft, fresh, groups = []) {
    return { ...fresh, ...Object.fromEntries(changedFields(was, draft, groups).map((k) => [k, draft[k]])) };
}

// The fields changed here and, to something else, over there too.
export function clashes(was, draft, fresh, groups = []) {
    const there = changedFields(was, fresh, groups);
    return changedFields(was, draft, groups).filter((k) => there.includes(k) && !sameValue(draft[k], fresh[k]));
}

// `was` / `draft`: the row as the editor opened it and as it is there now, both
// as `fields` reads a row; `finish`: what is derived from them (a title, a
// class's name), over the two sides joined. `overwrite` and `recreate` ask
// ("Gravar por cima", "Salvar como novo"). -> the row saved, or null when the
// operator said no.
export async function saveRow({ was, draft, fields = (row) => row, groups = [], finish = (d) => d, read, update, create, overwrite, recreate }) {
    const asNew = async () => ((await recreate()) ? create(finish(draft)) : null);
    const row = await orGone(read());
    if (!row) return asNew();
    const fresh = fields(row);
    if (clashes(was, draft, fresh, groups).length && !(await overwrite(row))) return null;
    const next = finish(draftOver(was, draft, fresh, groups));
    const patch = Object.fromEntries(changedFields(row, next).map((k) => [k, next[k]]));
    if (!Object.keys(patch).length) return row;
    return (await orGone(update(patch))) || asNew();
}

// The two questions, one wording for every editor. `the`: "O aviso", "A música".
const she = (the) => /^A /.test(the);
const there = "em outra janela ou computador depois que você abriu";
export const movedQuestion = (the, name) => ({
    title: `${the} mudou em outro lugar`,
    text: `"${name}" foi ${she(the) ? "salva" : "salvo"} ${there} ${she(the) ? "esta" : "este"}. Gravar o que está aqui por cima?`,
    ok: "Gravar por cima", danger: true,
});
export const goneQuestion = (the, name, more = "") => ({
    title: `${the} foi ${she(the) ? "excluída" : "excluído"} em outro lugar`,
    text: `"${name}" foi ${she(the) ? "excluída" : "excluído"} ${there} ${she(the) ? "esta" : "este"}. Salvar o que está aqui como ${she(the) ? "nova" : "novo"}?${more ? ` ${more}` : ""}`,
    ok: `Salvar como ${she(the) ? "nova" : "novo"}`,
});
