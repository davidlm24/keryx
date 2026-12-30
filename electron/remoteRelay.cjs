// Controle remoto: the phone's commands on their way to the console
// (electron/lan.cjs checked them; the console runs them as its own keys would,
// remoteRunner.js) and its answers back.
//
// With the console down (its page crashed, stopped answering, is opening
// again or is on its error page) nobody would answer, and the phone waited
// 3 s for a "não respondeu" with the wrong thing on the projector. Then, and
// only then, what takes off or covers runs right here, on the live state main
// holds (owner's mark 4 of 2026-12-22 = A): Encerrar, Tela preta, Logo,
// Limpar, Tirar o aviso and Travar, from the Controle alone. Nothing new goes
// on air by this way, and everything else is told at once to try again.
//
// Pure but for what it is given (tested: remoteRelay.test.cjs).
const PROTOCOL = require("../shared/remoteProtocol.json");
const { remoteReads, relayRole } = require("./lan.cjs");

// Past the longest wait lan.cjs gives (8 s for the Bíblia).
const FORGET_MS = 10000;
const M = PROTOCOL.messages;
const busy = (message) => ({ ok: false, message, status: 503, code: "busy" });
const done = (message, data) => ({ ok: true, message, ...(data ? { data } : {}) });

// Tela preta and Logo: `on` as given, else the other way (a version 1 page).
const cover = (mode, word) => (live, { on }) => {
    const is = live.get().screen === mode;
    const turnOn = on === undefined ? !is : on;
    if (turnOn !== is) live.call("screen.set", { mode: turnOn ? mode : "show" });
    return done(`Celular: ${word} ${turnOn ? "ligado" : "desligado"}.`);
};
// What each one does to the live state, said as remoteRunner.js says it.
const DIRECT = {
    end: (live) => { live.call("clear"); return done("Projeção encerrada.", { undo: false }); },
    black: cover("black", "Tela preta"),
    logo: cover("logo", "Logo"),
    clear: (live) => { live.call("text.clear"); return done("Celular: limpou o texto."); },
    alertClear: (live) => {
        if (!live.get().alert) return { ok: false, message: "Nenhum aviso rápido no ar.", status: 409, code: "nothing" };
        live.call("alert.clear");
        return done("Celular: tirou o aviso rápido.");
    },
    // Travar only: Destravar waits for the console.
    lock: (live, { locked }) => {
        if (!locked) return null;
        live.call("screens.lock", { locked: true });
        return done("Celular: telas travadas.");
    },
};

//   live       () => electron/live.cjs' live state
//   send       (command) => whether the console's window is there to take it
//   log, now   injected in the tests
function createRemoteRelay({ live, send, log = () => {}, now = Date.now }) {
    const pending = new Map(); // id -> resolve
    let seq = 0;
    // The console's page listens (useRemote.js, told by preload.cjs), and
    // Windows does not say it stopped answering.
    let listening = false;
    let hung = false;
    let acted = false;
    // It goes down now: what a phone does until it is back is told once.
    const falls = () => { if (listening && !hung) acted = false; };

    // The console's own answer to a command.
    function answer(reply = {}) {
        const resolve = pending.get(reply.id);
        if (!resolve) return;
        pending.delete(reply.id);
        resolve({ ok: Boolean(reply.ok), message: typeof reply.message === "string" ? reply.message.slice(0, 200) : "", status: Number(reply.status) || undefined, code: typeof reply.code === "string" ? reply.code : undefined, data: reply.data });
    }

    function direct(action, args, role) {
        if (role !== "control" || !Object.hasOwn(DIRECT, action) || !live()) return null;
        try {
            const reply = DIRECT[action](live(), args || {});
            if (reply?.ok) acted = true;
            return reply;
        } catch (err) {
            return { ok: false, message: err.message, status: err.status || 500 };
        }
    }

    const command = (action, args, meta = {}) => new Promise((resolve) => {
        const role = relayRole(meta.role);
        // Nobody's command: neither the console nor the exception sees it.
        if (!role) {
            log(`[keryx-remote] ${action} recusado: papel desconhecido`);
            return resolve({ ok: false, message: M.forbidden, status: PROTOCOL.codes.forbidden, code: "forbidden" });
        }
        const down = !listening || hung;
        const id = ++seq;
        // Reads (state every few seconds, the library) are not logged.
        if (!remoteReads(action)) log(`[keryx-remote] ${action} de ${String(meta.ip || "").replace(/^::ffff:/, "")}${role === "team" ? " (equipe)" : role === "pulpit" ? " (púlpito)" : ""}${down ? " (sem o console)" : ""}`);
        if (down) {
            const reply = direct(action, args, role);
            return resolve(reply || busy(M.restarting));
        }
        pending.set(id, resolve);
        setTimeout(() => pending.delete(id), FORGET_MS).unref();
        // v: the phone's protocol version (1 = an old page; state answers it in its shape).
        // role: the code that signed it in (lan.cjs checked it may run this).
        // at: when it was sent, so a page that hung and woke up drops it (remoteRunner.js).
        if (send({ id, action, args, v: meta.v || 1, role, at: now() })) return undefined;
        pending.delete(id);
        return resolve(direct(action, args, role) || busy(M.consoleClosed));
    });

    return {
        command,
        answer,
        // The page began or stopped listening (its mount, its error page).
        listening(on) { if (!on) falls(); listening = Boolean(on); if (listening) hung = false; },
        hung(on) { if (on) falls(); hung = Boolean(on); },
        // The page is gone: crashed, or opening again.
        gone() { falls(); listening = false; hung = false; },
        // Whether a phone changed the screens since the console went down (asked once).
        acted() { const was = acted; acted = false; return was; },
    };
}

module.exports = { createRemoteRelay };
