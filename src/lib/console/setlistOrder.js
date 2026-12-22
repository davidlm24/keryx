// The places of a Setlist's items (ServiceItem.order), saved together: one
// transaction, so a write that fails leaves the order that was there, never
// half of the new one (audit DEZ-443). Every page that moves, adds or takes
// out an item comes here. Pure: tested in setlistOrder.test.mjs.

// The rows whose place changes for `list` to be the order: numbered from 0,
// with `room` places left empty before index `at` (for the rows going in).
// -> [{ id, order }]
export function placesOf(list, at = (list || []).length, room = 0) {
    return (list || []).flatMap((it, i) => {
        const order = i < at ? i : i + room;
        return it.order === order ? [] : [{ id: it.id, order }];
    });
}

// The place after the last item: never the count, which falls short where an
// item taken out on another computer left a hole.
export const endPlace = (items) => (items || []).reduce((n, it) => Math.max(n, (it.order ?? -1) + 1), 0);

// store: keryx.entities.ServiceItem. An item another computer took out in
// that moment would refuse them all: the ones still there go, once more.
export async function savePlaces(store, places) {
    if (!places.length) return;
    try {
        await store.bulkUpdate(places);
    } catch (err) {
        if (err?.status !== 404) throw err;
        const here = new Set((await store.filter({ id: places.map((p) => p.id) })).map((r) => r.id));
        const left = places.filter((p) => here.has(p.id));
        if (left.length === places.length) throw err;
        if (left.length) await store.bulkUpdate(left);
    }
}
