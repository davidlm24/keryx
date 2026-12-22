import test from "node:test";
import assert from "node:assert/strict";
import { codecInMoov, readVideoCodec, rangeReader, codecProblem, codecOfRow, codecFields, codecMark, codecHint, codecRefusal, codecWhy, refusalSummary, needsCodec, VIDEO_NAME } from "./videoCodec.js";

// Tiny hand-built MP4 boxes: just enough of the tree for the walk.
const bytes = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : Array.isArray(p) ? p : [p])));
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const be16 = (n) => [(n >> 8) & 255, n & 255];
const box = (type, ...body) => {
    const inner = bytes(...body);
    return bytes(be32(8 + inner.length), type, [...inner]);
};
const join = (...arrs) => Uint8Array.from(arrs.flatMap((a) => [...a]));
const zeros = (n) => new Array(n).fill(0);

// A VisualSampleEntry: 78 bytes of fields (width and height at 24/26), then its boxes.
const sampleEntry = (format, config, w = 1920, h = 1080) => box(format, zeros(24), be16(w), be16(h), zeros(50), [...(config || [])]);
const hvcC = (bits) => box("hvcC", 1, 2, zeros(4), zeros(6), 120, 0xf0, 0, 0xfc, 0xfd, 0xf8 | (bits - 8), zeros(5));
const av1C = (flags) => box("av1C", 0x81, 0x08, flags, 0);
const vpcC = (bits) => box("vpcC", zeros(4), 0, 31, bits << 4, 0, 0, 0, 0, 0);
// avcC: version, profile, compat, level, length size, 1 SPS (2 bytes), 1 PPS (1 byte), then the High profiles' extension.
const avcC = (profile, ext = []) => box("avcC", 1, profile, 0, 40, 0xff, 0xe1, be16(2), 0x67, 0x64, 1, be16(1), 0x68, ext);

const track = (handler, entry) => box("trak",
    [...box("tkhd", zeros(84))],
    [...box("mdia",
        [...box("hdlr", zeros(8), handler, zeros(12))],
        [...box("minf", [...box("stbl", [...box("stsd", zeros(4), be32(1), [...entry])])])],
    )],
);
const moov = (...traks) => box("moov", [...box("mvhd", zeros(100))], ...traks.map((t) => [...t]));
const mp4 = (...traks) => join(box("ftyp", "isom", zeros(4), "isomavc1"), box("mdat", zeros(64)), moov(...traks));

const memReader = (file, calls = []) => async (offset, length) => { calls.push([offset, length]); return file.subarray(offset, offset + length); };

test("codecInMoov: the video track's sample entry names the codec", () => {
    const sound = track("soun", box("mp4a", zeros(28)));
    assert.deepEqual(codecInMoov(moov(sound, track("vide", sampleEntry("hvc1", hvcC(10))))), { codec: "hvc1", bitDepth: 10, chroma: "420", width: 1920, height: 1080 }, "the audio track is skipped");
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("hev1", hvcC(8))))).bitDepth, 8);
    assert.deepEqual(codecInMoov(moov(track("vide", sampleEntry("avc1", avcC(66), 1280, 720)))), { codec: "avc1", bitDepth: 8, chroma: "420", width: 1280, height: 720 }, "Baseline is 8 bits, 4:2:0");
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("avc3", avcC(100))))).codec, "avc1", "avc3 is H.264 too");
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("avc1", avcC(100))))).bitDepth, 8, "High without the extension");
    // Many encoders leave the High profiles' extension out: the profile tells.
    assert.deepEqual(codecInMoov(moov(track("vide", sampleEntry("avc1", avcC(110))))), { codec: "avc1", bitDepth: 10, chroma: "420", width: 1920, height: 1080 }, "High 10 without the extension");
    assert.deepEqual(codecInMoov(moov(track("vide", sampleEntry("avc1", avcC(122))))), { codec: "avc1", bitDepth: null, chroma: "422", width: 1920, height: 1080 }, "High 4:2:2 without the extension");
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("avc1", avcC(244))))).chroma, "444", "High 4:4:4 without the extension");
    assert.equal(codecProblem(codecInMoov(moov(track("vide", sampleEntry("avc1", avcC(110)))))), "10bit");
    assert.equal(codecProblem(codecInMoov(moov(track("vide", sampleEntry("avc1", avcC(122)))))), "chroma");
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("avc1", avcC(110, [0xfd, 0xfa, 0xfa, 0]))))).bitDepth, 10, "High 10");
    assert.deepEqual(codecInMoov(moov(track("vide", sampleEntry("avc1", avcC(122, [0xfe, 0xfa, 0xfa, 0]))))), { codec: "avc1", bitDepth: 10, chroma: "422", width: 1920, height: 1080 }, "High 4:2:2");
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("hvc1", hvcC(10).map((x, i) => (i === 8 + 16 ? 0xfe : x)))))).chroma, "422", "HEVC 4:2:2");
    assert.deepEqual(codecInMoov(moov(track("vide", sampleEntry("av01", av1C(0x0c))))).chroma, "420");
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("av01", av1C(0x00))))).chroma, "444");
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("av01", av1C(0x00))))).bitDepth, 8);
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("av01", av1C(0x40))))).bitDepth, 10);
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("av01", av1C(0x60))))).bitDepth, 12);
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("vp09", vpcC(10))))).bitDepth, 10);
    assert.deepEqual(codecInMoov(moov(track("vide", sampleEntry("CFHD")))), { codec: "other", bitDepth: null, chroma: null, width: 1920, height: 1080, format: "CFHD" }, "a codec it does not name");
    assert.equal(codecInMoov(moov(sound)), null, "no video track");
    assert.equal(codecInMoov(bytes(0, 0, 0, 3, "moov")), null, "a broken box");
});

test("readVideoCodec: walks the top boxes by their headers and reads only the moov", async () => {
    const file = mp4(track("vide", sampleEntry("hvc1", hvcC(10))));
    const calls = [];
    assert.deepEqual(await readVideoCodec(memReader(file, calls), file.length), { codec: "hvc1", bitDepth: 10, chroma: "420", width: 1920, height: 1080 });
    assert.ok(calls.every(([, len], i) => i === calls.length - 1 || len === 16), "headers only, then the moov");
    // The moov first (a "fast start" file), and a 64-bit mdat size.
    const big = join(box("ftyp", "isom", zeros(4)), moov(track("vide", sampleEntry("avc1", avcC(77))))
        , bytes(be32(1), "mdat", be32(0), be32(24), zeros(8)));
    assert.equal((await readVideoCodec(memReader(big), big.length)).codec, "avc1");
    const wide = join(bytes(be32(1), "mdat", be32(0), be32(16)), moov(track("vide", sampleEntry("av01", av1C(0)))));
    assert.equal((await readVideoCodec(memReader(wide), wide.length)).codec, "av01", "a 64-bit box size is skipped by its length");
});

test("readVideoCodec: WebM and files that are not a video", async () => {
    const webm = bytes(0x1a, 0x45, 0xdf, 0xa3, zeros(20));
    assert.equal((await readVideoCodec(memReader(webm), webm.length)).codec, "webm");
    const png = bytes(0x89, "PNG", zeros(20));
    assert.equal(await readVideoCodec(memReader(png), png.length), null);
    assert.equal(await readVideoCodec(memReader(bytes(1, 2)), 2), null, "too short");
    const noMoov = join(box("ftyp", "isom"), box("mdat", zeros(8)));
    assert.equal(await readVideoCodec(memReader(noMoov), noMoov.length), null, "no moov");
});

// Matroska (WebM, MKV) elements: the id, the size in 8 bytes, the body.
const el = (id, ...body) => { const inner = bytes(...body); return bytes(id, 0x01, 0, 0, 0, be32(inner.length), [...inner]); };
const CLUSTER = [0x1f, 0x43, 0xb6, 0x75], TRACKS = [0x16, 0x54, 0xae, 0x6b];
const mkvTrack = (type, codec, config, w = 1920, h = 1080) => [...el(0xae, [...el(0x83, type)], [...el(0x86, codec)], [...(config ? el([0x63, 0xa2], [...config]) : [])], type === 1 ? [...el(0xe0, [...el(0xb0, be16(w))], [...el(0xba, be16(h))])] : [])];
const mkv = (tracks, { before = [], open = false } = {}) => {
    const inside = bytes([...el([0x15, 0x49, 0xa9, 0x66], zeros(30))], before, [...el(TRACKS, ...tracks)], [...el(CLUSTER, zeros(40))]);
    // A live recording leaves the segment's size open (all ones).
    return join(el([0x1a, 0x45, 0xdf, 0xa3], [...el([0x42, 0x82], "matroska")]), open ? bytes([0x18, 0x53, 0x80, 0x67], 0x01, new Array(7).fill(0xff), [...inside]) : el([0x18, 0x53, 0x80, 0x67], [...inside]));
};
const config = (b) => b.subarray(8); // a configuration box without its header is the track's CodecPrivate

test("readVideoCodec: an MKV says the codec it holds, not just that it is one (FUNC-003)", async () => {
    const read = async (file, calls) => readVideoCodec(memReader(file, calls), file.length);
    const calls = [];
    const h264 = mkv([mkvTrack(2, "A_AAC"), mkvTrack(1, "V_MPEG4/ISO/AVC", config(avcC(100)), 1280, 720)]);
    assert.deepEqual(await read(h264, calls), { codec: "avc1", bitDepth: 8, chroma: "420", width: 1280, height: 720 }, "the sound track is skipped");
    assert.ok(calls.length < 8, "headers, then the tracks: never the video itself");
    const hevc = await read(mkv([mkvTrack(1, "V_MPEGH/ISO/HEVC", config(hvcC(10)))], { open: true }));
    assert.deepEqual([hevc.codec, hevc.bitDepth], ["hvc1", 10]);
    assert.equal(codecProblem(hevc), "hevc", "refused as the same video in an MP4");
    assert.equal(codecProblem(await read(mkv([mkvTrack(1, "V_MPEG4/ISO/AVC", config(avcC(110)))]))), "10bit");
    assert.equal((await read(mkv([mkvTrack(1, "V_VP9")]))).codec, "vp09");
    assert.equal((await read(mkv([mkvTrack(1, "V_VP8\0\0")]))).codec, "vp08", "the name's padding is not part of it");
    assert.equal((await read(mkv([mkvTrack(1, "V_AV1", config(av1C(0x40)))]))).bitDepth, 10);
    assert.equal(codecProblem(await read(mkv([mkvTrack(1, "V_MPEG4/ISO/ASP")]))), "never", "DivX, Xvid");
    assert.equal(codecProblem(await read(mkv([mkvTrack(1, "V_MPEG2")]))), "never");
    const odd = await read(mkv([mkvTrack(1, "V_REAL/RV40")]));
    assert.deepEqual([odd.codec, odd.format, codecProblem(odd)], ["other", "V_REAL/RV40", null], "one it does not name passes");
    // Nothing it can read: it is one, as before.
    assert.equal((await read(mkv([mkvTrack(2, "A_OPUS")]))).codec, "webm", "no video track");
    assert.equal((await read(mkv([mkvTrack(1, "V_VP9")], { before: [...el(CLUSTER, zeros(8))] }))).codec, "webm", "the tracks come before the video, or it stops looking");
});

test("readVideoCodec: files the player cannot open at all are named by their first bytes (FUNC-003)", async () => {
    const read = async (file) => readVideoCodec(memReader(file), file.length);
    const ts = (size, at) => { const b = new Uint8Array(size * 4); for (let i = at; i < b.length; i += size) b[i] = 0x47; return b; };
    const files = {
        avi: bytes("RIFF", zeros(4), "AVI LIST", zeros(200)),
        wmv: bytes(0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11, zeros(200)),
        flv: bytes("FLV", 1, 5, zeros(200)),
    };
    for (const [codec, file] of Object.entries(files)) {
        const found = await read(file);
        assert.equal(found.codec, codec);
        assert.equal(codecProblem(found), "never", codec);
    }
    for (const file of [bytes(0, 0, 1, 0xba, zeros(200)), bytes(0, 0, 1, 0xb3, zeros(200)), ts(188, 0), ts(192, 4)]) assert.equal((await read(file)).codec, "mpeg", "MPEG, a DVD's VOB, a camera's TS");
    assert.equal(await read(bytes("RIFF", zeros(4), "WAVEfmt ", zeros(200))), null, "a sound file is not one");
    assert.equal(await read(bytes(0x47, zeros(400))), null, "one byte does not make a TS");
    // In an MP4 or MOV: what the player never decodes, by the codec's name.
    for (const [entry, codec] of [["apcn", "prores"], ["mp4v", "mp4v"], ["jpeg", "mjpeg"], ["dvcp", "dv"], ["s263", "h263"], ["AVdh", "dnxhd"], ["mp2v", "mpeg2"]]) {
        const found = codecInMoov(moov(track("vide", sampleEntry(entry))));
        assert.deepEqual([found.codec, codecProblem(found)], [codec, "never"], entry);
    }
    // A pictures track (chapters) before the video: the video is what plays.
    assert.equal(codecInMoov(moov(track("vide", sampleEntry("jpeg")), track("vide", sampleEntry("avc1", avcC(77))))).codec, "avc1");
});

test("rangeReader: asks for the bytes, keeps them whether the server honours Range or not", async () => {
    const file = Uint8Array.from({ length: 50 }, (_, i) => i);
    const asked = [];
    const partial = async (url, { headers }) => {
        asked.push(headers.Range);
        const [, a, b] = /bytes=(\d+)-(\d+)/.exec(headers.Range);
        return { ok: true, status: 206, arrayBuffer: async () => file.slice(Number(a), Number(b) + 1).buffer };
    };
    assert.deepEqual([...await rangeReader("u", partial)(10, 4)], [10, 11, 12, 13]);
    assert.deepEqual(asked, ["bytes=10-13"]);
    const whole = async () => ({ ok: true, status: 200, arrayBuffer: async () => file.slice().buffer });
    assert.deepEqual([...await rangeReader("u", whole)(10, 4)], [10, 11, 12, 13]);
    await assert.rejects(rangeReader("u", async () => ({ ok: false, status: 404 }))(0, 4), /404/);
});

test("codecProblem: HEVC, H.264 above 8 bits or not 4:2:0; the rest passes", () => {
    assert.equal(codecProblem({ codec: "hvc1", bitDepth: 8, chroma: "420" }), "hevc");
    assert.equal(codecProblem({ codec: "hev1" }), "hevc");
    assert.equal(codecProblem({ codec: "avc1", bitDepth: 10, chroma: "420" }), "10bit");
    assert.equal(codecProblem({ codec: "avc1", bitDepth: 8, chroma: "422" }), "chroma");
    assert.equal(codecProblem({ codec: "avc1", bitDepth: 8, chroma: "420" }), null);
    assert.equal(codecProblem({ codec: "avc1", bitDepth: 8, chroma: "400" }), null, "black and white plays");
    assert.equal(codecProblem({ codec: "avc1" }), null, "not said: passes");
    assert.equal(codecProblem({ codec: "vp09", bitDepth: 10 }), null);
    assert.equal(codecProblem({ codec: "av01", bitDepth: 10 }), null);
    assert.equal(codecProblem({ codec: "webm" }), null);
    assert.equal(codecProblem({ codec: "other" }), null, "a codec the reader does not name passes");
    assert.equal(codecProblem({}), null);
    assert.equal(codecProblem(), null);
});

test("codecFields / codecOfRow: the row's columns and back", () => {
    const found = { codec: "hvc1", bitDepth: 10, chroma: "420", width: 1, height: 1 };
    const fields = codecFields(found);
    assert.deepEqual(fields, { video_codec: "hvc1", video_bit_depth: 10, video_chroma: "420" });
    assert.deepEqual(codecOfRow(fields), { codec: "hvc1", bitDepth: 10, chroma: "420" });
    assert.deepEqual(codecFields({ codec: "webm", bitDepth: null, chroma: null }), { video_codec: "webm" });
    assert.deepEqual(codecFields(null), {});
    assert.deepEqual(codecOfRow(null), { codec: null, bitDepth: null, chroma: null });
});

test("the words: the mark, its tooltip, a refusal and several (pt-BR, one place)", () => {
    const hevc = { codec: "hvc1", bitDepth: 8, chroma: "420" };
    assert.equal(codecMark(hevc), "HEVC · pode não tocar");
    assert.equal(codecHint(hevc), "Este vídeo está em HEVC (H.265) e pode congelar nas telas. Converta para MP4 H.264 no HandBrake (gratuito), predefinição \"Fast 1080p30\", e envie de novo.");
    assert.equal(codecRefusal("pão e vinho.mp4", hevc), "pão e vinho.mp4 recusado: HEVC (H.265) pode congelar nas telas. Converta para MP4 H.264 no HandBrake, predefinição \"Fast 1080p30\".");
    assert.ok(codecRefusal("abertura do culto.mp4", hevc).length <= 140, "one line of the toast at 960 px with a usual name");
    assert.equal(codecMark({ codec: "avc1", bitDepth: 10, chroma: "420" }), "10 bits · pode não tocar");
    assert.match(codecRefusal("a.mp4", { codec: "avc1", bitDepth: 10 }), /^a.mp4 recusado: H.264 de 10 bits pode congelar/);
    assert.equal(codecMark({ codec: "avc1", bitDepth: 8, chroma: "422" }), "4:2:2 · pode não tocar");
    assert.match(codecRefusal("b.mov", { codec: "avc1", bitDepth: 8, chroma: "444" }), /H.264 4:4:4/);
    assert.equal(codecMark({ codec: "avc1", bitDepth: 8, chroma: "420" }), "");
    assert.equal(codecHint(null), "");
    assert.equal(codecRefusal("c.mp4", { codec: "webm" }), "");
    // A format the player does not open at all: it never plays (FUNC-003).
    const avi = { codec: "avi", bitDepth: null, chroma: null };
    assert.equal(codecMark(avi), "AVI · não toca");
    assert.equal(codecHint(avi), "Este vídeo está em AVI e o KERYX não toca esse formato. Converta para MP4 H.264 no HandBrake (gratuito), predefinição \"Fast 1080p30\", e envie de novo.");
    assert.equal(codecRefusal("batismo 2009.avi", avi), "batismo 2009.avi recusado: o KERYX não toca vídeo em AVI. Converta para MP4 H.264 no HandBrake, predefinição \"Fast 1080p30\".");
    assert.ok(codecRefusal("abertura do culto.avi", avi).length <= 140);
    assert.equal(codecMark({ codec: "mp4v" }), "MPEG-4 antigo · não toca", "short, in a row of a list");
    assert.equal(codecWhy(avi), "o KERYX não toca vídeo em AVI");
    assert.equal(codecWhy(hevc), "HEVC (H.265) pode congelar nas telas");
    assert.equal(codecWhy({ codec: "avc1", bitDepth: 8, chroma: "420" }), "");
    assert.equal(refusalSummary([{ name: "a.wmv", codec: { codec: "wmv" } }, { name: "b.mp4", codec: hevc }]),
        "2 vídeos recusados (WMV, HEVC): a.wmv, b.mp4. Converta para MP4 H.264 no HandBrake, predefinição \"Fast 1080p30\".");
    // Several at once: one sentence, every name, the kinds once.
    assert.equal(refusalSummary([{ name: "a.mp4", codec: hevc }, { name: "b.mp4", codec: { codec: "avc1", bitDepth: 10 } }, { name: "c.mp4", codec: { codec: "hev1" } }]),
        "3 vídeos recusados (HEVC, 10 bits): a.mp4, b.mp4, c.mp4. Converta para MP4 H.264 no HandBrake, predefinição \"Fast 1080p30\".");
    assert.equal(refusalSummary([{ name: "a.mp4", codec: hevc }, { name: "ok.mp4", codec: { codec: "avc1", bitDepth: 8 } }]), codecRefusal("a.mp4", hevc), "one refused: its own sentence");
    assert.equal(refusalSummary([]), "");
    assert.equal(refusalSummary(), "");
});

test("needsCodec: a video file on this computer whose codec is not known", () => {
    const file = { type: "video", file_url: "http://127.0.0.1:7700/media/v.mp4" };
    assert.equal(needsCodec(file), true);
    assert.equal(needsCodec({ ...file, video_codec: "avc1" }), false);
    assert.equal(needsCodec({ ...file, missing: true }), false);
    assert.equal(needsCodec({ ...file, file_url: "https://youtu.be/abc" }), false);
    assert.equal(needsCodec({ ...file, type: "image" }), false);
    assert.equal(needsCodec(null), false);
    // An MKV read before the reader looked inside one is read again, once.
    const mkvRow = { type: "video", file_url: "http://127.0.0.1:7700/media/v.mkv", video_codec: "webm" };
    assert.equal(needsCodec(mkvRow), true);
    assert.equal(needsCodec({ ...mkvRow, video_codec: "vp09" }), false);
    assert.equal(needsCodec({ ...mkvRow, file_url: "http://127.0.0.1:7700/media/v.webm" }), false);
    // So is a codec it had no name for (a ProRes, a DivX in an MP4): it never
    // plays, or plays black with the sound and no error, and needs its mark.
    assert.equal(needsCodec({ ...file, video_codec: "other" }), true);
    assert.equal(needsCodec({ ...file, video_codec: "prores" }), false);
});

test("VIDEO_NAME: the files read as videos when Windows does not say what they are", () => {
    for (const n of ["a.mp4", "A.MKV", "culto.avi", "x.wmv", "VTS_01_1.VOB", "00001.MTS", "b.m2ts", "c.mpeg", "d.flv", "e.3gp"]) assert.ok(VIDEO_NAME.test(n), n);
    for (const n of ["a.mp3", "mp4", "b.pdf", "c.avif", "letras.txt"]) assert.ok(!VIDEO_NAME.test(n), n);
});
