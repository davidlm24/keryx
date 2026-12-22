// Activating a culto is one click and changes the list on every computer of
// the church (User.active_service_id, useActiveService.js), so its toast has
// Desfazer (audit UX-014): the one active before, while the pointer is still
// where this click left it — never over what another computer activated since. Its
// button only: Ctrl+Z's `undo` is the air's, and with it this toast took the
// place of Esc's (toastQueue.js).
// Pure: tested in activateCulto.test.mjs.
import { isConsoleSetlist } from "./consoleSetlist.js";

export const cultoName = (s) => `“${s?.title || "Culto sem nome"}”`;

// service: a culto, or null for the shared Setlist. now(): the pointer now;
// write(id): moves it; read(id): that culto's row, or null; say(text, action).
// undo false: there is nothing to go back to (the culto was deleted).
// -> whether the pointer is where it was asked.
export async function activateCulto(service, { now, write, read, say, undo = true }) {
    const id = service && !isConsoleSetlist(service) ? service.id : "";
    const before = now();
    if (id === before) return true;
    try {
        await write(id);
    } catch (err) {
        say(err?.message || "Não foi possível trocar o culto.");
        return false;
    }
    const back = async () => {
        if (now() !== id) { say("O culto ativo já mudou."); return; }
        const was = before ? await read(before).catch(() => null) : null;
        if (before && !was) { say("O culto anterior não existe mais."); return; }
        await activateCulto(was, { now, write, read, say, undo: false });
    };
    say(id ? `${cultoName(service)} ativado em todos os computadores.` : "De volta à Setlist em todos os computadores.",
        undo ? { label: "Desfazer", run: back } : null);
    return true;
}
