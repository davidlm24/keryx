// node --test src/lib/console/takeWrites.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { filesOfMedia, itemTakes, joinSongs, takeFor } from "./mediaTakes.js";
import { songsForPlayback } from "./videoSound.js";
import { joinEdits, locateEdit, removeEdits, removeQuestion, splitEdits, splitQuestion, writeTogether } from "./takeWrites.js";

const require = createRequire(import.meta.url);
const { createStore } = require("../../../electron/db/store.cjs");
const schema = require("../../../electron/db/schema.json");

const url = (name) => `keryx-media://${name}.mp3`;
const take = (id, key, vocal = "") => ({ id, key, vocal, file_url: url(id), duration: 200 });

// The real store, read and written as MediaTakes.jsx does.
function open() {
    const store = createStore({ file: ":memory:", schema, log: () => {} });
    const make = (entity, data) => store.call(entity, "create", [data]);
    const get = (entity, id) => store.call(entity, "get", [id]);
    const list = (entity) => store.call(entity, "list", []);
    const uses = (rows) => {
        const songs = store.call("Song", "filter", [{ audio_url: rows.flatMap(filesOfMedia) }]);
        const ids = rows.map((r) => r.id);
        return {
            songs, templates: list("ServiceTemplate"), services: list("Service"),
            items: store.call("ServiceItem", "filter", [{ contentId: [...ids, ...songs.map((s) => s.id)] }]),
            messages: store.call("ServiceMessage", "filter", [{ mediaId: ids }]),
        };
    };
    // The file an item of a culto (or of a modelo) plays, as useBuildStage builds it.
    const plays = (it) => {
        const media = list("Media");
        const songs = songsForPlayback(list("Song"), media);
        if (it.type !== "SONG") { const row = media.find((m) => m.id === it.contentId); return row ? takeFor(row, it.take_id)?.file_url || row.file_url : null; }
        const song = songs.find((s) => s.id === it.contentId);
        const vers = itemTakes(it, { songs, media });
        return vers ? vers.cur.file_url : song.audio_url || "";
    };
    const write = (edits) => store.call("Media", "saveTimeline", [edits]);
    const item = (data) => make("ServiceItem", { serviceId: "s1", ...data });
    return { store, make, get, list, uses, plays, write, item, playing: (id) => plays(get("ServiceItem", id)), of: (id) => { const it = get("ServiceItem", id); return [it.contentId, it.take_id || ""]; } };
}
const inTakes = (m, extra = {}) => ({ title: "Santo", type: "audio", category: "Louvor", ...extra, file_url: url(m[0].id), take_id: m[0].id, takes: m });

test("Juntar: the main row's own items play what they played, whatever file its song names (DEZ-147)", () => {
    const k = open();
    // The song was linked to G; A was added and made the default since.
    const main = k.make("Media", { ...inTakes([take("a", "A"), take("g", "G")]) });
    const bb = k.make("Media", { title: "Santo Bb", type: "audio", file_url: url("bb") });
    const song = k.make("Song", { title: "Santo", audio_url: url("g") });
    const plain = k.item({ type: "SONG", contentId: song.id });
    const picked = k.item({ type: "SONG", contentId: song.id, take_id: "g" });
    assert.equal(k.playing(plain.id), url("a"));
    k.write(joinEdits([main, bb], main.id, {}, k.uses([main, bb])));
    assert.equal(k.playing(plain.id), url("a"), "never the file the song names");
    assert.deepEqual(k.of(plain.id), [song.id, ""], "nothing was picked for it");
    assert.equal(k.playing(picked.id), url("g"));
    assert.equal(k.get("Media", main.id).takes.length, 3);
});

test("Juntar: the items of a song that came with a joined row go on playing its version, picked or not (DEZ-147)", () => {
    const k = open();
    const main = k.make("Media", { title: "Santo", type: "audio", file_url: url("g") });
    // The joined row: C is its default, the song names D, one item picked E.
    const other = k.make("Media", inTakes([take("c", "C"), take("d", "D"), take("e", "E")], { title: "Santo em outros tons" }));
    const song = k.make("Song", { title: "Santo", audio_url: url("d") });
    const items = { none: k.item({ type: "SONG", contentId: song.id }), picked: k.item({ type: "SONG", contentId: song.id, take_id: "e" }), gone: k.item({ type: "SONG", contentId: song.id, take_id: "saiu" }), media: k.item({ type: "AUDIO", contentId: other.id, take_id: "d" }), mediaPlain: k.item({ type: "AUDIO", contentId: other.id }) };
    const model = k.make("ServiceTemplate", { name: "Domingo", items: [{ type: "SONG", contentId: song.id, end_action: "loop" }, { type: "SONG", contentId: song.id, take_id: "e" }] });
    const before = Object.fromEntries(Object.entries(items).map(([n, it]) => [n, k.playing(it.id)]));
    assert.deepEqual(before, { none: url("c"), picked: url("e"), gone: url("c"), media: url("d"), mediaPlain: url("c") });
    k.write(joinEdits([main, other], main.id, {}, k.uses([main, other])));
    assert.deepEqual(Object.fromEntries(Object.entries(items).map(([n, it]) => [n, k.playing(it.id)])), before);
    assert.deepEqual(k.get("ServiceTemplate", model.id).items.map(k.plays), [url("c"), url("e")], "the modelos too");
    assert.equal(k.get("ServiceTemplate", model.id).items[0].end_action, "loop");
    assert.equal(k.get("Media", main.id).file_url, url("g"));
});

test("Juntar: modelos and pedidos follow the file to the row that stays (DEZ-150)", () => {
    const k = open();
    const main = k.make("Media", { title: "Abertura - G", type: "audio", file_url: url("g") });
    const other = k.make("Media", { title: "Abertura - A", type: "audio", file_url: url("a") });
    const model = k.make("ServiceTemplate", { name: "Domingo", items: [{ type: "TIMER", title: "Contagem" }, { type: "AUDIO", title: "Abertura", contentId: other.id, notes: "baixinho" }, { type: "AUDIO", contentId: main.id }] });
    const same = k.make("ServiceTemplate", { name: "Quarta", items: [{ type: "AUDIO", contentId: main.id }] });
    const asked = k.make("ServiceMessage", { serviceId: "s1", kind: "pedido", singer: "Ana", mediaId: other.id });
    const it = k.item({ type: "AUDIO", contentId: other.id });
    const edits = joinEdits([main, other], main.id, {}, k.uses([main, other]));
    assert.equal(edits.some((e) => e.id === same.id), false, "a modelo that names only the main row is left alone");
    k.write(edits);
    assert.deepEqual(k.list("Media").map((m) => m.id), [main.id]);
    const [timer, second, third] = k.get("ServiceTemplate", model.id).items;
    assert.deepEqual([timer.type, second.contentId, second.notes, third.contentId], ["TIMER", main.id, "baixinho", main.id]);
    assert.equal(k.plays(second), url("a"));
    assert.equal(k.plays(third), url("g"));
    assert.equal(k.get("ServiceMessage", asked.id).mediaId, main.id);
    assert.equal(k.playing(it.id), url("a"));
});

test("Juntar: a song left with no playback keeps no version, and one file on two rows is one version", () => {
    const k = open();
    const main = k.make("Media", { title: "Santo", type: "audio", file_url: url("g") });
    const other = k.make("Media", inTakes([take("c", "C"), take("d", "D")]));
    const twin = k.make("Media", { title: "Santo (cópia)", type: "audio", file_url: url("g") });
    const mine = k.make("Song", { title: "Santo", audio_url: url("g") });
    const theirs = k.make("Song", { title: "Santo, outra letra", audio_url: url("c") });
    const it = k.item({ type: "SONG", contentId: theirs.id, take_id: "d" });
    const copy = k.item({ type: "AUDIO", contentId: twin.id });
    const rows = [main, other, twin];
    k.write(joinEdits(rows, main.id, {}, k.uses(rows)));
    assert.equal(k.get("Song", mine.id).audio_url, url("g"));
    assert.equal(k.get("Song", theirs.id).audio_url, "", "as the dialog warned");
    assert.deepEqual(k.of(it.id), [theirs.id, ""]);
    assert.deepEqual(k.of(copy.id), [main.id, ""], "the default is written as none, as the Setlist writes it");
    assert.equal(k.get("Media", main.id).takes.length, 3);
    assert.equal(joinSongs(rows, main.id, [mine, theirs]).lose.length, 1);
});

test("Separar versão: the row it becomes keeps the cut, and nobody is left naming a version that is gone (DEZ-148)", () => {
    const k = open();
    const row = k.make("Media", inTakes([take("g", "G"), take("a", "A", "noback")], { start_at: 12, end_at: 245, end_fade: 5 }));
    const song = k.make("Song", { title: "Santo", audio_url: url("a") });
    const it = k.item({ type: "SONG", contentId: song.id, take_id: "a" });
    const media = k.item({ type: "AUDIO", contentId: row.id, take_id: "a" });
    const model = k.make("ServiceTemplate", { name: "Domingo", items: [{ type: "AUDIO", contentId: row.id, take_id: "a" }, { type: "SONG", contentId: song.id, take_id: "a" }] });
    const [made] = k.write(splitEdits(row, "a", k.uses([row]), "novo"));
    assert.deepEqual([made.data.id, made.data.title, made.data.file_url, made.data.start_at, made.data.end_at, made.data.end_fade], ["novo", "Santo · A · sem back", url("a"), "12", "245", 5]);
    assert.deepEqual(k.of(media.id), ["novo", ""]);
    assert.equal(k.playing(media.id), url("a"));
    // The lyric stays with the row, and the song's items with the song.
    assert.equal(k.get("Song", song.id).audio_url, url("g"));
    assert.deepEqual(k.of(it.id), [song.id, ""]);
    assert.deepEqual(k.get("ServiceTemplate", model.id).items.map((x) => [x.contentId, x.take_id || ""]), [["novo", ""], [song.id, ""]]);
    assert.equal(splitEdits(k.get("Media", row.id), "a", k.uses([row]), "outro"), null, "pressed again: there is no version to split");
});

test("Separar versão: a cut that only the lyric had goes with the version too (DEZ-148)", () => {
    // Songs cut before 2026-12-07 have the Início and Fim; their file has none, and plays with the song's.
    const k = open();
    const row = k.make("Media", inTakes([take("g", "G"), take("a", "A")]));
    const song = k.make("Song", { title: "Santo", audio_url: url("g"), start_at: 9, end_at: 240, end_fade: 4 });
    k.item({ type: "AUDIO", contentId: row.id, take_id: "a" });
    assert.match(splitQuestion(row, "a", k.uses([row])).text, /, com o mesmo corte\./);
    const [made, left] = k.write(splitEdits(row, "a", k.uses([row]), "novo"));
    assert.deepEqual([made.data.start_at, made.data.end_at, made.data.end_fade], ["9", "240", 4]);
    assert.equal(left.data.start_at || "", "", "the row that stays is as it was");
    // Two lyrics may be cut each its own way: then there is no cut to take.
    const two = { songs: [song, { ...song, id: "outra", start_at: 30 }] };
    assert.equal("start_at" in splitEdits(row, "a", two, "x")[0].patch, false);
});

test("Separar versão says what each Setlist item will play, and asks only then (DEZ-148)", () => {
    const row = { id: "m", ...inTakes([take("g", "G"), take("a", "A", "noback")]) };
    const services = [{ id: "s1", title: "Domingo", date: "2026-12-27" }, { id: "s2", title: "Setlist", service_type: "console" }];
    const song = { id: "so", audio_url: url("g") };
    const now = (items, more = {}) => ({ songs: [song], items, templates: [], services, ...more });
    const ask = (id, items, more) => splitQuestion(row, id, now(items, more));
    assert.equal(ask("a", []), null, "in no Setlist: nothing to ask");
    assert.equal(ask("a", [{ serviceId: "s1", type: "SONG", contentId: "so" }]), null, "plays the default, which stays");
    assert.equal(ask("a", [{ serviceId: "s1", type: "AUDIO", contentId: "m", take_id: "a" }], { songs: [] }), null, "the same file, no lyric to lose");
    assert.deepEqual(ask("a", [{ serviceId: "s1", type: "SONG", contentId: "so", take_id: "a" }]), {
        title: "Separar esta versão?", ok: "Separar",
        text: `"A · sem back" volta a ser uma mídia própria. A letra continua em "Santo".`,
        warn: ["Está na setlist de Domingo 27/12: o item da música passa a tocar a versão que fica, G."],
    });
    assert.deepEqual(ask("a", [{ serviceId: "s2", type: "AUDIO", contentId: "m", take_id: "a" }]).warn, ["Está na Setlist: o item do arquivo continua com esta versão, mas sem a letra."]);
    // The default itself: who picked nothing changes too.
    assert.deepEqual(ask("g", [{ serviceId: "s1", type: "SONG", contentId: "so" }, { serviceId: "s2", type: "AUDIO", contentId: "m" }]).warn, ["Está em 2 setlists: os itens passam a tocar a versão que fica, A · sem back."]);
});

test("Tirar da mídia: the question says which Setlists use the version and what they will play; none keeps its id (DEZ-149)", () => {
    const k = open();
    const row = k.make("Media", inTakes([take("g", "G", "back"), take("a", "A", "noback"), take("bb", "Bb")]));
    const song = k.make("Song", { title: "Santo", audio_url: url("a") });
    const culto = k.make("Service", { title: "Culto de domingo", date: "2026-12-27" });
    const plain = `"A · sem back" sai de "Santo". O arquivo continua na pasta de mídia do computador.`;
    assert.deepEqual(removeQuestion(row, "a", k.uses([row])), { title: "Tirar esta versão?", text: plain, warn: [], ok: "Tirar" });
    const it = k.item({ serviceId: culto.id, type: "SONG", contentId: song.id, take_id: "a" });
    const other = k.item({ serviceId: culto.id, type: "AUDIO", contentId: row.id });
    const model = k.make("ServiceTemplate", { name: "Domingo", items: [{ type: "AUDIO", contentId: row.id, take_id: "a" }] });
    const q = removeQuestion(row, "a", k.uses([row]));
    assert.deepEqual(q.warn, ["Está na setlist de Culto de domingo 27/12 e em 1 modelo de culto: os itens passam a tocar a versão padrão, G · com back."]);
    assert.equal(q.text, plain);
    k.write(removeEdits(row, "a", k.uses([row])));
    assert.deepEqual(k.of(it.id), [song.id, ""]);
    assert.equal(k.playing(it.id), url("g"));
    assert.equal(k.get("Song", song.id).audio_url, url("g"));
    assert.equal(k.get("ServiceTemplate", model.id).items[0].take_id, "");
    // The default taken out: the ones that picked nothing move to the new one, and it is said.
    const left = k.get("Media", row.id);
    assert.deepEqual(removeQuestion(left, "g", k.uses([left])).warn, ["Está na setlist de Culto de domingo 27/12 e em 1 modelo de culto: os itens passam a tocar a versão que fica, Bb."]);
    assert.equal(removeQuestion({ ...row, id: "outra" }, "g", { songs: [song], items: [k.get("ServiceItem", it.id)], templates: [], services: [culto] }).warn[0].includes("a nova versão padrão, A · sem back"), true);
    k.write(removeEdits(left, "g", k.uses([left])));
    assert.deepEqual([k.get("Media", row.id).takes, k.playing(it.id), k.playing(other.id)], [[], url("bb"), url("bb")]);
});

test("Localizar…: the row and all that named the lost file, or nothing (DEZ-446, DEZ-378)", async () => {
    const k = open();
    const row = k.make("Media", inTakes([{ ...take("g", "G"), title: "Santo G" }, take("a", "A")], { type: "video", thumbnail_url: "keryx-media://capa.webp", video_codec: "avc1" }));
    const song = k.make("Song", { title: "Santo", audio_url: url("g") });
    const notice = k.make("CommunicationVideo", { title: "Aviso", type: "announcement", background_video: url("g") });
    const relocate = (args) => k.store.call("Media", "relocate", args);
    const files = () => [k.get("Media", row.id).file_url, k.get("Song", song.id).audio_url, k.get("CommunicationVideo", notice.id).background_video];
    const found = { file_url: url("achado"), duration: 0, title: "achado" };
    // Read before a version was added in another window: that one would be lost.
    const stale = locateEdit(row, "g", found);
    for (const t = Date.now(); Date.now() === t;) { /* the next millisecond */ }
    k.store.call("Media", "update", [row.id, { takes: [...row.takes, take("bb", "Bb")] }]);
    assert.throws(() => relocate(stale), (err) => err.status === 409);
    assert.deepEqual(files(), [url("g"), url("g"), url("g")]);
    // As the screen does it: read again, once.
    const rows = [row, k.get("Media", row.id)];
    const done = await writeTogether(async () => locateEdit(rows.shift(), "g", found), async (args) => relocate(args));
    assert.deepEqual(done.moved, { CommunicationVideo: 1, Song: 1 });
    assert.deepEqual(files(), [url("achado"), url("achado"), url("achado")]);
    const now = k.get("Media", row.id);
    assert.deepEqual(now.takes.map((t) => [t.id, t.file_url, t.title]), [["g", url("achado"), "achado"], ["a", url("a"), undefined], ["bb", url("bb"), undefined]]);
    assert.deepEqual([now.takes[0].duration, now.take_id], [200, "g"]);
    assert.deepEqual([now.thumbnail_url, now.video_codec], ["", null], "a video's still and codec are its file's");
    // A version that is not the default: the row's own file, still and length stay.
    assert.deepEqual(Object.keys(locateEdit(now, "a", { file_url: url("x"), duration: 90, title: "x" })[1]).sort(), ["take_id", "takes"]);
    assert.equal(locateEdit(now, "saiu", { file_url: url("x") }), null);
});

test("a stop in the middle leaves no half of a split, and pressing it again makes one row (DEZ-446)", async () => {
    const k = open();
    const row = k.make("Media", inTakes([take("g", "G"), take("a", "A")]));
    const it = k.item({ type: "AUDIO", contentId: row.id, take_id: "a" });
    let n = 0;
    const build = () => { const now = k.get("Media", row.id); return splitEdits(now, "a", k.uses([now]), `novo-${n++}`); };
    // The disk fails on the last row: nothing was written.
    await assert.rejects(writeTogether(build, async (edits) => k.write([...edits, { entity: "ServiceItem", id: it.id, stamp: "", patch: {}, op: "?" }])), /inválido/);
    assert.equal(k.list("Media").length, 1);
    assert.equal(k.get("Media", row.id).takes.length, 2);
    // A row written between the read and the write (a still, another computer): read again, once.
    let first = true;
    const saved = await writeTogether(build, async (edits) => {
        if (first) { first = false; for (const t = Date.now(); Date.now() === t;) { /* the next millisecond */ } k.store.call("ServiceItem", "update", [it.id, { notes: "outra tela" }]); }
        return k.write(edits);
    });
    assert.equal(k.list("Media").length, 2);
    assert.deepEqual(k.of(it.id), [saved[0].data.id, ""]);
    assert.equal(k.get("ServiceItem", it.id).notes, "outra tela");
    let tries = 0;
    await assert.rejects(writeTogether(async () => [], async () => { tries++; throw Object.assign(new Error("mudou"), { status: 409 }); }), /mudou/);
    assert.equal(tries, 2, "never for ever");
    assert.equal(await writeTogether(async () => null, async () => { throw new Error("never"); }), null);
});
