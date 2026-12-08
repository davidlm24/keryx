import React, { useEffect, useState } from "react";
import { Btn, Seg } from "../kx";
import { FormRow, Switch, CfgGroup, useBridge } from "./parts";
import ShortcutList from "../ShortcutList";
import { MODULES, DENSITIES, densityOf } from "@/lib/console/layout";
import { relaySend } from "@/lib/janelaRelay";
import { LETTER_KEYS, LETTER_KEYS_HINT, letterKeys, ESC_KEYS, ESC_KEYS_HINT, escKey, DOUBLE_CLICK, DOUBLE_CLICK_HINT, doubleClick } from "@/lib/console/keys";
import { usePrefs, updateUser } from "@/hooks/useUser";
import { machineSummary, shortcutsSummary } from "@/lib/console/cfgSummaries";

// The console's zoom steps (electron/consoleZoom.cjs ZOOM_STEPS).
const ZOOMS = [[0.9, "90 %"], [1, "100 %"], [1.1, "110 %"], [1.25, "125 %"], [1.5, "150 %"]].map(([z, l]) => [String(z), l]);

// Console: the operator's screen and this computer. The density is the
// church's (it rides backups); which modules show (the culto's tray), the
// sizes and the arrangement are this computer's, and so are "Ao fechar" and
// "Iniciar com o Windows" (settings.json, electron/closeGuard.cjs). The Ver
// menu keeps its quick toggles.
export default function ConsoleSection({ c, layout, setLayout, restoreLayout }) {
    const system = useBridge("system");
    const [machine, setMachine] = useState(null);
    useEffect(() => {
        let alive = true;
        system?.call("machineGet").then((res) => { if (alive && res?.data) setMachine(res.data); }).catch(() => {});
        // Ctrl+= / Ctrl+− / Ctrl+0 change it from the keyboard too.
        const off = system?.onZoom?.((zoom) => { if (alive) setMachine((m) => (m ? { ...m, zoom } : m)); });
        return () => { alive = false; off?.(); };
    }, [system]);
    const prefs = usePrefs();
    const letters = letterKeys(prefs.letter_keys);
    const esc = escKey(prefs.esc_key);
    const dbl = doubleClick(prefs.double_click);
    const setChoice = (patch, said) => updateUser(patch).then(() => c.say(said)).catch(() => c.say("Não foi possível salvar."));
    const setLetters = (v) => updateUser({ letter_keys: v })
        .then(() => c.say(v === "on" ? "As teclas de uma letra agem sozinhas." : v === "shift" ? "As teclas de uma letra agora pedem Shift." : "As teclas de uma letra estão desligadas."))
        .catch(() => c.say("Não foi possível salvar."));
    const change = async (op, args, message) => {
        try {
            const res = await system.call(op, args);
            if (res?.error) { c.say(res.error.message); return; }
            setMachine(res.data);
            if (message) c.say(message);
        } catch { c.say("Não foi possível salvar."); }
    };
    // Detached (/Janela, Rodada F5): the arrangement is the console's own
    // state, so its rows open there; the rest of this computer's settings stay.
    if (!layout && !c.detached) return null;
    const login = machine?.login;
    const inConsole = () => { if (relaySend("janela", "console.open", { what: "settings", section: "console" })) c.say("Configurações › Console abriu no console."); };
    return (
        <>
            <CfgGroup id="console.disposicao" k="Painéis" fold={false}>
            <div className="frm">
                {!layout && <FormRow k="Painéis">
                    <Btn small onClick={inConsole}>Abrir no console</Btn>
                    <span className="kx-meta">os painéis e a densidade são do console · ajuste-os lá</span>
                </FormRow>}
                {layout && <><FormRow k="Módulos">
                    {MODULES.map(([key, name]) => (
                        <span key={key} className="cfg-launch">
                            <Switch on={!layout.hidden[key]} onChange={(on) => setLayout({ ...layout, hidden: { ...layout.hidden, [key]: !on } })} label={`Mostrar ${name}`} />
                            <span className="kx-meta">{name}</span>
                        </span>
                    ))}
                    <span className="kx-meta">deste computador</span>
                </FormRow>
                <FormRow k="Densidade">
                    <Seg small label="Densidade" value={densityOf(layout)} onChange={(v) => setLayout({ ...layout, density: v })} options={DENSITIES} />
                    <span className="kx-meta">a altura das linhas das listas · da igreja, viaja no backup</span>
                </FormRow>
                <FormRow k="Restaurar">
                    <Btn small onClick={restoreLayout}>Restaurar painéis</Btn>
                    <span className="kx-meta">volta os painéis, a densidade, os tamanhos e a ordem das colunas ao padrão · deste computador</span>
                </FormRow></>}
            </div>
            </CfgGroup>
            <CfgGroup id="console.computador" k="Este computador" summary={machineSummary(machine)}>
            <div className="frm">
                <FormRow k="Zoom">
                    <Seg small label="Zoom do console" value={String(machine?.zoom ?? 1)} options={ZOOMS.map(([v, l]) => [v, l, machine?.zoom === undefined ? { disabled: true } : undefined])}
                        onChange={(v) => machine?.zoom !== undefined && change("machineSet", { zoom: Number(v) })} />
                    <span className="kx-meta">{machine?.zoom === undefined ? "só no aplicativo" : "tudo no console maior ou menor · Ctrl+= Ctrl+− Ctrl+0 ou Ctrl+roda · as saídas não mudam · deste computador"}</span>
                </FormRow>
                <FormRow k="Ao fechar">
                    <Switch on={machine ? machine.confirmClose : true} disabled={!system || !machine} label="Perguntar antes de fechar o KERYX"
                        onChange={(on) => change("machineSet", { confirmClose: on }, on ? "O KERYX pergunta antes de fechar." : "Fechar o KERYX não pergunta mais.")} />
                    <span className="kx-meta">fechar tira tudo das telas · deste computador</span>
                </FormRow>
                <FormRow k="Iniciar com o Windows">
                    <Switch on={Boolean(login?.on)} disabled={!login?.available} label="Abrir o KERYX quando o Windows iniciar"
                        onChange={(on) => change("loginSet", { on }, on ? "O KERYX abre quando o Windows iniciar." : "O KERYX não abre mais sozinho.")} />
                    <span className={login?.blocked ? "kx-warn" : "kx-meta"}>
                        {!login?.available ? "só no KERYX instalado" : login.blocked ? "desativado no Gerenciador de Tarefas do Windows (Inicializar)" : "as saídas com Abrir ao iniciar abrem em tela cheia logo depois · deste computador"}
                    </span>
                </FormRow>
            </div>
            </CfgGroup>
            <CfgGroup id="console.atalhos" k="Atalhos" defaultOpen={false} summary={shortcutsSummary(letters, { esc, dbl })}>
                <div className="frm">
                    <FormRow k="Teclas de uma letra">
                        <Seg small label="Teclas de uma letra" value={letters} onChange={setLetters} options={LETTER_KEYS} />
                        <span className="kx-meta">{LETTER_KEYS_HINT[letters]} · da igreja, viaja no backup</span>
                    </FormRow>
                    <FormRow k="Esc com algo no ar">
                        <Seg small label="Esc com algo no ar" value={esc} onChange={(v) => setChoice({ esc_key: v }, `Esc: ${ESC_KEYS.find(([k]) => k === v)[1].toLowerCase()}.`)} options={ESC_KEYS} />
                        <span className="kx-meta">{ESC_KEYS_HINT[esc]}</span>
                    </FormRow>
                    <FormRow k="Duplo clique numa linha">
                        <Seg small label="Duplo clique numa linha" value={dbl} onChange={(v) => setChoice({ double_click: v }, `Duplo clique: ${DOUBLE_CLICK.find(([k]) => k === v)[1].toLowerCase()}.`)} options={DOUBLE_CLICK} />
                        <span className="kx-meta">{DOUBLE_CLICK_HINT[dbl]}</span>
                    </FormRow>
                </div>
                <div className="cfg-shortcuts"><ShortcutList /></div>
                <div className="listhead"><span className="kx-meta">{letters === "off" ? "Também em Ajuda › Atalhos." : "Também no ? do console e em Ajuda › Atalhos."}</span></div>
            </CfgGroup>
        </>
    );
}
