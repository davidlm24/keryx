// A page that saves as it changes, a moment after the last change (a slider
// being dragged would otherwise write at every step). What is waiting is
// never lost: leaving the page saves it (flush). Plain JS, tested
// (pendingSave.test.mjs).
//   later(value): saved `ms` after the last one; now(value): at once;
//   flush(): what is waiting, now; drop(): what is waiting is let go.
export function pendingSave(commit, ms, { set = (fn, n) => setTimeout(fn, n), clear = (id) => clearTimeout(id) } = {}) {
    let timer = null;
    let held = null; // { value }
    const drop = () => { clear(timer); timer = null; held = null; };
    const now = (value) => { drop(); commit(value); };
    const flush = () => { if (held) now(held.value); };
    return { later: (value) => { drop(); held = { value }; timer = set(flush, ms); }, now, flush, drop };
}
