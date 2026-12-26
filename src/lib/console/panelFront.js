// Which panels the operator can see now, and bringing one to the front
// (audit 2026-12-22, DEZ-364/DEZ-365). A dock group shows one of its tabs:
// the one the dock keeps (`active`, a group the operator made) or, when the
// window's size joined neighbours (fitDock's `collapsed`), the one clicked
// there (`shown`, DockView's, by the group's path). A panel behind another
// tab, folded to its header or away is not on screen, though the dock has
// it: the Ferramentas panel there marked the pedidos as read and said no toast. Pure:
// no DOM.
import { pathKey, pathOf, setActive } from "./dock.js";
import { isDetached } from "./detach.js";
import { showTab } from "./panelTabs.js";

// The tab in front of a fitted group.
export const frontOf = (f, shown = {}) => (f.collapsed && f.tabs.includes(shown[pathKey(f.path)]) ? shown[pathKey(f.path)] : f.active);

const groupsOf = (f) => {
    if (!f) return [];
    if (f.kind === "group") return [f];
    return f.children.flatMap((ch) => (ch.gone ? [] : groupsOf(ch.frame)));
};

// The modules on screen, one per open group of the frame.
export function frontModules(frame, shown = {}) {
    return groupsOf(frame).filter((f) => !f.fold?.on).map((f) => frontOf(f, shown)).filter(Boolean);
}

// Whether Ver can show the panel at all: placed in the dock, or in a window
// of its own — which it keeps while a smaller console has it in the tray
// (detach.js trayed). Else the words say where it is (S9 = B: the dock never
// moves by itself).
export const reachable = (layout, dock, id) => Boolean(pathOf(dock?.tree, id)) || isDetached(layout, id);

// The toast's Ver, the bell and the menus: module `id` in front, with `tab`
// checked in its row, whatever hides it. -> { layout, shown }: the layout
// with everything at once (the same one when nothing changed: two writes in
// a row lose the first), and the tab to show in a group the window's size
// joined, else null. `fit(layout)`: the frame once it is open — a panel
// folded to a strip fits beside the Prévia on a notebook, open it joins it.
// `at`: the layout's key of that dock ("bibleDock": the Bíblia's).
export function revealPanel(layout, { dock, frame, fit = null, id, row = null, tab = null, at = "dock" }) {
    let next = layout;
    if (row && tab) {
        const list = next.tabs?.[row];
        const tabs = showTab(row, list, tab);
        if (tabs.length !== (list || []).length) next = { ...next, tabs: { ...next.tabs, [row]: tabs } };
    }
    if (next.folded?.[id]) {
        const { [id]: _was, ...folded } = next.folded;
        next = { ...next, folded };
    }
    const open = next.folded !== layout.folded && fit ? fit(next) : frame;
    const g = groupsOf(open).find((f) => f.tabs.includes(id));
    if (g?.collapsed) return { layout: next, shown: { [pathKey(g.path)]: id } };
    if (g && g.tabs.length > 1 && g.active !== id) next = { ...next, [at]: setActive(dock, pathOf(dock.tree, id), id) };
    return { layout: next, shown: null };
}
