// A song brought back from what was on air (Voltar ao anterior, Recentes,
// Esteve no ar, "parou aqui"; December 2026, mark 25 = A): it comes with its
// video or playback, at the slide's own second. Before, the content came
// alone: the lyrics in silence, or over another song's music. Pure, tested;
// useConsole.js (its Prévia and its send) and sendOps run it.
import { livePosition } from "../../../shared/live-state.mjs";
import { mediaOfFile, songForTake, takesOf } from "./mediaTakes.js";
import { playedOut } from "./player.js";
import { startArgs } from "./songEnd.js";
import { songStage } from "./songStage.js";

// `stage`: one the history or the Slides column made (`back`), with its own
// slides, look and place; `songs`, `media`: the lists as they are now
// (useLibrary), which know the file, its version and whether it is here. The
// version is the one that played: the item's pick, else the one whose file
// its marks name. What has a sound already, is no song, or is of a song
// deleted since is the same object.
export function withItsSound(stage, { songs = [], media = [] } = {}) {
    const a = stage?.args;
    if (!stage?.back || !a?.ref?.songId || stage.playback || stage.video) return stage;
    const row = songs.find((s) => s.id === a.ref.songId);
    if (!row) return stage;
    const file = mediaOfFile(media, row.audio_url);
    const had = [a.follow, a.ends, a.starts].map((m) => m?.url).filter(Boolean);
    const take = takesOf(file).find((t) => t.id === a.ref.takeId) || takesOf(file).find((t) => had.includes(t.file_url));
    const now = songStage(take ? songForTake(row, file, take.id) : row);
    const { playback, video, playbackKind, noPlayback, takeId } = now;
    if (!playback && !video && !noPlayback && !a.follow?.url) return stage;
    const { follow, ends, starts } = now.args;
    return { ...stage, playback, video, playbackKind, noPlayback, ...(takeId ? { takeId } : {}), args: { ...a, follow, ends, starts } };
}

// How its sound comes back in a send (sendOps): null, it is playing where it
// should and nothing touches it, paused or not; `from`, it is playing on
// another layer and only changes place, at its second; else it starts at the
// slide's mark, or at the song's Início with no marks and in the introduction.
export function soundBack(stage, live, now) {
    const url = stage.playback || stage.video;
    const to = stage.playback ? "audio" : "video";
    const on = ["audio", "video", "media"].filter((k) => url && live?.[k]?.url === url && live[k].playback && !playedOut(live, k));
    if (!url || on.includes(to)) return null;
    if (on.length) {
        const { playback } = live[on[0]];
        return { from: on[0], args: { position: livePosition(playback, now), paused: playback.paused, volume: playback.volume, transition: { mode: "mix" } } };
    }
    const { follow, starts, intro, slides } = stage.args;
    const first = starts?.url === url ? Number(starts.at) || 0 : 0;
    // Passed by hand (Avanço: Não) its marks are still the file's; Por tempo's and the live clock's never.
    // A slide with none (a last one with no words) takes the last mark before it.
    const mark = (!follow || follow.url === url) && !(intro && !stage.index) ? Number(slides.slice(0, stage.index + 1).findLast((x) => x?.start > 0)?.start) || 0 : 0;
    return { args: startArgs({ url, at: Math.max(first, mark) }, url) };
}
