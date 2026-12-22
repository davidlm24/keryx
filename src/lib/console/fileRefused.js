// A file an output could not play, taken off the air (live.refused with a
// file's kind, FUNC-003): what the console says. A YouTube link has its own
// words (refusedWords in youtubeLinks.js). Pure.
import { codecWhat, HANDBRAKE } from "../videoCodec.js";

// `missing`: the file is no longer in the media folder; `found`: what
// readVideoCodec read of it.
export function fileRefusedWords(refused, { missing = false, found = null } = {}) {
    const out = `${refused?.title ? `“${refused.title}”` : "O arquivo"} saiu do ar:`;
    if (missing) return `${out} ${refused?.title ? "o arquivo" : "ele"} não está mais na pasta de mídia.`;
    const what = refused?.kind === "video" ? codecWhat(found) : "";
    if (what) return `${out} o KERYX não conseguiu tocar este vídeo em ${what}. ${HANDBRAKE}`;
    return refused?.title ? `${out} o arquivo não abriu. Ele pode estar com defeito ou num formato que o KERYX não toca.`
        : `${out} ele não abriu. Pode estar com defeito ou num formato que o KERYX não toca.`;
}
