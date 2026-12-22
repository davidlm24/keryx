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

// store: keryx.entities.ServiceItem; places: placesOf's.
export { saveTogether as savePlaces } from "./saveTogether.js";
