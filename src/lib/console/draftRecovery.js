// The drafts kept on this computer while an editor has unsaved changes
// (useDraftRecovery.jsx: localStorage `keryx.draft.1.<id>.<window>` = { stamp,
// data, at }): which one a page offers back when it opens. The stamp is the
// revision of what was being edited (songRevision, timelineStamp), never a
// row's updated_date: sending the song on air changes that, and the draft was
// then never offered nor thrown away (audit 2026-12-22, DEZ-138). Pure,
// tested (draftRecovery.test.mjs).
export const DRAFTS = "keryx.draft.1.";
export const DRAFT_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export const draftPrefix = (id) => `${DRAFTS}${encodeURIComponent(id)}.`;

// `entries`: [name, text] of what is stored. The newest draft another window
// left for `prefix`: on the revision open now, else, only when `older` (a
// draft of the whole song, not marks placed by line), on another one — the
// offer then says the song changed since (`moved`). `drop`: the names nobody
// will be offered any more (older than DRAFT_DAYS, or unreadable).
// -> { offer: { name, stamp, data, at, moved } | null, drop }
export function pickDraft(entries, { prefix, own, stamp, now, older = false }) {
    let offer = null;
    const drop = [];
    for (const [name, text] of entries) {
        if (!name.startsWith(DRAFTS) || name === own) continue;
        let value = null;
        try { value = JSON.parse(text); } catch { /* cut short */ }
        if (!value?.data || !(now - value.at < DRAFT_DAYS * DAY)) { drop.push(name); continue; }
        if (!name.startsWith(prefix)) continue;
        const moved = value.stamp !== stamp;
        if (moved && !older) continue;
        // The revision open now wins over a newer draft of another one.
        if (offer && (offer.moved === moved ? value.at <= offer.at : moved)) continue;
        offer = { ...value, name, moved };
    }
    return { offer, drop };
}

// The offer as a question on opening, for the editors with no band for it (the
// aviso, the material, the theme, a screen's drawing: DEZ-361). `what` names it
// ('O aviso "Conferência"'); `older`: what to say of a draft made on another
// revision. It opens on Agora não (Descartar cannot be taken back), and Esc is
// that too: the draft stays for the next time. Answers "save" (recuperar),
// true (descartar) or false.
export const draftQuestion = (what, offer, older = "") => ({
    title: "Recuperar rascunho?",
    text: `${what} tem um rascunho de ${new Date(offer.at).toLocaleString("pt-BR")} que não chegou a ser salvo.${offer.moved && older ? ` ${older}` : ""}`,
    save: "Recuperar rascunho", ok: "Descartar rascunho", no: "Agora não",
});

// What a page's change does to its draft: written while there is something
// unsaved, thrown away once there is not. `hold`: what is on the page now
// waits for the operator's answer (Marcar os tempos, marks brought in and
// still dashed), so the draft stays as it was before it — it was thrown away,
// and a crash then lost everything done by hand (DEZ-127).
export const draftStep = ({ dirty, hold = false }) => (hold ? "keep" : dirty ? "write" : "clear");

// Marcar os tempos hosted by another page: what changed as its draft sees it. The
// host's own changes count only when they are kept in this draft (Editar vídeo's
// `infoDraft`). The Editor de música keeps the song's words in a draft of its own:
// counting them shut the marks' draft out as soon as the words were recovered, and
// wrote a newer one with no marks, which hid it.
export const draftTouched = (dirty, host) => dirty || Boolean(host?.dirty && host.infoDraft);

// Keeping them: every key typed wrote the whole song to localStorage, on the
// thread that draws the letter (audit 2026-12-22, PERF-017). The last one put
// is written WRITE_MS after the first change it holds, at once with flush
// (the page or the window going), never after clear (saved, thrown away).
export const WRITE_MS = 500;
export function draftWriter(storage, now = () => Date.now()) {
    let waiting = null; // { name, stamp, data }
    let timer = null;
    let last = null; // { name, value } as written
    const flush = () => {
        clearTimeout(timer);
        timer = null;
        if (!waiting) return;
        const { name, stamp, data } = waiting;
        waiting = null;
        try {
            const value = JSON.stringify({ stamp, data });
            if (last?.name === name && last.value === value) return;
            storage.setItem(name, JSON.stringify({ stamp, data, at: now() }));
            last = { name, value };
        } catch { /* Saving to the library remains available. */ }
    };
    return {
        flush,
        put(name, stamp, data) {
            if (waiting && waiting.name !== name) flush();
            waiting = { name, stamp, data };
            timer ??= setTimeout(flush, WRITE_MS);
        },
        clear(name) {
            if (waiting?.name === name) { waiting = null; clearTimeout(timer); timer = null; }
            if (last?.name === name) last = null;
            try { storage.removeItem(name); } catch { /* best effort */ }
        },
    };
}
