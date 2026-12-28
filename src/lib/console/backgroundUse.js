// Who shows a background of the library. One in use does not leave it (owner
// 2026-12-27, reversing the audit's DEZ-380 of a few days before, which hid
// its row): the question's place is taken by who uses it, by name, and the
// background is changed there first. Its dim, blur, fit and position live in
// its BackgroundPref alone (backgroundPrefs.js), so deleted with the tile a
// clip at 60 % went to full brightness on air. Pure.
import { sourceOf } from "./backgroundPrefs.js";
import { bgSpec } from "./backgroundSpec.js";
import { serviceFundo, churchFundo } from "./defaultFundo.js";
import { serviceName, UNREAD_USE } from "./bulkDelete.js";
import { isConsoleSetlist } from "./consoleSetlist.js";
import { idleLookOf, idleMedia } from "../../../shared/idleLook.mjs";
import OUTPUT_NAMES from "../../../shared/outputNames.json" with { type: "json" };

const named = (kind, name) => { const n = String(name || "").trim(); return n ? `${kind} "${n}"` : `${kind} sem nome`; };
export const ON_AIR_USE = "As telas, agora";

// Each list as read from the store now (null: it could not be read, and then
// everything counts as in use); `lives`: the live states a window knows.
// -> { inUse(url), by(url) }: by names each one that uses it, [] with nobody.
export function backgroundUse({ themes = [], services = [], templates = [], pieces = [], materials = [], screens = [], user = {}, lives = [] } = {}) {
    const unread = [themes, services, templates, pieces, materials, screens, user].includes(null);
    const uses = (list, of, name) => (list || []).map((r) => [of(r).filter(Boolean).map(sourceOf), name(r)]);
    const one = (value, name) => (value ? [[[sourceOf(value)], name]] : []);
    const saved = [
        ...uses(themes, (t) => [bgSpec(t)?.value], (t) => named("Tema", t?.name)),
        ...uses(services, (s) => [serviceFundo(s)?.value], (s) => (isConsoleSetlist(s) ? "Setlist" : `Culto "${serviceName(s)}"`)),
        ...uses(templates, (t) => [serviceFundo(t)?.value], (t) => named("Modelo de culto", t?.name)),
        ...uses(pieces, (p) => [p?.background_image, p?.background_video], (p) => named("Aviso", p?.title)),
        ...uses(materials, (m) => [m?.background_image], (m) => named("Material da Escola", m?.title)),
        ...uses(screens, (o) => [o?.design?.background?.image], (o) => named("Tela", o?.name || OUTPUT_NAMES[o?.screen_path])),
        ...one(churchFundo(user)?.value, "Papel de parede da igreja"),
        ...one(idleMedia(idleLookOf(user?.idle_look))?.value, "Tela ociosa"),
    ];
    const shows = (l, key, source) => Boolean(l?.[key]?.value) && sourceOf(l[key].value) === source;
    const by = (url) => {
        const source = sourceOf(url);
        const names = saved.filter(([sources]) => sources.includes(source)).map(([, name]) => name);
        // The papel de parede the live state holds is some culto's, named above.
        if (lives.some((l) => shows(l, "background", source) || (!names.length && shows(l, "defaultBackground", source)))) names.push(ON_AIR_USE);
        return unread && !names.length ? [UNREAD_USE] : names;
    };
    return { inUse: (url) => by(url).length > 0, by };
}

// Trazer da Mídia: the Mídia's files of a kind that are not backgrounds now.
// One taken out while something used it kept its settings, hidden (until
// 2026-12-27): it may come back. A factory photo excluded is out for good (owner 2026-10-23).
const isHere = (b) => !b.hidden || b.origin === "keryx";
export function bringable(media, list, type) {
    const here = new Set(list.filter(isHere).map((b) => b.source));
    return media.filter((m) => m.type === type && m.file_url && !m.missing && !/youtu/.test(m.file_url) && !here.has(sourceOf(m.file_url)));
}
// The hidden entry a file brought in shows again, or null.
export const broughtBack = (list, url) => list.find((b) => b.source === sourceOf(url) && !isHere(b)) || null;
