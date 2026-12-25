import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { exportBlock, videoLength, jobLine, jobRuns, jobToResume, jobNews, savedSay, exportButtons } from "./lyricVideo.js";

const song = { title: "Hino", audio_url: "http://127.0.0.1:7700/media/p.mp3", duration: 210, slides: [{ text: "a", start: 10 }] };

test("exportBlock: why the lyric video cannot be made, in the order to fix it", () => {
    assert.equal(exportBlock(song), "");
    assert.match(exportBlock(song, { desktop: false }), /Só no programa/);
    assert.match(exportBlock(song, { ffmpeg: false }), /ffmpeg/);
    assert.equal(exportBlock(song, { ffmpeg: null }), "", "not known yet: not blocked");
    assert.match(exportBlock({ ...song, audio_url: "" }), /não tem playback/);
    assert.match(exportBlock({ ...song, audio_url: "https://youtu.be/x" }), /YouTube/);
    assert.match(exportBlock({ ...song, slides: [{ text: "a" }] }), /use Marcar os tempos/);
    assert.equal(exportBlock({ ...song, slides: [{ text: "a" }], line_starts: [null, 4] }), "", "marks by line count");
    for (const bad of ["1,2", { 0: 4 }, 5, [null]]) assert.match(exportBlock({ ...song, slides: bad, line_starts: bad }), /use Marcar os tempos/, JSON.stringify(bad));
    assert.match(exportBlock({ ...song, duration: 0 }), /duração/);
    assert.equal(exportBlock({ ...song, duration: 0 }, { media: [{ file_url: song.audio_url, duration: 200 }] }), "", "the playback's length");
});

test("videoLength and jobLine", () => {
    assert.equal(videoLength(song), 210);
    assert.equal(videoLength({ ...song, duration: null }, [{ file_url: song.audio_url, duration: 199 }]), 199);
    assert.equal(videoLength({ audio_url: "x" }), null);
    assert.equal(jobLine({ phase: "frames", pct: 40 }), "Desenhando os slides · 40 %");
    assert.equal(jobLine({ phase: "encode", pct: 62 }), "Juntando as imagens e o som · 62 %");
    assert.equal(jobLine({ phase: "done", out: "C:/v.mp4" }), "Pronto: C:/v.mp4");
    assert.equal(jobLine({ phase: "failed", error: "x" }), "x");
});

// DEZ-362: main keeps every job for as long as KERYX runs.
test("a console that loaded again finds the export still being made, never a finished one", () => {
    const jobs = [
        { id: "a", title: "Hino", phase: "done", out: "C:/a.mp4" },
        { id: "b", title: "Canto", phase: "encode", pct: 40 },
        { id: "c", title: "Louvor", phase: "failed", error: "x" },
        { id: "d", title: "Oferta", phase: "canceled" },
    ];
    assert.equal(jobToResume(jobs).id, "b");
    assert.equal(jobToResume([...jobs, { id: "e", phase: "frames" }]).id, "e", "the last one asked for");
    assert.equal(jobToResume(jobs.filter((j) => j.id !== "b")), null);
    assert.equal(jobToResume(undefined), null);
    assert.deepEqual(jobs.map(jobRuns), [false, true, false, false]);
    assert.equal(jobRuns(null), false);
});

test("exportButtons: while the video is made the dialog closes and the work goes on (mark 35e)", () => {
    const ids = (job, opts) => exportButtons(job, opts).map((b) => `${b.id}:${b.label}`);
    assert.deepEqual(ids(null), ["save:Salvar…", "close:Cancelar"]);
    for (const phase of ["frames", "encode"]) for (const running of [false, true]) {
        // Fechar first (the focus: Enter never stops the video), Cancelar apart.
        assert.deepEqual(ids({ phase }, { running }), ["close:Fechar", "stop:Cancelar"], phase);
    }
    assert.deepEqual(ids({ phase: "done" }), ["close:Fechar"]);
    // One that failed can be tried again, except in the dialog of another's.
    assert.deepEqual(ids({ phase: "failed" }), ["save:Salvar…", "close:Cancelar"]);
    assert.deepEqual(ids({ phase: "failed" }, { running: true }), ["close:Fechar"]);
    // Every way out of the dialog is the one that closes: none waits for the video.
    const src = readFileSync(new URL("../../components/console/ExportVideoDialog.jsx", import.meta.url), "utf8");
    assert.doesNotMatch(src, /if \(!busy\)/);
    assert.equal(src.match(/onEsc: close \}/g)?.length, 2);
    // The button pressed goes when the video stops: the focus stays in the dialog,
    // or the next Enter was the console's.
    assert.match(src, /outRef\.current\?\.focus\(\); \}, \[runs\]\)/);
    assert.match(src, /firstRef\.current\?\.focus\(\), 0\); return \(\) => clearTimeout\(t\); \}, \[busy, done\]\)/);
});

test("jobNews: what the console says of an export no dialog shows", () => {
    assert.equal(jobNews({ phase: "encode", title: "Canto", pct: 40 }), "O vídeo com a letra de “Canto” continua sendo feito.");
    assert.equal(jobNews({ phase: "done", title: "Canto", out: "C:/v.mp4" }), "Vídeo com a letra salvo: C:/v.mp4");
    assert.equal(jobNews({ phase: "canceled", title: "Canto" }), "Vídeo com a letra cancelado.");
    assert.equal(jobNews({ phase: "failed", title: "Canto", error: "O ffmpeg não conseguiu fazer o vídeo." }), "Vídeo com a letra de “Canto”: O ffmpeg não conseguiu fazer o vídeo.");
});

test("the video lasts up to the song's Fim and fade (2026-11-12)", async () => {
    const { videoLength, videoEnd } = await import("./lyricVideo.js");
    assert.equal(videoLength({ duration: 250, end_at: 200, end_fade: 4 }), 204);
    assert.deepEqual(videoEnd({ end_at: 200 }), { at: 200, fade: 3 });
    assert.equal(videoEnd({ end_at: null }), null);
    assert.equal(videoLength({ duration: 250, end_at: null }), 250);
});

test("frameState: the slides drop the intro flag the reducer stamped; bg follows introMode (owner 2026-11-12)", async () => {
    const { frameState } = await import("./lyricVideo.js");
    const { songContent } = await import("./content.js");
    const { applyOp, emptyState, currentSlide } = await import("../../../shared/live-state.mjs");
    const marked = { title: "Hino", artist: "Coral", audio_url: "http://127.0.0.1:7700/media/p.mp3", duration: 210, lyrics: "Primeira linha\n\nSegunda linha", slides: [{ text: "Primeira linha", start: 8 }, { text: "Segunda linha", start: 20 }] };
    const doc = applyOp(emptyState(1000), "content.show", songContent(marked, {}, []), 1000);
    // The bug's shape: the reducer stamps the introduction on a marked song.
    assert.equal(doc.content.intro, true);
    assert.equal(currentSlide(doc.content), null);
    // Every slide frame draws its text.
    for (const i of [0, 1]) {
        const s = frameState(doc, i);
        assert.equal(currentSlide(s.content)?.text, marked.slides[i].text, `slide ${i}`);
    }
    // The bg frame: the background alone, or the title when asked.
    assert.equal(frameState(doc, "bg").content, null);
    const titled = applyOp(emptyState(1000), "content.show", songContent({ ...marked, intro_mode: "title" }, {}, []), 1000);
    const bg = frameState(titled, "bg");
    assert.equal(bg.content.intro, true);
    assert.equal(bg.content.introMode, "title");
    assert.equal(currentSlide(bg.content), null, "the intro view: the renderer draws the title, not a slide");
});

test("savedSay: where the video is, and why it is not under the name chosen (DEZ-090)", () => {
    assert.equal(savedSay({ out: "C:\\V\\Canto.mp4", beside: false }), "Vídeo com a letra salvo: C:\\V\\Canto.mp4");
    assert.match(savedSay({ out: "C:\\V\\Canto (2).mp4", beside: true }), /aberto em outro programa.*Canto \(2\)\.mp4$/);
    // The console says the same of one whose page is gone (DEZ-362).
    const beside = { phase: "done", title: "Canto", out: "C:\\V\\Canto (2).mp4", beside: true };
    assert.equal(jobNews(beside), savedSay(beside));
});
