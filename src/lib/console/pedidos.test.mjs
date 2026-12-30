import test from "node:test";
import assert from "node:assert/strict";
import {
    messagesInOrder, messageSay, freshMessages, newestAt, songOfPedido, FRESH_MS,
    isOperator, pedidosOf, chatOf, tabOf, chatHead, pedidoBy, operatorChat, operatorPedido, pedidoItem, singerOf, PEDIDO_MAX,
    pedidoMediaKind, pedidoMediaTag, pedidoMediaWarn, mediaOfPedido, pedidoThumb, pickRows, PICK_TABS, openPedidos, unreadCount, withPedido, pedidoYouTube,
} from "./pedidos.js";
import PROTOCOL from "../../../shared/remoteProtocol.json" with { type: "json" };

const row = (id, sentAt, extra = {}) => ({ id, sentAt, kind: "chat", sender: "Ana", text: "oi", status: "open", ...extra });

test("the rows in the order they came, the newest last", () => {
    const rows = [row("b", "2026-10-23T19:05:00.000Z"), row("a", "2026-10-23T18:52:00.000Z"), row("c", "2026-10-23T19:07:00.000Z")];
    assert.deepEqual(messagesInOrder(rows).map((r) => r.id), ["a", "b", "c"]);
    assert.deepEqual(rows.map((r) => r.id), ["b", "a", "c"], "the list given is not changed");
});

test("what the toast says of a chat and of a pedido", () => {
    assert.equal(messageSay(row("a", "x", { sender: "Marcos" })), "Marcos: oi");
    assert.equal(messageSay(row("a", "x", { text: "pode subir\n\n  o tom? " })), "Ana: pode subir o tom?", "one line");
    assert.equal(messageSay(row("a", "x", { text: "", link: "https://youtu.be/dQw4w9WgXcQ" })), "Ana: Vídeo do YouTube");
    assert.equal(messageSay(row("a", "x", { text: " ", sender: "Marcos" })), "Mensagem de Marcos");
    assert.equal(messageSay(row("a", "x", { text: "x".repeat(900) })), `Ana: ${"x".repeat(160)}…`);
    assert.equal(messageSay(row("a", "x", { kind: "pedido", sender: "Lucas", song: "Bondade de Deus" })), "Pedido de Lucas: Bondade de Deus");
    assert.equal(messageSay(row("a", "x", { kind: "pedido", sender: "Lucas", song: "" })), "Pedido de Lucas");
    assert.equal(messageSay(row("a", "x", { sender: " " })), "alguém da equipe: oi");
});

test("only a row sent in the last 2 minutes and never said is announced", () => {
    const now = Date.parse("2026-10-23T19:10:00.000Z");
    const rows = [
        row("old", new Date(now - FRESH_MS - 1000).toISOString()),
        row("new", new Date(now - 30_000).toISOString()),
        row("told", new Date(now - 10_000).toISOString()),
    ];
    assert.deepEqual(freshMessages(rows, new Set(["told"]), now).map((r) => r.id), ["new"]);
    assert.deepEqual(freshMessages(rows, new Set(["told", "new"]), now), [], "never twice");
});

test("the tab's dot: a row newer than the last one seen", () => {
    const rows = [row("a", "2026-10-23T18:52:00.000Z"), row("b", "2026-10-23T19:05:00.000Z")];
    assert.equal(unreadCount(rows, ""), 2, "nothing seen yet");
    assert.equal(unreadCount(rows, "2026-10-23T19:00:00.000Z"), 1);
    assert.equal(unreadCount(rows, newestAt(rows)), 0);
    assert.equal(unreadCount([], ""), 0);
    assert.equal(newestAt(rows), "2026-10-23T19:05:00.000Z");
});

test("a pedido's song: its songId, else the title without accents", () => {
    const songs = [{ id: "s1", title: "Bondade de Deus" }, { id: "s2", title: "Tua Graça Me Basta" }];
    const p = (extra) => row("p", "x", { kind: "pedido", ...extra });
    assert.equal(songOfPedido(p({ songId: "s2", song: "outra" }), songs)?.id, "s2");
    assert.equal(songOfPedido(p({ songId: "gone", song: "bondade  de deus" }), songs)?.id, "s1", "a songId not here falls back to the title");
    assert.equal(songOfPedido(p({ song: "tua graca me basta!" }), songs)?.id, "s2");
    assert.equal(songOfPedido(p({ song: "Raridade" }), songs), null);
    assert.equal(songOfPedido(p({ song: "" }), songs), null);
    assert.equal(songOfPedido(row("c", "x", { song: "Bondade de Deus" }), songs), null, "a chat names no song");
});

test("each tab its own rows (S12 = B): Pedidos the pedidos, Chat the messages", () => {
    const rows = [row("c2", "2026-10-23T19:03:00.000Z"), row("p1", "2026-10-23T19:01:00.000Z", { kind: "pedido" }), row("c1", "2026-10-23T18:52:00.000Z", { side: "operator" })];
    assert.deepEqual(pedidosOf(rows).map((r) => r.id), ["p1"]);
    assert.deepEqual(chatOf(rows).map((r) => r.id), ["c1", "c2"], "oldest first, the operator's too");
    assert.equal(tabOf(rows[1]), "pedidos");
    assert.equal(tabOf(rows[0]), "chat");
});

test("what the operator wrote is never announced nor a dot", () => {
    const now = Date.parse("2026-10-23T19:10:00.000Z");
    const mine = row("me", new Date(now - 5000).toISOString(), { side: "operator", sender: "Operador" });
    const team = row("team", new Date(now - 4000).toISOString(), { side: "team" });
    const old = row("old", new Date(now - 3000).toISOString());
    assert.equal(isOperator(mine), true);
    assert.equal(isOperator(team), false);
    assert.equal(isOperator(old), false, "a row of before (no side) is the Equipe's");
    assert.deepEqual(freshMessages([mine, team, old], new Set(), now).map((r) => r.id), ["team", "old"]);
    assert.equal(unreadCount([mine], ""), 0);
    assert.equal(unreadCount([mine, team], mine.sentAt), 1);
});

test("a bubble's head and a pedido card's", () => {
    const at = new Date(2026, 9, 23, 18, 52).toISOString();
    assert.equal(chatHead(row("a", at, { sender: "Marcos" })), "Marcos · 18:52");
    assert.equal(chatHead(row("a", at, { side: "operator", sender: "Operador" })), "Operador · 18:52");
    assert.equal(chatHead(row("a", at, { sender: " " })), "Equipe · 18:52");
    assert.deepEqual(pedidoBy(row("p", at, { kind: "pedido", sender: "Lucas" })), { lead: "Pedido de ", who: "Lucas", operator: false });
    assert.deepEqual(pedidoBy(row("p", at, { kind: "pedido", side: "operator" })), { lead: "Anotado por ", who: "você", operator: true });
});

// The fields' lengths are the console's own (pedidoMax.js): the phones'
// contract may lose the Equipe's actions and Novo pedido still opens. While
// it has them, the two agree.
test("Novo pedido and the Chat have their own limits, the same as the phones'", () => {
    assert.deepEqual(PEDIDO_MAX, { singer: 60, song: 80, note: 200, link: 200, chat: 280 });
    const { "request.send": pedido, "chat.send": chat } = PROTOCOL.actions;
    if (pedido) for (const key of ["singer", "song", "note", "link"]) assert.equal(PEDIDO_MAX[key], pedido.args[key].max, key);
    if (chat) assert.equal(PEDIDO_MAX.chat, chat.args.text.max);
});

test("the operator's chat message: trimmed, at most its own length, nothing when empty", () => {
    const at = "2026-10-23T19:02:00.000Z";
    assert.deepEqual(operatorChat("  Já mudei para Sol. ", at), { kind: "chat", side: "operator", sender: "Operador", text: "Já mudei para Sol.", status: "open", sentAt: at });
    assert.equal(operatorChat("   ", at), null);
    assert.equal(operatorChat("x".repeat(400), at).text.length, PEDIDO_MAX.chat);
});

test("a pedido the operator notes (S14 = A)", () => {
    const at = "2026-10-23T19:09:00.000Z";
    const songs = [{ id: "s1", title: "Great Is Thy Faithfulness" }];
    assert.deepEqual(operatorPedido({ singer: " Diác.  Marcos ", song: "Great Is Thy Faithfulness", songId: "s1", note: " Pediu no corredor. " }, songs, at).fields, {
        kind: "pedido", side: "operator", sender: "Operador", song: "Great Is Thy Faithfulness", status: "open", sentAt: at,
        singer: "Diác. Marcos", text: "Pediu no corredor.", songId: "s1",
    });
    assert.equal(operatorPedido({ song: "Raridade", songId: "gone" }, songs, at).fields.songId, undefined, "a song no longer here is only its title");
    assert.deepEqual(Object.keys(operatorPedido({ song: "Raridade" }, songs, at).fields).sort(), ["kind", "sender", "sentAt", "side", "song", "status"]);
    assert.equal(operatorPedido({ singer: "Ana", song: " " }, songs, at).error, "song");
    assert.equal(operatorPedido({ song: "y".repeat(200) }, songs, at).fields.song.length, PEDIDO_MAX.song);
});

// S15 = A: a pedido of a video or an audio of the Mídia.
const MEDIA = [
    { id: "v1", type: "video", title: "Raridade · lyric video", file_url: "keryx-media://r.mp4", duration: 312 },
    { id: "y1", type: "video", title: "Bondade de Deus · clipe", file_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
    { id: "a1", type: "audio", title: "Grande é o Senhor · playback", file_url: "keryx-media://g.mp3", duration: 260 },
    { id: "i1", type: "image", title: "Raridade capa" },
    { id: "p1", type: "pdf", title: "Raridade cifra" },
    { id: "b1", type: "video", title: "Raridade fundo", category: "background" },
    { id: "f1", type: "font", title: "Geist", category: "font" },
];

test("a pedido's louvor may be a video or an audio, nothing else", () => {
    assert.deepEqual(MEDIA.map(pedidoMediaKind), ["video", "youtube", "audio", null, null, null, null]);
    assert.deepEqual(MEDIA.map(pedidoMediaTag), ["vídeo", "vídeo", "áudio", "", "", "", ""]);
    const r = { id: "r", kind: "pedido", song: "Raridade", mediaId: "v1" };
    assert.equal(mediaOfPedido(r, MEDIA).id, "v1");
    assert.equal(mediaOfPedido({ ...r, mediaId: "i1" }, MEDIA), null, "an image is never one");
    assert.equal(mediaOfPedido({ ...r, mediaId: "gone" }, MEDIA), null);
    assert.equal(mediaOfPedido({ ...r, kind: "chat" }, MEDIA), null);
    assert.equal(mediaOfPedido({ ...r, mediaId: undefined }, MEDIA), null);
    assert.deepEqual([MEDIA[0], { ...MEDIA[0], missing: true }, { ...MEDIA[0], missing: true, syncing: true }, null].map(pedidoMediaWarn), ["", "arquivo não encontrado", "baixando…", ""]);
});

test("a video's pedido shows its picture at the card's left; the rest keep their glyph (owner 2026-11-10)", () => {
    const r = { id: "r", kind: "pedido", song: "Raridade" };
    const still = "http://127.0.0.1:7700/media/r.jpg";
    assert.equal(pedidoThumb(r, { ...MEDIA[0], thumbnail_url: still }), still, "a video of the Mídia: its still");
    assert.equal(pedidoThumb(r, MEDIA[0]), null, "no still yet: the glyph");
    assert.equal(pedidoThumb(r, { ...MEDIA[0], thumbnail_url: still, posterSyncing: true }), null, "a still still coming");
    assert.equal(pedidoThumb(r, MEDIA[1]), "https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg", "a link row: YouTube's cover");
    assert.equal(pedidoThumb(r, { ...MEDIA[1], thumbnail_url: still }), still, "a link row with its own still");
    assert.equal(pedidoThumb({ ...r, link: "https://youtu.be/dQw4w9WgXcQ" }, null), "https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg", "a link only");
    assert.equal(pedidoThumb(r, MEDIA[2]), null, "an audio");
    assert.equal(pedidoThumb(r, null), null, "a song");
    assert.equal(pedidoThumb({ ...r, link: "não é link" }, null), null);
});

test("a pedido sent as a YouTube link is the Mídia's row of that video, downloaded first (owner 2026-11-10)", () => {
    const link = "https://youtu.be/dQw4w9WgXcQ?si=abc";
    const r = { id: "r", kind: "pedido", song: "Bondade de Deus", link };
    assert.equal(mediaOfPedido(r, MEDIA).id, "y1", "saved, still a link: that row (the refusal then offers Baixar)");
    const got = { id: "d1", type: "video", title: "Bondade de Deus", file_url: "keryx-media://b.mp4", source_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" };
    assert.equal(mediaOfPedido(r, [...MEDIA, got]).id, "d1", "the downloaded copy before the link");
    assert.equal(mediaOfPedido(r, [{ ...MEDIA[1], file_url: got.file_url, source_url: got.source_url }]).id, "y1", "the same row, downloaded in place");
    assert.equal(mediaOfPedido({ ...r, link: "https://youtu.be/AAAAAAAAAAA" }, [...MEDIA, got]), null, "another video");
    assert.equal(mediaOfPedido(r, [{ ...got, category: "background" }]), null, "never a background");
    assert.equal(mediaOfPedido({ ...r, mediaId: "a1" }, [...MEDIA, got]).id, "a1", "its mediaId first");
    assert.equal(mediaOfPedido({ ...r, link: "não é link" }, MEDIA), null);
    assert.equal(pedidoMediaWarn({ ...MEDIA[1], youtube_state: "blocked" }), "o dono não deixa tocar fora do YouTube");
    assert.equal(pedidoMediaWarn({ ...got, youtube_state: "blocked" }), "", "a downloaded file plays");
});

test("the picker's three tabs: Letras · Vídeos · Áudios", () => {
    assert.deepEqual(PICK_TABS.map((t) => t.label), ["Letras", "Vídeos", "Áudios"]);
    const lib = { songs: [{ id: "s1", title: "Raridade", artist: "Anderson Freire" }, { id: "s2", title: "Bondade de Deus" }], media: MEDIA };
    assert.deepEqual(pickRows("songs", "raridade", lib), [{ id: "s1", kind: "song", title: "Raridade", sub: "Anderson Freire", icon: "music" }]);
    assert.deepEqual(pickRows("songs", "", lib).map((r) => r.id), ["s1", "s2"], "nothing typed: the first ones");
    assert.deepEqual(pickRows("video", "", lib), [
        { id: "v1", kind: "media", title: "Raridade · lyric video", sub: "5:12", icon: "film" },
        { id: "y1", kind: "media", title: "Bondade de Deus · clipe", sub: "", icon: "youtube" },
    ], "images, PDFs, backgrounds and fonts stay out");
    assert.deepEqual(pickRows("video", "raridade", lib).map((r) => r.id), ["v1"]);
    assert.deepEqual(pickRows("audio", "", lib), [{ id: "a1", kind: "media", title: "Grande é o Senhor · playback", sub: "4:20", icon: "volume" }]);
    assert.equal(pickRows("songs", "", { songs: Array.from({ length: 9 }, (_, i) => ({ id: String(i), title: "x" })) }, 4).length, 4);
});

test("a pedido the operator notes may name a video or an audio (S15)", () => {
    const at = "2026-10-23T19:09:00.000Z";
    const songs = [{ id: "s1", title: "Raridade" }];
    assert.equal(operatorPedido({ song: "Raridade · lyric video", mediaId: "v1" }, songs, at, MEDIA).fields.mediaId, "v1");
    assert.equal(operatorPedido({ song: "Playback", mediaId: "a1" }, songs, at, MEDIA).fields.mediaId, "a1");
    assert.equal(operatorPedido({ song: "Capa", mediaId: "i1" }, songs, at, MEDIA).fields.mediaId, undefined, "an image is only its title");
    assert.equal(operatorPedido({ song: "Sumiu", mediaId: "gone" }, songs, at, MEDIA).fields.mediaId, undefined);
    const both = operatorPedido({ song: "Raridade", songId: "s1", mediaId: "v1" }, songs, at, MEDIA).fields;
    assert.deepEqual([both.songId, both.mediaId], ["s1", undefined], "never both");
});

test("a pedido on the Setlist keeps who sings and its note (S13 = A)", () => {
    const p = row("p", "x", { kind: "pedido", singer: " Ana  Souza ", text: "Depois da oferta" });
    assert.deepEqual(pedidoItem(p), { requested_by: "Ana Souza", notes: "Depois da oferta" });
    assert.deepEqual(pedidoItem(row("p", "x", { kind: "pedido", text: "" })), {});
    assert.deepEqual(pedidoItem(row("c", "x")), {}, "a chat gives nothing");
    assert.equal(singerOf({ requested_by: " Ana " }), "Ana");
    assert.equal(singerOf({}), "");
});

test("a pedido's stage carries who sings and the note to the Setlist (M2); its link keeps its name", () => {
    const p = row("p", "x", { kind: "pedido", singer: "Ana", text: "Depois da oferta", song: "Raridade", link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
    assert.deepEqual(withPedido({ id: "song:s1", title: "Raridade" }, p), { id: "song:s1", title: "Raridade", extra: { requested_by: "Ana", notes: "Depois da oferta" } });
    assert.equal(withPedido(null, p), null);
    assert.deepEqual(pedidoYouTube(p), { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "Raridade" });
    assert.equal(pedidoYouTube({ ...p, song: " " }).title, "Vídeo do YouTube");
    assert.equal(pedidoYouTube({ ...p, link: "" }), null);
});

test("the numbers: the pedidos still open, and what was not seen", () => {
    const p = (id, extra) => row(id, `2026-10-23T19:0${id}:00.000Z`, { kind: "pedido", ...extra });
    const rows = [p(1), p(2, { status: "done" }), p(3, { source: "gerar", gerar_status: "cancelled" }), p(4, { side: "operator" }), row("c", "2026-10-23T19:05:00.000Z")];
    assert.equal(openPedidos(rows), 2);
    assert.equal(openPedidos(), 0);
    assert.equal(unreadCount(pedidosOf(rows), "2026-10-23T19:01:00.000Z"), 2, "never what the operator noted");
    assert.equal(unreadCount(pedidosOf(rows), newestAt(rows)), 0);
});

test("a pedido the operator notes may carry a YouTube link, rebuilt from its id (2026-11-10)", () => {
    const at = "2026-11-10T19:00:00.000Z";
    const f = operatorPedido({ singer: "Ana", song: "Bondade de Deus", link: " https://youtu.be/dQw4w9WgXcQ?si=abc " }, [], at).fields;
    assert.equal(f.link, "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "never the link as typed");
    assert.equal(f.song, "Bondade de Deus");
    const bad = operatorPedido({ song: "X", link: "https://evil.com/watch?v=dQw4w9WgXcQ" }, [], at);
    assert.equal(bad.error, "link");
    assert.equal(operatorPedido({ link: "https://youtu.be/dQw4w9WgXcQ", linkTitle: " Bondade  de Deus (Ao vivo) " }, [], at).fields.song, "Bondade de Deus (Ao vivo)", "only a link: YouTube's title");
    assert.equal(operatorPedido({ link: "https://youtu.be/dQw4w9WgXcQ" }, [], at).fields.song, "Vídeo do YouTube");
    assert.equal(operatorPedido({ singer: "Ana" }, [], at).error, "song", "neither a louvor nor a link");
    assert.equal(operatorPedido({ song: "X" }, [], at).fields.link, undefined);
});
