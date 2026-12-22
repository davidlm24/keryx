// Turns the network-screen server (lan.cjs) on and off from Settings and
// remembers it. Off until the operator enables it: listening on the church
// Wi-Fi is a choice, and Windows asks for firewall permission the first time.

const crypto = require("node:crypto");
const fs = require("node:fs");
const { createLanServer, lanAddresses, NETWORK_SCREENS } = require("./lan.cjs");
const { createFirewall } = require("./firewall.cjs");
const { createDevices } = require("./phoneDevices.cjs");
const { createScreens } = require("./screenDevices.cjs");

const SETTINGS_KEY = "network";
const DEFAULT_PORT = 7701;
const PIN = /^\d{4,8}$/;

// The controle remoto's code: six digits from the system's random source.
const newRemoteCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");
const newRemoteSecret = () => crypto.randomBytes(32).toString("hex");

// The steps of one press, every one of them: a save the disk refuses is in
// memory all the same (settings.cjs), so the phones it shuts out leave now,
// at the first press, and the operator hears the error after it (EXT-003).
function each(...steps) {
    let refused = null;
    for (const step of steps) {
        try { step(); } catch (err) { refused = refused || err; }
    }
    if (refused) throw refused;
}
// The same for a press that opens: `then` waits for the next press when the
// settings file was read only inside the first step (503, settings.cjs). Its
// own values are in force, and none of the rest of a refused press may open a
// door over them (Celulares off keeps each door's own switch on).
function opening(first, then) {
    let late = false;
    each(() => { try { first(); } catch (err) { late = err.status === 503; throw err; } }, () => { if (!late) then(); });
}

// When this KERYX was built: a clock before it is wrong (seenClock.cjs).
function builtAt() {
    try { return fs.statSync(process.execPath).mtimeMs; } catch { return 0; }
}

// The bell's note when wrong codes closed a sign-in (lan.cjs, SEC-006).
const WRONG_CODES = {
    phones: { title: "Muitos códigos errados no KERYX no celular", body: "Por 10 minutos ninguém entra digitando o código; quem já entrou continua. Se não foi alguém da equipe, troque o código em Configurações › Conexões.", action: "settings:conexoes" },
    pin: { title: "Muitos PINs errados nas telas na rede", body: "Por 10 minutos nenhuma tela entra digitando o PIN; as conectadas continuam. Se não foi alguém da igreja, gere um PIN novo em Configurações › Telas na rede.", action: "settings:rede" },
};

function createNetwork({ store, live, settings, distDir, mediaDir, bundledDir, logger, port, onRemote = null, onClients, notify = () => {}, createServer = createLanServer }) {
    if (port === undefined || Number.isNaN(port)) port = DEFAULT_PORT;
    const config = () => {
        const saved = settings.get(SETTINGS_KEY, {}) || {};
        // The secret signs the PIN cookie; a new one is made once and kept.
        if (!saved.secret) {
            const withSecret = { ...saved, secret: crypto.randomBytes(32).toString("hex") };
            // Kept in memory when the disk refuses it: a phone asking for the
            // page is no reason to fail.
            try { settings.set(SETTINGS_KEY, withSecret); } catch (err) { logger.warn(`[keryx-network] ${err.message}`); }
            return withSecret;
        }
        return saved;
    };
    const save = (patch) => settings.set(SETTINGS_KEY, { ...config(), ...patch });

    const floor = builtAt();
    // The phones paired by QR ("network".devices, this computer's alone).
    const devices = createDevices({
        floor,
        load: () => config().devices || [], save: (rows) => save({ devices: rows }),
        // Invite links (N9): only their hash, kept so a link outlives a restart.
        loadInvites: () => config().invites || [], saveInvites: (rows) => save({ invites: rows }),
        log: (m) => logger.warn(m),
    });
    // The screens on the network by their own id ("network".screens, this
    // computer's alone): their names and the page chosen for each (R1–R3).
    const screens = createScreens({
        floor,
        load: () => config().screens || {}, save: (map) => save({ screens: map }),
        pages: NETWORK_SCREENS.map((s) => s.path),
        log: (m) => logger.warn(m),
    });
    const lan = createServer({ distDir, mediaDir, bundledDir, store, live, getConfig: () => config(), devices, screens, onRemote, onClients, log: (m) => logger.warn(m), onWrongCodes: (which) => notify({ key: `wrong-codes:${which}`, kind: "warn", ...WRONG_CODES[which] }) });
    // Whether Windows lets the phones in on this network (firewall.cjs).
    const firewall = createFirewall({ log: (m) => logger.warn(m) });
    // The controle remoto's settings ("network".remote): on/off, its code and
    // the key that signs the phones' cookie.
    const remote = () => config().remote || {};
    const saveRemote = (patch) => save({ remote: { ...remote(), ...patch } });
    // The Equipe's ("network".team, Rodada Q): the same shape, its own code
    // and key. The two codes are never the same (the code decides the role).
    const team = () => config().team || {};
    const saveTeam = (patch) => save({ team: { ...team(), ...patch } });
    const codeOtherThan = (other) => { let code; do code = newRemoteCode(); while (code === other); return code; };
    const openRemote = () => saveRemote({ enabled: true, code: remote().code || codeOtherThan(team().code), secret: remote().secret || newRemoteSecret() });
    const openTeam = () => saveTeam({ enabled: true, code: team().code || codeOtherThan(remote().code), secret: team().secret || newRemoteSecret() });
    // "KERYX no celular" (owner 2026-10-27): one main switch ("network".phones)
    // over the two doors, each keeping its own. Never set = on, so a church
    // from before keeps its doors; shown on only while a door is open.
    const phonesOn = () => config().phones?.enabled !== false && Boolean(remote().enabled || team().enabled);
    const savePhones = (enabled) => save({ phones: { enabled } });
    const openWhenNone = () => { if (!remote().enabled && !team().enabled) opening(openRemote, openTeam); };
    // The steps that close these doors' open connections (each).
    const shut = (...roles) => roles.map((role) => () => lan.dropRemotes(role));
    let lastError = "";

    async function start() {
        try {
            const { port: bound } = await lan.start({ port, host: "0.0.0.0" });
            lastError = "";
            logger.info(`[keryx-lan] telas na rede ligadas na porta ${bound}`);
        } catch (err) {
            lastError = err.code === "EADDRINUSE"
                ? `A porta ${port} já está em uso por outro programa.`
                : `Não foi possível ligar as telas na rede: ${err.message}`;
            logger.error(`[keryx-lan] ${lastError}`);
        }
    }

    function info() {
        const { enabled, pin } = config();
        const running = lan.running();
        const boundPort = lan.port();
        return {
            enabled: Boolean(enabled),
            running,
            port: boundPort || port,
            hasPin: Boolean(pin),
            phones: { enabled: phonesOn() },
            // Never the code itself (revealRemoteCode, on demand).
            remote: { enabled: Boolean(remote().enabled), hasCode: Boolean(remote().code) },
            team: { enabled: Boolean(team().enabled), hasCode: Boolean(team().code) },
            error: lastError,
            urls: running ? lanAddresses().map((a) => ({ name: a.name, url: `http://${a.address}:${boundPort}` })) : [],
            clients: lan.clients(),
            // Aparelhos: the paired phones, connected now or not (never a key).
            devices: (() => { const now = new Set(lan.clients().map((cl) => cl.deviceId).filter(Boolean)); return devices.list().map((d) => ({ ...d, online: now.has(d.id) })); })(),
            screens: lan.screens ? lan.screens() : lan.NETWORK_SCREENS,
        };
    }

    return {
        info,
        async startIfEnabled() {
            if (config().enabled) await start();
        },
        stop: () => { devices.flush(); screens.flush(); lan.stop(); },
        ops: {
            info: async () => info(),
            // The first time ever, a PIN is made with it (owner 2026-12-22, mark
            // 35c = A); a church that already chose — on or off, a PIN of its
            // own or none — keeps what it has.
            setEnabled: async (_event, enabled) => {
                const was = config();
                const first = Boolean(enabled) && was.enabled === undefined && was.pin === undefined;
                try { save({ enabled: Boolean(enabled), ...(first ? { pin: newRemoteCode() } : {}) }); } finally {
                    // What is in force now, the save refused or not (EXT-003).
                    if (!config().enabled) {
                        lan.stop();
                        lastError = "";
                        logger.info("[keryx-lan] telas na rede desligadas");
                    } else if (enabled) await start();
                }
                return info();
            },
            // The main switch: off signs every phone out and keeps each door's
            // choice and code; on opens both doors when neither was open.
            setPhones: async (_event, enabled) => {
                if (enabled) opening(() => savePhones(true), openWhenNone);
                else each(() => savePhones(false), ...shut("control", "pulpit", "team"));
                logger.info(`[keryx-lan] KERYX no celular ${enabled ? "ligado" : "desligado"}`);
                return info();
            },
            // Controle remoto: on (a code and a key are made the first time),
            // off, a new code, Desconectar todos (a new key) — each signs the
            // phones out but turning it on. On turns the main switch on too.
            setRemote: async (_event, enabled) => {
                if (enabled) opening(openRemote, () => savePhones(true));
                else each(() => saveRemote({ enabled: false }), ...shut("control", "pulpit"));
                logger.info(`[keryx-lan] controle remoto ${enabled ? "ligado" : "desligado"}`);
                return info();
            },
            // A new code signs out the phones that typed the old one; the
            // phones paired by QR stay (M1 = A: the code is for newcomers).
            newRemoteCode: async () => { each(() => saveRemote({ code: codeOtherThan(team().code), secret: newRemoteSecret() }), ...shut("control")); return info(); },
            // Desconectar todos: the paired phones go too (the panic button).
            // The Púlpitos are the Controle's card's too: they go with it.
            disconnectRemotes: async () => { each(() => saveRemote({ secret: newRemoteSecret() }), () => devices.removeRole("control"), () => devices.removeRole("pulpit"), ...shut("control", "pulpit")); return info(); },
            revealRemoteCode: async () => ({ code: remote().code || "" }),
            // The Equipe (Rodada Q): the same four, on its own code and key;
            // changing one never signs the other's phones out.
            setTeam: async (_event, enabled) => {
                if (enabled) opening(openTeam, () => savePhones(true));
                else each(() => saveTeam({ enabled: false }), ...shut("team"));
                logger.info(`[keryx-lan] equipe ${enabled ? "ligada" : "desligada"}`);
                return info();
            },
            newTeamCode: async () => { each(() => saveTeam({ code: codeOtherThan(remote().code), secret: newRemoteSecret() }), ...shut("team")); return info(); },
            disconnectTeam: async () => { each(() => saveTeam({ secret: newRemoteSecret() }), () => devices.removeRole("team"), ...shut("team")); return info(); },
            // Conectar um aparelho… (owner 2026-11-08): a ticket for one door,
            // its link for the QR (the console puts the address in front),
            // what became of it, and the paired phones' Renomear/Desconectar.
            pairStart: async (_event, { role, invite = false } = {}) => {
                // The Púlpito pairs from the Controle's card (no code of its own).
                const door = role === "team" ? "team" : role === "control" || role === "pulpit" ? "remote" : "";
                if (!door) throw Object.assign(new Error("Porta desconhecida."), { status: 400 });
                if (!(config().phones?.enabled !== false && (door === "team" ? team() : remote()).enabled)) {
                    throw Object.assign(new Error(door === "team" ? "Ligue a Equipe primeiro." : "Ligue o Controle primeiro."), { status: 409 });
                }
                const t = devices.ticket(role, { invite: Boolean(invite) });
                return { ticket: t.ticket, role: t.role, expires: t.expires, invite: Boolean(t.invite), path: `/lan/pair?t=${t.ticket}` };
            },
            pairStatus: async (_event, { ticket } = {}) => devices.status(ticket),
            pairCancel: async (_event, { ticket } = {}) => { devices.cancel(ticket); return { ok: true }; },
            renameDevice: async (_event, { id, name } = {}) => { devices.rename(String(id || ""), name); return info(); },
            // A screen on the network (R1–R3): the page it shows, chosen here
            // (it goes there now and whenever it connects again), and its name.
            screenShow: async (_event, { id, path } = {}) => {
                const told = lan.navigate(String(id || ""), String(path || ""));
                if (told === null) throw Object.assign(new Error("Esta tela não pode mostrar essa página."), { status: 400 });
                return { ...info(), told };
            },
            screenRename: async (_event, { id, name } = {}) => {
                if (!screens.rename(String(id || ""), name)) throw Object.assign(new Error("Tela desconhecida."), { status: 400 });
                return info();
            },
            removeDevice: async (_event, { id } = {}) => {
                const key = String(id || "");
                const d = devices.list().find((x) => x.id === key);
                each(() => devices.remove(key), () => lan.dropDevice(key));
                if (d) logger.info(`[keryx-lan] aparelho desconectado: ${d.name}`);
                return info();
            },
            revealTeamCode: async () => ({ code: team().code || "" }),
            // KERYX no celular's firewall line (owner 2026-10-30, F = A):
            // read when the section opens; the rule is added only from the
            // operator's click, elevated (Windows asks).
            firewall: async () => firewall.check(),
            allowFirewall: async () => firewall.allow(),
            // The PIN itself, on demand (Mostrar PIN): only the console asks
            // (keryx:network is a trusted channel); info() never carries it.
            revealPin: async () => ({ pin: config().pin || "" }),
            // An empty PIN removes it. Changing it signs every screen out.
            setPin: async (_event, pin) => {
                const value = String(pin || "").trim();
                if (value && !PIN.test(value)) {
                    throw Object.assign(new Error("O PIN deve ter de 4 a 8 números."), { status: 400 });
                }
                const was = config().pin || "";
                // Even when the disk refused the save: the PIN kept in memory
                // is the one in force (settings.cjs), and trying again would
                // find nothing changed.
                try { save({ pin: value }); } finally { if (value && value !== was && config().pin === value) lan.dropScreens(); }
                return info();
            },
        },
    };
}

module.exports = { createNetwork, DEFAULT_PORT };
