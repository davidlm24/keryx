import React, { useState } from "react";
import SimulateMenu from "../SimulateMenu";
import Icon from "../Icon";
import { Btn, Empty, Seg } from "../kx";
import { Switch, ColorField, desktopOnly, CfgKey, Reading, FormRow, CfgGroup } from "./parts";
import { useDisplays } from "./useDisplays";
import { useLibrary } from "../useConsoleData";
import { appVersion } from "../packages";
import OutputPreview from "./OutputPreview";
import { normalizePref, isDefaultPref, designOf, outputLook } from "@/lib/outputPrefs";
import { useOutputPrefRows } from "@/hooks/useOutputPref";
import { usePrefs, updateUser } from "@/hooks/useUser";
import { ringBell } from "@/lib/bell";
import { keryx } from "@/api/keryxClient";
import { buildOutputsFile, readOutputsFile, prefWrites, fileName } from "@/lib/outputsFile";
import { useLayoutRows } from "@/hooks/useLayout";
import { useChurch } from "@/hooks/useChurch";
import { relaySend } from "@/lib/janelaRelay";
import { chooseDestination, pixelSize, placementTarget } from "@/lib/console/placement";
import { monitorMap, changeWords, undoPatch, LOOSE_WORD } from "@/lib/console/monitorMap";
import { soundDevices, soundOutOptions } from "@/lib/console/soundOut";
import { CHIME_VOLUMES, somSummary, avisosSummary, ARQUIVO_SUMMARY } from "@/lib/console/cfgSummaries";
import { churchAlertLook, sentAlertLook, ALERT_DEFAULTS } from "@/lib/outputPrefs";
import { useOutputPref } from "@/hooks/useOutputPref";
import ScreenRenderer from "@/components/screen/ScreenRenderer";
import { emptyState } from "@shared/live-state.mjs";
import { useContextMenu } from "../ContextMenu";
import { useConfirm } from "../ConfirmDialog";
import TransicoesBlock from "./TransicoesBlock";

// Aviso rápido (alertOptions): the choices, in the bar's own words.
const ALERT_STYLES = [["band", "Faixa"], ["pill", "Pílula"]];
const ALERT_SIZES = [["s", "P"], ["m", "M"], ["l", "G"]];
const ALERT_ENTRANCES = [["slide", "Deslizar"], ["fade", "Aparecer"], ["none", "Nenhuma"]];
const SAMPLE_TEXT = "Carro placa ABC-1234, procure a recepção";

// Avisos (owner 2026-11-09, mockup "Avisos · um lugar só", A4 = A): the
// Aviso rápido's look, ONE for every screen (User.alert_look; the console
// stamps it on alert.show) — each screen keeps only Alto | Baixo, in its
// Editor — and the chime of avisos with "Som de alerta" (on the profile,
// for every output and network screen). A change reaches an Aviso rápido on
// air at once. Before it is set, the Projeção's own look (churchAlertLook).
function AvisosBlock({ c }) {
    const prefs = usePrefs();
    const { pref: projPref } = useOutputPref("/Projection");
    const look = churchAlertLook(prefs.alert_look, projPref?.options);
    const save = (patch, message) => updateUser(patch).then(() => message && c.say(message)).catch(() => c.say("Não foi possível salvar."));
    const [tick, setTick] = useState(1);
    // A colour still being picked: the sample alone follows it.
    const [trying, setTrying] = useState(null);
    const saveLook = (patch) => {
        const next = { ...look, ...patch };
        setTrying(null);
        setTick((t) => t + 1);
        save({ alert_look: next }).then(() => {
            // The aviso on air takes it now (the same text, again).
            const on = c.cur?.alert;
            if (on) c.callOp("alert.show", { message: on.message, type: on.type, look: sentAlertLook(next) }).catch(() => {});
        });
    };
    const amber = look.bg === ALERT_DEFAULTS.bg && look.fg === ALERT_DEFAULTS.fg;
    const sampleLook = sentAlertLook({ ...look, ...trying });
    const sample = { ...emptyState(0), alert: { message: SAMPLE_TEXT, type: "message", since: tick, ...(sampleLook ? { look: sampleLook } : {}) } };
    const vol = String(prefs.chime_volume);
    return (
        <CfgGroup id="telas.avisos" k="Avisos" defaultOpen={false} summary={avisosSummary(look, prefs)}>
            <div className="frm cfg-avisos">
                <div className="cfg-avisos-sample" title="Um Aviso rápido de exemplo, com estes ajustes">
                    <div className="cfg-prev"><div className="kp-out cfg-prev-fill"><ScreenRenderer fill state={sample} preview audio={false} /></div></div>
                </div>
                <span className="kx-meta cfg-avisos-note">O Aviso rápido, um visual para todas as telas; no alto ou embaixo fica no Editor de cada tela (o Palco começa embaixo).</span>
                <FormRow k="Estilo">
                    <Seg small label="Estilo do Aviso rápido" value={look.style} options={ALERT_STYLES} onChange={(v) => saveLook({ style: v })} />
                </FormRow>
                <FormRow k="Cores">
                    <ColorField value={look.bg} onPick={(bg) => setTrying({ bg })} onChange={(bg) => saveLook({ bg })} aria-label="Cor do fundo do Aviso rápido" title="Fundo" />
                    <ColorField value={look.fg} onPick={(fg) => setTrying({ fg })} onChange={(fg) => saveLook({ fg })} aria-label="Cor do texto do Aviso rápido" title="Texto" />
                    <span className="kx-meta">fundo e texto</span>
                    {!amber && <Btn small onClick={() => saveLook({ bg: ALERT_DEFAULTS.bg, fg: ALERT_DEFAULTS.fg })} title="Volta ao âmbar de sempre">Cores padrão</Btn>}
                </FormRow>
                <FormRow k="Tamanho">
                    <Seg small label="Tamanho do Aviso rápido" value={look.size} options={ALERT_SIZES} onChange={(v) => saveLook({ size: v })} />
                </FormRow>
                <FormRow k="Entrada">
                    <Seg small label="Entrada do Aviso rápido" value={look.entrance} options={ALERT_ENTRANCES} onChange={(v) => saveLook({ entrance: v })} />
                    <span className="kx-meta">sem movimento quando o Windows pede menos animação</span>
                </FormRow>
                <FormRow k="Som do aviso">
                    <Switch on={prefs.chime_on} onChange={(on) => save({ chime_on: on }, on ? "O sino dos avisos toca." : "Sino dos avisos desligado em todas as telas.")} label="Tocar o sino dos avisos" />
                    <Seg small label="Volume do sino" value={CHIME_VOLUMES.some(([v]) => v === vol) ? vol : "35"} options={CHIME_VOLUMES} onChange={(v) => save({ chime_volume: Number(v) })} />
                    <Btn small disabled={!prefs.chime_on} onClick={() => ringBell({ on: true, volume: prefs.chime_volume })} title="Toca o sino aqui, neste computador">Testar som</Btn>
                    <span className="kx-meta">o sino curto dos avisos com Som de alerta, nas saídas e nas telas na rede</span>
                </FormRow>
            </div>
        </CfgGroup>
    );
}

// The sound KERYX plays on (Saída de som) and the YouTube title bar (from
// the dissolved Aparência, Rodada B 2026-10-14): what the screens draw over
// a YouTube video is theirs. The chime of avisos is in Avisos (2026-11-09).
function SomBlock({ c }) {
    const prefs = usePrefs();
    const save = (patch, message) => updateUser(patch).then(() => message && c.say(message)).catch(() => c.say("Não foi possível salvar."));
    return (
        <CfgGroup id="telas.som" k="Som e YouTube" defaultOpen={false} summary={somSummary(prefs)}>
            <div className="frm">
                <SoundOutRow c={c} />
                <FormRow k="Título do YouTube">
                    <Switch on={prefs.youtube_hide_title} onChange={(on) => save({ youtube_hide_title: on }, on ? "A faixa de título do YouTube fica escondida." : "O YouTube volta a mostrar o título sobre o vídeo.")} label="Esconder o título que o YouTube põe sobre o vídeo" />
                    <span className="kx-meta">a faixa que o YouTube põe sobre o vídeo, em todas as telas · da igreja</span>
                </FormRow>
                <YouTubeToolsRow c={c} />
            </div>
        </CfgGroup>
    );
}

// Saída de som (owner 2026-11-08, mockup S1 = A): the device every sound of
// KERYX comes out of — the sound engine's (electron/soundOut.cjs), so one
// choice covers videos, audios, avisos and the bell. Per computer. The
// devices are the browser's audio outputs; a device chosen before that is
// not connected now stays listed, disabled, and the sound goes to Windows'
// default meanwhile. Testar som rings the bell in the engine, on that device.
function SoundOutRow({ c }) {
    const bridge = React.useRef(window.keryxDesktop?.sound || null);
    const [choice, setChoice] = useState({ id: "", label: "" });
    const [devices, setDevices] = useState([]);
    React.useEffect(() => {
        const sound = bridge.current;
        if (!sound) return undefined;
        let alive = true;
        sound.get().then((r) => { if (alive && r?.data) setChoice(r.data); }).catch(() => {});
        const off = sound.onChange((next) => setChoice(next || { id: "", label: "" }));
        const media = navigator.mediaDevices;
        const read = () => media?.enumerateDevices?.().then((list) => {
            if (alive) setDevices(soundDevices(list));
        }).catch(() => {});
        read();
        media?.addEventListener?.("devicechange", read);
        return () => { alive = false; off(); media?.removeEventListener?.("devicechange", read); };
    }, []);
    if (!bridge.current) return <FormRow k="Saída de som"><span className="kx-meta">{desktopOnly}</span></FormRow>;
    const options = soundOutOptions(devices, choice);
    const pick = (id) => {
        const label = devices.find((d) => d.id === id)?.label || "";
        bridge.current.set({ id, label }).then((r) => {
            if (r?.error) { c.say(r.error.message); return; }
            setChoice(r.data);
            c.say(id ? `Todo o som do KERYX sai em ${label}.` : "Todo o som do KERYX sai no som padrão do Windows.");
        }).catch(() => c.say("Não foi possível trocar a saída de som."));
    };
    const test = () => bridge.current.test().then((r) => { if (r?.error) c.say(r.error.message); }).catch(() => {});
    return (
        <FormRow k="Saída de som">
            <select className="cfg-select" value={choice.id} onChange={(e) => pick(e.target.value)} aria-label="Saída de som do KERYX">
                {options.map((op) => <option key={op.value || "default"} value={op.value} disabled={op.disabled}>{op.label}</option>)}
            </select>
            <Btn small onClick={test} title="Toca o sino na saída de som escolhida">Testar som</Btn>
            <span className="kx-meta">onde todo o som do KERYX sai: vídeos, áudios, avisos e o sino. Um link do YouTube (sem baixar) toca no som padrão do Windows.</span>
        </FormRow>
    );
}

// Download do YouTube (owner 2026-10-27): the tools of Baixar para a Mídia
// (electron/youtube.cjs status / update). yt-dlp updates itself once a week
// before a download; Atualizar agora is for a download that failed because
// YouTube changed.
function YouTubeToolsRow({ c }) {
    const bridge = React.useRef(window.keryxDesktop?.youtube || null);
    const [st, setSt] = useState(null);
    const [busy, setBusy] = useState(false);
    React.useEffect(() => {
        let alive = true;
        bridge.current?.call("status").then((r) => { if (alive) setSt(r?.data || { ready: false }); });
        return () => { alive = false; };
    }, []);
    const update = async () => {
        setBusy(true);
        const r = await bridge.current.call("update");
        setBusy(false);
        if (r?.error) { c.say(r.error.message); return; }
        setSt((s) => ({ ...(s || {}), ytdlp: r.data.ytdlp || s?.ytdlp, updatedAt: Date.now() }));
        c.say(r.data.changed ? `Ferramentas do YouTube atualizadas: yt-dlp ${r.data.ytdlp}.` : "As ferramentas do YouTube já estavam em dia.");
    };
    const when = st?.updatedAt ? ` · conferido em ${new Date(st.updatedAt).toLocaleDateString("pt-BR")}` : "";
    return (
        <FormRow k="Download do YouTube">
            {!bridge.current ? <span className="kx-meta">só no KERYX do computador</span>
                : !st ? <span className="kx-meta">Conferindo…</span>
                : st.ready ? <>
                    <span>Pronto</span>
                    <Btn small disabled={busy} onClick={update} title="Busca a versão nova do yt-dlp na internet">{busy ? "Atualizando…" : "Atualizar agora"}</Btn>
                    <span className="kx-meta">yt-dlp {st.ytdlp || "?"} · ffmpeg {st.ffmpeg || "?"}{when}</span>
                </>
                : <span className="kx-meta kx-warn">as ferramentas não vieram neste KERYX: instale a versão completa</span>}
        </FormRow>
    );
}

// Telas e saídas as thumbnails (owner 2026-10-13): the monitors as a
// diagram on top, then one card per output showing WHAT THAT SCREEN SHOWS
// RIGHT NOW (OutputPreview: its view, Mostrar, theme, design — a still).
// Clicking a thumbnail (or Editar… in its right-click menu) opens the
// Editor on that screen; the card is lean (Rodada H2, owner 2026-10-19:
// thumbnail, name, state, Abrir/Fechar; Remover in the menu) — where the
// screen opens (Automático / Tela N) and Abrir ao iniciar live in the
// Editor's Ajustes › Destino. Rodada H1 (owner
// 2026-10-19): groups — Telas (the monitors, static at the top), Saídas,
// Transições, Som e YouTube and the settings file, the last three closed.
// The Tela ociosa moved to Temas e fundos. The placement rules live in
// electron/outputs.cjs.
// O mapa é a grade (owner 2026-12-08, mockup "Auditoria de layout 08/12", I2 =
// A): each monitor is a heading that holds the CARDS of the outputs on it —
// open full screen there, or chosen for it — and "Sem tela fixa" the rest
// (monitorMap.js; owner 2026-11-30, quadro 3 = B, drew it as chips over a
// second grid of the same six cards, two places to say where an output
// opens). A card dragged to another monitor (or its right click) changes
// where that output opens; its "abre ao iniciar" toggles with a click; the
// last change has Desfazer — the stage TV that "went dark by itself".
const KEY_TYPE = "text/keryx-output";
function OutputsMap({ list, outs, displays, apply, say, menu, onOpenScreen, onIdentify, onRemove, card, tail }) {
    const [change, setChange] = useState(null);
    const [over, setOver] = useState(null);
    const { mons, loose } = monitorMap(list, outs);
    const byKey = (key) => outs.find((o) => o.key === key);
    const set = (o, patch, ch) => { apply(patch.target ? chooseDestination(displays, o.key, patch.target) : displays.set(o.key, patch)); setChange({ ...ch, opened: !o.open && patch.target === "window", key: o.key, label: o.label, at: Date.now() }); };
    const moveTo = (key, where) => {
        const o = byKey(key);
        if (!o) return;
        const target = where === "auto" || where === "window" ? where : placementTarget(`d:${where.id}`, list);
        if (!target) return;
        set(o, { target }, { kind: "target", from: o.assignment?.target ?? "auto", to: target, toName: where === "auto" ? "Automático" : where === "window" ? "uma janela" : `Tela ${where.n}` });
    };
    const toggleLaunch = (e) => { const o = byKey(e.key); if (o) set(o, { openAtLaunch: !e.launch }, { kind: "launch", from: e.launch, to: !e.launch }); };
    const undo = async () => {
        setChange(null);
        if (change.opened) await apply(displays.close(change.key));
        await apply(displays.set(change.key, undoPatch(change)));
    };
    const drop = (where) => ({
        onDragOver: (ev) => { if (ev.dataTransfer.types.includes(KEY_TYPE)) { ev.preventDefault(); setOver(where === "loose" ? "loose" : where.id); } },
        onDragLeave: () => setOver(null),
        onDrop: (ev) => { const key = ev.dataTransfer.getData(KEY_TYPE); setOver(null); if (key) moveTo(key, where === "loose" ? "auto" : where); },
    });
    const item = (e) => {
        const o = byKey(e.key);
        return (
            <div key={e.key} role="listitem" className={`cfg-card ${o.placement?.missing ? "is-warn" : ""}`} draggable
                onDragStart={(ev) => { ev.dataTransfer.setData(KEY_TYPE, e.key); ev.dataTransfer.effectAllowed = "move"; }}
                onContextMenu={(ev) => menu(ev, { title: e.label, items: [
                    { label: "Editar a tela", icon: "edit", onSelect: () => onOpenScreen?.(e.key) },
                    o.open
                        ? { label: "Fechar", onSelect: () => apply(displays.close(o.key)) }
                        : { label: "Abrir", icon: "play", onSelect: () => apply(displays.open(o.key, true)) },
                    o.open && { label: "Trazer para a frente", onSelect: () => apply(displays.open(o.key, true)) },
                    "sep",
                    ...mons.map((m) => ({ label: `Abrir na Tela ${m.n}${m.primary ? " (Operador)" : ""}`, icon: "monitor", disabled: m.outs.some((x) => x.key === e.key), onSelect: () => moveTo(e.key, m) })),
                    { label: "Automático", onSelect: () => moveTo(e.key, "auto") },
                    { label: "Sempre numa janela", onSelect: () => moveTo(e.key, "window") },
                    "sep",
                    { label: e.launch ? "Não abrir ao iniciar" : "Abrir ao iniciar", onSelect: () => toggleLaunch(e) },
                    o.key !== "/Projection" && { label: "Remover saída", icon: "trash", onSelect: () => onRemove(o) },
                ].filter(Boolean) })}>
                {card(o, e.how === "gone" ? LOOSE_WORD.gone : "")}
                <button type="button" className={`kx-t mmap-launch ${e.launch ? "is-on" : ""}`} aria-pressed={e.launch} onClick={() => toggleLaunch(e)}
                    title={e.launch ? "Abre sozinha quando o KERYX abre · clique para desligar" : "Não abre sozinha · clique para abrir ao iniciar"}>
                    {e.launch ? "abre ao iniciar" : "não abre sozinha"}
                </button>
            </div>
        );
    };
    return (
        <>
            <div className="omap-top">
                <span className="kx-meta">Cada tela ligada e as saídas que abrem nela. Arraste uma saída para outra tela, ou use o clique direito.</span>
                <span style={{ flex: 1 }} />
                <CfgKey as="span" k="Identificar telas"><Btn onClick={onIdentify} title="Mostra em cada tela ligada o seu número e as saídas que estão nela">Identificar telas</Btn></CfgKey>
            </div>
            <CfgKey as="div" k="Saídas" className="omap" role="list" aria-label="Saídas">
                {mons.map((m) => {
                    const d = list.find((x) => x.id === m.id);
                    return (
                        <section key={m.id} className={`omap-mon ${m.outs.some((o) => o.open) ? "is-live" : ""} ${over === m.id ? "is-over" : ""}`} aria-label={`Tela ${m.n}`} {...drop(m)}>
                            <div className="omap-h">
                                <span className="omap-num" aria-hidden="true">{m.n}</span>
                                <b>Tela {m.n}{m.primary ? " · Operador" : ""}</b>
                                <span className="kx-meta">{[d ? pixelSize(d) : "", m.outs.length ? "" : "livre"].filter(Boolean).join(" · ")}</span>
                            </div>
                            {m.outs.length > 0 && <div className="cfg-grid">{m.outs.map(item)}</div>}
                        </section>
                    );
                })}
                <section className={`omap-mon is-loose ${over === "loose" ? "is-over" : ""}`} aria-label="Sem tela fixa" {...drop("loose")}>
                    <div className="omap-h"><b>Sem tela fixa</b><span className="kx-meta">abrem numa janela, ou na primeira tela livre</span></div>
                    <div className="cfg-grid">{loose.map(item)}{tail}</div>
                </section>
            </CfgKey>
            {change && (
                <div className="mmap-undo" role="status">
                    <Icon name="undo" size={14} /><span>{changeWords(change)}</span>
                    <Btn small onClick={undo}>Desfazer</Btn>
                </div>
            )}
        </>
    );
}

export default function TelasSection({ c, onOpenScreen }) {
    const { displays, state, setState, readError, list, outputs, apply, statusOf: status } = useDisplays(c.say);
    const { themes } = useLibrary();
    const prefRows = useOutputPrefRows();
    const layoutRows = useLayoutRows();
    const church = useChurch();
    const menu = useContextMenu();
    const prefRow = (key) => prefRows.find((r) => r.screen_path === key) || null;
    // Importar ajustes: the file read and checked (outputsFile.js), waiting
    // for the operator to confirm what changes.
    const [pending, setPending] = useState(null);
    // Remover saída asks first, in the console's dialog.
    const confirm = useConfirm();
    if (!displays) return <Empty icon="monitor" title="Telas e saídas">{desktopOnly}</Empty>;
    if (!state) return <Reading what="as telas" error={readError} />;

    // Identificar telas: the same as the Saídas popover's (owner 2026-11-09).
    const identify = () => {
        if (keryx.isPreview) { c.say("Na prévia as telas não se identificam: só no aplicativo."); return; }
        Promise.resolve(displays.identify(Object.fromEntries(outputs.map((o) => [o.key, o.label]))))
            .then((res) => { if (res?.error) c.say(res.error.message); })
            .catch(() => c.say("Não foi possível mostrar os números nas telas."));
    };
    // Exportar / Importar ajustes das saídas (src/lib/outputsFile.js): every
    // output's screen and "Abrir ao iniciar", and every page's Ajustes.
    const exportPrefs = async () => {
        try {
            const file = buildOutputsFile({ outputs, prefRows, themes, layouts: layoutRows, displays: list, appVersion: await appVersion() });
            const res = await displays.exportFile(JSON.stringify(file, null, 2), fileName());
            if (res?.error) c.say(res.error.message);
            else if (res?.data?.file) c.say(`Ajustes das saídas exportados: ${res.data.file}`);
        } catch (err) { c.say(err?.message || "Não foi possível exportar os ajustes das saídas."); }
    };
    const importPrefs = async () => {
        try {
            const res = await displays.importFile();
            if (res?.error) { c.say(res.error.message); return; }
            if (!res?.data) return; // the picker was closed
            const read = readOutputsFile(res.data.text, { themes, layouts: layoutRows, displays: list });
            if (read.error) { c.say(read.error); return; }
            setPending({ read, name: res.data.name || "arquivo" });
        } catch (err) { c.say(err?.message || "Não foi possível ler o arquivo."); }
    };
    // Through the same calls as the rows below: every window and network
    // screen follows at once. Rows are updated or created, never deleted.
    const applyImport = async () => {
        const { read } = pending;
        setPending(null);
        try {
            for (const { key, assignment } of read.assignments) {
                const res = await displays.set(key, assignment);
                if (res?.error) throw new Error(res.error.message);
            }
            for (const w of prefWrites(read.prefs, prefRows)) {
                if (w.op === "update") await keryx.entities.OutputPref.update(w.id, w.data);
                else await keryx.entities.OutputPref.create(w.data);
            }
            const now = await displays.list();
            if (now?.data) setState(now.data);
            c.say("Ajustes das saídas importados.");
        } catch (err) { c.say(err?.message || "Não foi possível importar todos os ajustes das saídas."); }
    };
    const removeOutput = async (o) => {
        const ok = await confirm({ title: `Remover a saída ${o.label}?`, text: "Ela sai das listas e não abre mais ao iniciar. Os ajustes continuam salvos: Adicionar saída traz de volta.", ok: "Remover" });
        if (!ok) return;
        apply(displays.set(o.key, { removed: true }).then((res) => { c.say(`${o.label} removida.`); return res; }));
    };
    // One card per output. A removed output leaves the grid (and Saídas,
    // and Verificar); its entry and OutputPref row stay, so Adicionar saída
    // brings it back as it was.
    const outs = outputs.map((raw) => {
        const look = outputLook(raw.key, prefRow(raw.key));
        return { ...raw, look, label: look.custom || raw.label };
    });
    const active = outs.filter((o) => !o.removed);
    const removedOuts = outs.filter((o) => o.removed);

    return (
        <>
            {/* The monitors stay on top, never folded (owner 2026-10-19: "telas
                1 e 2, e outras que forem ligadas, sempre no topo"), each with the
                cards of its outputs (I2 = A): one list, not a map over a grid. */}
            <CfgGroup id="telas.telas" k="Telas" fold={false}>
                {displays && <div className="sim-action">
                    <SimulateMenu onPick={(path) => (c.openSimulation ? c.openSimulation(path) : relaySend("janela", "simulation.open", { path }))} />
                    <span className="kx-meta">Abre a saída numa janela com o ar do treino. Os envios ficam neste computador até você sair do treino.</span>
                </div>}
                <OutputsMap list={list} outs={active} displays={displays} apply={apply} say={c.say} menu={menu} onOpenScreen={onOpenScreen} onIdentify={identify} onRemove={removeOutput}
                    card={(o, extra) => {
                        const pref = normalizePref(prefRow(o.key));
                        return (
                            <>
                                <button type="button" className="kx-t cfg-card-thumb" onClick={() => onOpenScreen?.(o.key)} title={`Editar ${o.label} no Editor`}>
                                    <OutputPreview path={o.key} pref={pref} design={designOf(pref, layoutRows)} themes={themes} live={c.live} church={church} />
                                </button>
                                <div className="cfg-card-h">
                                    <Icon name={o.look.icon} />
                                    <span className="cfg-card-t">{o.label}</span>
                                    <span className={`cfg-outtab-dot ${o.open ? "is-open" : ""}`} aria-label={o.open ? "aberta" : "fechada"} />
                                    <span style={{ flex: 1 }} />
                                    {o.open
                                        ? <Btn small onClick={() => apply(displays.close(o.key))}>Fechar</Btn>
                                        : <Btn small onClick={() => apply(displays.open(o.key, true))}>Abrir</Btn>}
                                </div>
                                <span className={`kx-meta cfg-card-m ${o.placement?.missing ? "kx-warn" : ""}`}>{[status(o), extra, !isDefaultPref(pref) ? "com ajustes" : ""].filter(Boolean).join(" · ")}</span>
                            </>
                        );
                    }}
                    /* Adicionar saída: the removed ones, back with one click (the entry and the Ajustes were kept). */
                    tail={removedOuts.map((o) => (
                        <CfgKey key={o.key} k="Adicionar saída" as="button" type="button" className="kx-t cfg-card cfg-card-add" title={`Adicionar ${o.label} de volta · os ajustes continuam salvos`}
                            onClick={() => apply(displays.set(o.key, { removed: false }).then((res) => { c.say(`${o.label} adicionada de volta.`); return res; }))}>
                            <span className="cfg-card-plus"><Icon name="plus" /></span>
                            <span className="cfg-card-t">Adicionar {o.label}</span>
                        </CfgKey>
                    ))} />
                <div className="listhead"><span className="kx-meta">Clique numa tela para editá-la no Editor: lá ficam o que ela recebe e o resto dos ajustes. As saídas não aparecem na barra de tarefas; fechar o KERYX fecha todas.</span></div>
            </CfgGroup>
            <AvisosBlock c={c} />
            <TransicoesBlock c={c} />
            <SomBlock c={c} />
            <CfgGroup id="telas.arquivo" k="Arquivo de ajustes" defaultOpen={false} summary={ARQUIVO_SUMMARY}>
                <div className="cfg-file">
                    <CfgKey as="span" k="Exportar ajustes das saídas"><Btn small onClick={exportPrefs} title="Salva num arquivo a tela e os ajustes de cada saída, para restaurar depois ou levar para outro computador">Exportar ajustes…</Btn></CfgKey>
                    <CfgKey as="span" k="Importar ajustes das saídas"><Btn small onClick={importPrefs} title="Abre um arquivo exportado e mostra o que muda antes de aplicar">Importar ajustes…</Btn></CfgKey>
                    <span className="kx-meta">a tela e os ajustes de cada saída, num arquivo para restaurar depois ou levar a outro computador</span>
                </div>
                {pending && (
                    <div className="cfg-import" role="group" aria-label="Importar ajustes das saídas">
                        <span className="kx-section">Importar {pending.name}</span>
                        <span className="kx-meta">{pending.read.exportedAt ? `Exportado em ${new Date(pending.read.exportedAt).toLocaleDateString("pt-BR")} · ` : ""}a tela de {pending.read.outputs} {pending.read.outputs === 1 ? "saída" : "saídas"} e os ajustes de {pending.read.pages} {pending.read.pages === 1 ? "saída" : "saídas"}. Substitui o que está configurado agora nessas saídas.</span>
                        {pending.read.notes.map((n) => <span key={n} className="kx-meta kx-warn">{n}</span>)}
                        <span className="cfg-import-acts"><Btn kind="brand" onClick={applyImport}>Importar</Btn><Btn onClick={() => setPending(null)}>Cancelar</Btn></span>
                    </div>
                )}
            </CfgGroup>
        </>
    );
}
