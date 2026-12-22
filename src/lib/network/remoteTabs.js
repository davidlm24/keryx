// The phone's sections (Biblioteca, No ar, Bíblia, Setlist, the Equipe's):
// the rules only they need. Apart from remoteView.js, which is in the page's
// first load and its budget (scripts/bundle-budget.cjs); this loads with the
// first section. Pure, so node --test checks it.
import { addToSetlistArgs, mediaRow, setlistStrip } from "./remoteView.js";

// The strip's gold button: the item whose title it shows goes, by its id.
// `sendNext` left the choice to the console, so a second tap on a title a
// moment old sent the item after it (DEZ-058). Off once that item is the one
// sent (`live` says so before the phone's next `state`).
//   -> { next: { id, title, ok } | null, action, args, off }
export function nextCommand(state, live) {
    const { next } = setlistStrip(state);
    return { next, action: "sendItem", args: { itemId: next?.id || "" }, off: !next?.ok || live?.session?.itemId === next.id };
}

// Whether a list goes to the row on air: when its section is opened (hidden,
// a scroll does nothing: DEZ-070) and when the air moves while it shows, never
// while a row is dragged or picked. was: the last { active, air }, null at first.
export const scrollsToAir = (was, { active, air, busy = false }) =>
    Boolean(active && air && !busy && (!was?.active || was.air !== air));

// "Na setlist" answers the tap on + Setlist: it stays while that row (or
// passage) stays picked. Unpicked or another picked, the button is back: the
// item may leave the Setlist, or be sung again at the end (DEZ-071).
export const stillAdded = (added, pick) => (added === pick ? added : null);

// The console's `library` rows as the phone lists them. A file two lyrics use
// (`versions`) is one row a song, with an id of its own and the file under
// its title: the song is what goes on air or in the Setlist (DEZ-423).
export function libraryRows(rows) {
    return rows.flatMap((source) => {
        const row = mediaRow(source);
        if (!source.versions?.length) return [row];
        return source.versions.map((v) => ({
            ...row, id: JSON.stringify([row.id, v.id]), fileId: row.id, songId: v.id,
            title: v.title, sub: [row.title, v.sub].filter(Boolean).join(" · "),
        }));
    });
}
// What + Setlist adds for one of them; null for an aviso.
export const rowPlanArgs = (chip, r) => addToSetlistArgs(r.songId ? "songs" : chip, r.songId || r.id);
