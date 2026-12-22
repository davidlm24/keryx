// The aviso editor's draft (NoticeEditor.jsx): the fields it edits, a row read
// as a draft, what Salvar derives, and the files of its Sequência. Pure,
// tested (noticeDraft.test.mjs). Console only (notice.js is the screens' too).
import { newNotice, noticeLabel } from "./notice.js";
import { sameValue } from "./rowSave.js";

export const FIELDS = ["type", "title", "text", "subtext", "duration", "text_color", "text_color_2", "font_size", "font_family", "text_effect", "text_position_h", "text_position_v", "show_logo", "logo_position", "sound_alert", "background_image", "background_color", "background_video", "background_audio", "files"];
export const pickFields = (row) => Object.fromEntries(FIELDS.filter((k) => row[k] !== undefined).map((k) => [k, row[k]]));
export const noticeFields = (row) => ({ ...newNotice(row.type || "announcement"), ...pickFields(row), files: row.files || [] });
// Chosen together (rowSave.js): a picture or a colour; a clip or the sequence.
export const NOTICE_GROUPS = [["background_image", "background_color"], ["background_video", "files"]];

export function noticeRow(draft) {
    const d = pickFields(draft);
    const title = (d.text || "").trim() || (d.subtext || "").trim().slice(0, 60) || noticeLabel(d.type);
    return { ...d, title, duration: Math.max(0, Number(d.duration) || 0) };
}

// A clip as the background takes the sequence's place. `had`: the sequence as
// its copy started — files put there while it was being copied stay (they are
// what plays), never lost without a word (DEZ-164).
export const withClip = (d, url, had = d.files) => ({ ...d, background_video: url, ...(sameValue(d.files || [], had || []) ? { files: [] } : {}) });

// One file of the Sequência: a picture stays 5 s (its own field changes it), a
// clip its whole length — left out while it is not known, so the screens give
// it their own (fileAt in notice.js), never the picture's 5 s (DEZ-157).
const STILL = 5;
export function sequenceFile({ url, type, duration }) {
    if (type !== "video") return { url, type: "image", duration: STILL };
    return { url, type: "video", ...(Number(duration) > 0 ? { duration: Number(duration) } : {}) };
}

// The clips whose length is still to be read: none kept, or one of the guesses
// written until 0.2.38 (5 s for a file of the computer, 15 for one of the
// Mídia not measured yet).
const guessed = (f) => f?.type === "video" && (!(f.duration > 0) || f.duration === STILL || f.duration === 15);
export const unknownLengths = (files) => [...new Set((files || []).filter((f) => f?.url && guessed(f)).map((f) => f.url))];
// `lengths`: { [url]: seconds } as read; 0 (not read) changes nothing.
export function withLengths(files, lengths) {
    const list = files || [];
    const wrong = (f) => guessed(f) && lengths[f.url] > 0 && lengths[f.url] !== f.duration;
    return list.some(wrong) ? list.map((f) => (wrong(f) ? { ...f, duration: lengths[f.url] } : f)) : list;
}
