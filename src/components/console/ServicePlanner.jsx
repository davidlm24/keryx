import { syncedSongsForMedia } from "@/lib/console/videoSound";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { newServiceDefaults, itemDuration, teamRole, localDate } from "@/lib/console/serviceDefaults";
import { getPrefs, usePrefs } from "@/hooks/useUser";
import { useChurch } from "@/hooks/useChurch";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { keryx } from "@/api/keryxClient";
import Icon from "./Icon";
import { Panel, Btn, IconBtn, Field, Seg, Row, Empty, WinBar, rowKeyDown, SelectManyBtn, SelBar, RowMark, SingerTag, TakeTag } from "./kx";
import { itemTakes, takeLabel, takeChoice } from "@/lib/console/mediaTakes";
import { singerOf } from "@/lib/console/pedidos";
import { useMultiSelect } from "./useMultiSelect";
import { pickedOf, selectionCount } from "@/lib/console/multiSelect";
import { takeOutManyQuestion, takenOutSay, deleteCulto } from "@/lib/console/bulkDelete";
import { keyHint } from "@/lib/console/keys";
import { menuItem } from "@/lib/console/menuLabels";
import { useContextMenu } from "./ContextMenu";
import useRowStep from "./useRowStep";
import { useConfirm, deleteQuestion } from "./ConfirmDialog";
import { takeOut, takeOutQuestion, takeOutMany } from "./setlistActions";
import useSortable from "./useSortable";
import { setDragGhost } from "./dragGhost";
import { moveTo, moveManyTo } from "@/lib/console/dropOrder";
import { placesOf, savePlaces, endPlace } from "@/lib/console/setlistOrder";
import { formatReference } from "@/lib/bibleBooks";
import { referenceFrom } from "@/lib/console/quickRef";
import { readReference, referencePassage } from "@/lib/console/biblePassage";
import { readChapter } from "@/lib/bibleText";
import { bibleVersionWanted } from "./BibleEnv";
import { formatDuration } from "@/lib/songImport";
import { durationEdit, DURATION_HINT } from "@/lib/console/durationEdit";
import { exportServiceToPdf } from "@/utils/servicePdfExport";
import BgChip from "./library/BgChip";
import { CfgGroup, Switch } from "./settings/parts";
import { END_ACTIONS, END_LABEL, endChoice, GAPS, gapLabel } from "@/lib/console/autoplay";
import ThemeChip from "./library/ThemeChip";
import { lookOf, backgroundFields, lookForService, templateLookFields } from "@/lib/console/serviceLook";
import { editsInWindow } from "@/lib/console/mediaEdit";
import { plan, templateItems, itemsFor, statusOf, parseMember, clockAt, span, total, typeLabel, typeIcon, isSection, STATUS, noticeItem, songReplacement } from "@/lib/console/setlist";
import { planSays } from "@/lib/console/planTimes";
import { useWinCol } from "./winLayout";
import { TabRow } from "./TabsPanel";
import { usePlaced } from "./Menu";
import { useServices, usePlannedCultos, useShowForecast } from "./useConsoleData";
import { useActiveService, activeNow } from "./useActiveService";
import { cultosOf, clearsActive } from "@/lib/console/consoleSetlist";
import { includesSearch } from "@/lib/searchText";
import { insertionIndex, quickAddKind, exactFirst, inTurn, insertItem, timerSeconds, timerRow, fileLine } from "@/lib/console/plannerAdd";
import { shownField, leaveField, settleField, settleFields, serviceForm, savedSay } from "@/lib/console/plannerFields";
import { goneItems, goneNote } from "@/lib/console/cultoFiles";
import { PLANNER_TABS_KEY, NO_TABS, readTabs, pruneTabs, adoptTabs, openTab, closeTab, tabLabel, lastService, cultosToOpen, duplicateFields } from "@/lib/console/plannerTabs";

const ADD = [
    ["SONG", "music", "Música"], ["BIBLE", "book", "Bíblia"], ["VIDEO", "film", "Vídeo"], ["AUDIO", "volume", "Áudio"],
    ["IMAGE", "image", "Imagem"], ["ANNOUNCEMENT", "megaphone", "Aviso"], ["TIMER", "clock", "Timer"], ["MATERIAL", "book", "Escola bíblica"], ["SECTION", "list", "Seção"],
];
const MEDIA_FOR = { VIDEO: ["video"], AUDIO: ["audio"], IMAGE: ["image", "gif", "pdf", "powerpoint"] };
const MEDIA_TYPE = { video: "VIDEO", audio: "AUDIO", image: "IMAGE", gif: "IMAGE", pdf: "PDF", powerpoint: "POWERPOINT" };
// No case, no accents: "louvor" finds "Louvôr" (audit 2026-11-28, FLOW-041).
const match = includesSearch;
const today = () => localDate(new Date());

// The tabs open on this computer (plannerTabs.js); storage may refuse.
const loadTabs = () => { try { return readTabs(window.localStorage.getItem(PLANNER_TABS_KEY)); } catch { return NO_TABS; } };
const saveTabs = (tabs) => { try { window.localStorage.setItem(PLANNER_TABS_KEY, JSON.stringify(tabs)); } catch { /* this computer's convenience only */ } };

// Planejar o culto in tabs, as in a browser (owner 2026-10-21, Rodada O,
// O9 = A): one culto per tab, the (+) a new tab that chooses one, the tabs
// open kept on this computer. The tabs are for planning: switching them
// never changes the console's list — the active culto's tab has a green
// dot, and "Ativar o culto" (a tab's right click) activates one on every
// computer (owner 2026-10-29, useActiveService). Closing a tab never
// deletes the culto (Excluir culto… stays in the Culto panel). `openId`
// opens or brings forward that culto's tab (the console's Planejar, a deep
// link ?planner=<id>); `onFront` tells the window which tab is in front, so
// "Destacar em janela" opens on it (nav.js detachSpec).
export default function ServicePlanner({ c, data, openId = null, focusId = null, active = true, onFront, onClose, escRef, onEditSong = null, onEditMedia = null, onNewSong = null, onNewNotice = null, onOpenYoutube = null }) {
    // The planned cultos: the console's shared Setlist is never one of them
    // (consoleSetlist.js). Which one is active is the church's, the same on
    // every computer (useActiveService).
    const { services: all, loaded } = useServices();
    const services = useMemo(() => cultosOf(all), [all]);
    const { activeId, activate, endService } = useActiveService(c.say);
    const [tabs, setTabs] = useState(() => openTab(loadTabs(), openId));
    // Only this window's own changes are saved; a planner in another window
    // (the console's and a detached one) changes the list too, and this one
    // takes it (adoptTabs: its cultos, this window's tab in front). Without
    // the flag the two would answer each other's save forever.
    const ownChange = useRef(true);
    const change = (fn) => { ownChange.current = true; setTabs(fn); };
    // The new tab's chooser in front (none of the cultos' tabs is).
    const [choosing, setChoosing] = useState(false);
    // The item the console asked for opens once, in the tab it asked for.
    const [focus, setFocus] = useState(() => (openId && focusId ? { id: openId, item: focusId } : null));
    useEffect(() => { if (ownChange.current) { ownChange.current = false; saveTabs(tabs); } }, [tabs]);
    useEffect(() => {
        const on = (e) => { if (e.key === PLANNER_TABS_KEY) { ownChange.current = false; setTabs((t) => adoptTabs(t, readTabs(e.newValue))); } };
        window.addEventListener("storage", on);
        return () => window.removeEventListener("storage", on);
    }, []);
    // A culto deleted here or on another computer: its tab closes. Only on a
    // list that really answered: a failed read is no reason to close them all.
    useEffect(() => { if (loaded) change((t) => pruneTabs(t, services.map((s) => s.id))); }, [loaded, services]); // eslint-disable-line react-hooks/exhaustive-deps
    const front = choosing || !tabs.active ? null : tabs.active;
    const frontRef = useRef(onFront);
    frontRef.current = onFront;
    useEffect(() => { if (active) frontRef.current?.(front); }, [front, active]);
    const menu = useContextMenu();
    const byId = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);

    const show = (id) => { setChoosing(false); change((t) => openTab(t, id)); };
    // A culto chosen in the new tab takes the new tab's place, at the end.
    const showNew = (id) => { setChoosing(false); change((t) => openTab(t.ids.includes(id) ? t : { ...t, active: null }, id)); };
    const close = (id) => {
        if (id === "new") { setChoosing(false); return; }
        change((t) => closeTab(t, id));
    };
    const create = async (fields, message) => {
        try {
            const row = await keryx.entities.Service.create({ ...newServiceDefaults(getPrefs()), status: "DRAFT", service_type: "culto", ...fields });
            c.say(message);
            return row;
        } catch (err) { c.say(err?.message || "Não foi possível criar o culto."); return null; }
    };
    const newService = async () => {
        const row = await create({}, "Novo culto criado.");
        if (row?.id) showNew(row.id);
    };
    const planned = usePlannedCultos(services);
    const last = lastService(planned, today());
    const duplicateLast = async () => {
        if (!last) return;
        const row = await create(duplicateFields(last, newServiceDefaults(getPrefs())), `${tabLabel(last)} duplicado.`);
        if (!row?.id) return;
        const source = (await keryx.entities.ServiceItem.filter({ serviceId: last.id }, "order").catch(() => [])) || [];
        if (source.length) await keryx.entities.ServiceItem.bulkCreate(itemsFor(row.id, source, 0)).catch((err) => c.say(err?.message || "A setlist não foi copiada."));
        showNew(row.id);
    };

    // Esc: what the culto in front has open (the adder, a popover, a
    // selection), then the new tab, then the window. The Voltar chip
    // ("back") and the (x) ("all") leave at once — nothing to guard, the
    // planner saves as it goes. The console never ends the projection here.
    const innerEsc = useRef(null);
    const showsPlan = Boolean(front && byId.has(front));
    // The new tab has nothing to close of a culto's.
    if (!showsPlan) innerEsc.current = null;
    if (escRef) escRef.current = (mode) => {
        if (mode !== "esc") onClose(mode === "all");
        else if (innerEsc.current?.()) return;
        else if (choosing && tabs.ids.length) setChoosing(false);
        else onClose();
    };

    const tabMenu = (e, t) => {
        if (t.id === "new") return;
        const svc = byId.get(t.id);
        const on = t.id === activeId;
        menu(e, { title: tabLabel(svc), items: [
            on
                ? { label: "Encerrar o culto…", icon: "check", title: "Marca o culto como feito e todos os computadores voltam à Setlist", onSelect: () => endService(svc) }
                : { label: "Ativar o culto", icon: "check", disabled: !svc, title: "O console de todos os computadores passa a mostrar este culto", onSelect: () => activate(svc) },
            ...(on ? [{ label: "Voltar à Setlist", icon: "list", title: "O culto continua planejado; todos os computadores voltam à Setlist", onSelect: () => activate(null) }] : []),
            { label: "Fechar a aba", icon: "x", onSelect: () => close(t.id) },
        ] });
    };
    const tabList = tabs.ids.filter((id) => byId.has(id) || !loaded).map((id) => {
        const label = byId.has(id) ? tabLabel(byId.get(id)) : "…";
        const here = id === activeId;
        return { id, name: label, dot: here ? "ativo em todos os computadores" : null, title: here ? `${label} · ativo em todos os computadores` : `${label} · clique direito: Ativar o culto` };
    });
    if (choosing || !tabs.ids.length) tabList.push({ id: "new", name: "Nova aba", title: "Abrir ou criar um culto" });

    // Salvar (owner 2026-11-17): everything already saves as it changes; the
    // button (and Ctrl+S) ends the field still being edited — its blur saves
    // it — and says so; the page stays open (owner 2026-11-17: "apenas salva").
    // The new tab holds no culto: nothing to save there (DEZ-458).
    // One that was just refused already said why (plannerFields.js savedSay).
    const refusedAt = useRef(-Infinity);
    const save = () => {
        if (!showsPlan) return;
        document.activeElement?.blur?.();
        const said = savedSay(refusedAt.current, performance.now());
        if (said) c.say(said);
    };
    const saveRef = useRef(save);
    saveRef.current = save;
    useEffect(() => {
        if (!active) return undefined;
        const onKey = (e) => {
            if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s")) return;
            if (document.querySelector(".scrim:not(.win-scrim)")) return;
            e.preventDefault();
            saveRef.current();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [active]);
    const bar = (
        // Salvar is quiet beside the words (owner 2026-12-22, mark 19 = A): it only ends the field being edited.
        <WinBar title="Planejar o culto" actions={<>{showsPlan && <span className="kx-meta pl-saves">Tudo é salvo ao mudar</span>}<Btn small kind="outline" disabled={!showsPlan} onClick={save} title={showsPlan ? "Salvar · Ctrl+S · tudo é salvo ao mudar" : "Nada para salvar: abra ou crie um culto"}><Icon name="check" />Salvar</Btn></>} tools={<span className="pl-tabs">
            <TabRow label="Cultos abertos" tabs={tabList} active={front || "new"} onPick={(id) => (id === "new" ? setChoosing(true) : show(id))} onClose={close} onMenu={tabMenu} />
            <IconBtn name="plus" small title="Nova aba: abrir ou criar um culto" onClick={() => setChoosing(true)} />
        </span>} />
    );
    return (
        <>
            {bar}
            {showsPlan
                ? <CultoPlan key={front} c={c} services={services} planned={planned} serviceId={front} data={data} focusId={focus?.id === front ? focus.item : null} onFocused={() => setFocus(null)}
                    escRef={innerEsc} onEditSong={onEditSong} onEditMedia={onEditMedia} onNewSong={onNewSong} onNewNotice={onNewNotice} onOpenYoutube={onOpenYoutube} onRefused={() => { refusedAt.current = performance.now(); }} onDeleted={(id) => { if (clearsActive(id, activeNow())) activate(null, { undo: false }); close(id); }} />
                : <NewTab services={services} loaded={loaded} open={tabs.ids} last={last} onNew={newService} onDuplicate={duplicateLast} onOpen={showNew} />}
        </>
    );
}

// The new tab (+): Novo culto, Duplicar the last culto, and the cultos not
// open yet (the mockup's O9 list).
function NewTab({ services, loaded, open, last, onNew, onDuplicate, onOpen }) {
    const rest = cultosToOpen(services, open, today());
    return (
        <div className="win-body">
            <div className="col center pl-newtab">
                <Panel noHead bodyStyle={{ display: "flex", flexDirection: "column" }}>
                    <div className="kx-acts-list">
                        <Row single icon="plus" title="Novo culto" onClick={onNew} />
                        {last && <Row single icon="copy" title={`Duplicar ${tabLabel(last)}`} meta="a setlist, o papel de parede, o tema e a escala; num dia novo" onClick={onDuplicate} />}
                    </div>
                    {rest.length > 0 && <div className="listhead"><span className="kx-section">Abrir um culto</span></div>}
                    <div className="kx-acts-list pl-newtab-list">
                        {rest.map((s) => <Row key={s.id} single icon="list" title={tabLabel(s)} onClick={() => onOpen(s.id)} />)}
                        {loaded && !services.length && <Empty icon="list" title="Nenhum culto ainda">Crie um culto para planejar a setlist.</Empty>}
                    </div>
                </Panel>
            </div>
        </div>
    );
}

// One culto's plan (canvas artboard 17), the tab in front: the culto and its
// Escala on the left, the Setlist on the right — sections (Pré-culto, Culto,
// Pós-culto), every kind of item, drag to reorder, notes and length per
// item, totals (the hours only with the Previsão do culto); templates (which keep each item's
// content), duplicating the previous culto, PDF. Everything saves as it
// changes; nothing here touches the screens.
function CultoPlan({ c, services, planned, serviceId, data, focusId = null, onFocused, escRef, onEditSong = null, onEditMedia = null, onNewSong = null, onNewNotice = null, onOpenYoutube = null, onRefused, onDeleted }) {
    // The Mídia row of a video or audio item (Editar o vídeo).
    const mediaOf = (it) => (it?.contentId && (it.type === "VIDEO" || it.type === "AUDIO") ? data.media.find((m) => String(m.id) === String(it.contentId)) || null : null);
    // The columns a splitter resizes, kept per page on this computer (Rodada D3).
    const colCulto = useWinCol("planner.culto", { name: "Culto", def: 360, min: 300, max: 640 });
    const church = useChurch();
    const client = useQueryClient();
    const svc = services.find((s) => s.id === serviceId) || null;
    useEffect(() => { if (focusId) onFocused?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const prefs = usePrefs();
    const itemsKey = ["console", "serviceItems", serviceId];
    const items = (useQuery({ queryKey: itemsKey, queryFn: () => keryx.entities.ServiceItem.filter({ serviceId }, "order"), enabled: Boolean(serviceId) }).data || [])
        .slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const templates = useQuery({ queryKey: ["console", "serviceTemplates"], queryFn: () => keryx.entities.ServiceTemplate.list("name") }).data || [];
    // The culto's look (serviceLook.js, owner's review 2026-10-14): its
    // papel de parede and one theme from the library.
    const look = lookOf(svc);
    const team = useQuery({ queryKey: ["console", "worshipTeam"], queryFn: () => keryx.entities.WorshipTeam.list("name") }).data || [];
    // Configurações › Culto edits both lists while the planner stays open.
    useEffect(() => keryx.entities.ServiceTemplate.subscribe(() => client.invalidateQueries({ queryKey: ["console", "serviceTemplates"] })), [client]);
    useEffect(() => keryx.entities.WorshipTeam.subscribe(() => client.invalidateQueries({ queryKey: ["console", "worshipTeam"] })), [client]);
    // What is being typed in the culto's fields, over the row as it is now
    // (plannerFields.js): a field not touched shows it and saves nothing.
    const [edits, setEdits] = useState({});
    useEffect(() => { setEdits((e) => settleFields(e, svc)); }, [svc]);
    const form = svc ? serviceForm(svc, edits, today()) : null;
    const [member, setMember] = useState("");
    const [sel, setSel] = useState(focusId);
    const [adding, setAdding] = useState(null); // an ADD type
    const [pick, setPick] = useState("");
    // Trocar música…: the item the adder's pick replaces in place (FLOW-023).
    // Every way the adder closes forgets it (closeAdder), so a later pick
    // can never replace an item silently.
    const [replacingId, setReplacingId] = useState(null);
    const closeAdder = () => { setAdding(null); setReplacingId(null); setPick(""); };
    // Where the next item lands (owner 2026-11-30, the audit's card = Trazer):
    // after the item opened, then after the one just added, so two adds in a
    // row keep their order; nothing open = the end (plannerAdd.js).
    const [anchor, setAnchor] = useState(focusId);
    useEffect(() => { setAnchor(sel); }, [sel]);
    const [quickAdd, setQuickAdd] = useState("");
    const [pop, setPop] = useState(null); // "tpl" | "saveTpl"
    const [tplName, setTplName] = useState("");
    const ask = useConfirm();


    const [busy, setBusy] = useState("");

    const refresh = () => client.invalidateQueries({ queryKey: ["console", "serviceItems"] });
    const run = async (p, message) => {
        try { const r = await p; if (message) c.say(message); return r; } catch (err) { c.say(err?.message || "Não foi possível."); return null; } finally { refresh(); }
    };
    const saveSvc = (patch, message) => run(keryx.entities.Service.update(serviceId, patch), message);
    const typed = (key, value) => setEdits((e) => ({ ...e, [key]: { value } }));
    const commit = async (key) => {
        const { save, edit } = leaveField(svc?.[key], edits[key]);
        if (edits[key]) setEdits((e) => ({ ...e, [key]: edit }));
        // Not saved: the text stays, to be tried again.
        if (save !== undefined && !(await saveSvc({ [key]: save }))) setEdits((e) => (e[key] === edit ? { ...e, [key]: { value: save } } : e));
    };

    const showForecast = useShowForecast();
    const p = useMemo(() => plan({ ...svc, startTime: form?.startTime }, items, showForecast), [svc, form?.startTime, items, showForecast]);

    // -- Items ------------------------------------------------------------------
    // The page's adds take turns, each into the setlist as the store has it by
    // then (plannerAdd.js inTurn). `slot`: its place in that list.
    const turns = useRef(null);
    turns.current ||= inTurn(() => keryx.entities.ServiceItem.filter({ serviceId }, "order"));
    const insert = (row, slot, said) => run(turns.current((list) => insertItem(keryx.entities.ServiceItem, list, { ...row, serviceId }, slot(list))), said);
    const addedWords = (name, note) => [`${name} na setlist.`, note].filter(Boolean).join(" ");
    // note: what else its toast has to say (the edition that came instead).
    // name: how the toast calls it, when the title alone does not say which.
    const add = async (row, note = "", name = row.title) => {
        // It comes in closed (owner 2026-11-17: "o item já arrasta aberto");
        // a click on it opens its details.
        const after = anchor;
        const created = await insert(row, (list) => insertionIndex(list, after), addedWords(name, note));
        if (after && created?.id) setAnchor((now) => (now === after ? created.id : now));
        return created;
    };
    // A row of the Adicionar list dropped at a slot of the setlist (owner
    // 2026-11-17): it goes there, closed; the list stays open for the next.
    const addAt = (row, over) => {
        const before = items[over]?.id;
        return insert(row, (list) => { const at = list.findIndex((it) => it.id === before); return at < 0 ? list.length : at; }, addedWords(row.title));
    };
    // What a row of the Adicionar list carries while it is dragged (never a
    // stage: the console's Prévia and Programa must not take it).
    const pickDrag = useRef(null);
    const renumber = (list) => savePlaces(keryx.entities.ServiceItem, placesOf(list));
    const menu = useContextMenu();
    const updateItem = (id, patch) => run(keryx.entities.ServiceItem.update(id, patch));
    const duplicate = (it) => {
        const { id: _id, created_date: _c, updated_date: _u, created_by_id: _b, ...rest } = it;
        return insert({ ...rest, title: `${it.title} (cópia)` }, (list) => insertionIndex(list, it.id), "Item duplicado.");
    };
    // Tirar da setlist: the same question and action as the console's
    // Setlist (setlistActions.js, 0.2.18).
    // Selecting several items (multiSelect.js, owner 2026-10-21): Ctrl/Shift +
    // click and "Selecionar vários" (the Setlist panel's header) mark; a plain
    // click still opens an item's details. Sections are headers: not marked.
    // A page of THE window: Esc clears it through escRef (register: false).
    const order = useMemo(() => items.filter((it) => !isSection(it)).map((it) => it.id), [items]);
    const allIds = useMemo(() => items.map((it) => it.id), [items]);
    const ms = useMultiSelect({ order, existing: allIds, mode: "air", register: false });
    const picked = pickedOf(ms.sel, items);
    // A row dropped at a slot of the setlist, lit in gold while it is dragged
    // (useSortable; dropOrder.js). A marked row grabbed with others marked
    // takes them all, in the list's order, one renumber (Rodada O2).
    const markedIdxs = (k) => (picked.length > 1 && !isSection(items[k]) && ms.has(items[k]?.id) ? items.flatMap((it, i) => (ms.has(it.id) && !isSection(it) ? [i] : [])) : null);
    const sort = useSortable({
        keys: items.map((it) => it.id), group: markedIdxs,
        accepts: () => Boolean(pickDrag.current),
        carry: () => { const row = pickDrag.current; pickDrag.current = null; return row; },
        onDrop: (from, over, carried, group) => {
            if (group) run(renumber(moveManyTo(items, group, over)));
            else if (from >= 0) run(renumber(moveTo(items, from, over)));
            else if (carried) addAt(carried, over);
        },
    });
    // Without dragging (C-16): the row's menu (Subir, Descer) and Alt+↑ /
    // Alt+↓ on a focused row; Enter or Space opens its details (Row).
    const step = useRowStep({ ids: items.map((it) => it.id), listRef: sort.listProps.ref, onMove: (from, over) => run(renumber(moveTo(items, from, over))) });
    const takeOutPicked = async () => {
        const rows = picked;
        if (!rows.length) return;
        if (rows.length === 1) { await removeItem(rows[0]); return; }
        if (!(await ask(takeOutManyQuestion(rows.map((it) => it.title || typeLabel(it.type)))))) return;
        setSel(null);
        const failed = await run(takeOutMany(rows));
        if (failed === null) return; // said by run
        if (!failed) ms.clear();
        c.say(takenOutSay(rows.length, failed));
    };
    const removeItem = async (it) => {
        if (!(await ask(takeOutQuestion(it)))) return;
        setSel(null);
        await run(takeOut(it), isSection(it) ? "Seção tirada da setlist." : "Item tirado da setlist.");
    };

    // A pick from the adder: added at the end, or, after Trocar música…, it
    // takes the place of that song (its singer, notes and Ao terminar stay).
    const chooseAddRow = (row) => {
        const id = replacingId;
        closeAdder();
        if (!id) return add(row);
        return run(keryx.entities.ServiceItem.update(id, songReplacement(row)), `${row.title} substituída no mesmo lugar.`);
    };
    // A row of the list, clicked or taken with Enter: one that cannot go on air
    // says why (plannerAdd.js fileLine).
    const choose = (r) => {
        if (r.blocked) { c.say(r.blocked); return null; }
        return chooseAddRow(r.row);
    };
    const replaceSong = (it) => { setAdding("SONG"); setReplacingId(it.id); setPick(""); };

    // The Bible button: a reference ("Jo 3:16-21", "jo 3 16") becomes a
    // passage item, built as the Bíblia's own (biblePassage.js).
    // It may take a while: the adder it was asked from closes only if it still
    // holds that reference. -> whether it went in
    const bibleTyped = useRef("");
    bibleTyped.current = adding === "BIBLE" ? pick.trim() : "";
    const addBible = async (text) => {
        const r = referenceFrom(text);
        if (!r) { c.say("Referência não reconhecida. Ex.: Jo 3:16-21"); return false; }
        setBusy("bible");
        let created = null;
        try {
            // The edition chosen in the Bíblia (online when not installed, an
            // installed one when that fails; the toast says so).
            const prefs = getPrefs();
            const { note, ...got } = await readReference(r, { wanted: bibleVersionWanted(), second: prefs.bible_version_2 }, readChapter);
            const passage = referencePassage({ ref: r, ...got, prefs, fitFor: c.fitFor });
            if (!passage) throw new Error(`${formatReference(r)} não existe na ${got.version}.`);
            const row = await keryx.entities.BiblePassage.create(passage);
            if (bibleTyped.current === text) closeAdder();
            created = await add({ type: "BIBLE", title: formatReference(r), contentId: row.id, duration: itemDuration("BIBLE", 0, prefs) }, note);
        } catch (err) { c.say(err?.message || "Não foi possível buscar a passagem."); }
        setBusy("");
        return Boolean(created);
    };

    // -- The whole service --------------------------------------------------------
    // A template or a copy goes after what the setlist already has: say so
    // first when it is not empty (it never replaces anything).
    const confirmAppend = async (source, count) => {
        if (!count || !items.length) return true;
        return ask({
            title: "Adicionar itens à setlist atual?",
            text: `A setlist já tem ${items.length} ${items.length === 1 ? "item" : "itens"}. ${count} ${count === 1 ? "item será adicionado" : "itens serão adicionados"} depois deles, de ${source}.`,
            ok: "Adicionar depois",
        });
    };
    // What came in naming a song, an aviso or a file deleted since (DEZ-372):
    // it keeps its place, and the toast says which to swap or take out.
    const goneIn = (rows) => goneNote(goneItems(rows, { songs: data.songs, pieces: data.pieces, materials: data.materials, media: [...data.media, ...(data.backgroundMedia || [])], read: data.read }));
    const fromTemplate = async (t) => {
        const fromIt = t.items || [];
        if (!(await confirmAppend(`o modelo "${t.name}"`, fromIt.length))) return;
        setPop(null);
        await run(turns.current((list) => keryx.entities.ServiceItem.bulkCreate(itemsFor(serviceId, fromIt, endPlace(list)))), `Modelo "${t.name}" aplicado.${goneIn(fromIt)}`);
        // The template's look fills what the service has not chosen.
        const lookPatch = lookForService(svc, t);
        saveSvc({ ...(svc.templateId ? {} : { templateId: t.id }), ...(lookPatch || {}) });
    };
    const saveTemplate = async () => {
        const name = tplName.trim() || svc.title;
        setPop(null);
        await run(keryx.entities.ServiceTemplate.create({ name, items: templateItems(items), ...templateLookFields(lookOf(svc)) }), `Setlist salva como modelo "${name}".`);
    };
    const previous = planned.filter((s) => s.id !== serviceId && (s.date || "") <= (svc?.date || "9999")).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
    const duplicatePrevious = async () => {
        if (!previous) { c.say("Não há culto anterior para duplicar."); return; }
        const source = (await keryx.entities.ServiceItem.filter({ serviceId: previous.id }, "order")) || [];
        if (!source.length) { c.say(`${previous.title} não tem itens.`); return; }
        if (!(await confirmAppend(`o culto "${previous.title}"`, source.length))) return;
        await run(turns.current((list) => keryx.entities.ServiceItem.bulkCreate(itemsFor(serviceId, source, endPlace(list)))), `Setlist de "${previous.title}" copiada.${goneIn(source)}`);
    };
    // Its tab closes with it (and the console, when it was its culto, goes
    // back to its own choice), only once it really went.
    const deleteService = async () => {
        if (!(await ask(deleteQuestion("o culto", svc.title, "A setlist dele sai junto.")))) return;
        if (await run(deleteCulto(keryx.entities, serviceId), "Culto excluído.")) onDeleted?.(serviceId);
    };
    const addMember = () => {
        const m = parseMember(member);
        if (!m) return;
        const known = team.find((t) => t.name.toLowerCase() === m.member_name.toLowerCase());
        saveSvc({ worship_team: [...(svc.worship_team || []), { member_id: known?.id || "", ...m }] });
        setMember("");
    };

    // Esc comes routed from the console (keys.js ESC_ORDER "window", so
    // whatever is open over the planner closes first, and a field's Esc
    // already blurred) through the tabs' host: the adder, a popover, a
    // selection close here first (true = one did).
    // Set as it renders (it reads this render's state); an unmounted plan
    // (another tab, the new tab) leaves it, unless a newer plan took it.
    const escOwner = useRef(null);
    if (escRef) {
        const handler = () => {
            if (adding) closeAdder();
            else if (pop) setPop(null);
            else if (ms.count || ms.picking) ms.clear();
            else return false;
            return true;
        };
        escOwner.current = handler;
        escRef.current = handler;
    }
    useEffect(() => () => { if (escRef && escRef.current === escOwner.current) escRef.current = null; }, [escRef]);

    // The Culto panel's header (Rodada O, O7: what acts on the culto moves
    // from the window's bar into the page): the Modelos menu that gathers
    // the three template actions (Rodada C, fase b), and Exportar PDF.
    const popAnchor = useRef(null);
    const popRef = useRef(null);
    usePlaced(popRef, popAnchor, { open: Boolean(pop) });
    if (!svc) return <div className="win-body" />;
    const cultoActions = (
        <>
            <span className="pl-popwrap" ref={popAnchor}>
                <Btn small on={pop === "tpl" || pop === "saveTpl"} onClick={() => setPop(pop ? null : "tpl")}>Modelos</Btn>
                {pop === "tpl" && (
                    <div className="kx-pop pl-pop is-placed" ref={popRef}>
                        <div className="listhead"><span className="kx-section">Criar a partir de modelo</span></div>
                        {templates.length
                            ? templates.map((t) => <Row key={t.id} single icon="list" title={t.name} time={`${(t.items || []).length} itens`} onClick={() => { setPop(null); fromTemplate(t); }} />)
                            : <div className="listhead"><span className="kx-meta">Nenhum modelo ainda: use Salvar como modelo.</span></div>}
                        <div className="listhead"><span className="kx-section">Este culto</span></div>
                        <Row single icon="save" title="Salvar como modelo…" meta={!items.length ? "a setlist está vazia" : undefined} onClick={() => { if (!items.length) return; setTplName(svc.title); setPop("saveTpl"); }} />
                        <Row single icon="copy" title="Duplicar o culto anterior" meta={previous ? `copia a setlist de ${previous.title}` : "não há culto anterior"} onClick={() => { if (!previous) return; setPop(null); duplicatePrevious(); }} />
                    </div>
                )}
                {pop === "saveTpl" && <div className="kx-pop pl-pop is-placed" ref={popRef}><div className="pl-pad"><Field icon={null} value={tplName} onChange={setTplName} placeholder="Nome do modelo" inputProps={{ autoFocus: true }} onKeyDown={(e) => { if (e.key === "Enter") saveTemplate(); }} /><Btn small kind="outline" onClick={saveTemplate}>Salvar modelo</Btn></div></div>}
            </span>
            <Btn small kind="outline" disabled={!items.length} onClick={() => run(exportServiceToPdf({ ...svc, ...form }, items, church, showForecast), "PDF gerado.")}>Exportar PDF</Btn>
        </>
    );

    const anchorItem = anchor ? items.find((it) => it.id === anchor) : null;
    const f = (key) => ({ value: form[key], onChange: (v) => typed(key, v), onBlur: () => commit(key), onKeyDown: (e) => { if (e.key === "Enter") e.currentTarget.blur(); } });
    const songMatches = adding === "SONG" ? exactFirst(data.songs.filter((s) => match(pick, s.title, s.artist)), pick) : [];
    const pickList = !adding ? [] : adding === "SONG"
        ? songMatches.slice(0, 30).map((s) => ({ key: s.id, icon: "music", title: s.title, meta: s.artist, row: { type: "SONG", title: s.title, contentId: s.id, duration: itemDuration("SONG", s.duration, getPrefs()) } }))
        : adding === "MATERIAL"
            ? (data.materials || []).filter((m) => match(pick.toLowerCase(), m.title, m.subject, m.class_name)).slice(0, 30).map((m) => ({ key: m.id, icon: "book", title: m.title, meta: [m.subject, m.class_name].filter(Boolean).join(" · ") || "Escola bíblica", row: { type: "MATERIAL", title: m.title, contentId: m.id, duration: 300 } }))
        : adding === "ANNOUNCEMENT"
            ? data.pieces.filter((x) => match(pick.toLowerCase(), x.title, x.text)).slice(0, 30).map((x) => ({ key: x.id, icon: "megaphone", title: x.title || x.text, meta: "Aviso", row: noticeItem(x) }))
            : MEDIA_FOR[adding]
                ? data.media.filter((m) => MEDIA_FOR[adding].includes(m.type) && match(pick.toLowerCase(), m.title)).slice(0, 30).flatMap((m) => {
                    const songs = syncedSongsForMedia(m, data.songs);
                    if (songs.length) return songs.map((song) => ({ key: m.id + ":" + song.id, icon: "music", title: song.title, meta: [m.title, song.artist].filter(Boolean).join(" · "), row: { type: "SONG", title: song.title, contentId: song.id, duration: itemDuration("SONG", song.duration || m.duration, getPrefs()) } }));
                    const { note, blocked } = fileLine(m);
                    return [{ key: m.id, blocked, icon: typeIcon(MEDIA_TYPE[m.type]), title: m.title, meta: [typeLabel(MEDIA_TYPE[m.type]), note].filter(Boolean).join(" · "), row: { type: MEDIA_TYPE[m.type], title: m.title, contentId: m.id, duration: itemDuration(MEDIA_TYPE[m.type], m.duration, getPrefs()) } }];
                })
                : [];
    // One field that reads what is typed or pasted (plannerAdd.js quickAddKind).
    const submitQuickAdd = () => {
        const k = quickAddKind(quickAdd, data.songs);
        if (k.kind === "empty") return;
        setQuickAdd("");
        if (["song", "bible", "timer"].includes(k.kind)) closeAdder();
        if (k.kind === "song") return add({ type: "SONG", title: k.song.title, contentId: k.song.id, duration: itemDuration("SONG", k.song.duration, getPrefs()) }, "", [k.song.title, k.song.artist].filter(Boolean).join(" · "));
        // Not found, or no internet: the reference comes back to be tried again.
        if (k.kind === "bible") return addBible(k.reference).then((ok) => { if (!ok) setQuickAdd((now) => now || k.reference); });
        if (k.kind === "timer") return add(timerRow(k.seconds));
        if (k.kind === "youtube") {
            if (onOpenYoutube) return onOpenYoutube(k.url, serviceId);
            c.say("Use Mídia › Link do YouTube… para trazer este vídeo.");
            return null;
        }
        if (k.kind === "lyrics") {
            if (onNewSong) return onNewSong(serviceId, { title: k.title, lyrics: k.lyrics });
            c.say("Crie a música na Biblioteca › Letras.");
            return null;
        }
        // Anything else searches the songs, the list open with it.
        setReplacingId(null);
        setAdding("SONG");
        setPick(k.query);
        return null;
    };
    const addTyped = (row) => { closeAdder(); return add(row); };
    const submitFree = () => {
        const t = pick.trim();
        // One Enter a passage: the form stays open while it is fetched.
        if (adding === "BIBLE") return busy === "bible" ? null : addBible(t);
        if (adding === "TEXT" && t) return addTyped({ type: "TEXT", title: t, notes: t, duration: 60 });
        if (adding === "SECTION" && t) return addTyped({ type: "SECTION", title: t, duration: 0 });
        if (adding === "TIMER") {
            const seconds = timerSeconds(t || "5", { bare: true });
            if (seconds) return addTyped(timerRow(seconds));
            c.say("Use minutos ou m:ss, como 10 ou 5:30, até 3 horas.");
        }
        return null;
    };

    return (
        <>
            <div className="win-body">
            <div className="col" style={colCulto.style}>
                <Panel title="Culto" style={{ flex: "none" }} actions={cultoActions}>
                    <CfgGroup id="planner.culto" title="Dados" fold={false}>
                    <div className="frm pl-frm">
                        <span className="k">Nome</span><Field label="Nome" icon={null} {...f("title")} placeholder="Culto de domingo" />
                        <span className="k">Data</span><input type="date" className="pl-input" value={form.date} onChange={(e) => typed("date", e.target.value)} onBlur={() => commit("date")} aria-label="Data" />
                        <span className="k">Hora</span><input type="time" className="pl-input" value={form.startTime} onChange={(e) => typed("startTime", e.target.value)} onBlur={() => commit("startTime")} aria-label="Hora de início" />
                        <span className="k">Local</span><Field label="Local" icon={null} {...f("location")} placeholder="Templo principal" />
                        <span className="k">Tipo</span><Seg small label="Tipo" value={form.service_type} onChange={(v) => saveSvc({ service_type: v })} options={[["culto", "Culto"], ["evento", "Evento"]]} />
                        {form.service_type === "evento" && <><span className="k">Evento</span><Field label="Evento" icon={null} {...f("event_description")} placeholder="Descrição do evento" inputProps={{ spellCheck: true }} /></>}
                        <span className="k">Status</span><Seg small label="Status" value={statusOf(svc.status)} onChange={(v) => saveSvc({ status: v })} options={STATUS} />
                        <span className="k">Notas</span><Field label="Notas" icon={null} {...f("notes")} placeholder="Notas gerais do culto" inputProps={{ spellCheck: true }} />
                        {/* Setlist automática (Rodada N2): the switch of the Setlist's
                            header, and this culto's pause (none = the church's). */}
                        {/* "Autoplay", the Setlist's own word (owner 2026-12-08, round 2,
                            J2b = A): one switch, one name in both places. */}
                        <span className="k" title="Avançar sozinho: quando o item no ar termina, o próximo vai ao ar">Autoplay</span>
                        <div className="pl-auto">
                            <Switch on={Boolean(svc.autoplay)} label="Autoplay: avançar sozinho" onChange={(on) => saveSvc({ autoplay: on }, on ? "Autoplay ligado: quando o item no ar terminar, o próximo vai ao ar." : "Autoplay desligado: a Setlist espera você.")} />
                            <select className="cfg-select pl-pick" aria-label="Pausa entre itens deste culto" title="Pausa entre itens: antes de o próximo item ir ao ar" value={svc.autoplay_gap == null ? "" : String(svc.autoplay_gap)}
                                onChange={(e) => { const v = e.target.value; saveSvc({ autoplay_gap: v === "" ? null : Number(v) }, v === "" ? "Pausa entre itens: a de Configurações › Culto." : `Pausa entre itens deste culto: ${gapLabel(Number(v)).toLowerCase()}.`); }}>
                                <option value="">Pausa padrão · {gapLabel(prefs.autoplay_gap).toLowerCase()}</option>
                                {GAPS.map((g) => <option key={g} value={String(g)}>{g ? `Pausa de ${g} s` : "Sem pausa"}</option>)}
                            </select>
                        </div>
                    </div>
                    </CfgGroup>
                    <CfgGroup id="planner.visual" defaultOpen={false} title="Papel de parede e tema" summary={[look.background ? "papel de parede próprio" : "papel de parede de qualquer outro culto", look.theme_id ? "tema próprio" : "sem tema próprio"].join(" · ")}>
                    <div className="frm pl-frm">
                        <span className="k">Papel de parede</span>
                        <div className="pl-wall">
                            <BgChip value={look.background} title="Papel de parede do culto" empty="Qualquer outro culto" emptyHint="Sem papel de parede próprio: o culto usa o de qualquer outro culto (Configurações › Culto)" noneLabel={look.background ? "Sem papel de parede próprio (o de qualquer outro culto)" : undefined}
                                onPick={(spec) => saveSvc(backgroundFields(spec), spec ? "Papel de parede do culto salvo." : "O culto volta ao papel de parede da igreja.")} />
                        </div>
                        <span className="k">Tema do culto</span>
                        <div className="pl-wall">
                            <ThemeChip value={look.theme_id}
                                onPick={(id) => saveSvc({ theme_id: id }, id ? "Tema do culto salvo · fica em uso com o culto ativo." : "O culto fica sem tema próprio.")} />
                        </div>
                    </div>
                    </CfgGroup>
                    <div className="pl-danger"><Btn small onClick={deleteService}>Excluir culto…</Btn></div>
                </Panel>
                {/* Who serves in this culto: Escala, never Equipe (owner 2026-12-22, mark 19 = A). */}
                <Panel title={<>Escala <span className="kx-count">· {(svc.worship_team || []).length}</span></>} bodyStyle={{ display: "flex", flexDirection: "column" }}>
                    {(svc.worship_team || []).map((m, i) => (
                        <Row key={`${m.member_name}${i}`} icon="user" title={m.member_name} meta={m.role}
                            actions={<IconBtn name="x" small title="Tirar da escala" aria-label={`Tirar ${m.member_name} da escala`} onClick={(e) => { e.stopPropagation(); saveSvc({ worship_team: svc.worship_team.filter((_, k) => k !== i) }); }} />} />
                    ))}
                    <div className="pl-pad">
                        <Field icon={null} value={member} onChange={setMember} placeholder="Nome · função (Enter adiciona)" inputProps={{ list: "pl-team" }} onKeyDown={(e) => { if (e.key === "Enter") addMember(); }} />
                        <datalist id="pl-team">{team.filter((t) => t.active !== false).map((t) => <option key={t.id} value={`${t.name} · ${teamRole(t.role)}`} />)}</datalist>
                    </div>
                </Panel>
            </div>
            {colCulto.split}
            <div className="col center">
                <Panel className="pl-setlist" title={<>Setlist <span className="kx-count">· {planSays(p)}</span></>} actions={<SelectManyBtn on={ms.picking} onToggle={ms.setPicking} />} bodyStyle={{ display: "flex", flexDirection: "column" }}>
                    {/* Adicionar rápido: a song, a reference, a duration, a YouTube link or a pasted lyric. */}
                    <div className="pl-quick">
                        <textarea id={`pl-quick-${serviceId}`} className="pl-input pl-quick-in" rows={1} value={quickAdd} aria-label="Adicionar rápido à setlist"
                            placeholder="Música, Jo 3:16, 5 min, link do YouTube ou uma letra colada · Enter"
                            onChange={(e) => setQuickAdd(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitQuickAdd(); } }} />
                        {/* One place to add (owner 2026-12-08, round 2, J2 = A; audit L17):
                            with text the button adds what was typed; empty, it is the
                            menu of the kinds, whose form opens right under the field. */}
                        {quickAdd.trim()
                            ? <Btn small disabled={Boolean(busy)} onClick={submitQuickAdd} title="Reconhece a música, a passagem, o timer, o link ou a letra">Adicionar</Btn>
                            : <Btn small on={Boolean(adding) && !replacingId} aria-haspopup="menu" className="pl-add-btn" title="Escolher o que adicionar: música, Bíblia, mídia, aviso, timer, Escola bíblica ou seção"
                                onClick={(e) => menu(e, { title: "Adicionar à setlist", items: ADD.map(([t, icon, label]) => ({ label, icon, checked: adding === t && !replacingId, onSelect: () => { closeAdder(); setAdding(t); } })) })}>
                                Adicionar<Icon name="chevron-down" />
                            </Btn>}
                    </div>
                    {adding && (
                        <div className="pl-adder">
                            <div className="pl-adder-h">
                                <span className="kx-section">{replacingId ? "Trocar música" : `Adicionar · ${ADD.find(([t]) => t === adding)?.[2]}`}</span>
                                {!replacingId && anchorItem && <span className="kx-meta pl-where" title="O item entra logo depois do item aberto (ou do último que entrou); feche os detalhes para pôr no fim">depois de {anchorItem.title || typeLabel(anchorItem.type)}</span>}
                                <span style={{ flex: 1 }} />
                                <IconBtn name="x" small title="Fechar" onClick={closeAdder} />
                            </div>
                            <div className="pl-pad">
                                <Field value={pick} onChange={setPick} inputProps={{ autoFocus: true }} placeholder={{ BIBLE: "Referência (ex.: Jo 3:16-21) · Enter", TEXT: "O texto · Enter", SECTION: "Nome da seção (ex.: Pré-culto) · Enter", TIMER: "Minutos (ex.: 5) · Enter" }[adding] || "Buscar"} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (pickList[0]) choose(pickList[0]); else submitFree(); } }} />
                                {busy === "bible" && <span className="kx-meta">Buscando a passagem…</span>}
                                {songMatches.length > 30 && <span className="kx-meta">Mais de 30 músicas · escreva mais do nome para achar a sua.</span>}
                            </div>
                            <div className="pl-adder-list">
                                {/* Novo aviso (2026-11-09): the editor of avisos, the new one added to this culto when saved. */}
                                {adding === "ANNOUNCEMENT" && onNewNotice && <Row icon="plus" title="Novo aviso" meta="abre o editor de aviso" onClick={() => { closeAdder(); onNewNotice(serviceId); }} />}
                                {adding === "SONG" && !replacingId && onNewSong && <Row icon="plus" title="Nova música" meta="abre o editor; salva, entra neste culto" onClick={() => { closeAdder(); onNewSong(serviceId); }} />}
                                {pickList.map((r) => <Row key={r.key} icon={r.icon} title={r.title} meta={r.meta} onClick={() => choose(r)}
                                    dragProps={{
                                        draggable: !r.blocked,
                                        title: r.blocked || (replacingId ? "Clique para trocar por esta música" : "Clique para adicionar, ou arraste para o lugar na setlist"),
                                        onDragStart: (e) => {
                                            pickDrag.current = r.row;
                                            e.dataTransfer.effectAllowed = "copy";
                                            try { e.dataTransfer.setData("text/plain", ""); } catch { /* Chromium does not mind */ }
                                            setDragGhost(e, { label: r.title, icon: r.icon, time: r.row.duration ? span(r.row.duration) : "" });
                                        },
                                        onDragEnd: () => { pickDrag.current = null; },
                                    }} />)}
                                {!["BIBLE", "TEXT", "SECTION", "TIMER"].includes(adding) && !pickList.length && <Empty title="Nada encontrado">{adding === "SONG" ? (onNewSong ? "Nenhuma música com esse nome. Use Nova música, acima, para criá-la neste culto." : "Cadastre a música na Biblioteca › Letras.") : adding === "MATERIAL" ? "Crie o material em Ferramentas › Escola bíblica." : adding === "ANNOUNCEMENT" ? (onNewNotice ? "Nenhum aviso ainda: use Novo aviso, acima." : "Crie o aviso em Ferramentas › Avisos.") : "Adicione o arquivo na Mídia."}</Empty>}
                            </div>
                        </div>
                    )}
                    <div className={`pl-list ${sort.sorting ? "is-sorting" : ""}`} {...sort.listProps} onKeyDown={ms.keysFor(sort.listProps.ref, (e) => ms.keyDown(e, { onDelete: takeOutPicked }))}>
                        {!items.length && <Empty icon="list" title="Setlist vazia">Escreva no campo acima ou use Adicionar; ou comece de um modelo ou do culto anterior.</Empty>}
                        {p.rows.map(({ item: it, at }, i) => {
                            // The rows around make room for a lit slot (useSortable,
                            // owner 2026-10-15); an open item drags with its details.
                            const dragProps = { ...sort.rowProps(i, { label: it.title || typeLabel(it.type), icon: isSection(it) ? "list" : typeIcon(it.type), time: isSection(it) ? (p.sections[i]?.seconds ? total(p.sections[i].seconds) : "") : it.duration ? span(it.duration) : "" }), style: sort.rowStyle(i) };
                            if (isSection(it)) {
                                const sec = p.sections[i] || { count: 0, seconds: 0 };
                                return (
                                    <div key={it.id} className={`kx-row pl-sec ${sel === it.id ? "is-selected" : ""}`} role="button" tabIndex={0} aria-label={`Seção ${it.title}`}
                                        onClick={() => setSel(sel === it.id ? null : it.id)} onKeyDown={rowKeyDown(() => setSel(sel === it.id ? null : it.id), step.onKey(i))}
                                        onContextMenu={(e) => menu(e, { title: it.title, items: [{ label: "Tirar a seção…", icon: "x", onSelect: () => removeItem(it) }, ...step.menuItems(i)] })}
                                        {...dragProps} {...step.rowAttrs(i)}>
                                        <span className="kx-glyph" title="Arraste para reordenar"><Icon name="grip" /></span>
                                        <span className="kx-section">{it.title}</span><span className="kx-count"> · {sec.count} {sec.count === 1 ? "item" : "itens"} · {total(sec.seconds)}</span>
                                        <span style={{ flex: 1 }} />
                                        <span className="kx-row-acts"><IconBtn name="x" small title="Tirar a seção…" onClick={(e) => { e.stopPropagation(); removeItem(it); }} /></span>
                                    </div>
                                );
                            }
                            const open = sel === it.id;
                            // The versions of its playback (V3 = A; mediaTakes.js).
                            const vers = itemTakes(it, { songs: data.songs, media: data.media });
                            // Only the row itself drags (owner 2026-11-14): the
                            // open details' fields select text with the mouse.
                            // The wrapper keeps the slot, so the open card moves whole.
                            const { draggable, onDragStart, ...sortAttrs } = dragProps;
                            // An open item closes as its drag starts, so it moves
                            // as a row (owner 2026-11-17): its details are hidden
                            // before the list is measured, then unmounted.
                            const startDrag = (e) => {
                                const wrap = open ? e.currentTarget.closest(".pl-sortrow") : null;
                                if (wrap) { wrap.classList.add("is-folding"); setSel(null); requestAnimationFrame(() => wrap.classList.remove("is-folding")); }
                                onDragStart(e);
                            };
                            return (
                                <div key={it.id} className="pl-sortrow" {...sortAttrs}>
                                    <Row className={`pl-item ${it.enabled === false ? "is-done" : ""}`} state={`${open ? "is-selected" : ""} ${ms.has(it.id) ? "is-marked" : ""}`} expanded={open}
                                        lead={<>{ms.picking && <RowMark />}<span className="kx-glyph" title="Arraste para reordenar"><Icon name="grip" /></span></>}
                                        icon={typeIcon(it.type)} title={it.title}
                                        meta={[typeLabel(it.type), it.enabled === false ? "desativado" : "", endChoice(it) === "loop" ? "repete" : endChoice(it) === "stop" ? "para ao terminar" : "", it.notes && it.type !== "TEXT" ? it.notes : ""].filter(Boolean).join(" · ")}
                                        onClick={(e) => { if (!ms.click(it.id, e)) setSel(open ? null : it.id); }} onKey={step.onKey(i)} dragProps={{ ...step.rowAttrs(i), draggable, onDragStart: startDrag }}
                                        onContextMenu={(e) => (picked.length > 1 && ms.has(it.id) ? menu(e, { title: selectionCount(picked.length), items: [
                                            menuItem("tirar", { label: `Tirar ${picked.length} da setlist…`, kbd: keyHint("delete"), onSelect: takeOutPicked }),
                                            { label: "Limpar a seleção", icon: "x", onSelect: ms.clear },
                                        ] }) : menu(e, { title: it.title, items: [
                                            { label: open ? "Fechar os detalhes" : "Abrir os detalhes", icon: "edit", onSelect: () => setSel(open ? null : it.id) },
                                            { label: it.enabled === false ? "Ativar" : "Desativar", onSelect: () => updateItem(it.id, { enabled: it.enabled === false }) },
                                            { label: "Duplicar", icon: "copy", onSelect: () => duplicate(it) },
                                            { label: "Tirar da setlist…", icon: "x", onSelect: () => removeItem(it) },
                                            ...step.menuItems(i),
                                            ...(it.type === "SONG" ? [{ label: "Trocar música…", icon: "music", onSelect: () => replaceSong(it) }] : []),
                                        ] }))}>
                                        <TakeTag label={vers?.own ? takeLabel(vers.cur) || "outra versão" : ""} />
                                        <SingerTag name={singerOf(it)} />
                                        <span className="kx-row-time">{p.ends !== null && <>{at != null ? clockAt(at) : ""}<br /></>}{it.duration ? span(it.duration) : ""}</span>
                                    </Row>
                                    {open && (
                                        <div className="pl-detail">
                                            <div className="frm pl-frm">
                                                <span className="k">Título</span><ItemField className="pl-input" value={it.title || ""} aria-label="Título" onSave={(text) => { const v = text.trim(); return v && v !== it.title ? updateItem(it.id, { title: v }) : null; }} />
                                                <span className="k">Duração</span><ItemField className="pl-input pl-dur" value={formatDuration(it.duration)} placeholder="m:ss" aria-label="Duração" onSave={(text) => { const d = durationEdit(text, it.duration, { required: it.type === "TIMER" }); if (d.bad) { onRefused?.(); c.say(DURATION_HINT); } return !d.bad && d.value !== (it.duration || null) ? updateItem(it.id, { duration: d.value }) : null; }} />
                                                {/* Who sings (ServiceItem.requested_by; a pedido brings it, Rodada Q S13, and the Setlist's right click sets it, 2026-11-10): editable, "" = none. */}
                                                <span className="k">Quem canta</span><ItemField className="pl-input" value={it.requested_by || ""} aria-label="Quem canta" placeholder="Nome de quem canta" maxLength={60} onSave={(text) => { const v = singerOf({ requested_by: text }); return v !== (it.requested_by || "") ? updateItem(it.id, { requested_by: v }) : null; }} />
                                                {vers && <>
                                                    <span className="k">Versão</span>
                                                    <select className="pl-pick" value={vers.cur.id} aria-label="Versão do playback" title="O arquivo do playback que este item toca neste culto" onChange={(e) => updateItem(it.id, { take_id: e.target.value === vers.def.id ? "" : e.target.value })}>
                                                        {vers.takes.map((t) => <option key={t.id} value={t.id}>{takeChoice(t, t.id === vers.def.id)}</option>)}
                                                    </select>
                                                </>}
                                                <span className="k">Ao terminar</span><Seg small label="Ao terminar" value={endChoice(it)} options={END_ACTIONS.map((a) => [a, END_LABEL[a]])} onChange={(a) => updateItem(it.id, { end_action: a })} />
                                                <span className="k">{it.type === "TEXT" ? "Texto" : "Notas"}</span>
                                                <ItemField as="textarea" className="ed-text" style={{ height: 64 }} value={it.notes || ""} onSave={(text) => updateItem(it.id, { notes: text })} placeholder={it.type === "TEXT" ? "O texto que vai para a tela" : "Para o operador e o Palco (ex.: intro longa)"} />
                                            </div>
                                            <div className="pl-detail-acts">
                                                {it.type === "SONG" && <Btn small onClick={() => replaceSong(it)}>Trocar música…</Btn>}
                                                {it.type === "SONG" && it.contentId && onEditSong && <Btn small onClick={() => onEditSong(it.contentId)} title="Letra, dados e estilo, na mesma janela · Voltar traz o culto de volta">Editar a música</Btn>}
                                                {onEditMedia && it.contentId && editsInWindow(mediaOf(it)) && <Btn small onClick={() => onEditMedia(it.contentId)} title="O nome, o corte do início e do fim e a letra, na mesma janela · Voltar traz o culto de volta">{mediaOf(it).type === "audio" ? "Editar o áudio" : "Editar o vídeo"}</Btn>}
                                                <Btn small onClick={() => updateItem(it.id, { enabled: it.enabled === false })}>{it.enabled === false ? "Ativar" : "Desativar"}</Btn>
                                                <Btn small onClick={() => duplicate(it)}>Duplicar</Btn>
                                                <Btn small onClick={() => removeItem(it)}>Tirar da setlist…</Btn>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {sort.slot}
                        {items.length > 0 && <div className="rund-tail" data-sort-tail="" />}
                    </div>
                    <SelBar count={picked.length} total={order.length} onAll={ms.all} onClear={ms.clear}>
                        <Btn small onClick={takeOutPicked} title={`Tirar da setlist · ${keyHint("delete")}`}>Tirar da setlist…</Btn>
                    </SelBar>
                </Panel>
            </div>
            </div>
        </>
    );
}

// A text field of an open item (plannerFields.js, as the culto's own): the
// row as it is now, and what is being typed over it, saved on leaving.
// onSave(text) -> the save (null once it failed: the text stays), or null when
// there is nothing to save and the field goes back to the row.
function ItemField({ as: Tag = "input", value, onSave, ...props }) {
    const [edit, setEdit] = useState(null);
    useEffect(() => { setEdit((e) => settleField(value, e)); }, [value]);
    const leave = async () => {
        const { save, edit: left } = leaveField(value, edit);
        const saving = save === undefined ? null : onSave(save);
        setEdit(save === undefined || saving ? left : null);
        if (saving && !(await saving)) setEdit((e) => (e === left ? { value: save } : e));
    };
    return <Tag {...props} value={shownField(value, edit)} onChange={(e) => setEdit({ value: e.target.value })} onBlur={leave}
        onKeyDown={(e) => { if (Tag === "input" && e.key === "Enter") e.currentTarget.blur(); }} />;
}
