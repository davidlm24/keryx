// The console's lists follow their tables by the events themselves (audit
// PERF-003): a change carries its whole row, so one song saved puts one row in
// the cached list instead of reading the 2,000 again, once per window. Read
// again only when the events cannot say it: nothing read yet, a burst (an
// import, a first sync), or a row whose place only the database knows. Tested (listCache.test.mjs).

// A burst of changes (an import of 2,000 songs writes 100 per batch, a sync
// applies many rows) is one update of the list, not one per row.
export const COALESCE_MS = 100;
export const MAX_EVENTS = 50;

// SQLite's order of two values: nothing, numbers, text.
const rank = (v) => (v === null || v === undefined ? 0 : typeof v === "number" ? 1 : 2);
function order(a, b) {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (rank(a) === 0 || a === b) return 0;
    return a < b ? -1 : 1;
}

// `rows` (a list sorted as entity.list(sort) gives it) after `changes`
// ({ type: create|update|delete, id, data }, oldest first), or null when it
// has to be read again.
export function applyChanges(rows, changes, sort = "") {
    const desc = sort.startsWith("-");
    const field = sort.replace(/^[-+]/, "");
    let next = rows;
    for (const { type, id, data } of changes) {
        const i = next.findIndex((r) => r.id === id);
        const rest = i < 0 ? next : next.filter((_, k) => k !== i);
        if (type === "delete") { next = rest; continue; }
        if (!data) return null;
        if (i >= 0 && (!field || order(next[i][field], data[field]) === 0)) {
            next = next.slice();
            next[i] = data;
            continue;
        }
        // Not a new row: one this list never had, or moved among equals, which
        // the table orders by when each was made.
        if (i < 0 ? type !== "create" : rest.some((r) => order(r[field], data[field]) === 0)) return null;
        const at = field ? rest.findIndex((r) => (desc ? order(r[field], data[field]) <= 0 : order(r[field], data[field]) > 0)) : -1;
        next = at < 0 ? [...rest, data] : [...rest.slice(0, at), data, ...rest.slice(at)];
    }
    return next;
}

// Which cultos have an item (usePlannedCultos). `asked`: its query's key now, the
// cultos last. Read again once per burst, and only when the answer may be another:
// in a culto that has items, one more, a new order or a note says nothing.
export function followSetlists(client, asked, subscribe) {
    const reading = () => client.getQueryState(asked())?.fetchStatus === "fetching";
    let timer = null;
    const ask = () => {
        // Being read now: after it, as in followList below.
        timer = reading() ? setTimeout(ask, COALESCE_MS) : null;
        if (!timer) client.invalidateQueries({ queryKey: asked() });
    };
    const off = subscribe(({ type, data }) => {
        if (!asked().at(-1).includes(data?.serviceId)) return;
        if (type !== "delete" && !reading() && client.getQueryData(asked())?.includes(data.serviceId)) return;
        timer ??= setTimeout(ask, COALESCE_MS);
    });
    return () => { clearTimeout(timer); off(); };
}

// One subscription per list in a window, however many components read it (the
// console and the player both call useLibrary: two invalidations were two
// reads of every table). -> the way out, for the effect's cleanup.
const following = new Map(); // key -> { uses, stop }
export function followList(client, key, subscribe, sort = "") {
    let f = following.get(key);
    if (!f) {
        const queryKey = ["console", key];
        let waiting = [];
        let timer = null;
        const flush = () => {
            const changes = waiting;
            waiting = [];
            timer = null;
            const state = client.getQueryState(queryKey);
            // Being read now: these wait for it (a first read is not asked
            // again, and what changed after it left the database was lost).
            if (state?.fetchStatus === "fetching") {
                waiting = changes;
                timer = setTimeout(flush, COALESCE_MS);
                return;
            }
            const ready = Array.isArray(state?.data) && !state.isInvalidated && changes.length <= MAX_EVENTS;
            const next = ready ? applyChanges(state.data, changes, sort) : null;
            if (next) client.setQueryData(queryKey, next);
            else client.invalidateQueries({ queryKey });
        };
        const off = subscribe((change) => {
            waiting.push(change);
            timer ??= setTimeout(flush, COALESCE_MS);
        });
        f = {
            uses: 0,
            stop: () => {
                clearTimeout(timer);
                off();
                following.delete(key);
                // What changes from now on is not heard: the next to read it asks again.
                client.invalidateQueries({ queryKey, refetchType: "none" });
            },
        };
        following.set(key, f);
    }
    f.uses += 1;
    return () => { if (--f.uses === 0) f.stop(); };
}
