// KERYX no celular · Aparelhos (owner 2026-11-08, marks M1–M5 = A): the
// words of the Controle card's list and of the pairing dialog. The phones paired
// by QR come from network info().devices (electron/phoneDevices.cjs); the
// phones that typed the code are the live streams with no device.

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// The paired phones of the card, connected first, then the most recent: the
// Controle's and the Púlpito's (owner 2026-11-30, quadro 4 = C: it has no code
// of its own and lives there).
export function devicesOf(info) {
    return (info?.devices || []).filter((d) => d.role === "control" || d.role === "pulpit")
        .sort((a, b) => Number(Boolean(b.online)) - Number(Boolean(a.online)) || String(b.lastSeen).localeCompare(String(a.lastSeen)));
}

// The phones that entered by typing the Controle's code (connected now).
export function codePhonesOf(info) {
    return (info?.clients || []).filter((cl) => cl.screen === "/Remote" && cl.role === "control" && !cl.deviceId);
}

// "conectado agora", else when it was seen: "visto há 5 min", "há 3 h",
// "ontem", "há 6 dias".
export function seenWords(device, now = Date.now()) {
    if (device?.online) return "conectado agora";
    const at = Date.parse(device?.lastSeen || "");
    if (!Number.isFinite(at)) return "ainda não visto";
    const ago = Math.max(0, now - at);
    if (ago < MIN) return "visto agora";
    if (ago < HOUR) return `visto há ${Math.floor(ago / MIN)} min`;
    if (ago < DAY) return `visto há ${Math.floor(ago / HOUR)} h`;
    if (ago < 2 * DAY) return "visto ontem";
    return `visto há ${Math.floor(ago / DAY)} dias`;
}

// The line under the list: "Pelo código · 1 · 192.168.0.23" / "· nenhum".
export function codeLine(phones) {
    const list = phones || [];
    return list.length ? `Pelo código · ${list.length} · ${list.map((p) => p.ip).join(", ")}` : "Pelo código · nenhum agora";
}

// The dialog's countdown: "4:52".
export function countdown(expires, now = Date.now()) {
    const s = Math.max(0, Math.ceil((expires - now) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// The invite's message (owner 2026-11-08, N9 = A): which side, that it opens
// on the church Wi-Fi, until when it is good and for how many phones. The
// link is the computer's address (info.urls, never window.location) and
// the ticket's path.
export function inviteText({ role, link, expires }) {
    const d = new Date(expires);
    const two = (n) => String(n).padStart(2, "0");
    const when = Number.isNaN(d.getTime()) ? "" : `${two(d.getDate())}/${two(d.getMonth() + 1)}, ${two(d.getHours())}:${two(d.getMinutes())}`;
    const side = role === "pulpit" ? "Púlpito (o slide no ar e o próximo, para quem prega)" : "Controle (o controle remoto das telas)";
    return `Entre no KERYX como ${side}. Abra no Wi-Fi da igreja:\n${link}\nO link vale${when ? ` até ${when}` : " 24 horas"} e serve para um celular.`;
}
// WhatsApp's share link with the message (it opens in the system's browser).
export const whatsappUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
