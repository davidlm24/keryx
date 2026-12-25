// Bíblias neste computador (owner 2026-10-27, "as mais usadas, instaladas
// sozinhas"): what the first opening's dialog lists and says, and what the
// console says of the downloads it started (the rules are
// shared/bibleSetup.mjs; the runner electron/bibleSetup.cjs, through the
// bridge's bible.setup*). Pure, so the words are tested (bibleSetup.test.mjs).
import { DEFAULT_BIBLES } from "../../../shared/bibleSetup.mjs";
import { licenceChip } from "./bibleRows.js";

export { DEFAULT_BIBLES };

// The dialog opens by itself on a computer never asked that has no edition
// installed (one installed by hand before this KERYX counts as an answer).
export function setupAsks(state, installed = null) {
    if (!state || state.asked) return false;
    const here = installed || state.installed || {};
    return !Object.values(here).some((n) => n > 0);
}

// The dialog's rows: the publishers' editions first, the most used ones on
// top and ticked, then the open ones; the church's own files never (they
// have no download). A row installed here is ticked and cannot be unticked;
// what still waits from an earlier answer stays ticked; with nothing wanted
// (never asked, or Agora não) the most used ones are ticked, and `current`,
// the version in use on this computer, which comes on top (one that joined
// the church's sync does not learn the others': syncScope.cjs).
// -> [{ id, title, chip, nt, installed, pending, ticked }]
export function setupRows(editions, state = null, current = "") {
    const here = state?.installed || {};
    const pending = new Set(state?.pending || []);
    const fresh = !(state?.wanted?.length > 0);
    const list = (editions || []).filter((v) => v && v.install && !v.own);
    const rank = (v) => (v.id === current ? -1 : v.group === "open" ? 2 : DEFAULT_BIBLES.includes(v.id) ? 0 : 1);
    const pos = (v) => (DEFAULT_BIBLES.includes(v.id) ? DEFAULT_BIBLES.indexOf(v.id) : list.indexOf(v));
    return [...list].sort((a, b) => rank(a) - rank(b) || pos(a) - pos(b)).map((v) => {
        const installed = here[v.id] > 0 ? here[v.id] : 0;
        return {
            id: v.id,
            title: `${v.id} · ${v.name}`,
            chip: licenceChip(v),
            nt: Boolean(v.nt),
            installed,
            pending: pending.has(v.id),
            ticked: installed > 0 || pending.has(v.id) || (fresh && (v.id === current || DEFAULT_BIBLES.includes(v.id))),
        };
    });
}

// "NVI, ARA, ARC e NTLH".
export const joinSiglas = (list) => {
    const l = (list || []).filter(Boolean);
    return l.length > 1 ? `${l.slice(0, -1).join(", ")} e ${l.at(-1)}` : l[0] || "";
};
const bibles = (n) => `${n} ${n === 1 ? "Bíblia" : "Bíblias"}`;

// The toast after the church answers: `n` editions to download now.
export function chosenWords(n, online = true) {
    if (!n) return "Nenhuma Bíblia para baixar.";
    if (!online) return `Sem internet agora: o KERYX baixa ${n === 1 ? "a Bíblia" : `as ${n} Bíblias`} quando houver.`;
    return `Baixando ${bibles(n)} em segundo plano. Dá para usar o KERYX enquanto isso.`;
}

// The toast when the downloads end (setupStatus: done, failed).
export function finishedWords(st) {
    const failed = Object.keys(st?.failed || {});
    const done = st?.done || [];
    if (!failed.length) return done.length ? `${done.length === 1 ? "Bíblia instalada" : `${done.length} Bíblias instaladas`}: ${joinSiglas(done)}.` : "";
    const bad = failed.length === 1 ? `a ${failed[0]} não baixou: ${st.failed[failed[0]]}` : `${joinSiglas(failed)} não baixaram`;
    return `${done.length ? `${joinSiglas(done)} ${done.length === 1 ? "instalada" : "instaladas"}; ` : ""}${bad}${done.length ? "" : "."} Veja em Configurações › Bíblia e músicas.`;
}

// The line Bíblias instaladas shows while the setup is under way or gave
// up: { text, tone: "info" | "warn", retry } or null when there is nothing
// to say (nothing wanted, or everything came). `online`: the window's.
export function setupLine(state, online = true) {
    if (!state?.wanted?.length) return null;
    const failed = Object.keys(state.failed || {});
    const pending = state.pending || [];
    const total = state.wanted.length;
    if (state.installing) return { text: `Baixando a ${state.installing}… (${state.done.length + 1} de ${total})`, tone: "info", retry: false };
    if (pending.length) return online
        ? { text: `${joinSiglas(pending)} ${pending.length === 1 ? "ainda vai baixar" : "ainda vão baixar"} · o KERYX tenta de novo sozinho`, tone: "info", retry: true }
        : { text: `Sem internet: ${joinSiglas(pending)} ${pending.length === 1 ? "baixa" : "baixam"} quando houver`, tone: "info", retry: false };
    if (failed.length) return { text: failed.map((v) => `A ${v} não baixou: ${state.failed[v]}`).join(" · "), tone: "warn", retry: true };
    return null;
}

// The version in use after an answer: the one chosen already if it was
// ticked or is installed here, else the first ticked (null = leave it).
export function defaultAfterSetup(current, chosen, installed = {}) {
    const list = chosen || [];
    if (current && (list.includes(current) || installed?.[current] > 0)) return null;
    return list[0] || null;
}

// What the answer writes on the User row, or null: `bible_version_here`, read
// only while no version was picked on this computer (`bible_version`: Livros'
// select, Usar esta), which the answer never touches (DEZ-054). Neither is
// synced (syncScope.cjs). `current`: the version in use (prefsOf).
export function versionAfterSetup(user, current, chosen, installed = {}) {
    if (user?.bible_version) return null;
    const v = defaultAfterSetup(current, chosen, installed);
    return v ? { bible_version_here: v } : null;
}

// Whether what is installed here changed between two states of the setup
// (partial results too: one edition came, the others still wait), so what
// reads the Bíblia looks again. The first state of a window changes nothing.
const installedKey = (s) => Object.entries(s?.installed || {}).filter(([, n]) => n > 0).map(([v, n]) => `${v}:${n}`).sort().join(",");
export const installedChanged = (before, after) => Boolean(before && after) && installedKey(before) !== installedKey(after);

// The chapter open is then read again. The text on screen (had: its edition,
// "" while none came) stays when it is the edition asked for and this time
// another one answered (got), or none: with the internet gone since, the
// reading never changes edition by itself.
export const keepsReading = (asked, had, got) => had === asked && got !== asked;
