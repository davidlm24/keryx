// Why a stage cannot go on air now, or null: the checks before every send
// (useConsole's send; the controle remoto hears the code). Pure (tested in
// remoteRunner.test.mjs).
import { pendingUrls, PENDING_SAY } from "../pendingMedia.js";
import { stageBlock } from "../presentation.js";

export const LOCKED_SAY = "Telas travadas: nada vai ao ar. Destrave em Saídas.";
// A video's still is not what goes on air: a send never waits for it.
export const PENDING_SKIP = { skip: ["poster", "thumbnail_url"] };

// A song is never refused for its playback (audit 2026-11-28): one whose
// file is gone goes with its lyrics alone. Not the version of a playback a
// Setlist item picked (stage.takeId): that one is refused like any missing
// file (owner 2026-12-19).
export const soundLost = (stage) => Boolean(stage?.missing && stage.kind === "lyrics" && !stage.takeId);
// The same song by hand: what follows a sound that will not play would hold
// the first slide back for good ("Por tempo" follows no sound: it stays).
export function withoutLostSound(stage) {
    if (!soundLost(stage)) return stage;
    const { follow, ends: _e, starts: _s, introMode: _i, ...args } = stage.args;
    return { ...stage, args: { ...args, ...(follow && !follow.url ? { follow } : {}) }, video: null, playback: null };
}
export const missingSay = (stage) => (soundLost(stage)
    ? `O playback de ${stage.title} não foi encontrado: a letra vai ao ar sem o som.`
    : `Arquivo não encontrado: ${stage.title}. Localize o arquivo antes de projetar.`);
// What putting a stage in the Prévia says, here or in a window of its own:
// its file on its way (a syncing row is marked missing too), gone, or null.
export function preparedSay(stage, pending = null) {
    if (!stage) return null;
    if (pendingUrls(stage, pending, PENDING_SKIP).length) return `${stage.title || "O arquivo"} ainda está baixando da sincronização · vai ao ar quando terminar.`;
    return stage.missing ? missingSay(stage) : null;
}

// -> { status, code, message } (codes of shared/remoteProtocol.json) | null.
// progress: how the making of a PDF's pages went (usePagesBackfill).
export function sendBlock(stage, { locked = false, pending = null, progress = null } = {}) {
    if (locked) return { status: 423, code: "locked", message: LOCKED_SAY };
    if (!stage) return { status: 409, code: "nothing", message: "Nada na prévia. Escolha um item da Setlist, uma música ou um versículo." };
    if (pendingUrls(stage, pending, PENDING_SKIP).length) return { status: 409, code: "syncing", message: PENDING_SAY };
    if (stage.missing && !soundLost(stage)) return { status: 409, code: "missing", message: "Arquivo não encontrado · Localizar… antes de enviar." };
    if (stage.blocked) return { status: 409, code: "blocked", message: stageBlock(stage, progress) };
    return null;
}
