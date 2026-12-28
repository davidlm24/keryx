// What each output does with what is on air now: which one leaves it out by
// its rule (the Multiview's quadrant, the Programa's "em 1 de 2 telas", the
// Prévia's warning, the toast of a rule changed) and which one shows it at all
// (the count of the Programa's pill, the Saídas rows). Everything is read from
// the page's own view (prefState, what the page itself draws), never from the
// layers loaded under it. The console's alone: no output loads it. Pure (tested).
import { ruleKind, ruleKindOf, stageRuleKind, TEXT_KINDS } from "../contentKinds.js";
import { OUTPUT_NAMES } from "../network/views.js";
import { covered, noClip } from "../clipOver.js";
import { videoOnAir } from "../layouts.js";
import { PREF_OUTPUTS, defaultRule, ruleOf, normalizePref, prefState, designOf, screenDesign, outputLook, ruleLabel, showsAlert } from "../outputPrefs.js";
import { mainLayer, layerHidden } from "../../../shared/live-state.mjs";
import { captionParts, textHidden, TEXT_HIDDEN } from "./caption.js";

// What a screen shows instead of what its rule leaves out.
const RULE_INSTEAD = { wall: "o papel de parede", black: "a tela preta", logo: "o logo" };
const bare = (words) => words.replace(/^(o|a) /, "");

// Whether an output that normally shows `kind` (its page's own rule) leaves
// it out by its rule: the one test behind every warning, so a Vídeo screen
// without lyrics by design never warns. Palco, Pastor and Transmissão draw
// their own thing: never.
export const leavesOut = (page, rule, kind) => PREF_OUTPUTS.includes(page) && Boolean(kind) && defaultRule(page).kinds.includes(kind) && !(rule?.kinds || []).includes(kind);

// The layer that fills a view of the live state: a clip on the video channel
// over everything, else the main one (a picture, a timer or an aviso covers
// the song kept under it); null with nothing on air and under Tela preta or
// the Logo, which every screen shows.
function onTop(view) {
    if (!view || covered(view)) return null;
    const layer = view.video ? "video" : mainLayer(view);
    return layer === "none" ? null : layer;
}
const kindOf = (view) => { const layer = onTop(view); return layer ? ruleKindOf(layer, view[layer]) : null; };
const viewWith = (page, rule, live) => prefState(page, live, { ...normalizePref(null), rule });

// The rule kind of what is on air: one, what the church sees.
export const airKind = (live) => kindOf(live);

// What of the air an output leaves out by its rule, or null:
// { kind, label, instead } (the Multiview's quadrant, P3 = A). `instead`: what
// it shows then — a song kept under the picture it does not receive, else
// Sem item da lista.
export function leftOutNow(page, rule, live) {
    const kind = airKind(live);
    if (!leavesOut(page, rule, kind)) return null;
    const shown = kindOf(viewWith(page, rule, live));
    return { kind, label: ruleKind(kind).label, instead: shown ? ruleKind(shown).label : RULE_INSTEAD[rule.empty] || RULE_INSTEAD.wall };
}

const rowFor = (rows, page) => (rows || []).find((r) => r?.screen_path === page) || null;

// Every output that leaves out what is on air now, by its rule (the
// Programa's "em 1 de 2 telas", P2 = A). `rows` are the OutputPref rows.
// -> [{ page, name, kind, receives }]: the kind's name and the rule's.
export function outputsLeavingAir(live, rows = []) {
    return PREF_OUTPUTS.flatMap((page) => {
        const row = rowFor(rows, page);
        const rule = ruleOf(normalizePref(row), page);
        const hit = leftOutNow(page, rule, live);
        return hit ? [{ page, name: outputLook(page, row).name, kind: hit.label, receives: ruleLabel(rule) }] : [];
    });
}

// What a change of rule takes off this screen now (S3 = A: the toast says so,
// with Desfazer), by its name: what the screen was showing, never what was
// covered under it.
export function ruleDrops(page, before, after, live) {
    const was = kindOf(viewWith(page, before, live));
    return was && was !== kindOf(viewWith(page, after, live)) ? [ruleKind(was).label] : [];
}

// Whether a drawing of its own has where to show what
// is on air: the congregation's screen whole, the lyrics, the video in their
// place, a timer. A song sent with its own clip reads as the song (videoOnAir).
// `church`: a public screen's drawing, where Camadas' eye takes the lyrics out
// (layoutContext); the Palco and the Pastor go on reading them.
function designShows(layout, live, church = false) {
    const has = (test) => (layout?.elements || []).some((e) => !e.hidden && test(e));
    if (has((e) => e.type === "monitor" || (e.type === "screen" && e.when !== "video"))) return true;
    if (videoOnAir(live)) return has((e) => e.when === "video");
    const layer = mainLayer(live);
    if (layer === "content") return has((e) => e.type === "current");
    // The Palco's big timer gives way to the lyrics under it ("tool_only").
    const lyrics = live.content && !(church && layerHidden(live, "content"));
    return layer === "tool" && !live.video && has((e) => e.type === "timer" && !(e.when === "tool_only" && lyrics));
}

// Which pages show what is on air now, for the screens that are open or
// connected (outputHealth's `screens`): { [page]: { shows, words } }, `words`
// what a page draws (none = its usual ones, showsOn). "" is the network's
// start page. With the text hidden in Camadas the screens of the church say so,
// and so does the Transmissão; the Palco and the Pastor go on showing it
// (owner 2026-12-27). Empty with nothing on air and under Tela preta or the Logo:
// then every screen follows, as ever. `layoutRows`: the ScreenLayout rows an
// old save's layout_id may still name (designOf).
export function pagesOfAir(live, rows = [], layoutRows = []) {
    const layer = onTop(live);
    if (!layer) return {};
    const out = { "": { shows: false, words: "página inicial" } };
    for (const page of Object.keys(OUTPUT_NAMES)) {
        const pref = normalizePref(rowFor(rows, page));
        if (page === "/StreamView") out[page] = { shows: layer === "content" && TEXT_KINDS.includes(airKind(live)), ...(textHidden(live) ? { words: TEXT_HIDDEN } : {}) };
        else if (!PREF_OUTPUTS.includes(page) && !pref.content) out[page] = { shows: designShows(screenDesign(page, pref, layoutRows).layout, live) };
        else {
            // As the page draws it (OutputScreen): a clip over the public ones
            // alone, all else in the screen's own drawing when it has one — with
            // nowhere for a picture in it, the song under it goes on there.
            const seen = prefState(page, live, pref);
            const church = PREF_OUTPUTS.includes(page);
            let view = church ? seen : noClip(seen);
            const drawing = view.video ? null : designOf(pref, layoutRows);
            if (drawing && !designShows(drawing, view, church)) view = { ...view, media: null, tool: null, communication: null };
            const own = drawing && !designShows(drawing, view, church) ? null : onTop(view);
            const { title, pos } = captionParts(view);
            out[page] = { shows: own === layer, words: own && textHidden(view) ? TEXT_HIDDEN : own ? [title, pos].filter(Boolean).join(" · ") : bare(RULE_INSTEAD[ruleOf(pref, page).empty] || RULE_INSTEAD.wall) };
        }
    }
    return out;
}

// The screens open or connected now that would show an Aviso rápido and, by
// their rule's Por cima de tudo, leave it out (DEZ-298): the Palco only with a
// song on air, never the Pastor or the Transmissão. `rows` are the OutputPref
// rows, `open` outputHealth's. It says nothing of the item's count.
// -> [{ page, name }]
export function outputsLeavingAlert(live, rows = [], open = []) {
    const pages = new Set(open.filter((r) => r.state === "connected" && r.old !== 2).map((r) => (r.local ? r.key : r.screen)));
    return Object.keys(OUTPUT_NAMES).filter((page) => pages.has(page)).flatMap((page) => {
        const row = rowFor(rows, page);
        const pref = normalizePref(row);
        const draws = showsAlert(page, pref) && (page !== "/StageView" || Boolean(pref.content || live?.content));
        return draws && !ruleOf(pref, page).top.alert ? [{ page, name: outputLook(page, row).name }] : [];
    });
}
// Whether no screen of the church shows it now: none open, or every open one
// leaves it out by its rule. The button on the Programa says it while the aviso
// is on, for the console's line goes after a few seconds (owner 2026-12-27).
export function alertNowhere(live, rows = [], open = []) {
    if (!live?.alert) return false;
    const left = new Set(outputsLeavingAlert(live, rows, open).map((o) => o.page));
    return !open.some((r) => r.state === "connected" && r.old !== 2 && PREF_OUTPUTS.includes(r.local ? r.key : r.screen) && !left.has(r.local ? r.key : r.screen));
}
export function alertLeftWords(outs) {
    const names = outs.map((o) => o.name);
    if (!names.length) return "";
    return names.length === 1 ? `${names[0]} não recebe o Aviso rápido` : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]} não recebem o Aviso rápido`;
}

// Who names them when an aviso goes on air, once: a line that already says
// something of that aviso names them itself (a phone's, remoteRunner.js; the
// box's under Tela preta, QuickTools.jsx), so the console's own
// toast stays out of its way — the last one said takes the other's place.
export function alertTeller(now = Date.now) {
    let told = -Infinity;
    return {
        inLine: (words) => { told = now(); return words; },
        // `age` (ms): never for an aviso found already up (KERYX opening, a reload).
        console: (words, age) => (words && age < 5000 && now() - told > 5000 ? `${words}.` : ""),
    };
}

// The outputs that normally show what is prepared and, by their rule, will
// not (the Prévia says so before it goes on air, with the fix: P1 = A).
// `rows` are the OutputPref rows. -> [{ page, name, kind, kindId, instead }]:
// the output's name, the kind's name and id and what the screen shows instead:
// by `doc`, the Prévia's own document (previewDoc), the song that stays under a
// picture, a timer or an aviso, else Sem item da lista.
export function outputsNotShowing(stage, rows = [], doc = null) {
    const kind = stageRuleKind(stage);
    if (!kind) return [];
    return PREF_OUTPUTS.flatMap((page) => {
        const row = rowFor(rows, page);
        const rule = ruleOf(normalizePref(row), page);
        if (!leavesOut(page, rule, kind)) return [];
        const shown = kindOf(viewWith(page, rule, doc));
        return [{ page, name: outputLook(page, row).name, kind: ruleKind(kind).label, kindId: kind, instead: shown ? `com ${ruleKind(shown).label}` : RULE_INSTEAD[rule.empty] }];
    });
}
