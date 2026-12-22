// Why a stage cannot go on air now, or null: the checks before every send
// (useConsole's send; the controle remoto hears the code). Pure (tested in
// remoteRunner.test.mjs).
import { pendingUrls, PENDING_SAY } from "../pendingMedia.js";
import { stageBlock } from "../presentation.js";
import { noPlaybackSay } from "./songStage.js";

export const LOCKED_SAY = "Telas travadas: nada vai ao ar. Destrave em Saídas.";
// A video's still is not what goes on air: a send never waits for it.
export const PENDING_SKIP = { skip: ["poster", "thumbnail_url"] };

// A file of the Mídia that is gone (`stage.missing`): there the file is the
// item. A song never carries it: its lyrics go without the playback, and its
// stage says so (`noPlayback`, songStage.js). Localizar… is in the Mídia, so
// the words name it (DEZ-228); a material of the Escola with no file has no row
// there to look for.
export const MISSING_SAY = "Arquivo não encontrado · abra a Mídia e use Localizar…";
const noFile = (stage) => String(stage?.id || "").startsWith("material:");
export const missingSay = (stage) => (noFile(stage) ? `“${stage.title}” não tem arquivo: edite o material.` : `Arquivo não encontrado: ${stage.title}. Abra a Mídia e use Localizar… primeiro.`);
// What putting a stage in the Prévia says, here or in a window of its own:
// its file on its way (a syncing row is marked missing too), gone, the song
// without its playback (once: `was`, the Prévia before), or null.
export function preparedSay(stage, pending = null, was = null) {
    if (!stage) return null;
    if (pendingUrls(stage, pending, PENDING_SKIP).length) return `${stage.title || "O arquivo"} ainda está baixando da sincronização · vai ao ar quando terminar.`;
    return stage.missing ? missingSay(stage) : noPlaybackSay(stage, { was }) || null;
}

// -> { status, code, message } (codes of shared/remoteProtocol.json) | null.
// progress: how the making of a PDF's pages went (usePagesBackfill).
export function sendBlock(stage, { locked = false, pending = null, progress = null } = {}) {
    if (locked) return { status: 423, code: "locked", message: LOCKED_SAY };
    if (!stage) return { status: 409, code: "nothing", message: "Nada na prévia. Escolha um item da Setlist, uma música ou um versículo." };
    if (pendingUrls(stage, pending, PENDING_SKIP).length) return { status: 409, code: "syncing", message: PENDING_SAY };
    if (stage.missing) return { status: 409, code: "missing", message: noFile(stage) ? missingSay(stage) : MISSING_SAY };
    if (stage.blocked) return { status: 409, code: "blocked", message: stageBlock(stage, progress) };
    return null;
}
