import { chooseSongVersion } from "./chooseSongVersion";
import { stageFromMedia } from "@/lib/console/stage";
import React from "react";
import SongEditor from "./SongEditor";
import MediaEditor from "./MediaEditor";
import ServicePlanner from "./ServicePlanner";
import MediaView from "./MediaView";
import NoticeEditor from "./NoticeEditor";
import SchoolView from "./SchoolView";
import MaterialView from "./MaterialView";
import ReportsView from "./ReportsView";
import SettingsView from "./settings/SettingsView";
import ThemeEditor from "@/components/editor/ThemeEditor";
import ScreenEditor from "@/components/editor/ScreenEditor";
import PanelPage from "./PanelPage";
import { Panel, PanelGuard, WinBar } from "./kx";
import { pageTitle } from "@/lib/console/nav";
import { keryx } from "@/api/keryxClient";
import { noticeItem } from "@/lib/console/setlist";
import { itemDuration } from "@/lib/console/serviceDefaults";
import { endPlace } from "@/lib/console/setlistOrder";
import { getPrefs } from "@/hooks/useUser";

// Novo aviso… from the Setlist's + or the planner (2026-11-09): the aviso,
// once saved, becomes an item there. addTo "setlist" = the Setlist on screen,
// under the Prévia's item (the host's noticeToSetlist); { serviceId } = the
// end of that culto (Planejar o culto).
async function addNoticeTo(row, addTo, h) {
    if (addTo === "setlist") return h.noticeToSetlist?.(row);
    if (!addTo?.serviceId) return undefined;
    try {
        const have = await keryx.entities.ServiceItem.filter({ serviceId: addTo.serviceId });
        await keryx.entities.ServiceItem.create({ serviceId: addTo.serviceId, order: endPlace(have), enabled: true, ...noticeItem(row) });
        h.c.say(`${noticeItem(row).title} no culto.`);
    } catch (err) { h.c.say(err?.message || "Não foi possível pôr o aviso no culto."); }
    return undefined;
}

// Nova música started from the planner (FLOW-045): once saved, the song
// becomes an item of that culto, at its end.
async function addSongTo(row, serviceId, h) {
    if (!row?.id || !serviceId) return;
    try {
        const have = await keryx.entities.ServiceItem.filter({ serviceId });
        await keryx.entities.ServiceItem.create({ serviceId, order: endPlace(have), enabled: true, type: "SONG", title: row.title || "Música", contentId: row.id, duration: itemDuration("SONG", row.duration, getPrefs()) });
        h.c.say(`${row.title || "Música"} no culto.`);
    } catch (err) { h.c.say(err?.message || "Não foi possível pôr a música no culto."); }
}

// A Mídia row brought in from the planner's quick add (a YouTube link,
// checked in the Mídia's dialog): an item at that culto's end.
async function addMediaTo(row, serviceId, h) {
    if (Array.isArray(row)) {
        for (const file of row) await addMediaTo(file, serviceId, h);
        return;
    }
    if (!row?.id || !serviceId) return;
    const stage = await chooseSongVersion(stageFromMedia(row, { songs: h.data.songs, themes: h.data.themes }));
    if (!stage) return;
    if (stage.kind === "lyrics") return addSongTo({ id: stage.id.slice(5), title: stage.title, duration: stage.duration || row.duration }, serviceId, h);
    const kind = row.type || row.kind;
    const type = kind === "video" || kind === "youtube" ? "VIDEO" : kind === "audio" ? "AUDIO" : kind === "pdf" ? "PDF" : "IMAGE";
    try {
        const have = await keryx.entities.ServiceItem.filter({ serviceId });
        await keryx.entities.ServiceItem.create({ serviceId, order: endPlace(have), enabled: true, type, title: row.title || "Vídeo", contentId: row.id, duration: itemDuration(type, row.duration, getPrefs()) });
        h.c.say(`${row.title || "Vídeo"} no culto.`);
    } catch (err) { h.c.say(err?.message || "Não foi possível pôr o vídeo no culto."); }
}

// The pages of THE window (Rodada C, src/lib/console/nav.js), one switch for
// both of its hosts: the console's floating window (Console.jsx) and a
// detached page's own window (/Janela, src/pages/Janela.jsx; Rodada F5,
// "Destacar em janela"). The page gets the same props in both; what differs
// comes in `h`:
//   c, data, logoUrl     — the console (or the detached window's light `c`)
//   push(spec, from)     — a new level in the same window ("← from")
//   replaceTop(props, o) — the same page with other props (nav.replaceTop)
//   sendNow(stage)       — the Mídia's Enviar ao ar: on air, the Prévia left as it is
//   sendStage(stage)     — the Escola bíblica's: the same (none given: the Prévia's)
//   songSaved(row)       — the Prévia and the song on air take its new slides
//   materialSaved(row, restyled) — the same for an Escola material on air
//   addMaterial(m)       — Escola bíblica › Setlist
//   noticeToSetlist(row) — Novo aviso… from the Setlist's + (addNoticeTo)
//   askText              — PromptDialog
//   cfg, setCfg, uiLayout, setUiLayout, restoreLayout, openScreen,
//   openWhatsNew         — Configurações
//   plannerFocus         — Planejar o culto: the item to open; the active
//                          culto is the church's (useActiveService)
//   openSettings(id)     — a dock panel in a window of its own (/Janela only):
//                          Configurações opens in the console
// The console runs those through its own Prévia, sendStage and log; a
// detached window sends them to the console (src/lib/janelaRelay.js).
// A page that fails keeps its bar (Voltar, the ×) and says so in its place
// (PanelGuard); with its unsaved guard gone, Esc and the × just leave — a
// dock panel's Esc still never closes its window.
export function winPage(entry, ctl, h) {
    const title = pageTitle(entry);
    const { escRef, onClose } = ctl;
    const onFail = () => { if (escRef) escRef.current = entry.page === "panel" ? (mode) => { if (mode !== "esc") onClose(true); } : null; };
    return (
        <PanelGuard name={`a página ${title}`} resetOn={[h.c.live, h.data.songs, h.data.media, h.data.themes, entry.props]} onFail={onFail}
            frame={(body) => <><WinBar title={title} /><div className="win-body"><Panel noHead className="win-fail">{body}</Panel></div></>}>
            {pageOf(entry, ctl, h)}
        </PanelGuard>
    );
}

function pageOf(entry, { active, escRef, onClose }, h) {
    const { c, data } = h;
    const p = entry.props || {};
    switch (entry.page) {
        case "config":
            return <SettingsView c={c} section={h.cfg || "igreja"} setSection={h.setCfg} onClose={onClose} escRef={escRef} active={active} layout={h.uiLayout} openPanels={h.openPanels} onOpenScreen={h.openScreen} onWhatsNew={h.openWhatsNew} askText={h.askText} />;
        case "planner":
            // The tab in front rides in the entry's props (keep: no remount),
            // so Destacar opens the detached window on it (nav.js detachSpec).
            return <ServicePlanner c={c} data={data} openId={p.serviceId || null} focusId={p.focus || h.plannerFocus}
                active={active} onFront={(id) => { if ((id || null) !== (p.serviceId || null)) h.replaceTop(id ? { serviceId: id } : {}, { keep: true }); }}
                onClose={onClose} escRef={escRef}
                onEditSong={(id) => h.push({ page: "song", props: { id } }, "Planejar o culto")}
                onEditMedia={(id) => h.push({ page: "mediaedit", props: { id } }, "Planejar o culto")}
                onNewSong={(serviceId, draft) => h.push({ page: "song", props: { id: "new", addTo: { serviceId }, ...(draft ? { draft } : {}) } }, "Planejar o culto")}
                onOpenYoutube={(url, serviceId) => h.push({ page: "media", props: { intent: `youtube:${encodeURIComponent(url)}`, addTo: { serviceId } } }, "Planejar o culto")}
                onNewNotice={(serviceId) => h.push({ page: "notice", props: { id: "new", addTo: { serviceId } } }, "Planejar o culto")} />;
        case "media":
            return <MediaView c={c} intent={p.intent || null} media={data.media} onSend={h.sendNow} onAddToSetlist={p.addTo?.serviceId ? (row) => addMediaTo(row, p.addTo.serviceId, h) : h.addMediaToSetlist} onAddToCulto={p.addTo?.serviceId ? (row) => addMediaTo(row, p.addTo.serviceId, h) : null} onClose={onClose} escRef={escRef} active={active} askText={h.askText}
                songs={data.songs} themes={data.themes} onEdit={(m) => h.push({ page: "mediaedit", props: { id: m.id } }, "Mídia")} />;
        case "notice":
            return <NoticeEditor c={c} noticeId={p.id} logoUrl={h.logoUrl} media={data.media} onClose={onClose} onSaved={(row) => { if (row?.id && row.id !== p.id) { if (p.addTo) addNoticeTo(row, p.addTo, h); h.replaceTop({ id: row.id }); } }} escRef={escRef} active={active} />;
        case "song":
            return <SongEditor c={c} songId={p.id} draft={p.draft || null} autoSync={Boolean(p.sync)} themes={data.themes} onClose={onClose} onSaved={(row) => { h.songSaved(row); if (row?.id && row.id !== p.id) { if (p.addTo) addSongTo(row, p.addTo.serviceId, h); h.replaceTop({ id: row.id }); } }} escRef={escRef} active={active}
                onTimeline={p.id === "new" ? null : (on) => h.replaceTop(on ? { ...p, sync: true } : { ...p, sync: undefined }, { keep: true })}
                onFileSync={(file, id) => h.push({ page: "mediaedit", props: { id: file.id, song: id } }, "Editor de música")} />;
        // Editar vídeo (owner 2026-12-07): a Mídia file's one window. The lyric
        // in front rides in the entry's props (keep: no remount), so Destacar
        // opens on it; Abrir no Editor de música is a level over it.
        case "mediaedit":
            if (data.loaded?.media === false || data.loaded?.songs === false) return <div className="win-body" role="status">Abrindo a linha do tempo…</div>;
            return <MediaEditor c={c} id={p.id} songId={p.song || null} media={data.media} songs={data.rawSongs || data.songs} onClose={onClose} escRef={escRef} active={active} askText={h.askText}
                onSongSaved={h.songSaved} onFront={(sid) => { if ((sid || null) !== (p.song || null)) h.replaceTop(sid ? { id: p.id, song: sid } : { id: p.id }, { keep: true }); }}
                onOpenSong={(sid) => h.push({ page: "song", props: { id: sid } }, "Editar vídeo")} />;
        case "school":
            return <SchoolView c={c} logoUrl={h.logoUrl} media={data.materialMedia} onSend={h.sendStage} onAddToSetlist={h.addMaterial} onClose={onClose} escRef={escRef} askText={h.askText}
                onEditMaterial={(id, kid) => h.push({ page: "material", props: { id: id || null, classId: kid || "" } }, "Escola bíblica")} />;
        case "material":
            // A new one saved on its way to a window of its own is a row by then (nav.js detachSpec, DEZ-180).
            return <MaterialView c={c} materialId={p.id} classId={p.classId} media={data.materialMedia} onClose={onClose} onSaved={(row, restyled) => { h.materialSaved(row, restyled); if (row?.id && row.id !== p.id) h.replaceTop({ ...p, id: row.id }, { keep: true }); }} escRef={escRef} active={active} />;
        case "reports":
            return <ReportsView c={c} onClose={onClose} escRef={escRef} />;
        case "theme":
            return <ThemeEditor hosted themeId={p.id} say={c.say} onClose={onClose} onSaved={(row) => { if (row?.id && p.id !== row.id) h.replaceTop({ id: row.id }, { keep: true }); }} onSwitch={(id) => h.replaceTop({ id: id || "new" })} onDeleted={(id) => { if (c.themeId === id) c.setThemeId(null); }} escRef={escRef} active={active} />;
        case "screen":
            return <ScreenEditor hosted screenPath={p.path} media={data.media} themes={data.themes} say={c.say} live={c.cur} onClose={onClose} onSwitch={(path) => h.replaceTop({ path: path || "/Projection" })} escRef={escRef} active={active} askText={h.askText} />;
        // A dock panel in a window of its own (Painéis em janela): /Janela only.
        case "panel":
            return <PanelPage module={p.module} h={h} escRef={escRef} active={active} onClose={onClose} />;
        default:
            return null;
    }
}
