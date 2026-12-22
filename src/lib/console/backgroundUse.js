// Who still shows a background of the library (audit DEZ-380). Its dim, blur,
// fit and position live in its BackgroundPref alone (backgroundPrefs.js), so
// the row stays, hidden, while a theme, a culto, a modelo, an aviso, an Escola
// material, a screen's drawing, the papel de parede, the Tela ociosa or the screens name the file:
// deleted with the tile, a clip at 60 % went to full brightness on air. Pure.
import { sourceOf } from "./backgroundPrefs.js";
import { bgSpec } from "./backgroundSpec.js";
import { serviceFundo, churchFundo } from "./defaultFundo.js";
import { idleLookOf, idleMedia } from "../../../shared/idleLook.mjs";

// Each list as read from the store now (null: it could not be read, and then
// everything counts as in use); `lives`: the live states a window knows.
// -> { inUse(url), say(urls) }: say is the question's line, "" with nobody.
export function backgroundUse({ themes = [], services = [], templates = [], pieces = [], materials = [], screens = [], user = {}, lives = [] } = {}) {
    const unread = [themes, services, templates, pieces, materials, screens, user].includes(null);
    const picks = (list, of) => (list || []).map((r) => of(r).filter(Boolean).map(sourceOf));
    const rows = [
        [picks(themes, (t) => [bgSpec(t)?.value]), "tema", "temas"],
        [picks(services, (s) => [serviceFundo(s)?.value]), "culto", "cultos"],
        [picks(templates, (t) => [serviceFundo(t)?.value]), "modelo de culto", "modelos de culto"],
        [picks(pieces, (p) => [p?.background_image, p?.background_video]), "aviso", "avisos"],
        [picks(materials, (m) => [m?.background_image]), "material", "materiais"],
        [picks(screens, (o) => [o?.design?.background?.image]), "tela", "telas"],
    ];
    const single = [[churchFundo(user)?.value, "o papel de parede da igreja"], [idleMedia(idleLookOf(user?.idle_look))?.value, "a Tela ociosa"]]
        .filter(([v]) => v).map(([v, name]) => [sourceOf(v), name]);
    const onAir = lives.flatMap((l) => [l?.background?.value, l?.defaultBackground?.value]).filter(Boolean).map(sourceOf);
    const all = new Set([...rows.flatMap(([l]) => l.flat()), ...single.map(([s]) => s), ...onAir]);
    return {
        inUse: (url) => unread || all.has(sourceOf(url)),
        say: (urls) => {
            const want = new Set((urls || []).map(sourceOf));
            const counts = rows.map(([l, one, many]) => [l.filter((s) => s.some((x) => want.has(x))).length, one, many]).filter(([n]) => n);
            const words = [...counts.map(([n, one, many]) => `${n} ${n === 1 ? one : many}`), ...single.filter(([s]) => want.has(s)).map(([, name]) => name)];
            if (!words.length) return "";
            const who = words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`;
            const one = words.length === 1 && (counts[0]?.[0] ?? 1) === 1;
            return `${who[0].toUpperCase()}${who.slice(1)} ${one ? "usa" : "usam"} ${urls.length === 1 ? "este fundo" : "algum deles"}: ${one ? "continua como está" : "continuam como estão"}.`;
        },
    };
}

// Trazer da Mídia: the Mídia's files of a kind that are not backgrounds now.
// One taken out while something used it kept its settings, hidden: it may come
// back. A factory photo excluded is out for good (owner 2026-10-23).
const isHere = (b) => !b.hidden || b.origin === "keryx";
export function bringable(media, list, type) {
    const here = new Set(list.filter(isHere).map((b) => b.source));
    return media.filter((m) => m.type === type && m.file_url && !m.missing && !/youtu/.test(m.file_url) && !here.has(sourceOf(m.file_url)));
}
// The hidden entry a file brought in shows again, or null.
export const broughtBack = (list, url) => list.find((b) => b.source === sourceOf(url) && !isHere(b)) || null;
