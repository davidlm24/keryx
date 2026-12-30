import test from "node:test";
import assert from "node:assert/strict";
import { isYouTubeRow, checkWords, linkActions, stateOfCheck, stateOfCode, jobMeta, jobFraction, jobActive, refusedWords, linkNote, videoLink, youtubeLink } from "./youtubeLinks.js";

const link = { type: "video", file_url: "https://youtu.be/aBcDeFgHiJk", title: "Abertura" };

test("isYouTubeRow: a link, never a downloaded file", () => {
    assert.equal(isYouTubeRow(link), true);
    assert.equal(isYouTubeRow({ type: "video", file_url: "keryx-media://a.mp4", source_url: link.file_url }), false);
    assert.equal(isYouTubeRow({ type: "image", file_url: link.file_url }), false);
    assert.equal(isYouTubeRow(null), false);
});

test("videoLink: one clean URL, from any form of the link or a message with it (DEZ-168)", () => {
    const clean = "https://www.youtube.com/watch?v=aBcDeFgHiJk";
    for (const text of ["https://youtu.be/aBcDeFgHiJk?si=x", "youtube.com/shorts/aBcDeFgHiJk", "Tu és fiel\nhttps://youtu.be/aBcDeFgHiJk", clean]) assert.equal(videoLink(text), clean, text);
    for (const text of ["", null, "https://www.youtube.com/@igreja", "Tu és fiel"]) assert.equal(videoLink(text), null);
});

test("the check: words and the dialog's buttons", () => {
    assert.deepEqual(checkWords({ state: "ok" }), { tone: "ok", text: "Toca no KERYX pela internet" });
    assert.match(checkWords({ state: "blocked" }).text, /não deixa tocar fora do YouTube/);
    assert.equal(checkWords({ state: "offline" }).tone, "warn");
    assert.equal(checkWords(null), null);
    assert.deepEqual(linkActions({ state: "ok" }), ["download", "add"], "the local video is the safer primary action");
    assert.deepEqual(linkActions({ state: "offline" }), ["download", "add"], "unchecked: the local video stays primary, the warned link remains explicit");
    assert.deepEqual(linkActions({ state: "blocked" }), ["download"]);
    assert.deepEqual(linkActions({ state: "missing" }), []);
    assert.deepEqual(linkActions(null), []);
    assert.deepEqual(["ok", "blocked", "missing", "offline"].map((s) => stateOfCheck({ state: s })), ["ok", "blocked", "missing", undefined]);
});

test("stateOfCode: YouTube's player errors", () => {
    assert.deepEqual([101, 150, 100, 5, 153].map(stateOfCode), ["blocked", "blocked", "missing", null, null]);
});

test("jobMeta / jobFraction: the row's line and bar", () => {
    assert.equal(jobMeta({ phase: "downloading", bytes: 18e6, total: 43e6 }), "Baixando 41 % · 18 de 43 MB");
    assert.equal(jobMeta({ phase: "downloading", bytes: 43e6, total: 43e6 }), "Baixando 99 % · 43 de 43 MB", "100 % only once saved");
    assert.equal(jobMeta({ phase: "downloading", bytes: 1.5e6, total: null }), "Baixando · 1,5 MB");
    assert.equal(jobMeta({ phase: "downloading", bytes: 250e6, total: 300e6 }), "Baixando 83 % · 250 de 300 MB");
    assert.equal(jobMeta({ phase: "waiting" }), "Na fila para baixar");
    assert.equal(jobMeta({ phase: "saving" }), "Salvando na Mídia…");
    assert.equal(jobMeta({ phase: "failed", message: "Este vídeo não existe ou é privado." }), "Este vídeo não existe ou é privado.");
    assert.equal(jobMeta(null), "");
    assert.equal(jobFraction({ phase: "downloading", bytes: 1, total: 4 }), 0.25);
    assert.equal(jobFraction({ phase: "saving" }), 1);
    assert.equal(jobFraction({ phase: "done" }), null);
    assert.deepEqual(["waiting", "downloading", "saving", "done", "failed"].map((phase) => jobActive({ phase })), [true, true, true, false, false]);
});

test("refusedWords and linkNote", () => {
    assert.equal(refusedWords({ title: "Clipe", code: 150 }), "O YouTube não deixou tocar “Clipe” fora do site. As telas voltaram ao papel de parede.");
    assert.match(refusedWords({ title: "Clipe", code: 100 }), /não existe mais ou é privado/);
    assert.match(refusedWords({ title: "", code: 5 }), /^O YouTube não tocou o vídeo \(erro 5\)/);
    assert.equal(linkNote({ ...link, youtube_state: "blocked" }), "o dono não deixa tocar fora do YouTube");
    assert.equal(linkNote({ ...link, youtube_state: "ok" }), "");
    assert.equal(linkNote({ type: "video", file_url: "keryx-media://a.mp4", youtube_state: "blocked" }), "");
});

test("a player that never loaded (no internet) is said as such, never as the video's fault (audit 2026-11-26, FUNC-002)", async () => {
    const { YT_UNREACHABLE } = await import("../utils/youtube.js");
    assert.equal(stateOfCode(YT_UNREACHABLE), "offline");
    assert.match(refusedWords({ code: YT_UNREACHABLE, title: "Romper" }), /“Romper”: sem internet/);
    assert.doesNotMatch(refusedWords({ code: YT_UNREACHABLE }), /erro/);
});

test("youtubeLink: a pedido's link is only YouTube's, rebuilt from its id", () => {
    const yt = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    for (const ok of ["https://youtu.be/dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3", "http://m.youtube.com/shorts/dQw4w9WgXcQ", "https://music.youtube.com/watch?v=dQw4w9WgXcQ"]) assert.equal(youtubeLink(ok), yt, ok);
    for (const bad of ["https://evil.com/youtube.com/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", "javascript:alert(1)//youtu.be/dQw4w9WgXcQ", "https://user@youtube.com/watch?v=dQw4w9WgXcQ", "https://youtube.com/", "youtu.be/dQw4w9WgXcQ", ""]) assert.equal(youtubeLink(bad), null, bad);
});
