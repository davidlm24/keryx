// Work of the background — the video export, Achar os cortes, Baixar para a
// Mídia — takes every core at KERYX's own priority: on a modest computer the
// projector's video or Fundo stutters while it runs (DEZ-207). The process
// goes one class down right after it starts, and what it starts itself
// (yt-dlp's ffmpeg) takes the same class on Windows; the two that decode and
// encode a whole video also keep to half the cores (`halfCores`, ffmpeg's
// -threads): priority alone does not free the memory a video needs.
const os = require("node:os");

function lowPriority(proc, { setPriority = os.setPriority } = {}) {
    // One that did not open has no pid; one already gone cannot be changed.
    if (proc && proc.pid) try { setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* it runs as it was */ }
    return proc;
}

const halfCores = (cores = os.availableParallelism()) => Math.max(1, Math.floor(cores / 2));

module.exports = { lowPriority, halfCores };
