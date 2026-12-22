// One-line summaries of the groups in the window's pages (Rodada H4): what
// is chosen while a CfgGroup is closed. Pure, tested (pageGroups.test.mjs).

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Song editor › Notas para os músicos.
export function notesSummary(text) {
    const t = String(text || "").trim();
    if (!t) return "vazio";
    return t.length > 40 ? `${t.slice(0, 40).trimEnd()}…` : t;
}

// Song editor › Dados, notas e tamanho (I3 = A, 2026-12-08: one fold over the
// lyrics for the three of before): the artist and the key, whether there are
// notes, and the size against the theme's. `step`: songSize.js songStep.
export function songInfoSummary(song, step = 0) {
    const size = step ? `tamanho ${step > 0 ? "+" : "−"}${Math.abs(step)}` : "tamanho do tema";
    const who = [song?.artist, song?.song_key].map((v) => String(v || "").trim()).filter(Boolean);
    return [...(who.length ? who : ["sem artista nem tom"]), String(song?.musician_notes || "").trim() ? "com notas" : "", size].filter(Boolean).join(" · ");
}

// Song editor › Slides, "Marcas" (owner 2026-12-22, mark 33 = A): how many
// slides of a song that goes on by its marks have no time of their own (they
// come in at an estimate). `starts`: each slide's marked time or null;
// `advance`: followModeOf. "" when there is nothing to say.
export function unmarkedSay(starts = [], advance = "off") {
    const n = advance === "marks" ? starts.filter((t) => !Number.isFinite(t)).length : 0;
    return n ? `${plural(n, "slide", "slides")} sem tempo marcado` : "";
}

// Notice editor › Texto na tela: size · font · effect as the editor names them.
// `sizes`/`effects` are the editor's [value, label] option lists.
export function noticeTextSummary(draft, sizes = [], effects = []) {
    const label = (list, v) => (list.find(([k]) => k === v) || [])[1];
    return [label(sizes, draft.font_size || "large"), label(effects, draft.text_effect || "shadow")].filter(Boolean).join(" · ");
}

// Notice editor › Fundo: what the notice has behind its text.
export function noticeBackgroundSummary(draft) {
    const bits = [];
    if (draft.background_video) bits.push("vídeo");
    else if (draft.background_image) bits.push("imagem");
    else if (draft.background_color) bits.push("cor");
    if (draft.background_audio) bits.push("áudio");
    if ((draft.files || []).length) bits.push(`sequência de ${draft.files.length}`);
    return bits.join(" · ") || "sem fundo";
}
