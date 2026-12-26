// The count on the Palco: the times of a slide's repetitions, from the marks to
// what the live state carries and the word each screen draws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { repeatTimes, withRepeats } from "./repeatTimes.js";
import { withFollowStarts } from "./lyricSync.js";
import { songContent } from "./content.js";
import { songStage } from "./songStage.js";
import { dropCount, notesOnly, dropNotes } from "../chords.js";
import { restoreArgs } from "./restore.js";
import { emptyState, applyOp, restoreState, timesLeft, timesWord, slideProgress, followIndex } from "../../../shared/live-state.mjs";

const _ = null;
const FILE = "keryx-media://playback.mp3";
const SONG = {
    id: "s1", title: "Hino", audio_url: FILE, duration: 200,
    lyrics: "Quero ver tua glória\n\n[Refrão]\n[G]Tu és tudo para mim\n//5x\n\n[Final]\nÚltima estrofe",
    slides: [
        { text: "Quero ver tua glória", label: "", start: 10 },
        { text: "Tu és tudo para mim", label: "Refrão", is_chorus: true, start: 131 },
        { text: "Última estrofe", label: "Final", start: 171 },
    ],
    line_starts: [10, 131, 171],
    repeat_starts: [{ of: 131, again: [139.2, 147.1, _, 163.3] }],
};
const T0 = 1_000_000;
const show = (song = SONG, index = 1) => {
    const s = applyOp(emptyState(T0), "content.show", { ...songContent(song), kind: "lyrics", index }, T0);
    return applyOp(s, "audio.show", { url: FILE, title: "Hino" }, T0);
};
// The words on the Palco with the playback at `t` seconds.
const at = (s, t) => {
    const live = { ...s, audio: { ...s.audio, playback: { ...s.audio.playback, position: t, at: T0, paused: false } } };
    const left = timesLeft(live, T0);
    return left && `${timesWord(left.n)}${left.counts ? "" : " parado"}`;
};

test("repeatTimes: a gap between two marks is shared, after the last one the marked pace goes on", () => {
    assert.deepEqual(repeatTimes({ of: 131, again: [139.2, _, 155.2, _], count: 5, end: 171 }), [139.2, 147.2, 155.2, 163.1]);
    // Music after the last time: never spread over it (2:19 of 3:40).
    assert.deepEqual(repeatTimes({ of: 131, again: [139], count: 5, end: 220 }), [139, 147, 155, 163]);
    // They would not fit before the next slide: squeezed.
    assert.deepEqual(repeatTimes({ of: 100, again: [110], count: 5, end: 130 }), [110, 115, 120, 125]);
    assert.deepEqual(repeatTimes({ of: 100, again: [110], count: 4 }), [110, 120, 130], "no end known");
    // The song's Fim squeezes the estimates only, and never takes a mark away.
    assert.deepEqual(repeatTimes({ of: 100, again: [110], count: 5, stop: 130 }), [110, 115, 120, 125]);
    assert.deepEqual(repeatTimes({ of: 100, again: [110, 120], count: 5, stop: 115 }), [110, 120, 130, 140]);
});

test("repeatTimes: what is out of place is no mark, and none marked counts nothing", () => {
    assert.equal(repeatTimes({ of: 131, again: [_, _], count: 3, end: 171 }), null);
    assert.equal(repeatTimes({ of: 131, again: [], count: 5, end: 171 }), null);
    assert.equal(repeatTimes({ of: 131, again: [120, 180], count: 3, end: 171 }), null, "before the slide, after the next one");
    assert.deepEqual(repeatTimes({ of: 100, again: [120, 110, 130], count: 4, end: 200 }), [120, 125, 130]);
    assert.deepEqual(repeatTimes({ of: 100, again: [110, 120, 130, 140], count: 3, end: 200 }), [110, 120], "the count was lowered");
    assert.deepEqual(repeatTimes({ of: 100, again: ["110", 120], count: 3, end: 200 }), [110, 120], "a text is no time");
});

test("songContent: the slide that repeats carries its times, the others nothing", () => {
    const c = songContent(SONG);
    assert.deepEqual(c.slides.map((s) => s.again), [undefined, [139.2, 147.1, 155.2, 163.3], undefined]);
    assert.deepEqual(c.stage.chordedSlides, songContent({ ...SONG, repeat_starts: [] }).stage.chordedSlides, "the musicians' text is whole");
    assert.deepEqual(c.slides.map((s) => s.start), [10, 131, 171]);
    // A saved second a little off the slide's own (rounded apart) still finds it.
    assert.equal(songContent({ ...SONG, repeat_starts: [{ of: 131.008, again: [139] }] }).slides[1].again.length, 4);
});

test("the count leaves the musicians' text only where the number is drawn", () => {
    const twin = (lyrics) => songContent({ ...SONG, lyrics }).stage.chordedSlides[1];
    assert.equal(twin(SONG.lyrics), "[G]Tu és tudo para mim\n//5x", "the Pastor's monitor, a screen with Anotações: as it was");
    assert.equal(dropCount(twin(SONG.lyrics)), "[G]Tu és tudo para mim");
    assert.equal(dropCount(notesOnly(twin(SONG.lyrics))), "Tu és tudo para mim", "without the Cifra");
    assert.equal(dropCount(dropNotes(twin(SONG.lyrics))), "[G]Tu és tudo para mim", "with Anotações off it is gone already");
    // The count after the one line, and with a note above it.
    const one = SONG.lyrics.replace("mim\n//5x", "mim // 5x");
    assert.deepEqual([songContent({ ...SONG, lyrics: one }).slides[1].again.length, dropCount(twin(one))], [4, "[G]Tu és tudo para mim"]);
    assert.equal(dropCount(twin(SONG.lyrics.replace("//5x", "// suave\n//5x"))), "[G]Tu és tudo para mim\n// suave", "the other notes stay");
    const src = (p) => readFileSync(new URL(`../../components/${p}`, import.meta.url), "utf8");
    assert.match(src("screen/LayoutRenderer.jsx"), /counted: times/);
    assert.doesNotMatch(src("screen/ScreenRenderer.jsx"), /counted/);
});

test("songContent: nothing counts by hand, by time, on the live clock, with no mark or with the slide moved", () => {
    const still = (song, why) => {
        const c = songContent({ ...SONG, ...song });
        assert.ok(c.slides.every((s) => !("again" in s)), why);
        assert.equal(c.stage.chordedSlides[1], "[G]Tu és tudo para mim\n//5x", `${why}: the note stays`);
    };
    still({ repeat_starts: [] }, "no repetition marked");
    still({ repeat_starts: undefined }, "a song of 0.2.39");
    still({ repeat_starts: [{ of: 131, again: [_, _] }] }, "an entry with no time");
    still({ repeat_starts: [{ of: 150, again: [158] }] }, "the slide was moved, or the file swapped");
    still({ repeat_starts: [_, "x", { of: "131", again: "x" }, { of: 131, again: { 0: 139 } }] }, "a list that came wrong");
    still({ follow_mode: "off" }, "Avanço: Não");
    still({ follow_mode: "time" }, "Por tempo");
    still({ audio_url: "" }, "the live clock");
    const none = songContent({ ...SONG, lyrics: SONG.lyrics.replace("//5x\n", "") });
    assert.ok(none.slides.every((s) => !s.again), "no count in the lyrics");
    // The playback is not on this computer: the song goes with no media.
    const gone = songStage({ ...SONG, mediaMissing: true });
    assert.ok(gone.slides.every((s) => !s.again));
    assert.equal(songStage(SONG).args.slides[1].again.length, 4);
});

const LAST = { ...SONG, slides: SONG.slides.slice(0, 2), line_starts: [10, 131], lyrics: SONG.lyrics.split("\n\n[Final]")[0] };

test("the last slide counts at the marked pace, up to the Fim", () => {
    const last = { ...LAST, repeat_starts: [{ of: 131, again: [146] }] };
    assert.deepEqual(songContent(last).slides[1].again, [146, 161, 176, 191]);
    assert.deepEqual(songContent({ ...last, end_at: 166 }).slides[1].again, [146, 151, 156, 161]);
});

// Song.duration may be another recording's (the one LRCLIB timed) or typed.
test("the song's length never takes a repetition away, nor squeezes one", () => {
    const last = { ...LAST, repeat_starts: [{ of: 131, again: [139, 147, 155, 163] }] };
    for (const duration of [240, 150, 135, null]) {
        const c = songContent({ ...last, duration });
        assert.deepEqual(c.slides[1].again, [139, 147, 155, 163], `${duration}`);
        assert.equal(at(show({ ...last, duration }), 156), "2x", `${duration}`);
        assert.deepEqual(songContent({ ...last, duration, repeat_starts: [{ of: 131, again: [139, 147] }] }).slides[1].again, [139, 147, 155, 163], `${duration}, two estimated`);
    }
    assert.deepEqual(songContent({ ...last, end_at: 150 }).slides[1].again, [139, 147, 155, 163], "nor the Fim a mark");
});

test("a slide with no time after the one that repeats waits for its last repetition", () => {
    const again = [139.2, 147.1, 155.2, 163.3];
    const between = { ...SONG, repeat_starts: [{ of: 131, again }], slides: [SONG.slides[0], SONG.slides[1], { text: "", label: "Instrumental" }, SONG.slides[2]], lyrics: SONG.lyrics.replace("[Final]", "[Instrumental]\n\n[Final]"), line_starts: [10, 131, _, 171] };
    const c = songContent(between);
    assert.deepEqual(c.slides[1].again, again);
    assert.equal(c.slides[2].start, 167.15);
    // As it is lived: every time is said before the slide leaves.
    const said = [];
    for (let t = 131; t < 172; t += 0.5) {
        const s = show(between);
        const live = { ...s, audio: { ...s.audio, playback: { ...s.audio.playback, position: t, at: T0, paused: false } } };
        const index = followIndex(live, T0);
        const word = at({ ...live, content: { ...live.content, index } }, t) || `slide ${index + 1}`;
        if (said.at(-1) !== word) said.push(word);
    }
    assert.deepEqual(said, ["5x", "4x", "3x", "2x", "última vez", "slide 3", "slide 4"]);
    // Nothing marked after it: the length, unless it is a wrong one.
    const open = { ...SONG, repeat_starts: [{ of: 131, again }], slides: [...SONG.slides.slice(0, 2), { text: "Última estrofe", label: "Final" }], line_starts: [10, 131, _] };
    assert.equal(songContent(open).slides[2].start, 181.65);
    assert.equal(songContent({ ...open, duration: 150 }).slides[2].start, 171.4, "one more at the last repetition's pace");
    assert.deepEqual(withFollowStarts([{ start: 100, again: [110] }, {}, { start: 130 }], { url: "a" }).map((s) => s.start), [100, 120, 130]);
});

test("timesLeft: 5x, 4x, 3x, 2x, última vez, by the playback, wherever it is taken", () => {
    const s = show();
    assert.deepEqual([131, 139.1, 139.2, 147.1, 155.2, 163.2, 163.3, 170].map((t) => at(s, t)), ["5x", "5x", "4x", "3x", "2x", "2x", "última vez", "última vez"]);
    assert.equal(at(s, 150), "3x", "the bar dragged into the 3rd time");
    const paused = { ...s, audio: { ...s.audio, playback: { ...s.audio.playback, position: 150, paused: true } } };
    assert.deepEqual(timesLeft(paused, T0 + 60_000), { n: 3, counts: true }, "the player paused: where it was");
    // Only the slide that repeats says something.
    assert.equal(at({ ...s, content: { ...s.content, index: 0 } }, 20), null);
    assert.equal(at({ ...s, content: { ...s.content, index: 0, intro: true } }, 0), null);
    assert.equal(timesLeft(emptyState(T0), T0), null);
    assert.equal(timesLeft(null, T0), null);
});

test("the letra automática paused, the media stopped, another clock: the number stands still", () => {
    const s = show();
    assert.equal(at(applyOp(s, "content.follow", { action: "pause" }, T0), 150), "5x parado");
    assert.deepEqual(timesLeft({ ...s, audio: null }, T0), { n: 5, counts: false });
    const clock = { ...s, content: { ...s.content, follow: { source: "clock", paused: false, offset: 0, clock: { ...s.audio.playback, position: 150 } } } };
    assert.deepEqual(timesLeft(clock, T0), { n: 5, counts: false });
    assert.deepEqual(timesLeft({ ...s, content: { ...s.content, follow: null } }, T0), { n: 5, counts: false });
    // The song saved over with another file: its music is not the one playing.
    const swapped = applyOp(s, "content.update", { slides: s.content.slides, follow: { ...s.content.follow, url: "keryx-media://outro.mp3" } }, T0);
    assert.equal(at(swapped, 150), "5x parado");
});

test("the arrows take the music along, and coming back starts the count again", () => {
    const s = show();
    const mid = { ...s, audio: { ...s.audio, playback: { ...s.audio.playback, position: 150, at: T0 } } };
    const next = applyOp(mid, "content.next", {}, T0);
    assert.deepEqual([next.content.index, next.audio.playback.position, timesLeft(next, T0)], [2, 171, null]);
    const back = applyOp(next, "content.prev", {}, T0);
    assert.deepEqual([back.content.index, timesLeft(back, T0)], [1, { n: 5, counts: true }]);
    assert.equal(followIndex(mid, T0), 1, "the repetitions never move the slide");
    assert.equal(slideProgress(mid, T0).frac, 19 / 40, "the bar stays the slide's");
});

test("Desfazer, Voltar ao anterior, a restart and a song saved on air keep the times", () => {
    const s = show();
    const entry = { layer: "content", data: s.content };
    const [op, args] = restoreArgs(entry);
    const back = applyOp(applyOp(s, "clear", {}, T0), op, args, T0);
    assert.deepEqual(back.content.slides[1].again, [139.2, 147.1, 155.2, 163.3]);
    const again = restoreState(JSON.parse(JSON.stringify(s)), T0);
    assert.deepEqual([again.content.slides[1].again.length, timesLeft(again, T0)], [4, { n: 5, counts: false }], "the letra automática waits");
    // Saved with the count lowered to 3x, and with it taken off.
    const saved = (song) => { const a = songContent({ ...SONG, ...song }); return applyOp(s, "content.update", { slides: a.slides, stage: a.stage, follow: a.follow }, T0); };
    assert.equal(at(saved({ lyrics: SONG.lyrics.replace("5x", "3x") }), 140), "2x");
    assert.equal(at(saved({ lyrics: SONG.lyrics.replace("//5x\n", "") }), 140), null);
});

test("withRepeats: a song with no notes, or no slide with a time, is as it was", () => {
    const slides = [{ text: "a", start: 1 }];
    assert.deepEqual(withRepeats({ slides, chordedSlides: null }, [{ of: 1, again: [2] }]), slides);
    assert.deepEqual(withRepeats({ slides: [{ text: "a" }], chordedSlides: ["a\n//2x"] }, [{ again: [2] }]), [{ text: "a" }]);
});

test("no public screen draws the number: only a musicians' drawing (teacher), and the console's cards", () => {
    const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
    assert.match(src("components/screen/LayoutRenderer.jsx"), /const times = Boolean\(ctx\.teacher && timesLeft\(/);
    const files = ["components/screen", "components/network", "pages"].flatMap((d) => readdirSync(new URL(`../../${d}/`, import.meta.url)).filter((f) => /\.jsx?$/.test(f)).map((f) => `${d}/${f}`));
    assert.deepEqual(files.filter((f) => /timesLeft|timesWord/.test(src(f))), ["components/screen/LayoutRenderer.jsx"]);
});
