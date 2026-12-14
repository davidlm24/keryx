import React, { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import { Btn, IconBtn, Seg } from "./kx";
import { Switch } from "./settings/parts";
import ColorPop from "./ColorPop";
import GeneratorBackground from "@/components/screen/GeneratorBackground";
import { GENERATOR_FAMILIES, PARAM_LABELS, generatorOf, generatorCatalog, presetsOf, presetArgs, startArgs, matchingPreset, generatorArgs, normalizeGenerator, presetSwatch, secondColors } from "@/lib/generators";
import { GENERATOR_PARAMS, MAX_COLORS, BLEND_POS, BLEND_WIDTH } from "@shared/generators.mjs";
import { useBackgroundPrefs } from "./useConsoleData";
import { useSaveBackgroundPref } from "./settings/FundosGallery";

// Degradê pela tela: where the first colours turn into the second.
// Short words (the panel's column is narrow), the whole one in the tooltip.
const BLEND_OPTIONS = [["h", "Horiz.", { title: "Horizontal: da esquerda para a direita" }], ["v", "Vert.", { title: "Vertical: de cima para baixo" }], ["d", "Diag.", { title: "Diagonal" }], ["move", "Mover", { title: "Em movimento: duas manchas que se movem devagar" }]];

const CATALOG_VIEWS = [["visible", "Catálogo"], ["favorites", "Favoritos"], ["hidden", "Ocultos"]];
const EMPTY_CATALOG = { visible: "O catálogo está vazio. Veja os fundos ocultos.", favorites: "Marque uma estrela para guardar um favorito.", hidden: "Nenhum fundo oculto." };

export function GeneratorTiles({ current, onPick, onHide, say }) {
    const prefs = useBackgroundPrefs();
    const save = useSaveBackgroundPref(say);
    const [view, setView] = useState("visible");
    const [family, setFamily] = useState("");
    const [query, setQuery] = useState("");
    const pending = useRef(new Set());
    const listRef = useRef(null);
    const tiles = generatorCatalog(prefs, { view, family, query });
    const currentId = current?.id;
    useEffect(() => {
        if (currentId) listRef.current?.querySelector(".lyr-gen.is-on")?.scrollIntoView({ block: "nearest" });
    }, [currentId]);
    const change = async (item, patch, message) => {
        if (pending.current.has(item.id)) return;
        pending.current.add(item.id);
        try {
            if (await save(item, patch, message) && patch.hidden === true) onHide(item.id);
        } finally {
            pending.current.delete(item.id);
        }
    };
    return (
        <div className="lib-gen-catalog" aria-label="Catálogo de fundos gerados">
            <Seg small label="Exibir fundos gerados" value={view} options={CATALOG_VIEWS} onChange={setView} />
            <div className="lib-gen-filter">
                <input type="search" className="pl-input" value={query} onChange={(e) => setQuery(e.target.value)}
                    aria-label="Buscar fundo gerado" placeholder="Buscar fundo…" />
                <select className="pl-input" value={family} onChange={(e) => setFamily(e.target.value)} aria-label="Categoria do fundo gerado">
                    <option value="">Todas</option>
                    {GENERATOR_FAMILIES.map((group) => <option key={group.id} value={group.id}>{group.label}</option>)}
                </select>
            </div>
            <div className="lib-gen-list" ref={listRef}>
                {tiles.length ? <div className="lyr-gens" role="group" aria-label="Fundos gerados">
                    {tiles.map((g) => (
                        <div className="lib-gen-tile" key={g.id}>
                            <button type="button" className={`kx-t lyr-gen ${current?.id === g.id ? "is-on" : ""}`}
                                title={g.hint} aria-pressed={current?.id === g.id} disabled={g.hidden} onClick={() => onPick(startArgs(g.id))}>
                                <i><GeneratorBackground gen={presetsOf(g.id)[0].gen} animate={false} /></i>
                                <span>{g.name}</span>
                            </button>
                            <div className="lib-gen-actions">
                                {g.hidden ? <Btn small aria-label={`Restaurar ${g.name}`} onClick={() => change(g, { hidden: false }, `${g.name} voltou ao catálogo.`)}>Restaurar</Btn> : <>
                                    <IconBtn small name="star" on={g.favorite} aria-pressed={g.favorite}
                                        title={`${g.favorite ? "Desfavoritar" : "Favoritar"} ${g.name}`}
                                        onClick={() => change(g, { favorite: !g.favorite })} />
                                    <IconBtn small name="eye-off" title={`Ocultar ${g.name} do catálogo`}
                                        onClick={() => change(g, { hidden: true }, `${g.name} foi movido para Ocultos.`)} />
                                </>}
                            </div>
                        </div>
                    ))}
                </div> : <p className="kx-meta lib-gen-empty" role="status">{query.trim() || family ? "Nenhum fundo encontrado." : EMPTY_CATALOG[view]}</p>}
            </div>
        </div>
    );
}

export default function GeneratorPanel({ background, disabled, op, extra = null }) {
    const draft = background.gen;
    const g = generatorOf(draft.id);
    const draftRef = useRef(draft);
    draftRef.current = draft;
    const send = (next) => {
        draftRef.current = next;
        const preset = matchingPreset(next);
        op("background.set", { ...background, ...generatorArgs(next, preset ? `${g.name} · ${preset.name}` : g.name) });
    };
    const set = (k, v) => send(normalizeGenerator({ ...draftRef.current, [k]: v }));
    const setList = (key, list) => send(normalizeGenerator({ ...draftRef.current, [key]: list }));
    const move = (key, from, to) => {
        const list = draftRef.current[key] || [];
        if (to < 0 || to >= list.length || from === to) return;
        const next = list.slice();
        const [c] = next.splice(from, 1);
        next.splice(to, 0, c);
        setList(key, next);
    };
    // Drag a chip's grip to reorder (G2): the colour follows the pointer,
    // swapping with the chip whose middle is nearest.
    const gripDown = (key, start) => (e) => {
        if (disabled || e.button !== 0) return;
        e.preventDefault();
        const row = e.currentTarget.closest(".lyr-colors");
        let at = start;
        const onMove = (ev) => {
            const centers = [...row.querySelectorAll(".cp-chip")].map((el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; });
            let to = at, best = Infinity;
            centers.forEach((x, k) => { const d = Math.abs(ev.clientX - x); if (d < best) { best = d; to = k; } });
            if (to !== at) { move(key, at, to); at = to; }
        };
        const onUp = () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
    };
    const preset = matchingPreset(draft);
    const presets = presetsOf(g.id);
    // The ColorPop's ready swatches: this look's palettes and the colours in use.
    const palette = useMemo(() => [...presets.flatMap((p) => [...(p.gen.colors || []), ...(p.gen.colors2 || [])]), ...(draft.colors || []), ...(draft.colors2 || [])], [presets, draft]);
    const colorRow = (key, list, what) => (
        <span className="lyr-colors">
            {list.map((c, i) => (
                <span key={i} className="cp-chip">
                    <button type="button" className="kx-t cp-grip" disabled={disabled} title="Arraste para mudar a cor de lugar (ou ← e →)" aria-label={`Mover ${what.toLowerCase()} ${i + 1}`} onPointerDown={gripDown(key, i)}
                        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); move(key, i, i - 1); } else if (e.key === "ArrowRight") { e.preventDefault(); move(key, i, i + 1); } }}><Icon name="grip" size={12} /></button>
                    <ColorPop value={c} disabled={disabled} label={`${what} ${i + 1} do fundo gerado`} swatches={palette} onChange={(v) => setList(key, (draftRef.current[key] || []).map((x, k) => (k === i ? v : x)))} />
                    <span className="cp-arr">
                        <IconBtn name="chevron-left" small title="Para a esquerda" disabled={disabled || i === 0} onClick={() => move(key, i, i - 1)} />
                        <IconBtn name="chevron-right" small title="Para a direita" disabled={disabled || i === list.length - 1} onClick={() => move(key, i, i + 1)} />
                    </span>
                    {list.length > 1 && <IconBtn name="x" small title="Tirar esta cor" disabled={disabled} onClick={() => setList(key, list.filter((_, k) => k !== i))} />}
                </span>
            ))}
            {list.length < MAX_COLORS && <Btn small disabled={disabled} onClick={() => setList(key, [...list, list[list.length - 1] || "#ffffff"])}><Icon name="plus" />Cor</Btn>}
        </span>
    );
    // The full-width band (G1 = A): the colours beside the wide sliders,
    // then the toggles (Áudio-reativo + the host's extra) on their own line.
    return (
        <div className="lib-gen-ctl">
          <div className="lib-gen-row1">
            <div className="layerprops lib-gen-col">
                <span className="k">Cores prontas</span>
                <span className="lyr-dotrow">
                    <span className="lyr-dots" role="group" aria-label="Cores prontas">
                        {presets.map((p) => <button type="button" key={p.id} disabled={disabled} className={`lyr-dot ${preset?.id === p.id ? "is-on" : ""}`} aria-pressed={preset?.id === p.id} title={p.name} aria-label={p.name} style={{ background: presetSwatch(p.gen) }} onClick={() => op("background.set", { ...background, ...presetArgs(p) })} />)}
                    </span>
                    <span className="kx-meta">{preset ? preset.name : "Personalizado"}</span>
                </span>
                <span className="k">Cores</span>
                {colorRow("colors", draft.colors, "Cor")}
                <span className="k">Degradê</span>
                <span className="lyr-slider">
                    <Switch on={Boolean(draft.colors2)} disabled={disabled} onChange={(on) => send(normalizeGenerator({ ...draft, colors2: on ? secondColors(draft.colors) : [] }))} label="Degradê pela tela" />
                    {draft.colors2
                        ? <Seg small label="Direção do degradê" value={draft.blend} options={BLEND_OPTIONS} onChange={(v) => send(normalizeGenerator({ ...draft, blend: v }))} />
                        : <span className="kx-meta">desligado</span>}
                </span>
                {draft.colors2 && <>
                    <span className="k">Segundas cores</span>
                    {colorRow("colors2", draft.colors2, "Segunda cor")}
                </>}
                {draft.colors2 && draft.blend !== "move" && <>
                    <span className="k">Posição</span>
                    <span className="lyr-slider" title="Onde o degradê vira, ao longo da direção">
                        <input type="range" className="ap-range" disabled={disabled} min={BLEND_POS[0]} max={BLEND_POS[1]} step={0.01} value={draft.blendPos ?? BLEND_POS[2]} onChange={(e) => set("blendPos", Number(e.target.value))} aria-label="Posição do degradê" />
                        <span className="kx-meta">{Math.round((draft.blendPos ?? BLEND_POS[2]) * 100)}%</span>
                    </span>
                    <span className="k">Largura</span>
                    <span className="lyr-slider" title="O quão suave é a passagem entre as cores">
                        <input type="range" className="ap-range" disabled={disabled} min={BLEND_WIDTH[0]} max={BLEND_WIDTH[1]} step={0.01} value={draft.blendWidth ?? BLEND_WIDTH[2]} onChange={(e) => set("blendWidth", Number(e.target.value))} aria-label="Largura do degradê" />
                        <span className="kx-meta">{Math.round((draft.blendWidth ?? BLEND_WIDTH[2]) * 100)}%</span>
                    </span>
                </>}
            </div>
            <div className="layerprops lib-gen-col lib-gen-sl">
                {PARAM_LABELS.filter(([k]) => g.params.includes(k)).map(([k, label, step]) => (
                    <React.Fragment key={k}>
                        <span className="k">{label}</span>
                        <span className="lyr-slider">
                            <input type="range" className="ap-range" disabled={disabled} min={GENERATOR_PARAMS[k][0]} max={GENERATOR_PARAMS[k][1]} step={step} value={draft[k]} onChange={(e) => set(k, Number(e.target.value))} aria-label={`${label} do fundo gerado`} />
                            <span className="kx-meta">{k === "detail" ? draft[k] : k === "intensity" || k === "contrast" || k === "persistence" ? `${Math.round(draft[k] * 100)}%` : `${draft[k]}×`}</span>
                        </span>
                    </React.Fragment>
                ))}
            </div>
          </div>
          <details className="lib-gen-effects">
            <summary>Efeitos</summary>
            <div className="layerprops lib-gen-col lib-gen-sl">
                {[["grain", "Granulação"], ["vignette", "Vinheta"], ["glow", "Brilho difuso"]].map(([key, label]) => (
                    <React.Fragment key={key}>
                        <span className="k">{label}</span>
                        <span className="lyr-slider">
                            <input type="range" className="ap-range" disabled={disabled} min="0" max="1" step="0.01"
                                value={draft[key] || 0} onChange={(e) => set(key, Number(e.target.value))} aria-label={label} />
                            <span className="kx-meta">{Math.round((draft[key] || 0) * 100)}%</span>
                        </span>
                    </React.Fragment>
                ))}
            </div>
          </details>
          <div className="lib-gen-row2">
            <span className="lib-gen-tog" title="Segue o som que sai do computador (o dos medidores); só nas saídas deste computador, não nas telas na rede">
                <span className="k">Áudio-reativo</span>
                <Switch on={draft.audio} disabled={disabled} onChange={(on) => send(normalizeGenerator({ ...draft, audio: on }))} label="Seguir o som que sai do computador" />
                <span className="kx-meta">{draft.audio ? "segue o som" : "desligado"}</span>
            </span>
            {extra}
          </div>
        </div>
    );
}
