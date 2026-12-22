import React, { useEffect, useState } from "react";
import QRCode from "react-qr-code";
import Icon from "../Icon";
import { Btn, Field, Empty } from "../kx";
import { Switch, desktopOnly, CfgKey, CfgGroup, Reading } from "./parts";
import { useNetworkInfo } from "./useDisplays";
import { byGroup, screenClients, netName, netState, BROWSER_MIN } from "@/lib/console/outputs";
import { NetShow } from "../Popovers";
import { useOutputLooks, useOutputPrefRows } from "@/hooks/useOutputPref";
import OutputPreview from "./OutputPreview";
import { openEditor } from "@/lib/editorWindow";
import { normalizePref, designOf } from "@/lib/outputPrefs";
import { useLayoutRows } from "@/hooks/useLayout";
import { useChurch } from "@/hooks/useChurch";
import { useThemes } from "../useConsoleData";
import { enderecosSummary, connectedSummary } from "@/lib/console/cfgSummaries";
import { pinQuestion } from "@/lib/console/cfgQuestions";
import { useConfirm } from "../ConfirmDialog";

// How long Mostrar PIN keeps it on screen.
const SHOW_PIN_MS = 30000;

// Six digits, as the phones' codes, from the system's random source (not
// Math.random). One typed by hand may have 4 to 8.
const newPin = () => {
    const n = new Uint32Array(1);
    crypto.getRandomValues(n);
    return String(100000 + (n[0] % 900000));
};

// Telas na rede: tablets, TVs and the stage monitor on the church Wi-Fi open
// the screen pages in a browser (electron/lan.cjs). On/off, the address and
// its QR code, the PIN and who is connected now. Rodada H1 (owner
// 2026-10-19): groups — Conexão (the switch and the PIN, static), Endereços
// and Telas conectadas pela rede. The phones are in Conexões (PhonesBlock).
export default function RedeSection({ c, askText = null }) {
    const look = useOutputLooks();
    const prefRows = useOutputPrefRows();
    const layoutRows = useLayoutRows();
    const church = useChurch();
    const themes = useThemes();
    const { network, info, setInfo, readError } = useNetworkInfo();
    const [pin, setPin] = useState("");
    const [shownPin, setShownPin] = useState("");
    const [busy, setBusy] = useState(false);
    const confirmAsk = useConfirm();
    // Mostrar PIN: read on demand, shown for a while, gone when the section closes.
    useEffect(() => {
        if (!shownPin) return undefined;
        const t = setTimeout(() => setShownPin(""), SHOW_PIN_MS);
        return () => clearTimeout(t);
    }, [shownPin]);
    if (!network) return <Empty icon="wifi" title="Telas na rede">{desktopOnly}</Empty>;
    if (!info) return <Reading what="a rede" error={readError} />;

    // -> the network as it is now when the change was saved, else null.
    const run = async (op, args, done) => {
        setBusy(true);
        try {
            const res = await network.call(op, args);
            if (res?.error) { c.say(res.error.message); return null; }
            setInfo(res.data);
            if (done) c.say(done);
            return res.data;
        } catch (err) {
            c.say(err?.message || "Não foi possível mudar as telas na rede.");
            return null;
        } finally { setBusy(false); }
    };
    // The PIN shows only once it is saved. Over one that exists (Gerar novo,
    // Salvar PIN, Tirar o PIN) it asks first: every device goes out.
    const savePin = async (value) => {
        if (info.hasPin && !(await confirmAsk(pinQuestion(value)))) return;
        const ok = await run("setPin", value, value ? "PIN salvo. Os aparelhos conectados vão pedir o PIN novo." : "PIN tirado.");
        if (!ok) return;
        setShownPin(value);
        setPin("");
    };
    const revealPin = async () => {
        if (shownPin) { setShownPin(""); return; }
        try {
            const res = await network.call("revealPin");
            if (res?.error) c.say(res.error.message);
            else if (res?.data?.pin) setShownPin(res.data.pin);
        } catch { c.say("Não foi possível ler o PIN."); }
    };
    // Turned on for the first time, a PIN comes with it (network.cjs): shown.
    const turn = async (on) => {
        const now = await run("setEnabled", on);
        if (!now?.hasPin || info.hasPin) return;
        if (now.running) c.say("Telas na rede ligadas com um PIN. Cada aparelho pede uma vez.");
        revealPin();
    };
    const copy = (url) => {
        const fail = () => c.say(`Não foi possível copiar. O endereço é ${url}`);
        try { navigator.clipboard.writeText(url).then(() => c.say("Endereço copiado."), fail); } catch { fail(); }
    };
    const main = info.urls?.[0];
    // The phones are listed in KERYX no celular, never as screens.
    const clients = screenClients(info.clients);
    // The pages a screen may show, with the operator's names ("Mostra").
    const screenNames = (info.screens || []).map((s) => ({ path: s.path, label: look(s.path).custom || s.label }));

    return (
        <>
            <CfgGroup id="rede.conexao" k="Conexão" fold={false}>
            <div className="frm">
                <CfgKey as="span" k="Ligar telas na rede" className="k">Ligado</CfgKey>
                <div className="frm-v">
                    <Switch on={info.enabled} disabled={busy} onChange={turn} label="Ligar telas na rede" />
                    <span className={info.running ? "kx-prev" : info.enabled ? "kx-warn" : "kx-meta"}>
                        {info.running ? `Ligado · ${clients.length} ${clients.length === 1 ? "tela conectada" : "telas conectadas"}` : info.enabled ? "Ligado, mas não está funcionando" : "Desligado"}
                    </span>
                    {info.error && <span className="kx-warn">{info.error}</span>}
                </div>
                <CfgKey as="span" k="PIN" className="k">PIN</CfgKey>
                <div className="frm-v">
                    {shownPin ? <span className="kx-countdown cfg-pin">{shownPin.split("").join(" ")}</span> : <span className="kx-meta">{info.hasPin ? "Ativo · cada aparelho pede uma vez" : "Sem PIN · qualquer aparelho na rede pode ver as telas"}</span>}
                    {info.hasPin && <Btn disabled={busy} on={Boolean(shownPin)} onClick={revealPin}>{shownPin ? "Ocultar" : "Mostrar PIN"}</Btn>}
                    <Btn disabled={busy} onClick={() => savePin(newPin())}>{info.hasPin ? "Gerar novo…" : "Gerar novo"}</Btn>
                    {info.hasPin && <Btn disabled={busy} onClick={() => savePin("")}>Tirar o PIN…</Btn>}
                </div>
                <span className="k" />
                <div className="frm-v">
                    <Field icon={null} value={pin} onChange={(v) => setPin(v.replace(/\D/g, "").slice(0, 8))} placeholder="Ou digite um PIN (4 a 8 números)" onKeyDown={(e) => { if (e.key === "Enter" && pin.length >= 4) savePin(pin); }} style={{ maxWidth: 280 }} />
                    <Btn kind="brand" disabled={busy || pin.length < 4} onClick={() => savePin(pin)}>Salvar PIN</Btn>
                </div>
            </div>
            <div className="listhead"><span className="kx-meta">Na primeira vez o Windows pergunta se o KERYX pode usar a rede: permita em redes privadas.</span></div>
            </CfgGroup>
            <CfgGroup id="rede.enderecos" k="Endereços" summary={enderecosSummary(info)}>
            {!info.running && <div className="listhead"><span className="kx-meta">Ligue as telas na rede para ver os endereços de cada tela.</span></div>}
            {info.running && (
                <div className="cfg-qr">
                    {main && <div className="cfg-qr-box"><QRCode value={main.url} size={132} /></div>}
                    <div className="cfg-qr-list">
                        <span className="kx-meta">No navegador do tablet ou da TV (mesmo Wi-Fi), abra:</span>
                        {(info.urls || []).length === 0 && <span className="kx-warn">Este computador não está ligado a nenhuma rede local.</span>}
                        {(info.urls || []).map((u, i) => (
                            <div key={u.url} className="cfg-url">
                                <code className={i === 0 ? "is-main" : ""}>{u.url}</code>
                                <button type="button" className="kx-btn kx-btn-icon kx-t" onClick={() => copy(u.url)} aria-label={`Copiar ${u.url}`} title="Copiar"><Icon name="copy" /></button>
                                {i > 0 && <span className="kx-meta">{u.name}</span>}
                            </div>
                        ))}
                        {/* The minimum beside the QR (owner 2026-12-22, mark 12). */}
                        <span className="kx-meta">O navegador precisa ser de 2023 para cá: {BROWSER_MIN}.</span>
                    </div>
                </div>
            )}
            {/* Each screen by what it is for, with its own address: a device can
                open it straight away, and OBS needs the Transmissão one. */}
            {info.running && main && byGroup(info.screens || [], (s) => s.path).map((g) => (
                <React.Fragment key={g.key}>
                    <div className="listhead"><span className="kx-section">{g.label}</span></div>
                    {g.items.map((s) => (
                        <React.Fragment key={s.path}>
                        <div className="kx-row cfg-screen">
                            <span className="kx-glyph"><Icon name={look(s.path).icon} /></span>
                            <div className="kx-row-main"><div className="kx-row-title">{s.label}</div><div className="kx-row-meta">{s.hint}</div></div>
                            <code className="cfg-screen-url">{`${main.url}${s.path}`}</code>
                            <button type="button" className="kx-btn kx-btn-icon kx-t" onClick={() => copy(`${main.url}${s.path}`)} aria-label={`Copiar o endereço de ${s.label}`} title="Copiar o endereço"><Icon name="copy" /></button>
                            {s.path === "/StreamView" && <Btn onClick={() => { const r = openEditor({ screen: s.path, from: "Telas na rede" }); if (r?.error) c.say(r.error); }} title="Cor, tamanho e posição da faixa da legenda, no Editor"><Icon name="sliders" />Ajustes</Btn>}
                        </div>
                        </React.Fragment>
                    ))}
                </React.Fragment>
            ))}
            </CfgGroup>
            <CfgGroup id="rede.conectadas" k="Telas conectadas pela rede" summary={connectedSummary(clients, info.running)}>
            {!clients.length && <div className="listhead"><span className="kx-meta">{info.running ? "Nenhuma agora." : "Ligue as telas na rede para os aparelhos se conectarem."}</span></div>}
            {clients.map((cl) => {
                const path = cl.screen || "";
                // One behind the notice of a browser too old draws no page.
                const pref = path && cl.old !== 2 ? normalizePref(prefRows.find((r) => r.screen_path === path) || null) : null;
                const st = netState(cl);
                return (
                    <div key={`${cl.ip}-${cl.since}`} className="kx-row cfg-net-row">
                        {/* A still of what this screen draws right now: the same
                            page, the same settings, the same live state. */}
                        {pref
                            ? <span className="cfg-net-thumb"><OutputPreview path={path} pref={pref} design={designOf(pref, layoutRows)} themes={themes} live={c.live} church={church} /></span>
                            : <span className="kx-glyph"><Icon name="tv" /></span>}
                        <div className="kx-row-main"><div className="kx-row-title">{cl.screenId ? netName(cl) : cl.label || "Página inicial"}</div><div className="kx-row-meta" title={st.hint || undefined}><i className="kx-dot" style={{ background: st.warn ? "var(--warn)" : "var(--ok)", marginRight: "var(--space-1)" }} /><span className={st.warn ? "kx-warn" : ""}>{st.text}</span> · {st.rest}</div></div>
                        {/* A screen with its own id (owner 2026-11-15, R1 = A, R2 = A):
                            what it shows, chosen here, and its name. */}
                        {cl.screenId && (
                            <span className="cfg-net-acts">
                                <NetShow row={{ ...cl, name: netName(cl), page: cl.label }} screens={screenNames} onShow={(id, to, name) => run("screenShow", { id, path: to }, `${name} vai mostrar ${to === "/" ? "a página inicial" : screenNames.find((s) => s.path === to)?.label || to}.`)} />
                                {askText && <Btn small disabled={busy} onClick={async () => { const name = await askText({ title: "Renomear a tela", initial: cl.name || "", placeholder: "TV do palco", ok: "Renomear", hint: "Fica neste computador; aparece em Saídas e aqui" }); if (name != null) run("screenRename", { id: cl.screenId, name }, "Nome salvo."); }} title="Dar um nome a esta tela">Renomear…</Btn>}
                            </span>
                        )}
                    </div>
                );
            })}
            </CfgGroup>
        </>
    );
}
