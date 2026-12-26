import { useEffect, useRef } from "react";
import { keryx } from "@/api/keryxClient";
import { fillPrefsWith, updateUser, useUser, userRead } from "@/hooks/useUser";
import { migrateLocalPrefs, migrateTransition, migrateItemTitle, migrationFrom, needsMigration, withLocalPrefs, PREFS_VERSION } from "@/lib/prefs/migrate";

// The console's side of the old one-time moves, apart from useUser.js so the
// outputs' first load does not carry them (scripts/bundle-budget.cjs): only
// Console.jsx and Janela.jsx import this file. Loading it is what makes
// usePrefs and getPrefs stand on this computer's old values until the
// profile's row is read, before any of the console's code draws; a row not
// migrated yet reads as it is, its empty fields too (outputsPath.test.mjs).
function safeStorage() { try { return localStorage; } catch { return null; } }
fillPrefsWith((u) => withLocalPrefs(u, safeStorage()));

// The console window moves this computer's old preferences into the
// database once (src/lib/prefs/migrate.js). Outputs and network screens
// never do: they only read.
export function useMigratePrefs() {
    const u = useUser();
    const busy = useRef(false);
    useEffect(() => {
        if (busy.current || !userRead() || !u || !needsMigration(u)) return;
        busy.current = true;
        (async () => {
            // The theme moves go BEFORE the row is marked, so a failed write
            // retries on the next launch instead of losing the church's
            // values. Each runs only from below its version (migrationFrom):
            // a church already at 2 whose default theme lost its transition
            // since must not get the old one back.
            const themes = await keryx.entities.ProjectionTheme.list();
            if (migrationFrom(u) < 2) {
                // Version 2: the old Aparência transition goes into the
                // default theme.
                const move = migrateTransition(u, themes);
                if (move?.id) await keryx.entities.ProjectionTheme.update(move.id, move.patch);
                else if (move) await keryx.entities.ProjectionTheme.create(move.create);
            }
            // Version 3: the church's "Título do item nas telas" goes into
            // every theme without a choice of its own.
            const titles = migrateItemTitle(u, themes);
            if (titles.length) await keryx.entities.ProjectionTheme.bulkUpdate(titles);
            await updateUser({ ...migrateLocalPrefs(u, safeStorage()), prefs_version: PREFS_VERSION });
        })().catch(() => { busy.current = false; /* tried again on the next launch */ });
    }, [u]);
}
