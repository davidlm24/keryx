import { chooseSongVersion } from "@/components/console/chooseSongVersion";
// What changes the culto's list and its rows, for whichever window holds
// the Setlist: the console (Console.jsx) and a Setlist, Painel or Biblioteca
// in a window of its own (PanelPage.jsx, "Painéis em janela", owner
// 2026-11-09). Every write goes through the store, so every window sees it;
// nothing here is the console's own state (its Prévia, its log, the
// Autoplay's countdown stay there).
//
// say: the window's toast. serviceId / service / items: the list
// on screen (useActiveService + useRundown). pickFromLibrary: the background
// library of that window (Camadas' Fundo pencil).
import { useCallback, useEffect, useRef } from "react";
import { keryx } from "@/api/keryxClient";
import { mediaFromYouTube } from "@/lib/mediaImport";
import { getPrefs } from "@/hooks/useUser";
import { serviceFundo } from "@/lib/console/defaultFundo";
import { backgroundFields, fundoSaid } from "@/lib/console/serviceLook";
import { CONSOLE_KIND, consoleSetlistOf, consoleSetlistRow, copyItems } from "@/lib/console/consoleSetlist";
import { AUTOPLAY_SAY, gapLabel } from "@/lib/console/autoplay";
import { newServiceDefaults, itemDuration } from "@/lib/console/serviceDefaults";
import { stageItem } from "@/lib/console/setlist";
import { addSlot, addedAt } from "@/lib/console/setlistAdd";

export function useSetlistWrites({ say, serviceId, service, items, pickFromLibrary, afterId = null }) {
    // Where a new item enters (Fase B, owner's pick A; setlist.js addSlot):
    // after the Setlist item in the Prévia (`afterId`), else at the end; and
    // what the toast says about it (the culto's name, "" on the shared Setlist).
    const listName = service && service.service_type !== CONSOLE_KIND ? service.title || "Culto sem nome" : "";
    const whereAt = useCallback((at) => ({ items, at, list: listName }), [items, listName]);
    // What asks something first (the library, a section's name, a passage to
    // read) writes in the list that is active once it is answered: another
    // computer may have changed the culto meanwhile (audit DEZ-401).
    const late = useRef(null);
    // The list in hand: the active culto, else the shared Setlist, made the
    // first time anything needs it (an item, the Autoplay, the notes, a
    // pedido). The daily draft "Setlist de dd/mm" is gone (U5 = A). One
    // making at a time: what asks meanwhile waits for the same row.
    const making = useRef(null);
    useEffect(() => { if (serviceId) making.current = null; }, [serviceId]);
    const ensureService = useCallback(async () => {
        if (serviceId) return serviceId;
        making.current ||= (async () => {
            const there = consoleSetlistOf(await keryx.entities.Service.filter({ service_type: CONSOLE_KIND }));
            return there ? there.id : (await keryx.entities.Service.create(consoleSetlistRow())).id;
        })().catch((err) => { making.current = null; throw err; });
        return making.current;
    }, [serviceId]);

    // "Autoplay" (the Setlist's footer): the culto's switch.
    const setAutoplay = useCallback(async (on) => {
        try {
            const sid = serviceId || await ensureService();
            await keryx.entities.Service.update(sid, { autoplay: Boolean(on) });
            say(on ? AUTOPLAY_SAY.on : AUTOPLAY_SAY.off);
        } catch (err) { say(err?.message || "Não foi possível salvar."); }
    }, [serviceId, ensureService, say]);
    // The pause before the next item (Service.autoplay_gap; null = the
    // church's, Configurações › Culto): the footer's "5s" beside Autoplay.
    const setAutoplayGap = useCallback(async (s) => {
        try {
            const sid = serviceId || await ensureService();
            await keryx.entities.Service.update(sid, { autoplay_gap: s });
            say(s == null ? "Pausa entre itens: a de Configurações › Culto." : `Pausa entre itens: ${gapLabel(s).toLowerCase()}.`);
        } catch (err) { say(err?.message || "Não foi possível salvar."); }
    }, [serviceId, ensureService, say]);

    // Today's papel de parede, the ONE live door (Rodada B 2026-10-14,
    // "Papel de parede × Tema"): Camadas' Fundo pencil and Planejar o culto
    // call this. The library picks it, saved as the service's background;
    // the console's papel de parede effect then sends background.default —
    // and background.set with nothing on air — so the screen follows at once.
    const pickServiceFundo = useCallback(async () => {
        const before = serviceFundo(service);
        const r = await pickFromLibrary({ accept: ["image", "video", "generator", "color"], title: service ? "Papel de parede do culto" : "Papel de parede de hoje", value: before || null, allowNone: Boolean(before), noneLabel: "Sem papel de parede próprio (o de qualquer outro culto)" });
        if (!r || (!r.spec && !r.none)) return;
        try {
            const now = late.current;
            const row = await keryx.entities.Service.update(await now.ensureService(), backgroundFields(r.none ? null : r.spec));
            say(fundoSaid(row || now.service, service, r.none));
        } catch (err) { say(err?.message || "Não foi possível salvar o papel de parede."); }
    }, [service, pickFromLibrary, say]);

    // The Notas tab's free notes (Service.operator_notes). With no service the
    // first save starts the list, once: saves made while it is being created
    // wait for it.
    const notesDraft = useRef(null);
    useEffect(() => { if (serviceId) notesDraft.current = null; }, [serviceId]);
    const saveOperatorNotes = useCallback(async (text) => {
        try {
            const sid = serviceId || await (notesDraft.current ||= ensureService());
            await keryx.entities.Service.update(sid, { operator_notes: text });
        } catch (err) { say(err?.message || "Não foi possível salvar as notas."); throw err; }
    }, [serviceId, ensureService, say]);

    // Library items dropped on the Setlist: ServiceItems at that position, in
    // the order they came (several marked rows dragged together, Rodada O2),
    // the rows below renumbered once and one toast.
    // -> { added: titles, left, error? } (the controle remoto's setlist.add
    // reads it; silent: no toast, the runner says it). extra: fields every
    // item made also gets (a pedido's who sings and note, Rodada Q S13/S15);
    // a stage's own `extra` (a pedido dragged in, withPedido) goes on its item.
    // `end`: at the end whatever the Prévia holds (the controle remoto, whose
    // operator does not see the console's Prévia).
    const addStageToSetlist = useCallback(async (given, index, how = {}) => {
        const { silent = false, extra = {}, end = false } = how;
        const tell = silent ? () => {} : say;
        const stages = (Array.isArray(given) ? given : [given]).filter(Boolean);
        let asked = false;
        for (let i = 0; i < stages.length; i++) {
            if (!stages[i].versions) continue;
            const choice = await chooseSongVersion(stages[i]);
            if (!choice) return { added: [], left: stages.length, error: "Escolha cancelada." };
            asked ||= choice !== stages[i];
            stages[i] = choice;
        }
        // Which lyric was a question too: the list may be another by now.
        if (asked) return late.current.addStageToSetlist(stages, index, how);
        const rows = stages.map((stage) => ({ stage, item: stageItem(stage) })).filter((r) => r.item);
        const left = stages.length - rows.length;
        if (!rows.length) { tell(addedAt([], left)); return { added: [], left }; }
        const at = addSlot(items, { afterId: end ? null : afterId, index: index ?? null });
        const added = [];
        try {
            const sid = await ensureService();
            // Renumber from the end first, so two rows never share an order.
            for (let i = items.length - 1; i >= at; i--) await keryx.entities.ServiceItem.update(items[i].id, { order: i + rows.length });
            for (const { stage, item } of rows) {
                let { type, contentId } = item;
                if (type === "YT") {
                    const row = await mediaFromYouTube(stage.args?.url || stage.id.slice(3), { title: stage.title });
                    type = "VIDEO";
                    contentId = row.id;
                }
                await keryx.entities.ServiceItem.create({ serviceId: sid, type, title: stage.title, contentId, order: at + added.length, duration: itemDuration(type, stage.args?.duration || stage.duration, getPrefs()), ...extra, ...(stage.extra || {}) });
                added.push(stage.title);
            }
            tell(addedAt(added, left, whereAt(at)));
            return { added, left };
        } catch (err) {
            // Stopped part way (a YouTube link that would not save): the rows
            // below close the gap the missing ones left, and the toast says
            // how many went in.
            const gap = rows.length - added.length;
            if (added.length && gap) {
                try { for (let i = at; i < items.length; i++) await keryx.entities.ServiceItem.update(items[i].id, { order: i + added.length }); } catch { /* the order keeps a gap; it still sorts */ }
            }
            const why = err?.message || "Não foi possível adicionar.";
            tell(added.length ? `${addedAt(added, left + gap)} ${why}` : why);
            return { added, left: left + gap, error: why };
        }
    }, [say, items, ensureService, afterId, whereAt]);

    // One row into its slot: the rows below move down one, then the row is
    // made. after: the Setlist item it goes under (default: the one in the
    // Prévia); end: at the end whatever that is. silent: the caller says it.
    // -> { at } (where it went), for the caller's toast.
    const insertRow = useCallback(async (row, { after = afterId, end = false, silent = false } = {}) => {
        const sid = await ensureService();
        const at = addSlot(items, { afterId: end ? null : after });
        for (let i = items.length - 1; i >= at; i--) await keryx.entities.ServiceItem.update(items[i].id, { order: i + 1 });
        await keryx.entities.ServiceItem.create({ serviceId: sid, order: at, enabled: true, ...row });
        if (!silent) say(addedAt([row.title], 0, whereAt(at)));
        return { at };
    }, [ensureService, items, afterId, say, whereAt]);
    // The words for a row a caller inserted silently.
    const saidAdded = useCallback((title, at) => addedAt([title], 0, whereAt(at)), [whereAt]);

    // Escola bíblica › Setlist: a material.
    const addMaterial = useCallback(async (m) => {
        try { await insertRow({ type: "MATERIAL", title: m.title, contentId: m.id, duration: 300 }); } catch (err) { say(err?.message || "Não foi possível adicionar."); }
    }, [insertRow, say]);

    // extra: a pedido's who sings and note (pedidoItem, Rodada Q S13).
    const addSong = useCallback(async (song, extra = {}) => {
        try { await insertRow({ type: "SONG", title: song.title, contentId: song.id, duration: itemDuration("SONG", song.duration, getPrefs()), ...extra }); } catch (err) { say(err?.message || "Não foi possível adicionar."); }
    }, [insertRow, say]);

    // What the operator writes in the Chat or notes with Novo pedido (S12,
    // S14): a row of the culto through the store, never a network action.
    const writeMessage = useCallback(async (fields) => {
        const sid = await ensureService();
        return keryx.entities.ServiceMessage.create({ serviceId: sid, ...fields });
    }, [ensureService]);

    // The Setlist's + (Seção…, Aviso, Timer…) and the Bíblia's Adicionar à
    // setlist: the same slot as every door.
    const addRowToSetlist = useCallback(async (row, after = afterId) => {
        try { await late.current.insertRow(row, { after }); } catch (err) { say(err?.message || "Não foi possível adicionar."); }
    }, [afterId, say]);

    // "Guardar no culto…" (U3 = A): the shared Setlist's items copied into a
    // culto (after its own); the Setlist stays as it is.
    const saveToCulto = useCallback(async (target) => {
        try {
            const culto = target || await keryx.entities.Service.create({ ...newServiceDefaults(getPrefs()), status: "DRAFT", service_type: "culto" });
            const have = await keryx.entities.ServiceItem.filter({ serviceId: culto.id });
            await keryx.entities.ServiceItem.bulkCreate(copyItems(items, culto.id, have.length));
            say(`${items.length} ${items.length === 1 ? "item guardado" : "itens guardados"} em “${culto.title || "Culto sem nome"}”.`);
        } catch (err) { say(err?.message || "Não foi possível guardar no culto."); }
    }, [items, say]);

    late.current = { service, ensureService, addStageToSetlist, insertRow, saidAdded };
    // The words are those of the list the row went into, as it was then.
    const words = useRef(saidAdded);
    const insertLate = useCallback((...args) => { words.current = late.current.saidAdded; return late.current.insertRow(...args); }, []);
    const saidLate = useCallback((...args) => words.current(...args), []);

    return { ensureService, setAutoplay, setAutoplayGap, pickServiceFundo, saveOperatorNotes, addStageToSetlist, addMaterial, addSong, writeMessage, addRowToSetlist, insertRow: insertLate, saidAdded: saidLate, saveToCulto };
}
