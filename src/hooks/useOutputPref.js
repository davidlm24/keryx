import { useEffect, useMemo, useState } from "react";
import { keryx } from "@/api/keryxClient";
import { normalizePref, outputLook } from "@/lib/outputPrefs";
import { bgSpec, sourceOf } from "@/lib/console/backgroundSpec";
import { withPictureLook } from "@/lib/console/themeCore";
import { RAIL_VIEWS } from "@/lib/network/views";
import { liveRead } from "@/lib/liveRead";

// The theme with its picture's settings (BackgroundPref), in one read: the
// screen never shows the picture first and its Escurecer after.
async function readTheme(id) {
    const theme = await keryx.entities.ProjectionTheme.get(id);
    const source = sourceOf(bgSpec(theme)?.value);
    return withPictureLook(theme, source && (await keryx.entities.BackgroundPref.filter({ source }))[0]);
}

// This output's settings (OutputPref, src/lib/outputPrefs.js) and the theme
// they pick, kept current: Configurações changes them while the output is on
// screen. A network screen reads them too (the database is readable there).
// No path: nothing is read (the defaults).
export function useOutputPref(path) {
    const [row, setRow] = useState(null);
    const [theme, setTheme] = useState(null);

    useEffect(() => {
        if (!path) { setRow(null); return undefined; }
        return liveRead(() => keryx.entities.OutputPref.filter({ screen_path: path }), (rows) => setRow(rows?.[0] || null),
            (load) => keryx.entities.OutputPref.subscribe((change) => { if (change?.data?.screen_path === path || change?.type === "delete") load(); }));
    }, [path]);

    const pref = useMemo(() => normalizePref(row), [row]);
    const themeId = pref.themeId;
    useEffect(() => {
        if (!themeId) { setTheme(null); return undefined; }
        return liveRead(() => readTheme(themeId), setTheme, (load) => {
            const offs = [keryx.entities.ProjectionTheme.subscribe((change) => { if (change?.data?.id === themeId) load(); }), keryx.entities.BackgroundPref.subscribe(load)];
            return () => offs.forEach((off) => off());
        });
    }, [themeId]);

    return { pref, theme };
}

// All OutputPref rows at once, for the surfaces that name every output
// (the Prévia rail, the Saídas popover, Telas e saídas): list + subscribe.
export function useOutputPrefRows() {
    const [rows, setRows] = useState([]);
    useEffect(() => liveRead(() => keryx.entities.OutputPref.list(), setRows, (load) => keryx.entities.OutputPref.subscribe(load)), []);
    return rows;
}

// (path) => { name, icon }: the operator's own, else the factory's.
export function useOutputLooks() {
    const rows = useOutputPrefRows();
    return useMemo(() => {
        const by = new Map(rows.map((r) => [r.screen_path, r]));
        return (path) => outputLook(path, by.get(path) || null);
    }, [rows]);
}

// The rail's outputs with the operator's names and icons on them.
export function useRailViews() {
    const look = useOutputLooks();
    return useMemo(() => RAIL_VIEWS.map((v) => ({ ...v, ...look(v.key) })), [look]);
}
