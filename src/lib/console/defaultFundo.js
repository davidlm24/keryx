// The papel de parede (owner's decisions 2026-10-12/13, renamed in the
// Rodada B of 2026-10-14, "Papel de parede × Tema"): what the screens show
// with nothing on air, after Esc and between items. It is the day's culto's;
// without one, the church's ("Qualquer outro culto" in Configurações ›
// Culto). It goes on the Fundo when KERYX opens with none, when a service is
// chosen, and on Esc (the live state's background.default; never past
// Camadas' padlock).
//   Service.background            the culto's (a template brings it), or
//                                 the shared Setlist's with no culto active
//                                 (consoleSetlist.js)
//   User.default_background       the church's (the "Qualquer outro culto"
//                                 row, Configurações › Culto › Fora do ar)
// Rows from before keep a picture in standby_background; it still counts.
// (A background per day of the week existed for a day, unreleased: the
// service and its template took its place; User.weekday_backgrounds is no
// longer read.) Pure: tested in defaultFundo.test.mjs.
import { cleanSpec, bgArgs, sameBg } from "./backgroundSpec.js";
import { isConsoleSetlist } from "./consoleSetlist.js";
import { applyOp, layerLocked } from "../../../shared/live-state.mjs";

const picture = (url) => (typeof url === "string" && url.trim() ? { kind: "image", value: url.trim() } : null);

export const serviceFundo = (service) => cleanSpec(service?.background) || picture(service?.standby_background);
export const churchFundo = (user) => cleanSpec(user?.default_background) || picture(user?.standby_background);

// The titles this module stamps on what it sends (background.default and,
// from there, the Fundo layer), so fundoNow can say whose wallpaper is on
// screen. Live states from before the rename carry the old pair.
// With no culto active the list on screen is the shared Setlist (EXT-007).
export const FUNDO_TITLES = { culto: "Papel de parede do culto", setlist: "Papel de parede da Setlist", igreja: "Papel de parede da igreja" };
const TITLE_FROM = {
    [FUNDO_TITLES.culto]: "culto", [FUNDO_TITLES.setlist]: "setlist", [FUNDO_TITLES.igreja]: "igreja",
    "Fundo do culto": "culto", "Fundo padrão": "igreja",
};

// -> { spec, from: "culto" | "setlist" | "igreja", title } or null. `gone(url)`: a file
// known not to be on this computer (cultoLooks.js notHere: one still coming
// too, until it is here): its papel de parede is passed over — the church's instead of the
// culto's, then none, so the Tela ociosa shows and not a black screen.
export function defaultFundo({ service = null, user = null, gone = () => false } = {}) {
    const here = (spec) => (spec && (spec.kind === "image" || spec.kind === "video") && gone(spec.value) ? null : spec);
    const own = here(serviceFundo(service));
    const from = isConsoleSetlist(service) ? "setlist" : "culto";
    if (own) return { spec: own, from, title: FUNDO_TITLES[from] };
    const church = here(churchFundo(user));
    if (church) return { spec: church, from: "igreja", title: FUNDO_TITLES.igreja };
    return null;
}

// background.default's argument for it (null: none).
export const defaultFundoArgs = (d) => (d ? bgArgs(d.spec, d.title) : null);

// Whose wallpaper the live state's background.default is ("culto" |
// "setlist" | "igreja"), or null with none: Configurações › Culto warns on the
// "Qualquer outro culto" row while the list on screen has its own.
export const defaultFundoFrom = (live) => TITLE_FROM[live?.defaultBackground?.title] || null;

// Whose background the Fundo layer holds right now, for the UI that names it
// (Camadas' pencil menu): by the title this module stamps on what it sends,
// else by matching the papel de parede in the live state
// (background.default); anything else is the item's own.
// -> { from: "culto" | "setlist" | "igreja" | "item", title } or null (nothing on the Fundo).
export function fundoNow(live) {
    const bg = cleanSpec(live?.background);
    if (!bg) return null;
    const title = typeof live.background.title === "string" ? live.background.title : "";
    const whose = TITLE_FROM[title] ? title
        : sameBg(bg, cleanSpec(live.defaultBackground)) ? live.defaultBackground.title : "";
    if (TITLE_FROM[whose]) return { from: TITLE_FROM[whose], title: FUNDO_TITLES[TITLE_FROM[whose]] };
    return { from: "item", title };
}

// Whether a new papel de parede (KERYX opens, a service is chosen, the church
// changes it) goes on the Fundo right away: when nothing the screens show is
// on air. Under Tela preta or the logo too — KERYX reopens with the screens
// black, and the Fundo must be the service's when they come back — but never
// while the screens are locked (Travar telas refuses it) or past Camadas'
// padlock.
export function fundoGoesOnNow(live) {
    if (!live || live.locked || layerLocked(live, "background")) return false;
    return !["content", "media", "video", "tool", "communication"].some((layer) => live[layer]);
}

// Whether the screens show a Fundo whose file is gone, black, with nothing on
// air over it: found gone during a song or with the telas travadas, or left
// there by an item (its theme's picture) with no papel de parede to follow it.
export const fundoGone = (live, gone = () => false) => fundoGoesOnNow(live) && Boolean(live.background) && gone(live.background.value);

// Whether the papel de parede chosen waits, the one before staying: only while
// the sync is still bringing its file (`coming(url)`), and only when there is
// one before and the screens can draw it. One changed on another computer in
// the middle of a culto then goes from the old to the new, never by the
// church's; with none before, or one that is not here either, it gives way
// at once as one gone does (`gone`, which counts the ones coming too).
export function fundoWaits(live, { service = null, user = null, gone = () => false, coming = () => false } = {}) {
    const before = live?.defaultBackground;
    if (!before || gone(before.value) || fundoGone(live, gone)) return false;
    const chosen = defaultFundo({ service, user, gone: (url) => gone(url) && !coming(url) });
    return Boolean(chosen && coming(chosen.spec.value));
}

// What a new papel de parede (background.set's arguments, null: none) does to
// the Fundo now: [op, args], or null for nothing. With none left because its
// file is gone, the picture that is not there leaves the screens too.
export function fundoOpNow(live, args, gone = () => false) {
    if (!fundoGoesOnNow(live)) return null;
    if (args) return ["background.set", args];
    return fundoGone(live, gone) ? ["background.clear", {}] : null;
}

// What of the papel de parede (`args`) a console page that opens has given the
// screens already (givenTo's `given`, training.js). KERYX opening: nothing,
// so it goes on the Fundo. The page alone opening again (`again`: a reload, a
// crash of the page) with the same one in the live state: that one, so the
// Fundo the operator left, or hid, stays as it is (DEZ-357).
export function padraoAtOpen(live, args, again) {
    try {
        const same = again && live && applyOp(live, "background.default", { background: args }) === live;
        return same ? { real: JSON.stringify(args) } : {};
    } catch { return {}; }
}
