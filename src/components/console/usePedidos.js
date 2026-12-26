import { useEffect, useRef, useState } from "react";
import { freshMessages, messageSay, unreadCount, newestAt, pedidosOf, chatOf, isPedido, tabOf } from "@/lib/console/pedidos";
import { chatSeen, chatUnread, messagePlace, placeWords } from "@/lib/console/gerarCulto";

// What the console says when the Equipe writes (Rodada Q, PR2), mounted once
// in Console.jsx (never in /Janela; a Ferramentas panel in a window of its own uses
// only its dots, useSeenTabs below). The runner's chat.send / request.send
// are quiet: the toast comes from here, from the culto's ServiceMessage rows,
// so a pedido synced from another computer is said too, and never twice —
// the ids said live in this window's sessionStorage, so a reload does not
// repeat them, and only a row sent in the last 2 minutes is said at all.
// What the operator wrote never makes a toast or a dot. The toast's Ver opens
// Pedidos e chat on that tab, where the operator is (`focus(id)`, owner 2026-12-26;
// nothing opens by itself, and no message changes the tabs of Ferramentas). A
// row whose tab is open on screen (`open[id]`) says nothing: the operator is
// reading it there. Each tab's dot, and the balloon's number: the rows newer
// than the last one seen with that tab open (localStorage, this computer) —
// the bell has no pedido any more, the number keeps them.
// A chat message of another culto of the GERAR (owner 2026-12-22; `gerar`:
// useGerarChat) is not in the conversation on screen: its toast says the
// culto and Ver changes the strip to it. The strip never moves by itself, or
// what is being written would go to another culto.
const TOLD_KEY = "keryx.console.pedidos.told";
const SEEN_KEY = { pedidos: "keryx.console.pedidos.seen", chat: "keryx.console.chat.seen" };
const CULTOS_KEY = "keryx.console.chat.cultos"; // { culto of the GERAR | "": ISO }, over the one mark of before

const readTold = () => {
    try {
        const list = JSON.parse(window.sessionStorage.getItem(TOLD_KEY) || "[]");
        return new Set(Array.isArray(list) ? list.filter((id) => typeof id === "string") : []);
    } catch { return new Set(); }
};
const readKey = (key) => {
    try { return window.localStorage.getItem(key) || ""; } catch { return ""; }
};
const readCultos = () => {
    try {
        const by = JSON.parse(readKey(CULTOS_KEY) || "{}");
        return by && typeof by === "object" && !Array.isArray(by) ? by : {};
    } catch { return {}; }
};
const readSeen = () => ({ pedidos: readKey(SEEN_KEY.pedidos), chat: { base: readKey(SEEN_KEY.chat), by: readCultos() } });

export function usePedidos({ c, messages, open = {}, focus, gerar }) {
    const told = useRef(null);
    if (!told.current) told.current = readTold();
    const latest = useRef(null);
    latest.current = { c, focus, open, gerar };
    useEffect(() => {
        const fresh = freshMessages(messages, told.current);
        if (!fresh.length) return;
        for (const r of fresh) told.current.add(r.id);
        // Keep the list short: the ids of the last few hundred rows are enough.
        try { window.sessionStorage.setItem(TOLD_KEY, JSON.stringify([...told.current].slice(-300))); } catch { /* this window only */ }
        const { c: con, open: isOpen, gerar: chat } = latest.current;
        const view = chat.viewNow();
        const readHere = (r) => isOpen[tabOf(r)] && (isPedido(r) || messagePlace(r, view) === "here");
        const unread = fresh.filter((r) => !readHere(r));
        if (!unread.length) return;
        const last = unread[unread.length - 1];
        const place = isPedido(last) ? "here" : messagePlace(last, view);
        // The end stays in the bar, the message gives way first (noticeParts).
        const tail = `${isPedido(last) ? "" : placeWords(last, view)}${unread.length > 1 ? ` · e mais ${unread.length - 1}` : ""}`;
        // Ver runs seconds later: the console as it is then (DEZ-365).
        const see = () => {
            if (place === "other") latest.current.gerar.choose(last.gerar_event.id);
            latest.current.focus(tabOf(last));
        };
        // Nowhere to open it yet: its culto is not near.
        con.say(`${messageSay(last)}${tail}`, place === "away" ? null : { label: "Ver", run: see }, { important: true, tail });
    }, [messages]);

    return { unread: useSeenTabs({ messages, open, view: gerar.view }) };
}

// Each tab's dot: a row newer than the last one seen with that tab open
// (localStorage, this computer). The console's panel and one in a window of
// its own (PanelPage.jsx, "Painéis em janela") both mark and read them, so a
// row read in either clears the dot in both (the `storage` event). `count`: how
// many wait, the number on the balloon. The Chat
// has a mark per culto of the GERAR (`view`: useGerarChat's): `cultos` are
// the ones Trocar has something new in.
export function useSeenTabs({ messages, open = {}, view }) {
    const [seen, setSeen] = useState(readSeen);
    useEffect(() => {
        const on = (e) => { if (e.key === null || [...Object.values(SEEN_KEY), CULTOS_KEY].includes(e.key)) setSeen(readSeen()); };
        window.addEventListener("storage", on);
        return () => window.removeEventListener("storage", on);
    }, []);
    useEffect(() => {
        const newest = open.pedidos ? newestAt(pedidosOf(messages)) : "";
        if (newest > seen.pedidos) {
            setSeen((cur) => ({ ...cur, pedidos: newest }));
            try { window.localStorage.setItem(SEEN_KEY.pedidos, newest); } catch { /* the dot comes back after a reload */ }
        }
        const chat = open.chat ? chatSeen(view, seen.chat) : null;
        if (chat) {
            setSeen((cur) => ({ ...cur, chat }));
            try { window.localStorage.setItem(CULTOS_KEY, JSON.stringify(chat.by)); } catch { /* the dot comes back after a reload */ }
        }
    }, [open.pedidos, open.chat, messages, seen, view.link, view.culto?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    const chat = chatUnread(chatOf(messages), view, seen.chat);
    const pedidos = open.pedidos ? 0 : unreadCount(pedidosOf(messages), seen.pedidos);
    // With the Chat open, only another culto's still waits.
    const waiting = open.chat ? chat.others : chat.count;
    return { pedidos: pedidos > 0, chat: waiting > 0, cultos: chat.cultos, count: pedidos + waiting };
}
