// Which codec a video file was made with, read from its own bytes (Rodada O,
// item 11: loop videos that stayed still on every screen). An MP4/MOV is a
// tree of boxes; the video track's sample description
// (moov/trak/mdia/minf/stbl/stsd) names the codec — avc1 is H.264, hvc1/hev1
// H.265 (HEVC), av01 AV1, vp09 VP9 — and its configuration box says how many
// bits a sample has and how its colour is sampled. Chromium plays H.264 at 8
// bits 4:2:0, VP9 and AV1; HEVC only where the graphics card decodes it, and
// H.264 at 10 bits or 4:2:2/4:4:4 never — KERYX refuses those
// (codecProblem; the owner's O11 = B: refuse, KERYX ships no converter).
// A Matroska file (WebM, MKV) says its codec in its tracks, and is read the
// same way. What Chromium never opens — an AVI, a WMV, a DVD's VOB, a ProRes
// MOV… — is read by its name too, and refused: on air it was a black screen
// that nobody explained (audit 2026-11-28, FUNC-003).
// Pure: the bytes come through `read(offset, length)`, so the
// same walk serves a picked File (fileReader), a file of the media folder
// over HTTP Range (rangeReader) and the tests' hand-built boxes.

// What the player plays (HEVC only on some computers), what it never does,
// by the name the operator reads, and what the reader does not tell:
// "webm", a Matroska file whose tracks it could not read; "other", a codec
// it does not name.
const PLAYS = ["avc1", "hvc1", "hev1", "av01", "vp08", "vp09"];
const NEVER = {
    avi: "AVI", wmv: "WMV", mpeg: "MPEG", flv: "FLV",
    mp4v: "MPEG-4 antigo (DivX, Xvid)", mpeg2: "MPEG-2", h263: "H.263", prores: "ProRes", mjpeg: "Motion JPEG", dv: "DV", dnxhd: "DNxHD",
};
export const VIDEO_CODECS = [...PLAYS, ...Object.keys(NEVER), "webm", "other"];

// A file read as a video by its name, when Windows does not say what it is.
export const VIDEO_NAME = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|asf|mpe?g|vob|(m2?)?ts|flv|3gp)$/i;

// Sample entries of the same codec under another name.
const ALIAS = {
    avc3: "avc1", dvh1: "hvc1", dvhe: "hev1",
    s263: "h263", mp2v: "mpeg2", AVdn: "dnxhd", AVdh: "dnxhd",
    apco: "prores", apcs: "prores", apcn: "prores", apch: "prores", ap4h: "prores", ap4x: "prores",
    jpeg: "mjpeg", mjpa: "mjpeg", mjpb: "mjpeg",
    "dvc ": "dv", dvcp: "dv", dvpp: "dv", dv5n: "dv", dv5p: "dv",
};
// A box bigger than this is not a moov we read whole (a broken file).
const MAX_MOOV = 32 * 1024 * 1024;
const MAX_BOXES = 4096;

const fourcc = (b, at) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
const u32 = (b, at) => ((b[at] << 24) >>> 0) + (b[at + 1] << 16) + (b[at + 2] << 8) + b[at + 3];
const u16 = (b, at) => (b[at] << 8) + b[at + 1];
const u64 = (b, at) => u32(b, at) * 2 ** 32 + u32(b, at + 4);

// The boxes directly inside bytes[start, end): [{ type, start, body, end }].
function boxes(b, start = 0, end = b.length) {
    const out = [];
    let at = start;
    while (at + 8 <= end && out.length < MAX_BOXES) {
        let size = u32(b, at);
        const type = fourcc(b, at + 4);
        let head = 8;
        if (size === 1) {
            if (at + 16 > end) break;
            size = u64(b, at + 8);
            head = 16;
        } else if (size === 0) size = end - at;
        if (size < head || at + size > end) break;
        out.push({ type, start: at, body: at + head, end: at + size });
        at += size;
    }
    return out;
}
const child = (b, box, type) => box && boxes(b, box.body, box.end).find((x) => x.type === type);

// chroma_format_idc of H.264 and HEVC, as the usual names.
const CHROMA = ["400", "420", "422", "444"];

// The configuration box of each codec.
const CONFIG = { avc1: "avcC", hvc1: "hvcC", hev1: "hvcC", av01: "av1C", vp09: "vpcC" };
// What a codec's configuration (`c`: where the box's body is in `b`, or a
// Matroska track's CodecPrivate, the same bytes) says of its samples:
// { bitDepth, chroma } ("420", "422", "444", "400" for black and white),
// null where it does not say.
function sampleFormat(b, codec, c) {
    const none = { bitDepth: null, chroma: null };
    if (codec === "hvc1" || codec === "hev1") {
        // chromaFormat and bitDepthLumaMinus8: the low bits of bytes 16 and 17.
        return c && c.end - c.body > 17 ? { bitDepth: (b[c.body + 17] & 7) + 8, chroma: CHROMA[b[c.body + 16] & 3] } : none;
    }
    if (codec === "av01") {
        if (!c || c.end - c.body < 3) return none;
        // high_bitdepth, twelve_bit, monochrome, subsampling_x, subsampling_y.
        const f = b[c.body + 2];
        return { bitDepth: f & 0x40 ? (f & 0x20 ? 12 : 10) : 8, chroma: f & 0x10 ? "400" : !(f & 0x08) ? "444" : f & 0x04 ? "420" : "422" };
    }
    if (codec === "vp09") {
        // vpcC is a full box: 4 bytes of version and flags first.
        if (!c || c.end - c.body <= 6) return none;
        const sub = (b[c.body + 6] >> 1) & 7;
        return { bitDepth: b[c.body + 6] >> 4, chroma: sub <= 1 ? "420" : sub === 2 ? "422" : "444" };
    }
    if (codec === "avc1") {
        if (!c || c.end - c.body < 7) return none;
        const profile = b[c.body + 1];
        // Baseline, Main, Extended: always 8 bits, 4:2:0. The High profiles
        // say it after the parameter sets; many encoders leave that out, and
        // then the profile itself tells: High is 8 bits 4:2:0, High 10 is
        // 10 bits, High 4:2:2 is 4:2:2 and High 4:4:4 is 4:4:4 (their depth
        // unsaid).
        const plain = { 100: { bitDepth: 8, chroma: "420" }, 110: { bitDepth: 10, chroma: "420" }, 122: { bitDepth: null, chroma: "422" }, 244: { bitDepth: null, chroma: "444" } }[profile];
        if (!plain) return { bitDepth: 8, chroma: "420" };
        let at = c.body + 5;
        let n = b[at++] & 31;
        for (let i = 0; i < n && at + 2 <= c.end; i++) at += 2 + u16(b, at);
        if (at >= c.end) return plain;
        n = b[at++];
        for (let i = 0; i < n && at + 2 <= c.end; i++) at += 2 + u16(b, at);
        // chroma_format, then bit_depth_luma_minus8 (their low bits).
        return at + 1 < c.end ? { bitDepth: (b[at + 1] & 7) + 8, chroma: CHROMA[b[at] & 3] } : plain;
    }
    return none;
}

// The video track's codec in a moov box's bytes (the box, header included,
// or `moov` saying where its body is): { codec, bitDepth, chroma, width, height } or null.
// With more than one, the first the player plays, as it does (a track of
// chapter pictures may come before the video).
export function codecInMoov(b, moov = null) {
    if (!moov) moov = b.length >= 8 && fourcc(b, 4) === "moov" ? { body: 8, end: b.length } : { body: 0, end: b.length };
    let first = null;
    for (const trak of boxes(b, moov.body, moov.end).filter((x) => x.type === "trak")) {
        const mdia = child(b, trak, "mdia");
        const hdlr = child(b, mdia, "hdlr");
        // hdlr: a full box (4), pre_defined (4), then the handler type.
        if (!hdlr || hdlr.end - hdlr.body < 12 || fourcc(b, hdlr.body + 8) !== "vide") continue;
        const stsd = child(b, child(b, child(b, mdia, "minf"), "stbl"), "stsd");
        if (!stsd) continue;
        // stsd: a full box (4) and the entry count (4), then the entries.
        const entry = boxes(b, stsd.body + 8, stsd.end)[0];
        if (!entry) continue;
        const type = ALIAS[entry.type] || entry.type;
        const codec = VIDEO_CODECS.includes(type) && type !== "webm" ? type : "other";
        const sized = entry.end - entry.body >= 28;
        // VisualSampleEntry: 8 header + 78 bytes of fields, then its boxes.
        const found = {
            codec,
            ...sampleFormat(b, codec, boxes(b, entry.body + 78, entry.end).find((x) => x.type === CONFIG[codec])),
            width: sized ? u16(b, entry.body + 24) : null,
            height: sized ? u16(b, entry.body + 26) : null,
            ...(codec === "other" ? { format: entry.type } : {}),
        };
        if (PLAYS.includes(codec)) return found;
        first = first || found;
    }
    return first;
}

// Matroska: elements inside elements, each an id, a size and a body, the
// first two as long as their first byte says. The ids used here:
const EBML = 0x1a45dfa3, SEGMENT = 0x18538067, CLUSTER = 0x1f43b675, TRACKS = 0x1654ae6b;
const TRACK = 0xae, TRACK_TYPE = 0x83, CODEC_ID = 0x86, CODEC_PRIVATE = 0x63a2, VIDEO = 0xe0, WIDTH = 0xb0, HEIGHT = 0xba;
const MAX_TRACKS = 4 * 1024 * 1024;
const MKV_CODEC = {
    "V_MPEG4/ISO/AVC": "avc1", "V_MPEGH/ISO/HEVC": "hvc1", V_VP8: "vp08", V_VP9: "vp09", V_AV1: "av01",
    "V_MPEG4/ISO/SP": "mp4v", "V_MPEG4/ISO/ASP": "mp4v", "V_MPEG4/ISO/AP": "mp4v", "V_MPEG4/MS/V3": "mp4v",
    V_MPEG1: "mpeg2", V_MPEG2: "mpeg2", V_PRORES: "prores", V_MJPEG: "mjpeg",
};

// The element that starts at `at`: { id, body, end } (end null: its size is
// left open, as a live recording's), or null when nothing there is one.
function element(b, at) {
    const idLen = Math.clz32(b[at]) - 23;
    const from = at + idLen;
    const sizeLen = Math.clz32(b[from]) - 23;
    const body = from + sizeLen;
    if (idLen > 4 || sizeLen > 8 || body > b.length) return null;
    let id = 0;
    for (let i = at; i < from; i++) id = id * 256 + b[i];
    let size = b[from] & (0xff >> sizeLen);
    let open = size === 0xff >> sizeLen;
    for (let i = from + 1; i < body; i++) { size = size * 256 + b[i]; open = open && b[i] === 0xff; }
    return { id, body, end: open ? null : body + size };
}
// The elements directly inside bytes[start, end).
function elements(b, start, end) {
    const out = [];
    for (let at = start; at < end && out.length < MAX_BOXES;) {
        const e = element(b, at);
        if (!e || e.end === null || e.end > end) break;
        out.push(e);
        at = e.end;
    }
    return out;
}
const number = (b, e) => { let n = 0; for (let i = e ? e.body : 0; e && i < e.end; i++) n = n * 256 + b[i]; return e ? n : null; };

// The video track's codec in the Tracks element's bytes, as codecInMoov.
function codecInTracks(b, tracks) {
    let first = null;
    for (const t of elements(b, tracks.body, Math.min(tracks.end, b.length)).filter((e) => e.id === TRACK)) {
        const kids = elements(b, t.body, t.end);
        const kid = (id) => kids.find((e) => e.id === id);
        const name = kid(CODEC_ID);
        if (number(b, kid(TRACK_TYPE)) !== 1 || !name) continue;
        const format = String.fromCharCode(...b.subarray(name.body, Math.min(name.end, name.body + 64))).replace(/\0+$/, "");
        const codec = MKV_CODEC[format] || "other";
        const video = kid(VIDEO);
        const side = (id) => (video ? number(b, elements(b, video.body, video.end).find((e) => e.id === id)) : null);
        const found = { codec, ...sampleFormat(b, codec, codec === "vp09" ? null : kid(CODEC_PRIVATE)), width: side(WIDTH), height: side(HEIGHT), ...(codec === "other" ? { format } : {}) };
        if (PLAYS.includes(codec)) return found;
        first = first || found;
    }
    return first;
}

// A Matroska file: walks the segment by its elements' headers to the tracks,
// which come before the video itself. -> as codecInTracks, or null.
async function matroskaCodec(read, first) {
    const head = element(first, 0);
    if (!head || head.id !== EBML || head.end === null) return null;
    const segment = element(await read(head.end, 16), 0);
    if (!segment || segment.id !== SEGMENT) return null;
    let at = head.end + segment.body;
    for (let n = 0; n < MAX_BOXES; n++) {
        const e = element(await read(at, 16), 0);
        if (!e || e.end === null || e.id === CLUSTER) return null;
        if (e.id === TRACKS) return e.end > MAX_TRACKS ? null : codecInTracks(await read(at, e.end), e);
        at += e.end;
    }
    return null;
}

// The files the player cannot open, by their first bytes: AVI, WMV (ASF),
// FLV, MPEG (a .mpg, a DVD's VOB) and a camera's TS (a sync byte every 188
// bytes, or 192 with a time stamp before each).
async function containerOf(read, first) {
    const starts = (...sig) => sig.every((v, i) => first[i] === v);
    if (fourcc(first, 0) === "RIFF" && fourcc(first, 8) === "AVI ") return "avi";
    if (starts(0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11)) return "wmv";
    if (starts(0x46, 0x4c, 0x56, 1)) return "flv";
    if (starts(0, 0, 1, 0xba) || starts(0, 0, 1, 0xb3)) return "mpeg";
    for (const [at, step] of [[0, 188], [4, 192]]) {
        if (first[at] !== 0x47) continue;
        const b = await read(0, at + step * 2 + 1);
        if (b[at + step] === 0x47 && b[at + step * 2] === 0x47) return "mpeg";
    }
    return null;
}
const unread = (codec) => ({ codec, bitDepth: null, chroma: null, width: null, height: null });

// Reads a video's codec through read(offset, length) -> Uint8Array (fewer
// bytes at the end of the file). Walks the top-level boxes by their headers
// only — the moov may come after gigabytes of media data — and reads the
// moov whole; a Matroska file's elements the same way. -> { codec, bitDepth,
// chroma, width, height } ("webm": a Matroska file it could not read further;
// a container the player never opens: only its name), or null when the file
// is none of these or has no video track.
export async function readVideoCodec(read, size = Infinity) {
    const first = await read(0, 16);
    if (first.length >= 4 && u32(first, 0) === EBML) return (await matroskaCodec(read, first)) || unread("webm");
    const container = await containerOf(read, first);
    if (container) return unread(container);
    let at = 0;
    for (let n = 0; n < MAX_BOXES && at < size; n++) {
        const head = n === 0 ? first : await read(at, 16);
        if (head.length < 8) return null;
        let len = u32(head, 0);
        const type = fourcc(head, 4);
        // The first box of an MP4 is ftyp (a QuickTime file may start with
        // wide, free, skip or mdat); anything else is not one.
        if (n === 0 && !/^(ftyp|moov|mdat|wide|free|skip|pnot)$/.test(type)) return null;
        let headLen = 8;
        if (len === 1) {
            if (head.length < 16) return null;
            len = u64(head, 8);
            headLen = 16;
        } else if (len === 0) {
            if (!Number.isFinite(size)) return null;
            len = size - at;
        }
        if (len < headLen) return null;
        if (type === "moov") {
            if (len > MAX_MOOV) return null;
            const moov = await read(at, len);
            return codecInMoov(moov, { body: headLen, end: moov.length });
        }
        at += len;
    }
    return null;
}

// A picked File (the browser's slice): the reader for import.
export const fileReader = (file) => async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());

// A file served over HTTP (the media folder answers Range): the reader for
// rows already in the library. A server that ignores Range sends the whole
// file; only the bytes asked for are kept.
export const rangeReader = (url, fetchImpl = fetch) => async (offset, length) => {
    const res = await fetchImpl(url, { headers: { Range: `bytes=${offset}-${offset + length - 1}` } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return res.status === 206 ? bytes.subarray(0, length) : bytes.subarray(offset, offset + length);
};

// A video KERYX refuses on import and marks in the lists (Rodada O, O11 = B):
// HEVC (it may freeze on the screens: only some graphics cards decode it),
// H.264 above 8 bits, and H.264 whose colour is not 4:2:0; and what the
// player never opens or decodes (NEVER: an AVI, a WMV, ProRes…). -> "hevc" |
// "10bit" | "chroma" | "never" | null. A file read as something else (VP9,
// AV1, a WebM, a codec the reader does not name) or not read at all passes.
export function codecProblem({ codec, bitDepth, chroma } = {}) {
    if (Object.hasOwn(NEVER, codec ?? "")) return "never";
    if (codec === "hvc1" || codec === "hev1") return "hevc";
    if (codec === "avc1" && Number(bitDepth) > 8) return "10bit";
    if (codec === "avc1" && chroma && chroma !== "420" && chroma !== "400") return "chroma";
    return null;
}

// A Media row's codec fields as codecProblem takes them.
export const codecOfRow = (row) => ({ codec: row?.video_codec || null, bitDepth: row?.video_bit_depth ?? null, chroma: row?.video_chroma || null });

// The fields a read codec leaves on a Media row.
export function codecFields(found) {
    if (!found) return {};
    return { video_codec: found.codec, ...(found.bitDepth ? { video_bit_depth: found.bitDepth } : {}), ...(found.chroma ? { video_chroma: found.chroma } : {}) };
}

const chromaName = (c) => `${c[0]}:${c[1]}:${c[2]}`;
// Each problem: its short name (the mark, a list of refusals) and what the
// file is (the sentences). `never`: it does not play at all; the others may
// freeze.
const PROBLEM = {
    hevc: () => ({ short: "HEVC", what: "HEVC (H.265)" }),
    "10bit": (f) => ({ short: `${f.bitDepth} bits`, what: `H.264 de ${f.bitDepth} bits` }),
    chroma: (f) => ({ short: chromaName(f.chroma), what: `H.264 ${chromaName(f.chroma)}` }),
    never: (f) => ({ short: NEVER[f.codec].replace(/ \(.*/, ""), what: NEVER[f.codec], never: true }),
};
const words = (found) => { const p = codecProblem(found || {}); return p ? PROBLEM[p](found) : null; };
export const HANDBRAKE = "Converta para MP4 H.264 no HandBrake, predefinição \"Fast 1080p30\".";

// The words for a video with a problem ("" for none), all of them here: the
// mark in the lists ("HEVC · pode não tocar") and its tooltip, which has the
// room to say it all; the refusal of one file (a toast, an editor's upload),
// short enough for one line of the toast at 960 px with a usual name; and
// one sentence for several refused at once (refusalSummary).
export function codecMark(found) {
    const w = words(found);
    return w ? `${w.short} · ${w.never ? "não toca" : "pode não tocar"}` : "";
}
export function codecHint(found) {
    const w = words(found);
    return w ? `Este vídeo está em ${w.what} e ${w.never ? "o KERYX não toca esse formato" : "pode congelar nas telas"}. Converta para MP4 H.264 no HandBrake (gratuito), predefinição "Fast 1080p30", e envie de novo.` : "";
}
// What the file is, for a sentence that already names it ("HEVC (H.265)"; "" for none).
export const codecWhat = (found) => words(found)?.what || "";
// Why it is refused, inside a sentence that names the file ("" for none).
export function codecWhy(found) {
    const w = words(found);
    return !w ? "" : w.never ? `o KERYX não toca vídeo em ${w.what}` : `${w.what} pode congelar nas telas`;
}
export function codecRefusal(name, found) {
    const why = codecWhy(found);
    return why ? `${name} recusado: ${why}. ${HANDBRAKE}` : "";
}
// [{ name, codec }] -> "" | one file's refusal | "2 vídeos recusados (HEVC, 10 bits): a.mp4, b.mp4. Converta…"
export function refusalSummary(list = []) {
    const bad = (list || []).filter((x) => words(x?.codec));
    if (bad.length < 2) return bad.length ? codecRefusal(bad[0].name, bad[0].codec) : "";
    const kinds = [...new Set(bad.map((x) => words(x.codec).short))].join(", ");
    return `${bad.length} vídeos recusados (${kinds}): ${bad.map((x) => x.name).join(", ")}. ${HANDBRAKE}`;
}

// A video row of the library whose codec is not known yet: a file on this
// computer (not a link, not missing). An MKV read before the reader looked
// inside one said only "webm", and a DivX or a ProRes in an MP4 or MOV only
// "other", before it named them: those are read again, so they wear the mark.
export function needsCodec(row) {
    const url = String(row?.file_url || "");
    if (!row || row.type !== "video" || row.missing || (row.video_codec && row.video_codec !== "other" && !(row.video_codec === "webm" && /\.mkv$/i.test(url)))) return false;
    return url.startsWith("http") && !/youtu\.?be/.test(url);
}
