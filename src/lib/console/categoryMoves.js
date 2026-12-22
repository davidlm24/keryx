// What a category's rename or deletion (library/FundoCategories.jsx) moves,
// all or nothing: a name left on some of the files came back as a category
// of its own, and the same rename was then refused, "Já existe" (audit
// DEZ-445). So the files go first and the church's list changes after them.
// Pure but for the store: tested in categoryMoves.test.mjs.
import { saveTogether } from "./saveTogether.js";

// store: keryx.entities.Media; rows: the files.
export const moveMedia = (store, rows, to) => saveTogether(store, rows.map((m) => ({ id: m.id, category: to })));

// store: keryx.entities.BackgroundPref; entries: backgroundList's. A photo
// with no settings yet (its category is the code's) gets its row.
export async function moveFundos(store, entries, to) {
    const bare = entries.filter((b) => !b.pref?.id);
    if (bare.length) await store.bulkCreate(bare.map((b) => ({ source: b.source, category: to })));
    await saveTogether(store, entries.filter((b) => b.pref?.id).map((b) => ({ id: b.pref.id, category: to })));
}
