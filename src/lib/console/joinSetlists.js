// Two computers that made the shared Setlist before they synced: every
// console moves what the newer rows hold into the oldest (mergePlan: the same
// choice everywhere, so they converge). The row emptied is kept, not deleted:
// another computer may still write to it before it hears of the other one,
// and an item whose Service is gone is in a list no console shows (audit
// DEZ-055). No list of cultos shows it (cultosOf), and the oldest always
// wins. Pure but for the store it is given: tested in joinSetlists.test.mjs.
import { CONSOLE_KIND, mergePlan, mergedOrders } from "./consoleSetlist.js";
import { saveTogether } from "./saveTogether.js";

async function joinOnce(store) {
    const rows = await store.Service.filter({ service_type: CONSOLE_KIND });
    const plan = mergePlan(rows);
    if (!plan) return;
    for (const id of plan.drop) {
        const items = await store.ServiceItem.filter({ serviceId: id }, "order");
        if (items.length) {
            const have = await store.ServiceItem.filter({ serviceId: plan.keep });
            await saveTogether(store.ServiceItem, mergedOrders(have, items).map((it) => ({ ...it, serviceId: plan.keep })));
        }
        const messages = await store.ServiceMessage.filter({ serviceId: id });
        await saveTogether(store.ServiceMessage, messages.map((m) => ({ id: m.id, serviceId: plan.keep })));
        // Its notes after the kept row's, its papel de parede and theme where
        // that one has none; then off it, so what is taken off the kept row
        // later does not come back. Autoplay stays the kept row's: a list
        // never starts to go on by itself.
        const from = rows.find((s) => s.id === id);
        const notes = String(from.operator_notes || "").trim();
        if (!notes && !from.background && !from.theme_id) continue;
        const [kept] = await store.Service.filter({ id: plan.keep });
        const patch = {
            ...(notes && !String(kept.operator_notes || "").includes(notes) ? { operator_notes: [kept.operator_notes, notes].filter(Boolean).join("\n\n") } : {}),
            ...(from.background && !kept.background ? { background: from.background } : {}),
            ...(from.theme_id && !kept.theme_id ? { theme_id: from.theme_id } : {}),
        };
        if (Object.keys(patch).length) await store.Service.update(plan.keep, patch);
        await store.Service.update(id, { operator_notes: "", background: null, theme_id: "" });
    }
}

// -> join(): one at a time; asked while it works, it goes once more after.
export function createSetlistJoiner(store) {
    let working = null;
    let again = false;
    return () => {
        if (working) { again = true; return working; }
        working = (async () => {
            do { again = false; await joinOnce(store); } while (again);
        })().finally(() => { working = null; });
        return working;
    };
}
