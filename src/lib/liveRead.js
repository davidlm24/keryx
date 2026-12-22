// A read of the database a screen keeps current: now, on a change (`follow`
// gets the load and returns its unsubscribe) and when the link to the
// computer comes back ("online", network.js: the changes made meanwhile were
// missed). One that fails is tried again after 1, 2 and 5 s, then every 10 s,
// what was read before staying; a row that is gone (404) reads null. Every
// output loads this: it stays tiny. -> stop()
const RETRY = [1000, 2000, 5000];

export function liveRead(read, got, follow) {
    let turn = 0; // the read whose answer counts: the last one
    let fails = 0;
    let timer;
    const load = () => {
        const mine = ++turn;
        const answer = (row) => { if (mine === turn) { fails = 0; got(row); } };
        clearTimeout(timer);
        read().then(answer, (err) => {
            if (err?.status === 404) answer(null);
            else if (mine === turn) timer = setTimeout(load, RETRY[fails++] || 10000);
        });
    };
    const off = follow?.(load);
    window.addEventListener("online", load);
    load();
    return () => {
        turn = -1;
        clearTimeout(timer);
        window.removeEventListener("online", load);
        off?.();
    };
}
