import { useEffect, useMemo, useState } from "react";
import { keryx } from "@/api/keryxClient";
import { nextItems, hasItems, listedService } from "@/lib/network/views";
import { liveRead } from "@/lib/liveRead";
import { useUser } from "./useUser";

// The Setlist to list (listedService): the church's active culto; the last
// item's is read only without one (the shared rows may have been joined
// since it was sent, mergePlan).
function useServiceId(live) {
    const active = useUser((u) => u?.active_service_id);
    const [fromItem, setFromItem] = useState(null);
    const itemId = (!active && live?.session?.itemId) || null;
    useEffect(() => {
        if (!itemId) { setFromItem(null); return undefined; }
        return liveRead(() => keryx.entities.ServiceItem.get(itemId), (it) => setFromItem(it?.serviceId || null));
    }, [itemId]);
    return live ? listedService(active, live.session, fromItem) : undefined;
}

// The service's items, from the database (a network screen reads it like the
// console does), kept current by the store's realtime changes; null until read.
function useServiceItems(serviceId) {
    const [items, setItems] = useState(null);
    useEffect(() => {
        setItems(null);
        if (!serviceId) return undefined;
        return liveRead(() => keryx.entities.ServiceItem.filter({ serviceId }, "order"), setItems,
            (load) => keryx.entities.ServiceItem.subscribe((change) => { if (change?.data?.serviceId === serviceId || change?.type === "delete") load(); }));
    }, [serviceId]);
    return items;
}

// What comes next in the church's Setlist, for the Pastor and Palco screens
// (PastorScreen's "Próximo", a layout's "Próximos da Setlist"): the playable
// items after the one on air, up to `count`, and whether that Setlist has
// any (hasItems; layouts.js noItemsText).
export function useUpcoming(live, count = 10) {
    const session = live?.session || null;
    const serviceId = useServiceId(live);
    const items = useServiceItems(serviceId);
    const upcoming = useMemo(() => nextItems(items, session, count), [items, session, count]);
    return { upcoming, hasService: hasItems(items, serviceId) };
}
