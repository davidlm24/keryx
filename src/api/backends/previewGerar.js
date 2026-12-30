// Configurações › Conexões › GERAR in the browser preview (dev only): there is
// no main process and never a real GERAR here, so the GERAR answers from
// made-up states, one per board of the mockup "KERYX · GERAR na mesa"
// (2026-11-18). The state is localStorage `keryx.preview.gerar`:
//   localStorage.setItem("keryx.preview.gerar", "precisa")
// The cultos the Chat finds there: `keryx.preview.gerar.cultos` = "dois" (the
// default: today and tomorrow), "um" or "nenhum".
// The cultos to choose from (op "agenda", as electron/gerarAgenda.cjs keeps
// them) are those and the samples below; "nenhum" empties them too.
// Conectar takes any code of the right shape ("RECUSA" in it = refused,
// "SEMNET" = no internet), Desconectar goes back to off.

const KEY = "keryx.preview.gerar";
export const PREVIEW_GERAR_STATES = ["sem-conexao", "conectado", "sem-contato", "precisa", "nao-preparado"];

const read = () => {
    try {
        const v = localStorage.getItem(KEY);
        return PREVIEW_GERAR_STATES.includes(v) ? v : "sem-conexao";
    } catch {
        return "sem-conexao";
    }
};
const write = (v) => { try { localStorage.setItem(KEY, v); } catch { /* private window */ } };
let receive = true;
let chosen = null;
const at = (days, h, m) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d.toISOString(); };
// Today at 10:00 (of this computer) and tomorrow at 18:30.
function cultos() {
    let which = "dois";
    try { which = localStorage.getItem(`${KEY}.cultos`) || which; } catch { /* private window */ }
    const list = [
        { id: "preview-culto-1", title: "Culto de exemplo da manhã", date: at(0, 10, 0), start_time: "10:00:00", end_time: "23:59:00", status: "confirmed" },
        { id: "preview-culto-2", title: "Culto de exemplo da noite", date: at(1, 18, 30), start_time: "18:30:00", end_time: "20:30:00", status: "confirmed" },
    ].slice(0, { nenhum: 0, um: 1 }[which] ?? 2);
    return { list, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, chosen, skew: 0 };
}
// The cases a list of cultos has to show: two of one name on one day, one with
// no hour, one not published, one cancelled and one that ends after midnight.
function agenda() {
    if (!["conectado", "sem-contato", "precisa"].includes(read())) return null;
    const near = cultos();
    const more = !near.list.length ? [] : [
        { id: "preview-culto-3", title: "Culto de celebração", date: at(3, 10, 0), start_time: "10:00", end_time: "12:00" },
        { id: "preview-culto-4", title: "Culto de celebração", date: at(3, 18, 30), start_time: "18:30", end_time: "20:30", location: "Salão" },
        { id: "preview-culto-5", title: "Reunião de oração", date: at(5, 15, 42), start_time: null, end_time: null },
        { id: "preview-culto-6", title: "Culto de jovens", date: at(6, 19, 0), start_time: "19:00", end_time: null, status: "planning" },
        { id: "preview-culto-7", title: "Culto de ensino", date: at(8, 20, 0), start_time: "20:00", end_time: "21:30", status: "cancelled" },
        { id: "preview-culto-8", title: "Vigília", date: at(10, 22, 0), start_time: "22:00", end_time: "00:30" },
    ];
    const list = [...near.list.map((e) => ({ ...e, status: "published" })), ...more].map((e) => ({ location: "Templo", series_id: null, created_at: "2026-01-01T12:00:00Z", status: "published", ...e }));
    return { list, tz: near.tz, from: "https://gerar.preview", at: ago(90) };
}
const listeners = new Set();
const agendaListeners = new Set();
const ago = (s) => new Date(Date.now() - s * 1000).toISOString();

function status(state = read()) {
    const device = { id: "preview-device", name: "PC do som" };
    const base = { configured: true, device: null, receive, linkedAt: null, lastSeen: null, needs: null, error: null, safe: true, preview: true };
    switch (state) {
        case "nao-preparado": return { ...base, configured: false, state: "off" };
        case "conectado": return { ...base, state: "on", device, linkedAt: ago(86400), lastSeen: ago(12), library: receive ? { count: 132, at: ago(120) } : null, cultos: cultos() };
        case "sem-contato": return { ...base, state: "offline", device, linkedAt: ago(86400), lastSeen: ago(1800), error: "unreachable", cultos: cultos() };
        case "precisa": return { ...base, state: "needs", device, linkedAt: ago(86400), lastSeen: ago(7200), needs: { reason: "revoked", at: ago(600) } };
        default: return { ...base, state: "off" };
    }
}
const told = () => {
    const [s, a] = [status(), agenda()];
    for (const l of listeners) l(s);
    for (const l of agendaListeners) l(a);
};
const fail = (message, status, code) => ({ error: { message, status, code } });

export function previewGerarOnStatus(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function previewGerarOnAgenda(listener) {
    agendaListeners.add(listener);
    return () => agendaListeners.delete(listener);
}

export async function previewGerarCall(op, args = {}) {
    switch (op) {
        case "status": return { data: status() };
        case "agenda": return { data: agenda() };
        case "link": {
            const code = String(args.code || "").toUpperCase().replace(/\s+/g, "");
            await new Promise((r) => setTimeout(r, 900));
            if (code.includes("SEMNET")) return fail("Sem internet agora. O código continua valendo até vencer.", 503, "offline");
            if (code.includes("RECUSA")) return fail("Código inválido ou vencido. Peça outro no GERAR.", 401, "invalid");
            if (!/^[A-Z2-9]{3}-?[A-Z2-9]{3}$/.test(code)) return fail("Digite o código de 6 letras e números que o GERAR mostrou.", 400, "invalid");
            receive = true;
            write("conectado");
            told();
            return { data: status() };
        }
        case "forget": write("sem-conexao"); told(); return { data: status() };
        case "setReceive": receive = Boolean(args.on); told(); return { data: status() };
        case "check": return { data: status() };
        case "retryFile": return read() === "conectado" ? { data: { state: "gone" } } : fail("Este computador não está conectado ao GERAR.", 409, "needs");
        case "culto": chosen = args.id || null; told(); return { data: status() };
        case "push": return { data: { queued: ["conectado", "sem-contato"].includes(read()) } };
        default: return fail(`Operação desconhecida: ${op}.`, 400);
    }
}
