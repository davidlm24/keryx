import { keryx } from "@/api/keryxClient";
import { isSection, typeLabel } from "@/lib/console/setlist";
import { renumberPlan } from "@/lib/console/bulkDelete";
import { savePlaces } from "@/lib/console/setlistOrder";

// Taking an item out of the Setlist (owner 2026-10-16, 0.2.18), shared by the
// console's Setlist (right click) and Planejar o culto. "Tirar", never
// "Excluir": the song, passage or file stays in the KERYX; only its place in
// this culto goes. No rendering here.

// The question asked first (useConfirm).
export function takeOutQuestion(item) {
    const name = item?.title || typeLabel(item?.type);
    return isSection(item)
        ? { title: "Tirar a seção?", text: `A seção "${name}" sai da setlist; os itens dela continuam.`, ok: "Tirar" }
        : { title: "Tirar da setlist?", text: `"${name}" sai da setlist deste culto e continua no KERYX.`, ok: "Tirar" };
}

// The rest of each culto numbered again from what the store holds (never the
// list on screen, which may lag). The items are out already: one that fails
// only leaves a hole, which still sorts and closes at the next change.
async function closeHoles(serviceIds) {
    try {
        const rest = [];
        for (const serviceId of serviceIds) rest.push(...((await keryx.entities.ServiceItem.filter({ serviceId }, "order")) || []));
        await savePlaces(keryx.entities.ServiceItem, renumberPlan(rest));
    } catch { /* a hole stays */ }
}

// Out of the setlist, and the rest numbered again.
export async function takeOut(item) {
    await keryx.entities.ServiceItem.delete(item.id);
    await closeHoles([item.serviceId]);
}

// Several at once (a selection, or the items of rows being deleted): every
// one out first, then each culto numbered again ONCE from the store
// (renumberPlan) — taking out one by one renumbered after each. -> how many
// could not be taken out.
export async function takeOutMany(items) {
    let failed = 0;
    for (const it of items) {
        try { await keryx.entities.ServiceItem.delete(it.id); } catch { failed++; }
    }
    await closeHoles([...new Set(items.map((it) => it.serviceId).filter(Boolean))]);
    return failed;
}
