// The controle remoto's commands (a phone, electron/lan.cjs → main's
// `keryx:remote` → the console, useRemote.js): each one runs what the
// console's own key or palette does, so Travar telas, themes and the Desfazer
// of Encerrar hold; the answer goes back to the phone, and the console says
// what the phone did. The actions, their args and refusal codes are
// shared/remoteProtocol.json's (lan.cjs has checked the args' types; here
// their meaning: ids that exist in the console's own lists). Refusals go in
// the order 423 (locked) → 404 (not_found) → 409 (nothing, missing,
// syncing, blocked). Writes run one at a time; Tela preta, Logo, Limpar,
// Tirar, Encerrar, Tirar o aviso and Travar never wait behind them; the
// Setlist's and the Equipe's messages wait in lines of their own (LINE_OF).
// Nothing runs after its phone gave up on it, and a send that took long never
// goes over what changed meanwhile (DEZ-059, DEZ-060).
//
// Pure: everything the console owns comes in as deps (node:test cannot
// resolve `@/`), read once per command so it sees the latest state. Tested
// (remoteRunner.test.mjs).
import { pedidoMediaKind } from "./pedidos.js";
import { PROTOCOL, EMERGENCY, remoteKind, remoteState, remoteSay, passagePreview, refFromArgs, libraryPage, backItemOf, remoteRoleAllows, teamState, pulpitState, messageRow, sameMessage, requestsPage, songTextOf } from "./remote.js";
import { isSection, itemOnAir, neighbours } from "./setlist.js";
import { playerLayer, playerLayers, playerOp, videoSwap, clockFollow } from "./player.js";
import { playerAct } from "./playerAct.js";
import { followAction } from "./followWords.js";
import { referenceNums } from "./bibleVerses.js";
import { lookDefaults } from "./lookDefaults.js";
import { formatReference, BIBLE_VERSIONS } from "../bibleBooks.js";
import { timerChoices } from "./timerPresets.js";
import { orderPresets } from "./alertPresets.js";
import { alertCovered, coveredStep, stepArgs } from "./airActions.js";

const M = PROTOCOL.messages;
const STATUS = PROTOCOL.codes;

// A refusal: { ok: false, message, status, code? }.
export const refuse = (message, status = 409, code) => ({ ok: false, message, status, ...(code ? { code } : {}) });
const fail = (code, message) => refuse(message, STATUS[code], code);
const notInBible = (ref, version) => fail("not_found", M.notInBible.replace("{reference}", formatReference(ref)).replace("{version}", version));
const ok = (message, data) => ({ ok: true, message, ...(data !== undefined ? { data } : {}) });

// Where the phone's Camadas switches go.
const LAYER_OF = { text: "content", bg: "background" };
const LAYER_WORD = { text: "Texto", bg: "Fundo", corner: "Logo no canto" };
const OFF_WORD = { tool: "relógio / timer", communication: "aviso", media: "mídia", video: "vídeo", audio: "som", content: "texto" };
const TOOL_WORD = { clock: "o relógio", stopwatch: "o cronômetro" };
const FOLLOW_WORD = { start: "letra automática iniciada", pause: "letra automática pausada", resume: "letra automática retomada" };
const PLAYER_WORD = { toggle: "tocar / pausar", back: "voltou 10 s", forward: "avançou 10 s", prev: "faixa anterior", next: "próxima faixa", volume: "volume", seek: "posição do player" };

// The layer the phone's player means: the one asked, while it plays; else
// the one the console's player shows.
function playerTarget(d, live, args) {
    if (args.layer) return playerLayers(live).includes(args.layer) ? args.layer : null;
    return playerLayer(live, d.playerPick);
}

async function player({ d, live, args }) {
    const layer = playerTarget(d, live, args);
    const item = layer ? live[layer] : null;
    const follow = live?.content?.follow || null;
    // The live clock with nothing playing: Tocar is the follow's (the console's player too).
    if (!item && !args.layer && clockFollow(follow) && args.do === "toggle") {
        await d.callOp("content.follow", { action: followAction(follow) });
        return ok(remoteSay("follow", FOLLOW_WORD[followAction(follow)]));
    }
    if (!item) return fail("nothing", M.nothingPlaying);
    if (args.do === "swap") {
        const swap = videoSwap(live, layer);
        if (!swap) return fail("nothing", "Este item não troca entre vídeo e som.");
        if (swap.disabled) return fail("blocked", `${swap.title}.`);
        const op = playerOp(live, layer, swap.action);
        await d.callOp(op[0], op[1]);
        return ok(remoteSay("player", swap.action === "audioOnly" ? "tirou o vídeo · o som continua" : "mostrou o vídeo"));
    }
    if (args.do === "volume" && args.volume === undefined) return refuse("Comando inválido.", 400);
    if (args.do === "seek" && args.to === undefined) return refuse("Comando inválido.", 400);
    const reported = d.reportedDuration?.(layer, item.url) || null;
    // Never before the Início nor past the Fim (the phone's bar stays in the file's time).
    const op = playerAct({ live, layer, action: args.do, now: d.now(), pos: args.do === "seek" ? args.to : null, volume: args.volume === undefined ? null : args.volume / 100, reported, rows: d.media, songs: d.songs });
    if (!op) return fail("nothing", args.do === "next" ? "Não há próxima faixa." : M.nothingPlaying);
    await d.callOp(op[0], op[1]);
    return ok(remoteSay("player", args.do === "volume" ? `volume ${args.volume}%` : PLAYER_WORD[args.do]));
}

// How long the phone of this command waits (lan.cjs answers 504 after it),
// and how long before that a slow read is given up, so the phone hears what
// happened instead of "Não sei se foi".
const { limits } = PROTOCOL;
const waitOf = (action) => (limits.slowActions.includes(action) ? limits.slowTimeoutMs : limits.timeoutMs);
const ANSWER_MS = 1000;
const inTime = (work, until) => {
    let timer;
    const late = new Promise((done) => { timer = setTimeout(done, Math.max(0, until - ANSWER_MS - Date.now()), null); });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

// What is on air, by when each thing went there: a slide moved, or a list on
// its next item, is the same thing on air. screen: only one covered since
// (a send lifts Tela preta and the Logo).
const airThings = (live) => [
    live?.session?.itemId, live?.content?.startedAt, live?.tool?.startedAt,
    ...[live?.media, live?.video].map((m) => (m?.playlist ? m.playlist[0]?.url : m?.shownAt)),
    live?.communication?.playlist ? "list" : live?.communication?.startedAt,
].map((x) => x ?? "").join("|");
const airMoved = (before, now) => airThings(before) !== airThings(now) || (now?.screen !== before?.screen && ["black", "logo"].includes(now?.screen));

// The reference the phone asked for, read in the edition it chose (else
// the Bíblia's): { ref, version, verses, nums } or { error }. until: when its
// phone stops waiting (a command; a read just takes its time).
async function reference(d, args, until = null) {
    const ref = refFromArgs(args);
    if (!ref) return { error: refuse(args.ref !== undefined ? `Não entendi "${args.ref}". Escreva como jo 3 16.` : "Referência inválida.", 400) };
    // An edition of the list, or one of the church's own installed here.
    if (args.version && !BIBLE_VERSIONS.some((v) => v.id === args.version) && !(await d.bible?.())?.installed?.includes(args.version)) return { error: fail("not_found", `A versão ${args.version} não existe no KERYX.`) };
    const read = d.referenceVerses(ref, args.version || null);
    const got = until ? await inTime(read, until) : await read;
    if (!got) return { error: fail("busy", `${formatReference(ref)} demorou a carregar no computador. Tente de novo.`) };
    const { version, verses, pair = null } = got;
    if (!verses?.length) return { error: notInBible(ref, version) };
    const nums = referenceNums(ref);
    if (nums.length && !verses.some((v) => nums.includes(v.number))) return { error: notInBible(ref, version) };
    return { ref, version, verses, nums, pair };
}

// What comes before and after the item on air, that of `live` (the one sent
// last, on air or not); one that left the list keeps its place in `kept`
// (setlistPlace.js, DEZ-268).
const around = (d, live) => neighbours(d.kept || d.items, live?.session?.itemId || null);

// One entry per action of the contract (remoteProtocol.test checks the
// list). run({ d, live, args, v, send }) → the answer. quiet: the console
// says nothing. Since the vistoria of 07/11 (owner: "Próximo slide" on the
// console is noise) only what puts something on air or in the Setlist, an
// aviso rápido and Travar are said ("Celular: enviou …"); the slides, Tela
// preta, Logo, Limpar, Tirar, the player, the layers and the switches move
// what the operator already sees. locks(…): refused
// while locked although the contract's kind says T (what the live state
// refuses anyway: bringing the video back, the corner logo).
export const REMOTE_HANDLERS = {
    state: {
        run: async ({ d, live, v, role }) => {
            // The Setlist around what is on air, from the same `live` as the
            // rest: in training the console's own marks are its copy's (DEZ-067).
            const { items } = d;
            const airItemId = live?.session?.itemId || null;
            const airNow = itemOnAir(live, items);
            const nb = around(d, live);
            // The Púlpito: its role alone; the rest comes from the live state.
            if (role === "pulpit") return ok("", pulpitState({ app: d.app?.() || "" }));
            // The Equipe's phone: what is on air and the Setlist to read (Rodada Q).
            if (role === "team") return ok("", teamState({ app: d.app?.() || "", service: d.service, items, airItemId: airNow ? airItemId : null, live }));
            return ok("", remoteState({
                v, app: d.app?.() || "", service: d.service, items, rows: d.rows, media: d.media, progressOf: d.progressOf,
                airItemId: airNow ? airItemId : null, nextItemId: nb.next?.id || null, backItemId: backItemOf(live, items, airNow ? airItemId : null),
                // As the console's Setlist footer: around the item sent last, on air or not.
                prevItemId: nb.prev?.id || null,
                live, bible: await d.bible?.().catch(() => null), timers: timerChoices(d.timerPresets), alerts: orderPresets(d.alertPresets),
            }));
        },
    },
    library: {
        run: ({ d, args }) => ok("", libraryPage({ ...args, songs: d.songs, media: d.media, pieces: d.pieces, materials: d.materials, loaded: d.loaded, progressOf: d.progressOf })),
    },
    next: { quiet: true, run: step },
    prev: { quiet: true, run: step },
    goto: {
        quiet: true,
        run: async ({ d, live, args }) => {
            const content = live?.content;
            if (!content) return fail("nothing", M.noSlides);
            if (args.of && args.of !== content.startedAt) return fail("nothing", M.airMoved);
            if (args.index >= (content.slides?.length || 0)) return fail("not_found", "Esse slide não existe.");
            await d.callOp("content.goTo", { ...args });
            return ok(remoteSay("goto", `slide ${args.index + 1}`));
        },
    },
    black: { quiet: true, run: screenMode },
    logo: { quiet: true, run: screenMode },
    clear: {
        quiet: true,
        run: async ({ d, action }) => {
            await d.clearText();
            return ok(remoteSay(action));
        },
    },
    off: {
        quiet: true,
        run: async ({ d, live, args }) => {
            if (!live?.[args.layer]) return fail("nothing", "Nada no ar nessa camada.");
            await d.callOp(`${args.layer}.clear`, {});
            return ok(remoteSay("off", `tirou ${OFF_WORD[args.layer]}`));
        },
    },
    end: {
        // As the Esc: everything off and the music stopped, with Desfazer on
        // the console (its toast says so: the answer's own is not said again).
        run: async ({ d }) => {
            const undo = await d.end({ by: "Celular" });
            return ok("Projeção encerrada.", { undo: Boolean(undo) });
        },
    },
    undo: {
        quiet: true,
        run: async ({ d, action }) => (d.undo() ? ok(remoteSay(action)) : fail("nothing", M.nothingToUndo)),
    },
    sendNext: {
        run: async ({ d, live, send }) => {
            const { items } = d;
            const nextItem = around(d, live).next;
            if (!nextItem) return fail("nothing", "Não há próximo item na setlist.");
            return send(() => d.buildStage(nextItem, items.indexOf(nextItem), { interactive: false }), `enviou "${nextItem.title}"`);
        },
    },
    sendItem: {
        run: async ({ d, args, send }) => {
            const { items } = d;
            const index = items.findIndex((i) => i.id === args.itemId);
            if (index < 0) return fail("not_found", M.notInSetlist);
            if (isSection(items[index])) return fail("nothing", "Uma seção não vai ao ar.");
            return send(() => d.buildStage(items[index], index, { interactive: false }), `enviou "${items[index].title}"`);
        },
    },
    sendMedia: {
        run: async ({ d, args, send }) => {
            const list = { song: d.songs, media: d.media, piece: d.pieces, material: d.materials }[args.kind] || [];
            const row = list.find((r) => r.id === args.id);
            if (!row) return fail("not_found", M.notFound);
            const stages = d.stages;
            const build = {
                song: () => stages.song(row, {}, d.themes),
                media: () => stages.media(row, { toVideo: Boolean(args.toVideo) && row.type === "video" }),
                piece: () => stages.piece(row),
                material: () => stages.material(row),
            }[args.kind];
            return send(build, `enviou "${row.title || row.text || ""}"`);
        },
    },
    bibleFind: {
        run: async ({ d, args, v }) => {
            const r = await reference(d, args);
            if (r.error) return r.error;
            const name = formatReference(r.ref);
            // Version 1 pages show the reference alone: the edition rides in it.
            return ok("", passagePreview(v >= 2 ? name : `${name} · ${r.version}`, r.verses, r.nums, r.version, { whole: args.whole === true }));
        },
    },
    bibleSend: {
        run: async ({ d, live, args, send, until }) => {
            const r = await reference(d, args, until);
            if (r.error) return r.error;
            const onAir = live?.content?.kind === "bible" ? live.content : null;
            // A chapter alone goes as its chapter, from verse 1 (the arrows walk it).
            const nums = r.nums.length ? r.nums : [r.verses[0].number];
            const st = d.stages.verses({ verses: r.verses, nums, how: d.prefs.bible_verses_per_slide, version: r.version, book: r.ref.book, chapter: r.ref.chapter, onAir, pair: r.pair, look: lookDefaults(d.prefs).bible });
            if (!st) return notInBible(r.ref, r.version);
            return send(() => st, `enviou ${formatReference(r.ref)}`);
        },
    },
    player: {
        quiet: true,
        locks: ({ live, args, d }) => args.do === "swap" && videoSwap(live, playerTarget(d, live, args))?.action === "showVideo",
        run: player,
    },
    // Version 1: the same as player { do: toggle }.
    play: {
        quiet: true,
        run: async (ctx) => {
            const r = await player({ ...ctx, args: { do: "toggle" } });
            return r.ok ? ok(remoteSay("play")) : r;
        },
    },
    follow: {
        quiet: true,
        run: async ({ d, live, args }) => {
            if (!live?.content?.follow) return fail("nothing", M.noFollow);
            await d.callOp("content.follow", { action: args.do });
            return ok(remoteSay("follow", FOLLOW_WORD[args.do]));
        },
    },
    layer: {
        // The corner logo is logo.set, which the live state refuses while locked either way.
        locks: ({ args }) => args.which === "corner",
        quiet: true,
        run: async ({ d, live, args }) => {
            // "video" stays in the contract (additive only) but no page sends it since 2026-10-28.
            if (args.which === "video") return fail("nothing", "O celular ainda não controla a camada de vídeo.");
            if (args.which === "bg" && !live?.background) return fail("nothing", "Nada no Fundo.");
            if (args.which === "corner") await d.callOp("logo.set", { visible: args.on });
            else await d.callOp(args.on ? "layers.show" : "layers.hide", { layer: LAYER_OF[args.which] });
            return ok(remoteSay("layer", `${LAYER_WORD[args.which]} ${args.on ? "mostrado" : "escondido"}`));
        },
    },
    alert: {
        run: async ({ d, args }) => {
            let message = args.message;
            if (args.presetId !== undefined) {
                const preset = (d.alertPresets || []).find((p) => p.id === args.presetId);
                if (!preset) return fail("not_found", M.notFound);
                message = preset.message;
            }
            await d.callOp("alert.show", { message, type: "message" });
            const under = alertCovered(d.live());
            const left = d.alertLeft?.();
            return ok(remoteSay("alert", `${under ? `aviso rápido enviado, aparece ${under.when}` : "aviso rápido no ar"}${left ? ` · ${left}` : ""}`));
        },
    },
    alertClear: {
        quiet: true,
        run: async ({ d, live, action }) => {
            if (!live?.alert) return fail("nothing", "Nenhum aviso rápido no ar.");
            await d.callOp("alert.clear", {});
            return ok(remoteSay(action));
        },
    },
    stageCue: {
        run: async ({ d, args }) => {
            await d.callOp("stage.set", { text: args.text, ...(args.minutes ? { minutes: args.minutes } : {}), flash: true });
            return ok(remoteSay("stageCue", "mensagem ao palco"));
        },
    },
    stageClear: {
        quiet: true,
        run: async ({ d, live, action }) => {
            if (!live?.stage) return fail("nothing", "Nenhuma mensagem ao palco.");
            await d.callOp("stage.clear", {});
            return ok(remoteSay(action));
        },
    },
    tool: {
        run: async ({ d, args, send }) => {
            const minutes = args.minutes || 5;
            const word = args.mode === "timer" ? `o timer de ${minutes} min` : TOOL_WORD[args.mode];
            return send(() => d.stages.tool(args.mode, { minutes }), `enviou ${word}`);
        },
    },
    timerAdjust: {
        quiet: true,
        run: async ({ d, live, args }) => {
            if (live?.tool?.mode !== "timer") return fail("nothing", "Nenhum timer no ar.");
            await d.callOp("tool.adjust", { deltaMs: args.deltaMs });
            const min = args.deltaMs / 60000;
            return ok(remoteSay("timerAdjust", `timer ${min > 0 ? "+" : "−"}${Math.abs(min)} min`));
        },
    },
    lock: {
        run: async ({ d, args }) => {
            await d.liveOp("screens.lock", { locked: args.locked });
            return ok(remoteSay("lock", args.locked ? "telas travadas" : "telas destravadas"));
        },
    },
    // Setlist automática (Rodada N2): the culto's switch, as the Setlist's header.
    "setlist.autoplay": {
        quiet: true,
        run: async ({ d, args }) => {
            const word = args.on ? "avançar sozinho ligado" : "avançar sozinho desligado";
            if (Boolean(d.service?.autoplay) === args.on) return ok(remoteSay("setlist.autoplay", word));
            await d.setAutoplay(args.on);
            return ok(remoteSay("setlist.autoplay", word));
        },
    },
    // Rodada Q: an item at the end of the Setlist (never the air), as the
    // Biblioteca's drop; a passage only with its verses, as the palette's
    // Adicionar (a BiblePassage, never the whole chapter).
    "setlist.add": {
        run: async ({ d, args, until, latest }) => {
            if (args.kind !== undefined) {
                const list = { song: d.songs, media: d.media, material: d.materials }[args.kind] || [];
                const row = list.find((r) => r.id === args.id);
                if (!row) return fail("not_found", M.notFound);
                const build = { song: () => d.stages.song(row, {}, d.themes), media: () => d.stages.media(row, {}), material: () => d.stages.material(row) }[args.kind];
                let stage;
                try { stage = await build(); } catch { stage = null; }
                if (!stage) return fail("not_found", M.notFound);
                if (stage.versions) return refuse(stage.blocked, 409, "blocked");
                const r = await d.addToSetlist(stage);
                const title = r?.added?.[0];
                if (!title) return refuse(r?.error || "Esse item não entra na setlist.", 409, "blocked");
                return ok(remoteSay("setlist.add", `adicionou "${title}" à setlist`), { title });
            }
            if (args.verseStart === undefined) return refuse(M.noVerses, 400);
            const r = await reference(d, args, until);
            if (r.error) return r.error;
            if (!r.nums.length) return refuse(M.noVerses, 400);
            // Into the Setlist as it is by now: the chapter may have taken seconds.
            const added = await latest().addPassage(r);
            if (!added?.title) return notInBible(r.ref, r.version);
            return ok(remoteSay("setlist.add", `adicionou ${added.title} à setlist`), { title: added.title });
        },
    },
    // Vistoria 07/11: the phone's Setlist drags a row, as the console's does;
    // `to` is where it ends in the list (the plan, never the air).
    "setlist.move": {
        quiet: true,
        run: async ({ d, args }) => {
            const from = (d.items || []).findIndex((i) => i.id === args.itemId);
            if (from < 0) return fail("not_found", M.notInSetlist);
            await d.moveItem(args.itemId, args.to);
            return ok(remoteSay("setlist.move"));
        },
    },
    // The Equipe's chat and song requests (Rodada Q): a ServiceMessage row,
    // nothing said here (the console's Pedidos tab and toast come from the
    // rows). The same message again within limits.dedupeMs is the row made.
    "chat.send": { quiet: true, run: sendMessage },
    "request.send": { quiet: true, run: sendMessage },
    requests: {
        run: ({ d, args }) => ok("", requestsPage({ ...args, messages: d.messages || [], media: d.media || [] })),
    },
    songText: {
        run: ({ d, args }) => {
            const song = (d.songs || []).find((s) => s.id === args.id);
            if (!song) return fail("not_found", M.notFound);
            return ok("", songTextOf(song));
        },
    },
};

async function sendMessage({ d, args, action, recent }) {
    const now = typeof d.now === "function" ? d.now() : Date.now();
    const row = messageRow(action, args, new Date(now).toISOString());
    if (row.error) return refuse(M.notYouTube, 400);
    if (!row.sender || (row.kind === "chat" ? !row.text : !row.song && !row.link)) return refuse("Comando inválido.", 400);
    // A YouTube link with no name: the video's title, else "Vídeo do YouTube".
    if (row.kind === "pedido" && !row.song) row.song = await youtubeName(d, row.link);
    // A song the console no longer has: the typed name stays, the id goes.
    if (row.songId && !(d.songs || []).some((s) => s.id === row.songId)) delete row.songId;
    // A video or an audio of the Mídia (S15): one the console has, of those
    // kinds, and never beside a song; else only the typed name stays.
    if (row.mediaId && (row.songId || !pedidoMediaKind((d.media || []).find((m) => m.id === row.mediaId)))) delete row.mediaId;
    const again = sameMessage([...recent.rows, ...(d.messages || [])], row, now);
    if (again) return ok("", { id: again.id, at: again.sentAt });
    const serviceId = d.service?.id || await d.ensureService();
    const made = await d.createMessage({ ...row, serviceId });
    recent.rows = [...recent.rows.filter((r) => Math.abs(now - Date.parse(r.sentAt || "")) <= PROTOCOL.limits.dedupeMs), made];
    return ok("", { id: made.id, at: made.sentAt });
}

// The title YouTube gives a link (d.youtubeTitle: the oEmbed check), cut
// to a pedido's song; blocked, offline or slower than 2 s -> "Vídeo do YouTube".
const YOUTUBE_NAME_MS = 2000;
async function youtubeName(d, link) {
    let timer;
    const late = new Promise((done) => { timer = setTimeout(done, YOUTUBE_NAME_MS, ""); });
    let title = "";
    try { title = await Promise.race([Promise.resolve(d.youtubeTitle?.(link)), late]); } catch { title = ""; }
    clearTimeout(timer);
    return String(title || "").replace(/\s+/g, " ").trim().slice(0, 80) || "Vídeo do YouTube";
}

// `of`: the item on the phone when the tap was made (its startedAt): on
// another one by now, Próximo would skip its first slide (DEZ-412).
async function step({ d, live, action, args }) {
    if (!live?.content) return fail("nothing", M.noSlides);
    if (args.of && args.of !== live.content.startedAt) return fail("nothing", M.airMoved);
    // Under an aviso, a timer or a video nobody would see it move (UX-012).
    const covered = coveredStep(live, d.projPref);
    if (covered) return fail("nothing", covered);
    await d.callOp(action === "next" ? "content.next" : "content.prev", stepArgs(live, args.of));
    return ok(remoteSay(action));
}

// Tela preta / Logo: `on` given = that state (a phone retrying never flips
// it back); omitted = toggle (version 1 pages).
async function screenMode({ d, live, action, args }) {
    const isOn = live?.screen === action;
    const turnOn = args.on === undefined ? !isOn : args.on;
    const word = `${action === "black" ? "Tela preta" : "Logo"} ${turnOn ? "ligado" : "desligado"}`;
    if (turnOn === isOn) return ok(remoteSay(action, word));
    await d.liveOp("screen.set", { mode: turnOn ? action : "show" });
    return ok(remoteSay(action, word));
}

// A thrown live-state error as the phone hears it.
const CODE_OF = { 423: "locked", 404: "not_found", 409: "nothing", 503: "busy" };
const thrown = (err) => {
    const status = err?.status || 500;
    return refuse(err?.message || "Não foi possível.", status, CODE_OF[status]);
};

// The line each write waits in (one at a time in each): the air's, unless
// named here — the Setlist reads chapters, a pedido asks YouTube its title,
// and neither may hold the slides of every phone (DEZ-060).
const LINE_OF = { "setlist.add": "plan", "setlist.move": "plan", "chat.send": "messages", "request.send": "messages" };
const MOVED = "Não foi ao ar: a projeção mudou enquanto carregava.";

// deps (an object, or a function giving the latest one):
//   live()            what is on air now (keryx.live.current()); now() its clock
//   locked            Travar telas is on (else live().locked)
//   lockedSay         what a locked refusal says
//   service, items, rows (setlist.js plan)
//   kept              the items with the one on air in its place after it left them (else items)
//   songs, media, pieces, materials, themes, alertPresets, timerPresets, loaded   the library
//   prefs, playerPick, reportedDuration(layer, url), app(), bible() → { version, installed }
//   callOp, liveOp, clearText, say, end({ by }) → whether Desfazer is offered, undo() → whether it ran
//   sendStage(stage, { keepPrev, asked, why }) → true when it went; buildStage(item, index)
//   ask() → the ticket of a send asked for now (sendChain.js createAsks), over once an
//   Esc or a newer send was asked for after it: mayGo(ticket) → whether it still may go
//   setAutoplay(on)   the culto's Avançar sozinho (Service.autoplay)
//   addToSetlist(stage) → { added: [title], left, error? }   at the end of the Setlist, no toast
//   addPassage({ ref, version, verses, pair }) → { title } | null   a BiblePassage at the end of the Setlist
//   moveItem(itemId, to)  the Setlist row ends at index `to` (renumbered)
//   messages          the culto's ServiceMessage rows; createMessage(fields) → the row; ensureService() → id
//   referenceVerses(ref, version?) → { version, verses }
//   stages: { song, media, piece, material, verses, tool }   the stage builders (stage.js)
export function createRemoteRunner(deps) {
    const current = () => (typeof deps === "function" ? deps() : deps);

    // A send: the stage (built lazily; a row gone is not found) goes on air
    // as the console's own send, leaving the operator's Prévia alone — by the
    // console as it is by then, not as it was when the command came in, and
    // not at all once its phone gave up, its ticket is over (an Encerrar, a
    // Limpar or a newer send asked for after it) or the air moved on by a
    // hand the ticket does not hear (an output's own key, what ended by itself).
    const sender = ({ action, live, until, ticket }) => async (build, said) => {
        let stage;
        try { stage = await build(); } catch { return fail("not_found", M.notFound); }
        if (!stage) return fail("not_found", M.notFound);
        let why = null;
        if (stage.versions) return refuse(stage.blocked, 409, "blocked");
        const d = current();
        if (Date.now() >= until) return fail("busy", M.busy);
        if ((ticket && d.mayGo?.(ticket) === false) || airMoved(live, d.live())) return refuse(MOVED, 409, "blocked");
        const went = await d.sendStage(stage, { keepPrev: true, ...(ticket ? { asked: ticket } : {}), why: (b) => { why = b; } });
        // Its playback is not on this computer (songStage.js): said too.
        if (went) return ok(remoteSay(action, stage.noPlayback ? `${said} · sem o ${stage.noPlayback.word}` : said), { title: stage.title || "" });
        if (why?.code === "missing") return fail("missing", M.fileMissing);
        if (why?.code === "syncing") return fail("syncing", M.syncing);
        if (why) return refuse(why.message, why.status || 409, why.code);
        return fail("nothing", "Não foi para o ar.");
    };

    // The Equipe's messages made lately (the 30 s dedupe sees them before
    // the store's list catches up).
    const recent = { rows: [] };

    const exec = async ({ action, args = {}, v = 1, role = "control" }, { until, ticket = null }) => {
        const d = current();
        const handler = Object.hasOwn(REMOTE_HANDLERS, action) ? REMOTE_HANDLERS[action] : null;
        if (!handler) return refuse("Comando desconhecido.", 400);
        // What the code that signed the phone in may run (lan.cjs checked it too).
        if (!remoteRoleAllows(action, args || {}, role)) return fail("forbidden", M.forbidden);
        // O modo treino: the console works on a copy, so a phone may read but
        // never change anything (the screens stay as they are, quadro 1 = C).
        if (d.training?.() && remoteKind(action, args || {}) !== "R") return fail("blocked", M.training);
        const live = d.live();
        const locked = d.locked ?? Boolean(live?.locked);
        const ctx = { d, live, args: args || {}, v, action, role, recent, until, ticket, latest: current };
        if (locked && (remoteKind(action, ctx.args) === "S" || handler.locks?.(ctx))) return refuse(d.lockedSay || M.locked, 423, "locked");
        // It waited in line past what its phone waits for. A message still goes
        // in: late does no harm there, and the Equipe's page has no word for one lost.
        if (Date.now() >= until && remoteKind(action, ctx.args) !== "R" && !EMERGENCY.has(action) && LINE_OF[action] !== "messages") return fail("busy", M.busy);
        return handler.run({ ...ctx, send: sender(ctx) });
    };

    // Writes one at a time (a double tap never skips two slides at once);
    // reads in parallel; the emergency lane never waits.
    const lines = {};
    const run = (command = {}) => {
        const { action, args } = command;
        // `at`: when main sent it (remoteRelay.cjs). A page that hung and woke
        // up finds every tap its phones gave up on: none runs now, not even an
        // Encerrar (main did it meanwhile); a message still goes in.
        const until = Math.min(Number(command.at) || Infinity, Date.now()) + waitOf(action);
        if (Date.now() >= until && LINE_OF[action] !== "messages") return fail("busy", M.busy);
        if (remoteKind(action, args) === "R" || EMERGENCY.has(action) || !Object.hasOwn(REMOTE_HANDLERS, action || "")) return exec(command, { until });
        // A send waiting its turn was asked for now: an Encerrar after it wins.
        const ticket = current().ask?.() || null;
        const line = LINE_OF[action] || "air";
        const p = (lines[line] || Promise.resolve()).then(() => exec(command, { until, ticket }));
        lines[line] = p.catch(() => {});
        return p;
    };

    const quiet = (command) => {
        const h = Object.hasOwn(REMOTE_HANDLERS, command.action || "") ? REMOTE_HANDLERS[command.action] : null;
        if (!h || remoteKind(command.action, command.args) === "R" || command.action === "end") return true;
        return typeof h.quiet === "function" ? h.quiet({ args: command.args || {} }) : Boolean(h.quiet);
    };

    // What goes back to the phone: a throw becomes its status and code, and
    // what the phone did shows on the console too (not the reads, the small
    // steps, nor Encerrar, which says it with its Desfazer).
    const answer = async (command = {}) => {
        let reply;
        try { reply = await run(command); } catch (err) { reply = thrown(err); }
        if (reply.ok && reply.message && !quiet(command)) current().say(reply.message);
        return reply;
    };

    return { run, answer };
}
