import test from "node:test";
import assert from "node:assert/strict";
import { verifyMediaState, mediaLine, lookLine } from "./verifyMedia.js";
import { setlistFiles } from "./cultoFiles.js";

test("media verification reports missing, syncing and online states truthfully", () => {
    assert.equal(verifyMediaState(null).state, "miss");
    assert.match(verifyMediaState({ syncing: true, missing: true }).meta, /chegando/);
    assert.match(verifyMediaState({ missing: true }).meta, /localizar/);
    assert.equal(verifyMediaState({ missing: false }, "ok").state, "ok");
    assert.equal(verifyMediaState({ missing: false }, "net").state, "warn", "navigator.onLine cannot confirm that a site is reachable");
});

test("each Setlist file as Verificar tudo says it: the one the item plays, a playback too (DEZ-151, DEZ-176)", () => {
    const base = "http://127.0.0.1:7700/media/";
    const row = { id: "m1", type: "audio", title: "Santo", file_url: `${base}g.mp3`, take_id: "g", missing: false, takes: [
        { id: "g", file_url: `${base}g.mp3`, missing: false }, { id: "a", file_url: `${base}a.mp3`, missing: true, syncing: true }] };
    const link = { id: "y", type: "video", title: "Clipe", file_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" };
    const of = (item, media, probe, extra) => mediaLine(setlistFiles([item], { media, songs: [{ id: "s1", title: "Santo", audio_url: `${base}g.mp3` }] })[0], probe, extra);

    const song = of({ type: "SONG", contentId: "s1", title: "Santo", take_id: "a" }, [row], "miss");
    assert.equal(song.state, "warn", "the version picked is still coming, whatever the default says");
    assert.match(song.meta, /^Playback · Arquivo chegando pela sincronização/);
    assert.equal(of({ type: "SONG", contentId: "s1", title: "Santo" }, [row], "ok").state, "ok");
    assert.equal(of({ type: "AUDIO", contentId: "m1", title: "Santo", take_id: "a" }, [row], "miss").state, "warn");

    const plays = of({ type: "VIDEO", contentId: "y", title: "Clipe" }, [link], "net", { online: true });
    assert.deepEqual([plays.net, plays.state, plays.action], [true, "ok", false]);
    assert.equal(plays.meta, "Arquivo · YouTube · precisa de internet durante o culto");
    assert.equal(of({ type: "VIDEO", contentId: "y", title: "Clipe" }, [link], "net", { online: false }).state, "warn");
    const refused = of({ type: "VIDEO", contentId: "y", title: "Clipe" }, [{ ...link, youtube_state: "blocked" }], "net", { online: true });
    assert.deepEqual([refused.net, refused.state, refused.action, refused.meta], [false, "miss", true, "Não toca pelo YouTube · o dono não deixa tocar fora do YouTube"]);
});

test("the avisos, the papel de parede and the logo have their lines too (DEZ-371)", () => {
    assert.deepEqual(lookLine({ title: "papel de parede do culto", state: "missing" }), { title: "Papel de parede do culto", state: "miss", meta: "Arquivo não encontrado neste computador." });
    assert.equal(lookLine({ title: "aviso “Retiro”", state: "syncing" }).state, "warn");
    assert.equal(lookLine({ title: "logo da igreja", state: "here" }).state, "ok");
});
