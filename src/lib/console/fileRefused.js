// A file an output could not play, taken off the air (live.refused with a
// file's kind, FUNC-003): what the console says. A YouTube link has its own
// words (refusedWords in youtubeLinks.js). Pure.
import { codecWhat, HANDBRAKE } from "../videoCodec.js";

// `missing`: the file is no longer in the media folder; `found`: what
// readVideoCodec read of it. `live`: the live state now. A song's own clip or
// playback goes on air under the song's name and with no Mídia id (sendOps):
// its lyrics are still on the screens, so only the video or the sound left.
export function fileRefusedWords(refused, { missing = false, found = null, live = null } = {}) {
    const title = refused?.title ? `“${refused.title}”` : "";
    const ofSong = title && !refused.id && live?.content?.title === refused.title;
    const out = !ofSong ? `${title || "O arquivo"} saiu do ar:` : refused.layer === "audio" ? `O som de ${title} parou:` : `O vídeo de ${title} saiu do ar:`;
    if (missing) return `${out} ${title ? "o arquivo" : "ele"} não está mais na pasta de mídia.`;
    const what = refused?.kind === "video" ? codecWhat(found) : "";
    if (what) return `${out} o KERYX não conseguiu tocar este vídeo em ${what}. ${HANDBRAKE}`;
    return title ? `${out} o arquivo não abriu. Ele pode estar com defeito ou num formato que o KERYX não toca.`
        : `${out} ele não abriu. Pode estar com defeito ou num formato que o KERYX não toca.`;
}

// Which refusal the console still has to say, by itself and never by the
// clock: put back by minutes (DEZ-316), it made every new one old news for as
// long. The one already there when the console opened (a reload) is old.
// -> news(live): true once for each new one.
export function refusalNews() {
    let last;
    return (live) => {
        if (!live) return false;
        const at = live.refused?.at || 0;
        const fresh = last !== undefined && at !== 0 && at !== last;
        if (at || last === undefined) last = at;
        return fresh;
    };
}
// When the hooks look: the document arrived, or another refusal.
export const refusalKey = (live) => (live ? live.refused?.at || 0 : null);

// "Tocar todos" goes round on the screens (a list of audios does not): a file
// of it that does not play is skipped at every turn, but said only once in a
// while. `saidAt`: when this file was last said (undefined: never). Sent by
// itself, it is said every time.
export const SAY_AGAIN_MS = 10 * 60_000;
export const comesRound = (saidAt, refused, live) => refused.layer === "media" && Boolean(live?.media?.playlist) && refused.at - saidAt < SAY_AGAIN_MS;
