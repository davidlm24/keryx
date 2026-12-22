// The place in the Setlist of the item on air after it left the list (taken
// out, or disabled in Planejar o culto, on this computer or another):
// DEZ-268, DEZ-272. With the row gone, "Próximo item" went back to the first
// item of the culto and Autoplay stopped without a word. While the row is in
// the list the console remembers what stood before and after it
// (useSetlistPlace.js keeps it on this computer); once it is gone, the row is
// put back there for whoever asks what comes next — disabled, so it is never
// sent, and never drawn. Plain JS, console only.

// The memory: { serviceId, item, before: [id], after: [id] } or null. The
// same object while nothing changed.
export function rememberPlace(mem, { serviceId, items, airItemId }) {
    const at = serviceId && airItemId ? items.findIndex((i) => i.id === airItemId) : -1;
    if (at < 0) return mem || null;
    const ids = items.map((i) => i.id);
    const { id, type, title, contentId, duration, take_id, end_action } = items[at];
    const next = { serviceId, item: { id, type, title, contentId, duration, take_id, end_action }, before: ids.slice(0, at), after: ids.slice(at + 1) };
    return mem && JSON.stringify(mem) === JSON.stringify(next) ? mem : next;
}

// The list with the item on air back in its place (`gone`, disabled) when it
// left it: after the nearest one that stood before it, unless what followed
// it now comes first. The list as it is when the item is there, was never
// seen in this culto's list, or nothing that stood around it is left; and
// when it was sent before KERYX was closed (`itemAt` null: restoreState): last
// week's last song, tidied out of the Setlist since, is not on air, so the
// culto starts at the first item.
export function withPlace(items, mem, { serviceId, airItemId, itemAt }) {
    if (!airItemId || itemAt === null || mem?.serviceId !== serviceId || mem?.item?.id !== airItemId || !mem.before || !mem.after || items.some((i) => i.id === airItemId)) return items;
    const at = (id) => items.findIndex((i) => i.id === id);
    const before = at([...mem.before].reverse().find((id) => at(id) >= 0));
    const after = at(mem.after.find((id) => at(id) >= 0));
    if (before < 0 && after < 0) return items;
    const slot = before >= 0 && (after < 0 || before < after) ? before + 1 : after;
    return [...items.slice(0, slot), { ...mem.item, serviceId, enabled: false, gone: true }, ...items.slice(slot)];
}
