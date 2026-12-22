// The drafts kept on this computer while an editor has unsaved changes
// (useDraftRecovery.jsx: localStorage `keryx.draft.1.<id>.<window>` = { stamp,
// data, at }): which one a page offers back when it opens. The stamp is the
// revision of what was being edited (songRevision, mediaRevision), never a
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
