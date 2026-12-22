// Many rows of one entity changed in one transaction: a write that fails
// leaves them all as they were, never half done (audit DEZ-443, DEZ-445). A
// row another computer took out in that moment would refuse them all: the
// ones still there go, once more. store: keryx.entities.<Name>; rows:
// [{ id, ...changes }]. Tested in setlistOrder.test.mjs, categoryMoves.test.mjs.
export async function saveTogether(store, rows) {
    if (!rows.length) return;
    try {
        await store.bulkUpdate(rows);
    } catch (err) {
        if (err?.status !== 404) throw err;
        const here = new Set((await store.filter({ id: rows.map((r) => r.id) })).map((r) => r.id));
        const left = rows.filter((r) => here.has(r.id));
        if (left.length === rows.length) throw err;
        if (left.length) await store.bulkUpdate(left);
    }
}
