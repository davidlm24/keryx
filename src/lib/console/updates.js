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

// What a restart would take off the church's screens (UX-016). isOnAir counts
// the item, its sound and the player; with a screen open (`open`: an output or
// one on the network) the Logo, an Aviso rápido, an overlay and the papel de
// parede are seen too, and the Palco reads the Mensagem ao palco. Under Tela
// preta nothing else is, and every normal start comes back on it: there an
// update found at the launch may still install by itself.
export const screensInUse = (live, open = true) => onAir(live) || Boolean(live && open && (live.screen !== "black" || live.stage));
// The church is using KERYX already: something was seen, or a sound heard. An
// item left on air when KERYX closed comes back paused under Tela preta, at
// every start: that is not it.
export const screensUsed = (live, open = true) => Boolean(live) && (live.screen === "black" ? onAir({ audio: live.audio, ended: live.ended }) : screensInUse(live, open));

// The popup opens by itself only with Atualizar automaticamente, in the first
// minutes of KERYX. Of KERYX (update.launchedAt, main's), never of the page: a
// console that came back from a crash in the middle of the culto is no launch
// (DEZ-355), nor is a KERYX that opened again after a crash of its own.
// dismissed: the version already answered; used: the screens were used since
// KERYX opened (screensUsed, DEZ-323), the bell is enough; busy: the operator is typing or
// has a question, an import or a copy going (DEZ-403), it waits for that.
export function shouldOpenOnLaunch({ update, now = Date.now(), dismissed = null, used = false, busy = false }) {
    if (!update?.auto || update.afterCrash || used || busy) return false;
    const since = now - update.launchedAt;
    if (!(since >= 0 && since <= LAUNCH_WINDOW_MS)) return false;
    return update.version !== dismissed && ["available", "downloading", "downloaded"].includes(update.status);
}

// What the console remembers of this launch: the version whose popup was
// closed, and that the screens were used. In sessionStorage (`store`), which a
// reload of the page keeps and a new KERYX starts empty.
const LAUNCH_KEY = "keryx.update.launch";
export function launchMemory(store) {
    let mem = {};
    try { mem = JSON.parse(store.getItem(LAUNCH_KEY)) || {}; } catch { /* nothing kept */ }
    const keep = (patch) => {
        mem = { ...mem, ...patch };
        try { store.setItem(LAUNCH_KEY, JSON.stringify(mem)); } catch { /* the page's own */ }
    };
    return {
        dismissed: () => mem.dismissed || null,
        dismiss: (version) => { if (version) keep({ dismissed: version }); },
        used: () => mem.used === true,
        use: () => { if (!mem.used) keep({ used: true }); },
    };
}

// The popup counts down to the restart by itself only when the download is
// done, nothing is on the screens (screensInUse) nor was since it opened
// (saw: the end of a video is the next thing's turn, never the update's,
// DEZ-323) and no page of the console has unsaved changes (unsaved.js); never
// in the modo treino. Otherwise its button installs, on a click.
export const canInstallNow = ({ update, live, open = true, saw = false, training = false, unsaved = false }) => Boolean(update && update.status === "downloaded" && live && !saw && !training && !screensInUse(live, open) && !unsaved);

// The countdown, one step a second: 10 s, time to hear it and to press Esc
// (DEZ-218). While the operator is busy it does not count, and starts whole
// when they are done.
export const COUNT_FROM = 10;
export const nextCount = (n, busy = false) => (busy ? null : n === null ? COUNT_FROM : Math.max(0, n - 1));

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
