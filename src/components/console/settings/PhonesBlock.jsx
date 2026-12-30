import React, { useEffect, useState } from "react";
import QRCode from "react-qr-code";
import Icon from "../Icon";
import { Btn } from "../kx";
import { phonesSummary } from "@/lib/console/cfgSummaries";
import { codeQuestion, dropQuestion } from "@/lib/console/cfgQuestions";
import { FormRow, Switch, CfgGroup, CfgKey } from "./parts";
import { useConfirm } from "../ConfirmDialog";
import { useContextMenu } from "../ContextMenu";
import { menuItem } from "@/lib/console/menuLabels";
import { devicesOf, codePhonesOf, seenWords, codeLine } from "@/lib/console/phoneDevices";
import PairDialog from "./PairDialog";

// How long Mostrar código keeps the code on screen.
const SHOW_MS = 30000;

// The Controle, the one door a phone enters by (electron/network.cjs,
// lan.cjs): a phone on the church Wi-Fi that conducts the service — slides,
// Tela preta, Logo, the Setlist, a Bíblia reference, Encerrar (held down).
// The console runs what it asks as its own keys would (useRemote.js). Its own
// switch, code and key: a new code signs out only the phones that typed it.
// The Púlpito's phones live in this card, paired by QR.
const DOOR = {
    k: "Controle", icon: "monitor",
    ops: { set: "setRemote", reveal: "revealRemoteCode", code: "newRemoteCode", drop: "disconnectRemotes" },
    switchLabel: "Ligar o Controle",
    on: "Controle ligado: digite o código no celular.", off: "Controle desligado.",
    none: "Desligado · nenhum celular pode mexer nas telas",
    what: "Muda o que está no ar: slides, Tela preta, Logo, a setlist, versículos e Encerrar (segurando o botão). Com as telas travadas, nada novo vai ao ar. O que o celular põe no ar aparece aqui no console.",
};

const phonesOf = (info) => (info.clients || []).filter((cl) => cl.screen === "/Remote");

// One network call: the toast says the outcome, the info that comes back
// redraws the section.
function useRun(c, network, setInfo) {
    const [busy, setBusy] = useState(false);
    const run = async (op, args, done) => {
        setBusy(true);
        try {
            const res = await network.call(op, args);
            if (res?.error) { c.say(res.error.message); return null; }
            if (res?.data?.port !== undefined || res?.data?.remote) setInfo(res.data);
            if (done) c.say(done);
            return res?.data ?? null;
        } catch (err) {
            c.say(err?.message || "Não foi possível mudar o celular.");
            return null;
        } finally { setBusy(false); }
    };
    return [run, busy];
}

// The firewall of Windows (owner 2026-10-30, F = A): on 30/10 it allowed
// KERYX only on Public networks while the Wi-Fi was Private, and every phone
// was refused while the QR looked fine. Read once when the block shows
// (electron/firewall.cjs); "Liberar no firewall…" asks Windows, which asks
// for the administrator's password — nothing changes without that click.
function FirewallLine({ c, network }) {
    const [fw, setFw] = useState(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        let alive = true;
        network.call("firewall").then((res) => { if (alive && res?.data) setFw(res.data); }).catch(() => {});
        return () => { alive = false; };
    }, [network]);
    if (!fw?.blocked) return null;
    const allow = async () => {
        setBusy(true);
        try {
            const res = await network.call("allowFirewall");
            if (res?.error) { c.say(res.error.message); return; }
            setFw(res.data);
            c.say(res.data?.blocked ? "O firewall ainda bloqueia: faça à mão, como diz abaixo." : "Liberado: os celulares já entram nesta rede.");
        } finally { setBusy(false); }
    };
    return (
        <div className="cfg-fw" role="status">
            <span>O firewall do Windows está bloqueando os celulares nesta rede.</span>
            <Btn small kind="brand" disabled={busy} onClick={allow} title="O Windows pede a senha de administrador">Liberar no firewall…</Btn>
            <details>
                <summary>Como fazer à mão</summary>
                Segurança do Windows › Firewall e proteção de rede › Permitir um aplicativo pelo firewall › Alterar configurações › na linha KERYX, marque Privada e Pública › OK.
            </details>
        </div>
    );
}

// One phone paired by QR (owner 2026-11-08, mockup board 1): its dot (green
// while connected now), its name and when it was seen; ⋯ or a right click
// opens Renomear… and Desconectar….
function DeviceRow({ device, onMenu }) {
    return (
        <div className="kx-row cfg-dev" onContextMenu={onMenu} title={device.agent || device.name}>
            <span className={`cfg-dev-dot ${device.online ? "is-on" : ""}`} aria-hidden="true" />
            <span className="cfg-dev-t">
                <span className="cfg-dev-n">{device.name}</span>
                {/* A Púlpito says so (quadro 4 = C): it lives in the Controle's card. */}
                <span className="kx-meta">{device.role === "pulpit" ? `Púlpito · ${seenWords(device)}` : seenWords(device)}</span>
            </span>
            <button type="button" className="kx-btn kx-t kx-btn-icon" aria-label={`Opções de ${device.name}`} onClick={onMenu}><Icon name="more" /></button>
        </div>
    );
}

// The Controle's card: its switch, its code (shown on demand, renewed) and
// the phones that entered by it.
function Door({ c, network, info, setInfo, url, askText }) {
    const state = info.remote || { enabled: false, hasCode: false };
    const [run, busy] = useRun(c, network, setInfo);
    const [code, setCode] = useState("");
    useEffect(() => {
        if (!code) return undefined;
        const t = setTimeout(() => setCode(""), SHOW_MS);
        return () => clearTimeout(t);
    }, [code]);
    const reveal = async () => {
        if (code) { setCode(""); return; }
        const data = await run(DOOR.ops.reveal);
        if (data?.code) setCode(data.code);
    };
    const phones = phonesOf(info);
    const paired = devicesOf(info);
    const byCode = codePhonesOf(info);
    const [pairing, setPairing] = useState(false);
    const confirmAsk = useConfirm();
    const newCode = async () => {
        if (!(await confirmAsk(codeQuestion()))) return;
        await run(DOOR.ops.code, undefined, "Código novo. Esses celulares precisam digitá-lo de novo.");
        setCode("");
    };
    const dropAll = async () => {
        if (await confirmAsk(dropQuestion())) await run(DOOR.ops.drop, undefined, "Aparelhos desconectados. Para voltar, cada um escaneia um QR novo ou digita o código.");
    };
    const menu = useContextMenu();
    const rename = async (dv) => {
        const name = await askText?.({ title: "Renomear o aparelho", initial: dv.name, placeholder: "Celular do João", ok: "Renomear" });
        if (name && name.trim() && name.trim() !== dv.name) await run("renameDevice", { id: dv.id, name: name.trim() });
    };
    const disconnect = async (dv) => {
        const yes = await confirmAsk({ title: `Desconectar ${dv.name}?`, text: "Este aparelho sai agora e, para voltar, escaneia um QR novo ou digita o código.", ok: "Desconectar", danger: true });
        if (yes) await run("removeDevice", { id: dv.id }, `${dv.name} desconectado.`);
    };
    const deviceMenu = (dv) => (e) => {
        e.preventDefault();
        menu(e, { title: dv.name, items: [
            // F2 does nothing here: no key in the menu (a key only where it works).
            menuItem("renomearPergunta", { kbd: undefined, onSelect: () => rename(dv) }),
            { label: "Desconectar…", icon: "unplug", air: true, onSelect: () => disconnect(dv) },
        ] });
    };
    const head = (
        <>
            <Icon name={DOOR.icon} />
            <span className="cfg-door-t">{DOOR.k}</span>
            <Switch on={state.enabled} small disabled={busy} label={DOOR.switchLabel} onChange={(on) => run(DOOR.ops.set, on, on ? DOOR.on : DOOR.off)} />
        </>
    );
    return (
        <section className="cfg-door" aria-label={DOOR.k}>
            {/* The k written out: the settings search finds it by it (settingsSearch.js). */}
            <CfgKey k="Controle" className="cfg-door-h">{head}</CfgKey>
            <span className="kx-meta">{state.enabled ? DOOR.what : DOOR.none}</span>
            {state.enabled && (
                <div className="frm">
                    <FormRow k="Código">
                        {code ? <span className="kx-countdown cfg-pin">{code.split("").join(" ")}</span> : <span className="kx-meta cfg-pin" aria-hidden="true">••••••</span>}
                        <Btn disabled={busy} on={Boolean(code)} onClick={reveal}>{code ? "Ocultar" : "Mostrar código"}</Btn>
                        <Btn disabled={busy} onClick={newCode}>Trocar o código…</Btn>
                    </FormRow>
                </div>
            )}
            {state.enabled && (
                <div className="cfg-devs" aria-label={`Aparelhos do ${DOOR.k}`}>
                    <span className="kx-meta cfg-devs-h">Aparelhos · {paired.length}</span>
                    {paired.map((dv) => <DeviceRow key={dv.id} device={dv} onMenu={deviceMenu(dv)} />)}
                    <span className="kx-meta cfg-devs-code"><Icon name="lock" />{codeLine(byCode)}</span>
                    {/* The settings search jumps here (settingsSearch.js). */}
                    <CfgKey k="Conectar um aparelho" className="cfg-devs-acts">
                        <Btn kind="brand" disabled={busy || !url} title={url ? "" : "Primeiro ligue as telas em Configurações › Telas na rede"} onClick={() => setPairing(true)}><Icon name="qr" />Conectar um aparelho…</Btn>
                        <Btn disabled={busy || (!phones.length && !paired.length)} onClick={dropAll}>Desconectar todos…</Btn>
                    </CfgKey>
                </div>
            )}
            {pairing && <PairDialog url={url} network={network} say={c.say} onClose={() => setPairing(false)} onPaired={() => network.call("info").then((res) => res?.data && setInfo(res.data)).catch(() => {})} />}
        </section>
    );
}

// KERYX no celular (owner 2026-10-27): the main switch, the one address and
// its QR code, then the Controle's card.
export default function PhonesBlock({ c, network, info, setInfo, url, askText = null }) {
    const [run, busy] = useRun(c, network, setInfo);
    const on = Boolean(info.phones?.enabled);
    const phones = phonesOf(info);
    const address = url ? `${url}/Remote` : "";
    return (
        <CfgGroup id="rede.celular" k="KERYX no celular" summary={phonesSummary(info, phones.length)}>
            <div className="frm">
                <FormRow k="Celulares">
                    <Switch on={on} disabled={busy} label="Ligar o KERYX no celular" onChange={(next) => run("setPhones", next, next ? "KERYX no celular ligado: abra o endereço no celular e digite o código." : "KERYX no celular desligado. Os celulares conectados saíram.")} />
                    <span className={on ? "kx-prev" : "kx-meta"}>
                        {on ? `Ligado · ${phones.length} ${phones.length === 1 ? "celular conectado" : "celulares conectados"}` : "Desligado · nenhum celular entra"}
                    </span>
                </FormRow>
            </div>
            {on && info.running && address && (
                <div className="cfg-qr">
                    <div className="cfg-qr-box"><QRCode value={address} size={132} /></div>
                    <div className="cfg-qr-list">
                        <span className="kx-meta">No celular, abra:</span>
                        <div className="cfg-url"><code className="is-main">{address}</code><Icon name="tablet" /></div>
                        <span className="kx-meta">No celular, a pessoa digita o código do Controle.</span>
                    </div>
                </div>
            )}
            {on && info.running && <FirewallLine c={c} network={network} />}
            {on && !info.running && <div className="listhead"><span className="kx-warn">Primeiro ligue as telas em Configurações › Telas na rede.</span></div>}
            {on && (
                <>
                    <div className="cfg-doors">
                        <Door c={c} network={network} info={info} setInfo={setInfo} url={info.running ? url : ""} askText={askText} />
                    </div>
                    <div className="listhead"><span className="kx-meta">O código tem 6 números, pedidos uma vez em cada celular, e não é o PIN das telas. Trocar o código desconecta só quem o digitou; os aparelhos conectados por QR continuam. Se o endereço deste computador mudar, eles escaneiam de novo: reserve o IP dele no roteador.</span></div>
                </>
            )}
        </CfgGroup>
    );
}
