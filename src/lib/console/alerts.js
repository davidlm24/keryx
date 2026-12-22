// The screens' alerts in the top bar (owner 2026-12-02, mockup "Alertas das
// telas · onde mostrar", A; they were cards floating at the console's top
// right since 2026-11-14 and covered the Setlist's header and the Programa):
// the outputs status ("2 telas") turns into one alert per state — the output
// banner outputHealth picks (outputs.js: one output at a time) and Telas
// travadas — each the state's glyph, a short title (a click opens Saídas)
// and the filled main action; the old explanation is the title's tooltip
// (`tip`) and the rest of the actions its right click (`menu`). A new `id`
// pulses its ring again. The actions are names the console wires
// (Console.jsx): black, logo, outs, reopen, forget, close, unlock, sound.
// `sound`: the sound engine stopped (owner 2026-12-22, mark 34 = A): the alert
// stands with the others, after the output's, until the sound is back.
export function alertCards({ banner = null, tries = 0, lastOkAt = 0, hhmm = () => "—", locked = false, sound = false } = {}) {
    const out = [];
    const more = banner?.more ? ` · e mais ${banner.more}` : "";
    if (banner?.kind === "reconnecting") {
        // Only the Projeção's tries are counted (Console.jsx).
        const projector = banner.row.key === "/Projection";
        out.push({
            id: `rec:${banner.row.id}`, state: "warn", role: "alert", icon: "warn",
            title: `${banner.row.name} · reconectando${projector ? ` (${tries})` : ""}${more}`,
            tip: `ATENÇÃO · ${projector ? `última conexão boa às ${hhmm(lastOkAt)} · ` : ""}o monitor escolhido não está ligado`,
            main: { label: "Ver saídas", act: "outs" },
            menu: [{ label: "Tela preta", act: "black" }, { label: "Mostrar logo", act: "logo" }],
        });
    } else if (banner) {
        const reopen = banner.kind === "closed" || banner.kind === "failed";
        out.push({
            id: `out:${banner.row.id}:${banner.row.droppedAt || 0}`, state: "warn", role: "alert", icon: "warn",
            title: `${banner.title}${more}`,
            tip: banner.sub,
            main: reopen ? { label: "Reabrir", act: "reopen" } : { label: "Ver saídas", act: "outs" },
            menu: [
                reopen ? { label: "Ver saídas", act: "outs" } : null,
                // One that stopped answering is forgotten by closing its dead window (DEZ-283).
                banner.kind === "failed"
                    ? { label: "Esquecer", act: "close", title: "Fechar esta saída e não avisar mais sobre ela" }
                    : { label: "Esquecer", act: "forget", title: "Não avisar mais sobre esta saída nesta sessão" },
            ].filter(Boolean),
        });
    }
    if (sound) {
        out.push({
            id: "sound", state: "warn", role: "alert", icon: "warn",
            title: "O som parou",
            tip: "nada toca neste computador · o KERYX tenta de novo a cada minuto",
            main: { label: "Reiniciar o som", act: "sound" },
            menu: null,
        });
    }
    if (locked) {
        out.push({
            id: "locked", state: "rh", role: "status", icon: "lock",
            title: "Travadas",
            tip: "Telas travadas · nada novo vai às telas · prepare à vontade; Tela preta, Logo, Limpar e Encerrar continuam valendo.",
            main: { label: "Destravar", act: "unlock" },
            menu: null,
        });
    }
    return out;
}
