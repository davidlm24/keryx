// "Exportar vídeo com a letra…" (owner 2026-11-11): what the console decides
// before asking main (electron/lyricVideo.cjs) to make the MP4. Pure.
import { listOf } from "../rowShape.js";

const isMark = (v) => Number.isFinite(v);
const isYouTube = (url) => /youtu\.?be/.test(String(url || ""));

// The song's length in seconds: up to its Fim and fade (owner 2026-11-12),
// else its own, else its playback's (the Mídia row of that file). null when
// none is known.
export function videoLength(song, media = []) {
    const end = videoEnd(song);
    if (end) return end.at + end.fade;
    if (Number(song?.duration) > 0) return Number(song.duration);
    const row = (media || []).find((m) => m.file_url && m.file_url === song?.audio_url);
    return Number(row?.duration) > 0 ? Number(row.duration) : null;
}

// The song's Fim for the video: { at, fade } seconds, or null.
export function videoEnd(song) {
    const at = Number(song?.end_at);
    if (song?.end_at === null || song?.end_at === undefined || song?.end_at === "" || !(at > 0)) return null;
    const f = Number(song.end_fade);
    return { at, fade: song.end_fade === null || song.end_fade === undefined || song.end_fade === "" || !Number.isFinite(f) ? 3 : Math.min(10, Math.max(0, f)) };
}

// The state one exported frame draws (RenderPage.jsx): "bg" is the
// introduction — the Fundo alone, or the song's title when the beginning is
// "Com título" (introMode, as the screens draw it) — and a number is that
// slide. content.show stamps `intro: true` on any marked song whose first
// mark is past 0 (introOn, live-state); kept on the copies, it froze every
// frame on the introduction and the exported video came out with a still
// background and no lyrics (owner 2026-11-12), so the slide frames drop it.
export function frameState(doc, at) {
    const content = doc?.content || null;
    if (at === "bg") {
        if (content?.introMode === "title" && content.title) return { ...doc, content: { ...content, intro: true } };
        return { ...doc, content: null };
    }
    if (!content) return doc;
    const sung = { ...content, index: at };
    delete sung.intro;
    return { ...doc, content: sung };
}

// Under Transição, for a song in Karaokê (owner 2026-12-26): each frame is a
// still of one slide (RenderPage.jsx, `plain`).
export const KARAOKE_SAYS = "Esta música está em Karaokê. O vídeo sai com um slide de cada vez.";

// Why it cannot be made now ("" = it can), in the order the operator fixes
// them. `desktop`: the program (not the browser preview); `ffmpeg`: this
// KERYX brought it (null = not known yet).
export function exportBlock(song, { desktop = true, ffmpeg = true, media = [] } = {}) {
    if (!desktop) return "Só no programa, não na prévia do navegador.";
    if (ffmpeg === false) return "Este KERYX não trouxe o ffmpeg: o vídeo com a letra não pode ser feito aqui.";
    if (!song) return "Escolha uma música.";
    if (!song.audio_url) return "A música não tem playback: escolha um em Marcar os tempos › Vídeo ou playback…";
    if (isYouTube(song.audio_url)) return "Um link do YouTube não serve: baixe-o para a Mídia e escolha o arquivo.";
    const marked = listOf(song.slides).some((s) => isMark(s?.start)) || listOf(song.line_starts).some(isMark);
    if (!marked) return "Nenhum slide tem tempo: use Marcar os tempos primeiro.";
    if (!videoLength(song, media)) return "Preencha a duração da música.";
    return "";
}

// The progress line of a job (keryx:lyricVideo).
export function jobLine(job) {
    if (!job) return "";
    if (job.phase === "frames") return `Desenhando os slides · ${job.pct || 0} %`;
    if (job.phase === "encode") return `Juntando as imagens e o som · ${job.pct || 0} %`;
    if (job.phase === "done") return `Pronto: ${job.out}`;
    if (job.phase === "canceled") return "Cancelado.";
    if (job.phase === "failed") return job.error || "Não foi possível fazer o vídeo.";
    return "";
}

// The toast when it ends. `beside`: the old video under the name chosen was
// open in another program, so the new one was kept under another.
export const savedSay = (job) => (job.beside
    ? `O arquivo escolhido está aberto em outro programa. O vídeo novo foi salvo como ${job.out}`
    : `Vídeo com a letra salvo: ${job.out}`);

// Being made now (main keeps the finished ones in its list too).
export const jobRuns = (job) => job?.phase === "frames" || job?.phase === "encode";

// The buttons of the export's dialog, in Windows' order; the first one starts
// with the focus. While the video is made the dialog closes and the work goes
// on (owner 2026-12-22, mark 35e = A: held open, → and Enter waited for the
// video to end), and stopping it is a button of its own. `running`: the
// dialog of one already being made, with nothing to save in it.
export function exportButtons(job, { running = false } = {}) {
    if (jobRuns(job)) return [{ id: "close", label: "Fechar", title: "O vídeo continua sendo feito" }, { id: "stop", label: "Cancelar", title: "Parar de fazer o vídeo" }];
    if (running || job?.phase === "done") return [{ id: "close", label: "Fechar" }];
    return [{ id: "save", label: "Salvar…" }, { id: "close", label: "Cancelar" }];
}

// Of main's list, the one still being made: the export goes on when the
// console's page loads again, or the window that asked for it closes. null.
export const jobToResume = (list) => listOf(list).filter(jobRuns).at(-1) || null;

// What the console says of an export (its dialog too when it ends, DEZ-362).
export function jobNews(job) {
    if (jobRuns(job)) return `O vídeo com a letra de “${job.title}” continua sendo feito.`;
    if (job?.phase === "done") return savedSay(job);
    if (job?.phase === "canceled") return "Vídeo com a letra cancelado.";
    return `Vídeo com a letra de “${job?.title}”: ${jobLine(job)}`;
}
