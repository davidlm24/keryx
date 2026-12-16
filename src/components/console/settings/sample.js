import { applyOp, emptyState } from "@shared/live-state.mjs";

// Sample content for the settings' live previews (Aparência's transition
// screen, each output's Ajustes): real ops on an empty state, so a preview
// is the renderer itself, never a mock.
export const SAMPLE_SLIDES = [{ text: "Grande é o Senhor\ne mui digno de louvor" }, { text: "Na cidade do nosso Deus\nno seu santo monte" }];

// Items the pastor's "Próximo" sample lists.
export const SAMPLE_ITEMS = [
    { id: "ex1", title: "Canção de exemplo", type: "SONG" },
    { id: "ex2", title: "João 3:16-17", type: "BIBLE" },
    { id: "ex3", title: "Avisos da semana", type: "ANNOUNCEMENT" },
    { id: "ex4", title: "Oração", type: "TEXT" },
    { id: "ex5", title: "Hino final", type: "SONG" },
];

// A song on air, with the stage data the Palco shows (key, BPM, chords, notes).
export function sampleLive(now, style = {}) {
    return applyOp(emptyState(now), "content.show", {
        kind: "lyrics", title: "Canção de exemplo", artist: "Ministério", slides: SAMPLE_SLIDES, style,
        stage: { song_key: "G", bpm: 72, chords: "G  D  Em  C", musician_notes: "Intro 2x · final a cappella" },
    }, now);
}

// An Aviso rápido on air (its `since` replays the bar's entrance), for the
// Editor's look at the bar a screen draws (Rodada E3).
export function sampleAlert(now) {
    return applyOp(emptyState(now), "alert.show", { message: "Carro placa ABC-1234, procure a recepção", type: "message" }, now).alert;
}

// An aviso on air, for the outputs whose view only shows avisos.
export function sampleNotice(now) {
    return applyOp(emptyState(now), "communication.show", {
        item: { id: "exemplo", title: "Avisos da semana", type: "announcement", text: "Culto de oração · quinta às 19h30", background_color: "#101a2e" },
    }, now);
}

// A video on air (the Editor de telas' "Vídeo" state, owner 2026-11-15):
// the Palco's "Com vídeo no ar" elements show; the canvas draws its still.
export function sampleVideo(now) {
    return applyOp(emptyState(now), "media.show", { kind: "video", url: "keryx-media://exemplo.mp4", title: "Vídeo de exemplo" }, now);
}

// A PDF on air (the Editor de telas' "PDF" state, owner 2026-12-16, E2 = A):
// three pages drawn here, so the Palco's "Próxima página" has one to show.
const samplePage = (n) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90" fill="#f3f1ee"/><rect x="14" y="14" width="80" height="8" rx="2" fill="#494844"/><rect x="14" y="30" width="120" height="4" rx="2" fill="#989590"/><rect x="14" y="40" width="104" height="4" rx="2" fill="#989590"/><text x="146" y="80" font-family="sans-serif" font-size="10" text-anchor="end" fill="#494844">${n}</text></svg>`)}`;
export function samplePdf(now) {
    return applyOp(emptyState(now), "content.show", {
        kind: "presentation", title: "Apresentação de exemplo",
        slides: [1, 2, 3].map((n) => ({ image_url: samplePage(n), label: `Página ${n}` })),
    }, now);
}

// A timer on air, as tool.show leaves it (the Editor de telas' "Timer"
// state, Rodada G2): ten minutes from `now`, nothing else on air.
export function sampleTimer(now) {
    return applyOp(emptyState(now), "tool.show", { mode: "timer", durationMs: 10 * 60000 }, now);
}
