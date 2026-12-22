import React, { useCallback, useEffect, useRef, useState } from "react";
import { keryx } from "@/api/keryxClient";
import Icon from "./Icon";
import { Btn } from "./kx";
import { useDialogFocus, useDialogStart } from "./useDialogFocus";
import { installedVersions, installedOrder, forgetInstalledVersions } from "@/lib/bibleText";
import { BIBLE_VERSIONS, editionPlan } from "@/lib/bibleBooks";
import { getPrefs } from "@/hooks/useUser";
import { isFontKey } from "@/lib/fonts";
import { useChurchFonts } from "./useConsoleData";
import { mediaLine, lookLine } from "@/lib/console/verifyMedia";
import { setlistFiles, goneItems } from "@/lib/console/cultoFiles";
import { familiesInUse } from "@/lib/console/fontUse";
import { outputLine } from "@/lib/console/verifyOutputs";

// Verificar: the readiness check before the service. Every line is a real
// check, never a promise: output windows and network screens, every media
// file the rundown uses (a HEAD request to the local media server, which
// answers 404 when the file is gone), the fonts, the Bible versions installed
// for offline use, and what needs the internet. States: Pronto / Atenção / Falta.

const STATE = { ok: ["Pronto", "kx-prev"], warn: ["Atenção", "kx-warn"], miss: ["Falta", "kx-warn"], info: ["—", "kx-meta"] };
const isExternal = (url) => /^https?:\/\//.test(url || "") && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url);

async function fileState(url) {
    if (!url) return "miss";
    if (isExternal(url)) return "net";
    try {
        const res = await fetch(url, { method: "HEAD", cache: "no-store" });
        return res.ok ? "ok" : "miss";
    } catch {
        return "miss";
    }
}

// `outputs`: the local rows of outputHealth (outputs.js), as Saídas has them;
// `looks`: what the culto puts on the screens besides its items (cultoLooks.js).
export default function VerifyView({ c, items, data, media: rows = data.media, looks = [], outputs, network, onIdentify, onOpenOutput, onClose, onSettings, onOpenMedia, onAction }) {
    const [groups, setGroups] = useState(null);
    const [running, setRunning] = useState(false);
    const [installing, setInstalling] = useState(null);
    const churchFonts = useChurchFonts().families;
    const boxRef = useRef(null);
    useDialogFocus(boxRef, true);
    useDialogStart(boxRef, true);

    const run = useCallback(async () => {
        setRunning(true);
        const out = [];
        const line = (title, meta, state, action = null, icon = "check") => ({ title, meta, state, action, icon });

        // Saídas: the windows the main process places, then the network screens.
        const outs = outputs.map((o) => {
            const l = outputLine(o);
            const run = { "Identificar": onIdentify, "Telas e saídas": () => onSettings?.("telas") }[l.action] || (() => onOpenOutput(o.key));
            return line(o.name, l.meta, l.state, { label: l.action, run }, "monitor");
        });
        const nets = network.map((d) => line(d.name, d.online ? "Na rede · respondendo" : `Na rede · sem resposta${d.lastSeen ? ` desde ${new Date(d.lastSeen).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}`, d.online ? "ok" : "warn", null, "tv"));
        if (!outs.length && !nets.length) outs.push(line("Saídas", keryx.isDesktop ? "Nenhuma saída configurada" : "No navegador, as telas abrem em abas", "info", null, "monitor"));
        out.push({ name: "Saídas", lines: [...outs, ...nets] });

        // Mídia da setlist: the files its items play (cultoFiles.js, the same
        // list as Pronto para o culto: the version picked, a song's playback).
        const lists = { songs: data.songs, pieces: data.pieces, materials: data.materials, media: rows, read: data.read };
        const files = setlistFiles(items, lists).filter((f) => f.row);
        const toPlanner = { label: "Planejar o culto", run: () => onAction?.({ kind: "planner" }) };
        const empty = goneItems(items, lists).map((it) => line(it.title || "Sem título", "Não existe mais no KERYX · troque ou tire o item", "miss", toPlanner, "warn"));
        // A PowerPoint cannot go on air, nor a PDF before its pages (Rodada F3).
        const docs = [];
        const openIt = { label: "Abrir a Mídia", run: () => onOpenMedia?.() };
        for (const { title, row, state } of files) if (state === "blocked") docs.push(line(title, row.type === "powerpoint" ? "PowerPoint · não vai ao ar: salve como PDF e envie o PDF" : "PDF · as páginas ainda estão sendo preparadas", "warn", openIt, "film"));
        const media = [];
        const net = [];
        await Promise.all(files.map(async (f) => {
            // The row says whether its file is still coming by the sync or is
            // gone (HEUR-018), or a link YouTube refuses to play here.
            const l = mediaLine(f, await fileState(f.row?.file_url), { online: navigator.onLine });
            (l.net ? net : media).push(line(l.title, l.meta, l.state, l.action ? openIt : null, l.net ? "external" : "film"));
        }));
        media.push(...docs, ...empty);
        out.push({ name: "Mídia da setlist", lines: media.length ? media : [line("Nenhum arquivo na setlist", looks.length ? "Os dos avisos e dos fundos estão abaixo" : "Os itens vão só com o texto", "info", null, "film")] });
        // The avisos' pictures, the papel de parede, the themes' backgrounds, the logo.
        if (looks.length) out.push({ name: "Avisos e fundos", lines: looks.map((k) => { const l = lookLine(k); return line(l.title, l.meta, l.state, l.state !== "ok" && k.action ? { label: k.action.label, run: () => onAction?.(k.action) } : null, "image"); }) });

        // Fontes: Geist ships with KERYX (src/fonts.css) and is the "Sem
        // serifa" of every screen. Loading it for real (document.fonts.check
        // says true even when no Geist face exists) tells whether the bundled
        // file reached this window.
        const fonts = [];
        await document.fonts.ready.catch(() => {});
        const geist = (await document.fonts.load("12px Geist").catch(() => [])).length > 0;
        fonts.push(line("Geist", geist ? "Instalada com o KERYX · a mesma no console e em todas as telas" : "Não carregou: o console e as telas usam a do sistema, e as linhas podem quebrar diferente. Reinicie o KERYX; se continuar, reinstale.", geist ? "ok" : "warn", null, "text"));
        // The church's fonts (Rodada HF1): a theme's or an aviso's family is a KERYX key
        // (the device's font) or a family copied into the library (Media
        // rows of category font); one the church no longer has, or whose
        // file the sync has not brought, is said so.
        for (const { family: f, by } of familiesInUse(data)) {
            if (f === "sans") continue; // Geist, above
            if (isFontKey(f)) { fonts.push(line(f, `Usada por ${by} · fonte do aparelho: uma tela na rede sem ela usa outra e pode quebrar as linhas diferente`, "info", null, "text")); continue; }
            const church = churchFonts.find((x) => x.family === f);
            if (!church) fonts.push(line(f, "Fonte da igreja não encontrada: as telas usam a Geist · copie-a de novo no Editor de temas", "warn", null, "text"));
            else if (church.syncing || church.missing) fonts.push(line(f, church.syncing ? "Arquivo da fonte ainda não chegou (Baixando…) · até lá as telas usam a Geist" : "Arquivo da fonte não encontrado na pasta de mídia · as telas usam a Geist; copie-a de novo no Editor de temas", church.syncing ? "warn" : "miss", null, "text"));
            else fonts.push(line(f, `Fonte da igreja · copiada para todas as telas · ${church.faces.join(", ")}`, "ok", null, "text"));
        }
        out.push({ name: "Fontes", lines: fonts });

        // Bíblia: the versions the rundown and the console use, installed for offline use?
        const bible = [];
        if (keryx.isDesktop) {
            forgetInstalledVersions();
            const installed = await installedVersions({ refresh: true }).catch(() => ({}));
            const order = await installedOrder().catch(() => []);
            const used = new Set();
            used.add(getPrefs().bible_version);
            // The version each reading was saved with (BiblePassage.version).
            const passages = await Promise.all(items.filter((it) => String(it.type).toUpperCase() === "BIBLE" && it.contentId)
                .map((it) => keryx.entities.BiblePassage.get(it.contentId).catch((err) => {
                    if (err?.status === 404) bible.push(line(it.title || "Passagem", "Não existe mais no KERYX · troque ou tire o item", "miss", toPlanner, "book"));
                    return null;
                })));
            for (const p of passages) if (p?.version) used.add(p.version);
            // Not installed: read from the internet, and without it the
            // chapters not read yet come from an installed edition (editionPlan).
            for (const v of used) {
                const info = BIBLE_VERSIONS.find((b) => b.id === v);
                const count = installed[v];
                const plan = editionPlan(v, order);
                const offline = plan.fallback ? `sem internet, os capítulos ainda não lidos vêm da ${plan.fallback}` : "sem internet, não aparece";
                const fix = info?.install ? { label: installing === v ? "Instalando…" : "Instalar", run: () => installBible(v) } : null;
                // An edition of the church's own: its file, never a download.
                if (!count && !info) { bible.push(line(v, `Edição da igreja, não instalada aqui · instale com o mesmo arquivo em Configurações › Bíblia e músicas · usando a ${plan.use}`, "warn", null, "book")); continue; }
                if (count) bible.push(line(v, `Instalada para uso sem internet · ${count.toLocaleString("pt-BR")} versículos`, "ok", null, "book"));
                else if (plan.online) bible.push(line(v, `${info?.install ? "Não instalada" : "Só existe pela internet"} · ${offline}`, navigator.onLine || plan.fallback ? "warn" : "miss", fix, "book"));
                else bible.push(line(v, `Não instalada · usando a ${plan.use}`, "warn", fix, "book"));
            }
        } else {
            bible.push(line("Bíblia", "No navegador, os textos vêm da internet", "info", null, "book"));
        }
        out.push({ name: "Bíblia", lines: bible });

        // Backup: with the automatic one off, the last copy may be old.
        if (keryx.isDesktop && window.keryxDesktop?.system) {
            const sys = await window.keryxDesktop.system.call("info").catch(() => null);
            const b = sys?.data?.backup;
            if (b && b.enabled === false) out.push({ name: "Backup", lines: [line("Backup automático desligado", b.last ? `Último backup: ${new Date(b.last.modified).toLocaleDateString("pt-BR")}` : "Nenhum backup ainda", "warn", { label: "Backup", run: () => onSettings?.("backup") }, "save")] });
        }

        // Internet: what depends on it, and whether it is there now.
        const online = navigator.onLine;
        out.push({ name: "Internet", lines: [line(online ? "Conectado" : "Sem internet", net.length ? `${net.length} ${net.length === 1 ? "item precisa" : "itens precisam"} de internet` : "Nenhum item da setlist depende da internet", online || !net.length ? "ok" : "miss", null, online ? "wifi" : "wifi-off"), ...net] });

        setGroups(out);
        setRunning(false);
    }, [items, data, rows, looks, outputs, network, onIdentify, onOpenOutput, onOpenMedia, installing, churchFonts]); // eslint-disable-line react-hooks/exhaustive-deps

    const installBible = async (v) => {
        setInstalling(v);
        try {
            const res = await window.keryxDesktop.bible.install(v);
            if (res?.error) throw new Error(res.error.message);
            c.say(`${v} instalada para uso sem internet.`);
        } catch (err) {
            c.say(err?.message || `Não foi possível instalar a ${v}.`);
        }
        setInstalling(null);
    };

    useEffect(() => { run(); }, [items.length, outputs.length, network.length, installing]); // eslint-disable-line react-hooks/exhaustive-deps

    const flat = (groups || []).flatMap((g) => g.lines);
    const bad = flat.filter((l) => l.state === "warn" || l.state === "miss");
    const summary = !groups ? "Verificando…" : bad.length ? `${bad.length} ${bad.length === 1 ? "item precisa" : "itens precisam"} de atenção` : "Tudo pronto";

    return (
        <div ref={boxRef} className="col center" role="dialog" aria-modal="true" tabIndex={-1} aria-label="Verificar tudo">
            <div className="kx-panel verif">
                <div className="verif-sum">
                    <span className={bad.length ? "kx-warn" : "kx-prev"}><Icon name={bad.length ? "warn" : "check"} /></span>
                    <span className="t">{summary}</span>
                    <span className="kx-meta">{running ? "verificando…" : `${flat.filter((l) => l.state === "ok").length} prontos`}</span>
                    <span style={{ flex: 1 }} />
                    <Btn onClick={run} disabled={running}><Icon name="refresh" />Verificar de novo</Btn>
                    <Btn kind="prev" className="kx-btn-live" onClick={onClose}>Fechar</Btn>
                </div>
                <div className="kx-panel-b">
                    {(groups || []).map((g) => (
                        <React.Fragment key={g.name}>
                            <div className="listhead"><span className="kx-section">{g.name}</span></div>
                            {g.lines.map((l, i) => (
                                <div key={`${g.name}${i}`} className={`kx-row ${l.state === "warn" || l.state === "miss" ? "is-warn" : ""}`}>
                                    <span className="kx-glyph"><Icon name={l.icon} /></span>
                                    <div className="kx-row-main"><div className="kx-row-title">{l.title}</div><div className="kx-row-meta">{l.meta}</div></div>
                                    <span className={`st ${STATE[l.state][1]}`}>{STATE[l.state][0]}</span>
                                    <span className="kx-row-acts" style={{ display: "inline-flex", minWidth: 96, justifyContent: "flex-end" }}>
                                        {l.action && <Btn kind="outline" small onClick={l.action.run} disabled={l.action.label === "Instalando…"}>{l.action.label}</Btn>}
                                    </span>
                                </div>
                            ))}
                        </React.Fragment>
                    ))}
                </div>
            </div>
        </div>
    );
}
