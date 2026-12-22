// When the console shows the update popup and when it may restart KERYX to
// install. The main process downloads (electron/updater.cjs); only the
// console installs, and never with something on air: a restart closes every
// output for about half a minute.

// The window after the console opens in which a found update opens the popup
// by itself (Atualizar automaticamente). Later it only rings the bell.
export const LAUNCH_WINDOW_MS = 3 * 60 * 1000;

const ACTIVE = ["available", "downloading", "downloaded", "error"];

// Something the congregation sees or hears right now (shared/live-state.mjs).
import { isOnAir } from "../../../shared/live-state.mjs";
export const onAir = isOnAir;

// The document a restart (an update, Restaurar, Importar) is judged by: the
// church's screens, never the practice copy a console in the modo treino
// shows as its own (DEZ-179). `client` = keryx.live, `shown` = the page's.
export const airForRestart = (client, shown) => client?.real?.() || shown || null;

// An update the operator can act on: found, coming down, ready, or failed after being found.
export const hasUpdate = (u) => Boolean(u && u.version && ACTIVE.includes(u.status));

// The popup opens by itself only with Atualizar automaticamente, right after
// the console opened, once per session.
export function shouldOpenOnLaunch({ update, sinceMountMs, dismissed }) {
    return Boolean(update && update.auto && !dismissed && sinceMountMs <= LAUNCH_WINDOW_MS && ["available", "downloading", "downloaded"].includes(update.status));
}

// Install from the popup at once only when the download is done, nothing is on
// air and no page of the console has unsaved changes (unsaved.js); never by
// itself in the modo treino (its button still does).
export const canInstallNow = ({ update, live, training = false, unsaved = false }) => Boolean(update && update.status === "downloaded" && !training && !onAir(live) && !unsaved);

// Asks KERYX to install and restart. auto: the countdown ended, nobody
// clicked. -> "kept" when a page with unsaved changes stayed open, "here" when
// KERYX is still up `wait` ms after it let go: the restart did not happen. The
// wait starts at the answer: a question may be on screen for minutes.
export async function askInstall(call, { auto = false, wait = 20000 } = {}) {
    const r = await call("updateInstall", { auto });
    if (r?.kept) return "kept";
    await new Promise((resolve) => setTimeout(resolve, wait));
    return "here";
}

const mb = (bytes) => (bytes / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: bytes < 1e7 ? 1 : 0 });

// "59 de 140 MB · 2,1 MB/s · falta 1 min"
export function progressText(u) {
    if (!u || u.status !== "downloading") return "";
    if (!u.total) return "Baixando…";
    const parts = [`${mb(u.transferred || 0)} de ${mb(u.total)} MB`];
    if (u.bytesPerSecond > 0) {
        parts.push(`${(u.bytesPerSecond / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB/s`);
        const left = Math.max(0, (u.total - (u.transferred || 0)) / u.bytesPerSecond);
        parts.push(left < 60 ? `faltam ${Math.max(1, Math.round(left))} s` : `falta${left >= 120 ? "m" : ""} ${Math.round(left / 60)} min`);
    }
    return parts.join(" · ");
}

// The title and line the popup shows for each state.
export function phaseOf(u) {
    if (!u) return { title: "", line: "" };
    switch (u.status) {
        case "available": return { title: `Nova versão: ${u.version}`, line: "Preparando o download…" };
        case "downloading": return { title: `Baixando a versão ${u.version}`, line: progressText(u) };
        case "downloaded": return { title: `Versão ${u.version} pronta`, line: "O KERYX fecha e abre de novo sozinho, em uns 30 segundos." };
        case "error": return { title: "A atualização parou", line: u.message || "Não foi possível baixar." };
        default: return { title: "", line: u.message || "" };
    }
}
