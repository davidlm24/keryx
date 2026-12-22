// Configurações › Sincronização: what the main process's status
// (electron/syncControl.cjs `status`) says, in the section's words. Pure.
import { BIBLE_VERSIONS } from "../bibleBooks.js";

// "há 12 s", "há 3 min", "há 2 horas", "ontem", "há 9 dias".
export function ago(iso, nowMs = Date.now()) {
    const t = Date.parse(iso || "");
    if (!Number.isFinite(t)) return "";
    const s = Math.max(0, Math.round((nowMs - t) / 1000));
    if (s < 60) return `há ${s} s`;
    const m = Math.round(s / 60);
    if (m < 60) return `há ${m} min`;
    const h = Math.round(m / 60);
    if (h < 24) return h === 1 ? "há 1 hora" : `há ${h} horas`;
    const d = Math.round(h / 24);
    return d === 1 ? "ontem" : `há ${d} dias`;
}

// Whether two answers of the status say the same (useSyncStatus): the poll
// asks every 4 s and the status changes only when a pass runs or an action
// answers, so an answer like the last one keeps the old object and wakes
// nobody. The status is plain data (it comes over IPC); a key order that
// differs counts as a change, which only costs one render.
export function sameSyncStatus(a, b) {
    if (a === b) return true;
    if (!a || !b) return false;
    try {
        return JSON.stringify(a) === JSON.stringify(b);
    } catch {
        return false;
    }
}

// "NVI", "NVI e ACF", "NVI, ACF e AA" — with `article`, "a NVI e a ACF".
export function editionsList(names, article = false) {
    const words = names.map((n) => (article ? `a ${n}` : n));
    return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} e ${words[words.length - 1]}`;
}

// The Bible editions the church's other computers have and this one lacks
// (their computer.json, electron/sync.cjs; the text never travels). `here`:
// the editions installed on this computer. -> null when nothing is missing,
// else { elsewhere, missing, line } with the sentence Bíblia e músicas shows
// above its list ("Instalar aqui" downloads the missing ones).
export function biblesMissingHere(st, here) {
    const others = (st?.engine?.computers || []).filter((c) => !c.removed && c.verified !== false && Array.isArray(c.bibles) && c.bibles.length);
    if (!others.length) return null;
    const have = new Set((here || []).map((v) => String(v).toUpperCase()));
    const elsewhere = [...new Set(others.flatMap((c) => c.bibles))].sort();
    const missing = elsewhere.filter((v) => !have.has(v));
    if (!missing.length) return null;
    const where = others.length === 1 ? "no outro computador" : "nos outros computadores";
    const lack = `${missing.length === 1 ? "Falta" : "Faltam"} ${editionsList(missing, true)} aqui.`;
    // An edition of the church's own (installed from its file, not in the
    // list) never downloads: this computer needs the same file.
    const own = missing.filter((v) => !BIBLE_VERSIONS.some((x) => x.id === v));
    const ask = own.length ? ` ${own.length === 1 ? `A ${own[0]} é uma edição da igreja: instale-a` : `${editionsList(own)} são edições da igreja: instale-as`} com o mesmo arquivo, em Instalar uma edição própria…` : "";
    return { elsewhere, missing, own, line: `Instaladas ${where}: ${editionsList(elsewhere)}. ${lack}${ask}` };
}

// -- The church's Google account (Google Drive direto, PR 3; the owner's
// mockup "Sincronização · conta Google", 2026-10-26, marks G1–G5 = A) ------
//
// The page and the top bar's cloud read the same status. The church's
// account is the way in; a computer that synced by the shared folder before
// (PR 4 took it out) only shows the banner until someone enters there (G4).

// Whether this computer syncs at all (the Biblioteca's "parece repetida",
// the PDF pages' backfill, the Bíblia's "Falta a NVI aqui").
export function syncsHere(st) {
    return Boolean(st && st.paired && st.store === "drive");
}

const googleOf = (st) => st?.google || {};
// Google no longer takes the entry kept here: refused, sealed on another
// computer or Windows account, or the engine stopped on it.
const needsEntry = (st) => Boolean(googleOf(st).refused || googleOf(st).keyLost || st?.engine?.state === "auth");

// Which page Sincronização shows: "unavailable" (no desktop), "signing" (the
// browser is open on Google's page), "on" (the account, or its problems),
// "folder" (synced by the shared folder before PR 4: the banner, G4) or
// "none" (Entrar com Google).
export function googlePage(st) {
    if (!st || st.available === false) return "unavailable";
    const g = googleOf(st);
    if (g.signingIn) return "signing";
    if (st.store === "drive" && (g.signedIn || needsEntry(st))) return "on";
    if (st.folder && st.store !== "drive") return "folder";
    return "none";
}

// "1,2 GB", "640 MB", "15 GB".
export function bytesLabel(n) {
    const v = Number(n);
    if (!Number.isFinite(v) || v < 0) return "";
    const units = [["GB", 1e9], ["MB", 1e6], ["kB", 1e3]];
    for (const [u, size] of units) {
        if (v >= size) {
            const x = v / size;
            const text = x >= 10 ? String(Math.round(x)) : x.toFixed(1).replace(".", ",").replace(",0", "");
            return `${text} ${u}`;
        }
    }
    return `${Math.round(v)} bytes`;
}

// Above this share of the account the page and the cloud say the space is
// almost gone (board 4, C).
export const QUOTA_WARN = 0.9;

// Espaço da conta (G2 = A: always on screen). quota = googleStatus' { used,
// total, mine } (bytes; mine = the KERYX hidden folder): -> null while
// unknown, else the bar's two parts (in %) and the line under it.
export function quotaView(quota) {
    if (!quota || !Number.isFinite(Number(quota.used))) return null;
    const used = Math.max(0, Number(quota.used));
    const mine = Math.min(used, Math.max(0, Number(quota.mine) || 0));
    const total = Number(quota.total);
    if (!Number.isFinite(total) || total <= 0) {
        return { minePct: 0, otherPct: 0, warn: false, line: `O KERYX usa ${bytesLabel(mine)} · a conta não tem limite de espaço` };
    }
    const pct = (n) => Math.min(100, Math.round((n / total) * 1000) / 10);
    const free = Math.max(0, total - used);
    const warn = used / total >= QUOTA_WARN;
    return {
        minePct: pct(mine),
        otherPct: pct(used - mine),
        warn,
        line: `O KERYX usa ${bytesLabel(mine)} · o resto da conta (Gmail, Drive) usa ${bytesLabel(used - mine)} · ${bytesLabel(free)} livres de ${bytesLabel(total)}`,
        warnLine: warn ? `Restam ${bytesLabel(free)} de ${bytesLabel(total)}` : "",
    };
}
export const QUOTA_WARN_TEXT = "Vídeos novos podem parar de chegar aos outros computadores. Libere espaço na conta da igreja (Gmail, Drive) ou apague vídeos que não usa mais na Mídia.";

const changes = (n) => `${n} ${n === 1 ? "mudança" : "mudanças"}`;

// Andamento: -> { tone: "ok" | "wait" | "need" | "off", label, detail }.
// tone "need" = only someone here can fix it (enter again).
export function driveProgress(st, nowMs = Date.now()) {
    const e = st?.engine || {};
    const waiting = Number(st?.waiting) || 0;
    if (needsEntry(st)) return { tone: "need", label: "Parada", detail: `entre de novo com a conta da igreja${waiting ? ` · ${changes(waiting)} esperando` : ""}` };
    switch (e.state) {
        case "ok": {
            // The texts go and come; the files wait for room in the account.
            if (e.full) {
                const n = Number(e.unsentMedia) || 0;
                return { tone: "wait", label: "Não sincronizou", detail: `A conta do Google Drive da igreja está cheia${n ? ` · ${n} ${n === 1 ? "arquivo espera" : "arquivos esperam"} por espaço` : ""}` };
            }
            const sent = Number(st?.since?.sent) || 0;
            const bits = [e.lastOk || e.lastPass ? `última passagem ${ago(e.lastOk || e.lastPass, nowMs)}` : "", sent ? `${sent} ${sent === 1 ? "mudança enviada" : "mudanças enviadas"} desde que o KERYX abriu` : ""];
            return { tone: "ok", label: "Em dia", detail: bits.filter(Boolean).join(" · ") };
        }
        case "offline": return { tone: "wait", label: "Sem internet", detail: `${waiting ? `${changes(waiting)} esperando · ` : ""}tenta de novo sozinho` };
        case "removed": return { tone: "need", label: "Desconectado", detail: "entre de novo com a conta da igreja para voltar" };
        case "error": return { tone: "wait", label: "Não sincronizou", detail: e.error || "" };
        // Entered, but not yet joined with the account's key (Drive did not
        // answer the join, or the key changed there): the passes try again.
        case "unpaired":
        case "mismatch": return { tone: "wait", label: "Juntando com a conta", detail: "tenta de novo sozinho" };
        default: return { tone: "wait", label: "Começando…", detail: "" };
    }
}
export const OFFLINE_TEXT = "O culto não depende disso: tudo o que já está aqui funciona. Quando a internet voltar, o que mudou vai e vem.";

// A computer that has not synced for this long holds the cleanup of old
// files (electron/sync.cjs: every computer that counts must have read).
export const HOLD_DAYS = 14;

// Dispositivos conectados: this computer first, then the others. -> [{ pc,
// name, self, meta, stale, removed }].
export function deviceRows(st, nowMs = Date.now()) {
    if (!st) return [];
    const rows = [{ pc: st.pc, name: `${st.name || "Este computador"} (este computador)`, self: true, meta: [st.version ? `KERYX ${st.version}` : "", "agora"].filter(Boolean).join(" · "), stale: false, removed: false }];
    for (const c of st.engine?.computers || []) {
        if (c.verified === false) continue;
        const name = c.name || `Computador ${String(c.pc).slice(0, 4).toUpperCase()}`;
        if (c.removed) {
            rows.push({ pc: c.pc, name, self: false, meta: `${["desconectado", ago(c.removed.at, nowMs)].filter(Boolean).join(" ")} · volta quando alguém entrar nele com a conta`, stale: false, removed: true });
            continue;
        }
        const last = Math.max(Date.parse(c.seen || "") || 0, Date.parse(c.lastChange || "") || 0);
        const days = last ? (nowMs - last) / 86400000 : Infinity;
        if (days >= HOLD_DAYS) {
            const since = last ? `há ${Math.floor(days)} dias` : "faz tempo";
            rows.push({ pc: c.pc, name, self: false, meta: `sem sincronizar ${since} · segura a limpeza de arquivos antigos`, stale: true, removed: false });
            continue;
        }
        rows.push({ pc: c.pc, name, self: false, meta: [c.version ? `KERYX ${c.version}` : "", last ? `visto ${ago(new Date(last).toISOString(), nowMs)}` : ""].filter(Boolean).join(" · "), stale: false, removed: false });
    }
    return rows;
}

// What a file arriving is, by its name.
function fileKind(name) {
    const ext = String(name || "").toLowerCase().split(".").pop();
    if (["mp4", "mov", "m4v", "webm", "mkv", "avi"].includes(ext)) return "vídeo";
    if (["mp3", "wav", "m4a", "aac", "ogg", "flac"].includes(ext)) return "áudio";
    if (["jpg", "jpeg", "png", "webp", "gif", "bmp", "svg"].includes(ext)) return "imagem";
    if (ext === "pdf") return "apresentação";
    return "arquivo";
}

// The file coming now (status.arriving = { name, size, got }): its % or null.
export function arrivingPct(st) {
    const a = st?.arriving;
    if (!a || !(Number(a.size) > 0)) return null;
    return Math.max(0, Math.min(100, Math.floor((Number(a.got) / Number(a.size)) * 100)));
}

// The cloud's popover (board 6): -> { tone, label, when, text, act, rows }.
// act: "now" (Sincronizar agora), "retry" (Tentar agora), "signin" (Entrar
// com Google) or null; rows: [[label, value]], only for an account in step.
export function cloudView(st, nowMs = Date.now()) {
    const page = googlePage(st);
    const e = st?.engine || {};
    const waiting = Number(st?.waiting) || 0;
    if (page === "unavailable" || page === "none") return { tone: "off", label: "Sem conta", when: "", text: "Este computador não sincroniza. Entre com a conta Google da igreja para os computadores ficarem iguais.", act: page === "none" ? "signin" : null, rows: [] };
    if (page === "signing") return { tone: "wait", label: "Entrando…", when: "", text: "Termine a entrada no navegador: escolha a conta da igreja e permita o acesso à pasta do KERYX.", act: null, rows: [] };
    if (page === "folder") return { tone: "need", label: "Entre com a conta", when: "", text: "A sincronização agora é pela conta Google: a pasta de antes não é mais usada. Até entrar, este computador não sincroniza.", act: "signin", rows: [] };
    if (needsEntry(st)) return { tone: "need", label: "Entre de novo", when: "", text: "O Google não aceita mais a entrada deste computador. As mudanças daqui esperam.", act: "signin", rows: [] };
    if (e.state === "removed") return { tone: "need", label: "Desconectado", when: "", text: "Alguém desconectou este computador da sincronização. Nada foi apagado aqui. Para voltar, entre de novo com a conta da igreja.", act: "signin", rows: [] };
    if (e.state === "offline") return { tone: "wait", label: "Sem internet", when: "", text: `${waiting ? `${changes(waiting)} esperando. ` : ""}Tudo aqui funciona; ${waiting ? "elas vão" : "o que mudar vai"} quando a internet voltar.`, act: "retry", rows: [] };
    const prog = driveProgress(st, nowMs);
    const others = deviceRows(st, nowMs).filter((r) => !r.self && !r.removed);
    const late = others.filter((r) => r.stale)[0] || null;
    const pct = arrivingPct(st);
    const missing = Number(e.missingMedia) || 0;
    const coming = pct != null
        ? `${missing > 1 ? `${missing} arquivos` : `1 ${fileKind(st.arriving.name)}`} · ${pct} %`
        : missing ? `${missing} ${missing === 1 ? "arquivo" : "arquivos"}` : "nada";
    const rows = [
        ["Conta", googleOf(st).email || "—"],
        ["Internet", "conectado"],
        ["Esperando", waiting ? changes(waiting) : "nada a enviar"],
        ["Chegando", coming],
        ["Computadores", `${others.length + 1}${late ? ` · ${late.name} sem sincronizar` : ""}`],
    ];
    // busy: a pass runs or a file comes down now, so the cloud's dot pulses
    // (owner 2026-10-27; the status is polled, so a quick pass may slip by).
    const busy = Boolean(e.busy) || pct != null;
    const stuck = e.state === "error" || Boolean(e.full);
    return { tone: prog.tone, label: prog.label, when: e.lastOk || e.lastPass ? ago(e.lastOk || e.lastPass, nowMs) : "", text: stuck ? prog.detail : "", act: stuck ? "retry" : "now", rows, busy };
}

// The cloud's dot (G5 = A: always in the bar, grey with no account): green
// in step, amber waiting or without internet, red when someone here must act.
export function cloudTone(st) {
    return cloudView(st).tone;
}

// The problems the page shows above its rows (board 4), in this order:
// "auth" (A), "removed" (D), "account" (E, until É esta mesmo for that
// e-mail), "space" (C). Sem internet (B) is the Andamento row itself.
export function pageProblems(st, quota, keptEmail = "") {
    const out = [];
    if (googlePage(st) !== "on") return out;
    if (needsEntry(st)) out.push("auth");
    else if (st.engine?.state === "removed") out.push("removed");
    const email = String(googleOf(st).email || "");
    if (st.accountNew && email && email.toLowerCase() !== String(keptEmail || "").toLowerCase()) out.push("account");
    if (quotaView(quota)?.warn) out.push("space");
    return out;
}

// G1 = A: a computer that joins with songs merges at once, then one toast
// says how many came and how many went. pending = { at, before, email } kept
// when the entry finished (before = the songs here then). -> null (not yet:
// the first passes are still bringing rows), "drop" (nothing to say, or too
// late) or the sentence.
export const JOIN_WAIT_MS = 3 * 60 * 1000;
export function joinNote(pending, st, songsNow, nowMs = Date.now()) {
    if (!pending) return null;
    const at = Date.parse(pending.at || "");
    if (!Number.isFinite(at) || nowMs - at > 30 * 60 * 1000) return "drop";
    const e = st?.engine || {};
    const passed = e.state === "ok" && Date.parse(e.lastOk || e.lastPass || "") > at;
    const quiet = passed && !(Number(e.received?.applied) > 0);
    if (!quiet && nowMs - at < JOIN_WAIT_MS) return null;
    if (!passed) return null;
    const before = Math.max(0, Number(pending.before) || 0);
    const came = Math.max(0, (Number(songsNow) || 0) - before);
    if (!came && !before) return "drop";
    const n = (v) => `${v} ${v === 1 ? "música" : "músicas"}`;
    if (!came) return `Juntou com a conta da igreja: ${n(before)} ${before === 1 ? "foi" : "foram"} daqui.`;
    if (!before) return `Juntou com a conta da igreja: ${n(came)} ${came === 1 ? "veio" : "vieram"}.`;
    return `Juntou com a conta da igreja: ${n(came)} ${came === 1 ? "veio" : "vieram"} e ${before} ${before === 1 ? "foi" : "foram"} daqui.`;
}

// O que vai e o que fica, the Google page's one line each (board 1).
export const GOOGLE_GOES = "Vão: músicas, cultos, setlists, temas, fundos, mídia, avisos, Escola, pedidos.";
export const GOOGLE_STAYS = "Ficam aqui: as Bíblias instaladas e a versão em uso, as telas e saídas, os painéis do console.";
export const GOOGLE_TRAVEL_SUMMARY = "músicas, cultos, mídia vão; Bíblias e telas ficam";
