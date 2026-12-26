import { useMemo, useSyncExternalStore } from "react";
import { keryx } from "@/api/keryxClient";
import { prefsOf } from "@/lib/prefs/schema";
import { liveRead } from "@/lib/liveRead";

// The local profile (the one User row: the church, its look, its
// preferences), read once per window and kept current by the entity's
// realtime: every window and network screen follows a change made in
// Configurações. A copy in localStorage paints the first frame (the logo,
// the density) before the database answers; it is a cache, the row wins.
const CACHE = "keryx.user.cache";
const readCache = () => {
    try { const v = JSON.parse(localStorage.getItem(CACHE) || "null"); return v && typeof v === "object" ? v : null; } catch { return null; }
};

let user = readCache();
let loaded = false;
let started = false;
const listeners = new Set();

function set(next) {
    user = next;
    try { localStorage.setItem(CACHE, JSON.stringify(next)); } catch { /* private mode: no first-frame copy */ }
    for (const fn of listeners) fn();
}

function start() {
    if (started) return;
    started = true;
    liveRead(() => keryx.auth.me(), (u) => { if (u) { loaded = true; set({ ...(user || {}), ...u }); } }, () => keryx.entities.User.subscribe((change) => {
        if (change?.data && change.type !== "delete") set({ ...(user || {}), ...change.data });
    }));
}

const subscribe = (fn) => { start(); listeners.add(fn); return () => listeners.delete(fn); };
const getSnapshot = () => user;
// Whether the row is the database's, not the copy (a useUser of the caller tells it).
export const userRead = () => loaded;

// The User row (null before the first read), or a part of it:
// useUser((u) => u?.logo_url).
export function useUser(selector) {
    const u = useSyncExternalStore(subscribe, getSnapshot);
    return selector ? selector(u) : u;
}

// What the preferences are read from: the row. In the console's windows this
// computer's old values stand in only until the row is read; from there the
// row wins, its empty fields too, until useMigratePrefs has written them in.
// The filling lives in useMigratePrefs.js, which the console (and a detached
// page) loads before it draws: an output or a screen on the network never loads
// it and reads none of the fields it fills (prefs/outputsPath.test.mjs).
let filled = (u) => u;
export const fillPrefsWith = (fn) => { filled = fn; };
const effective = (u) => prefsOf(filled(u));

// The preferences, every one filled (src/lib/prefs/schema.js).
export function usePrefs() {
    const u = useUser();
    return useMemo(() => effective(u), [u]);
}

// The same, read once, outside React (the palette, an import).
export function getPrefs() {
    start();
    return effective(user);
}

// The User row as this window has it, outside React (null before the first read).
export function getUser() {
    start();
    return user;
}

// Writes fields on the profile. The change shows at once (every window
// gets it from the realtime); a failed write puts the old values back and
// rejects, for the caller to say so.
export async function updateUser(patch) {
    start();
    const before = user;
    set({ ...(user || {}), ...patch });
    try {
        const row = await keryx.entities.User.update("me", patch);
        if (row) set({ ...(user || {}), ...row });
        return row;
    } catch (err) {
        set(before);
        throw err;
    }
}
