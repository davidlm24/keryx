import { useCallback, useEffect, useRef, useState } from "react";
import { relayListen, relaySend } from "@/lib/janelaRelay";
import { teamFit, openingTab } from "@/lib/console/teamPane";

// Pedidos e chat in the Setlist's own window (owner 2026-12-26, request 6;
// PanelPage.jsx): open or not, its tab and its Novo pedido form are this
// window's. The console's balloon, Ver and its menus open it (team.open), only
// the × closes it. `front`: nothing is over the panel; `tab`: the one in front
// in Ferramentas; `layout`/`patch`: the console's layout (useSharedLayout), which
// keeps the pane's height for every place.
//
// `reading`: the tab someone is at, here or in a Ferramentas in a window of its
// own, told to the console (team.reading), and again when a console starts. On the
// desktop a window covered by another still reads as visible, so a message
// counts as read here only while the window has the focus or the pointer.
function useAttended() {
    const [on, setOn] = useState(() => document.hasFocus());
    useEffect(() => {
        const root = document.documentElement;
        const at = () => setOn(true);
        const off = () => setOn(document.hasFocus() || root.matches(":hover"));
        const out = () => setOn(document.hasFocus());
        window.addEventListener("focus", at);
        window.addEventListener("blur", off);
        root.addEventListener("mouseenter", at);
        root.addEventListener("mouseleave", out);
        return () => {
            window.removeEventListener("focus", at);
            window.removeEventListener("blur", off);
            root.removeEventListener("mouseenter", at);
            root.removeEventListener("mouseleave", out);
        };
    }, []);
    return on;
}

export function useTeamWindow({ module, front, tab, layout, patch }) {
    const on = module === "setlist";
    const [team, setTeam] = useState({ open: false, tab: "pedidos", noting: false, ask: 0 });
    const attended = useAttended();
    const shown = module === "abas" ? tab : on && team.open && !team.noting ? team.tab : null;
    const reading = front && attended && (shown === "pedidos" || shown === "chat") ? shown : null;
    useEffect(() => {
        if (module !== "setlist" && module !== "abas") return undefined;
        const tell = () => relaySend("janela", "team.reading", { module, tab: reading });
        tell();
        return relayListen("janela", (m) => { if (m.type === "console.panels") tell(); });
    }, [module, reading]);

    // The panel's place in the window, without its margin.
    const [body, setBody] = useState(null);
    const [box, setBox] = useState(null);
    useEffect(() => {
        if (!on || !body) return undefined;
        const ro = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect;
            // Hidden by a page over it: it has the size it had.
            if (width && height) setBox({ w: Math.floor(width), h: Math.floor(height) });
        });
        ro.observe(body);
        return () => ro.disconnect();
    }, [on, body]);
    // While the splitter moves the size is this window's: the console gets it at
    // rest, or its echo (`storage`) would pull the splitter back.
    const [held, setHeld] = useState({});
    const wait = useRef(0);
    useEffect(() => () => clearTimeout(wait.current), []);
    const onSize = (beside, v) => {
        const next = { [beside ? "teamW" : "teamH"]: v === null ? null : Math.round(v) };
        setHeld(next);
        clearTimeout(wait.current);
        wait.current = setTimeout(() => { patch(next); setHeld({}); }, 200);
    };
    const fit = on && team.open && box ? teamFit({ ...box, density: "comfortable", teamH: layout.teamH, teamW: layout.teamW, ...held }) : null;

    const open = useCallback((ask, unread) => setTeam((was) => ({ open: true, tab: openingTab({ ask, last: was.tab, unread }), noting: false, ask: was.ask + 1 })), []);
    return {
        team, reading, open, fit, onSize, bodyRef: setBody,
        pick: (tab) => setTeam((was) => ({ ...was, tab, noting: false })),
        note: (noting) => setTeam((was) => ({ ...was, tab: noting ? "pedidos" : was.tab, noting })),
        close: () => setTeam((was) => ({ ...was, open: false, noting: false })),
    };
}
