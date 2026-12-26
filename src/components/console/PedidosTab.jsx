import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { keryx } from "@/api/keryxClient";
import { pushToGerar, retryGerarFile } from "@/hooks/useGerar";
import { statusBack, removeBack } from "@/lib/console/gerarBack";
import Icon from "./Icon";
import { Btn, IconBtn, Empty, Seg } from "./kx";
import { useConfirm } from "./ConfirmDialog";
import { useDraft } from "./useDraft";
import { stageFromSong, stageFromYouTube, stageFromMedia } from "@/lib/console/stage";
import { mediaIcon } from "@/lib/console/libraryRows";
import { mediaFromYouTube } from "@/lib/mediaImport";
import { youtubeRow, repeatQuestion } from "@/lib/mediaRepeats";
import { stageDragProps } from "./dragGhost";
import { staysAtEnd, asksForEnd } from "@/lib/console/pinnedList";
import { youtubeTitle } from "@/lib/console/youtubeTitle";
import { pedidosOf, isPedido, isDone, sentTime, songOfPedido, mediaOfPedido, pedidoThumb, pedidoMediaTag, pedidoMediaWarn, pedidoBy, operatorPedido, pickRows, PICK_TABS, pedidoItem, PEDIDO_MAX, withPedido, pedidoYouTube, isGerar, gerarClosed, gerarNotMusic, gerarGlyph, gerarEventLabel } from "@/lib/console/pedidos";

// The Pedidos tab of Pedidos e chat, under the Setlist (TeamPane.jsx, owner
// 2026-12-26), and of Ferramentas when it is checked there (Rodada Q, PR2; the
// owner's mockup "Q8 · Aba Pedidos no console", S6 = A, S8 = A; S12 = B
// and S14 = A, "Pedidos x chat"): the song requests of the culto, oldest
// first and the newest at the bottom — the chat is a tab of its own
// (ChatTab.jsx). A pedido is a card "<singer> canta <song>" with its note
// and its actions always on screen: Pôr na prévia and Setlist when the song
// is in the library (its songId, else the title without accents; the
// ServiceItem keeps who sings and the note, S13), else Procurar a letra…;
// Atendido; Excluir…. The louvor may be a video or an audio of the Mídia
// (S15 = A): its glyph and a "vídeo" / "áudio" tag, and Pôr na prévia and
// Setlist take the file as the Biblioteca does. A YouTube link is no cover
// (vistoria 31/10, M1 = A): a link-only pedido wears the youtube glyph and
// has Pôr na prévia, Setlist (the link under the pedido's name, who sings
// kept) and Adicionar à Mídia — nothing enters the Mídia by itself; one with
// a song too adds the link's Pôr na prévia. Once the Mídia has that video
// (saved or downloaded) the card is that row (mediaOfPedido, 2026-11-10). A card that can go to the
// Setlist drags there too (M2 = ok), as a Biblioteca row, with who sings and
// the note (withPedido). A video wears its picture at the left, as tall as
// the two lines and never taller (pedidoThumb; owner 2026-11-10). Two lines a card
// (owner 2026-10-28, C1 = A): "X canta Y", its marks and the hour; then who
// noted it and the note, cut with "…" (whole in the tooltip), and the
// actions as glyphs, always on screen; in a narrow column the first line is
// the louvor's alone (console.css, the `ped` container). Novo pedido is the (+)
// of the header over it (TeamPane, TabsPanel; `noting`): the form takes the tab's place until Anotar pedido or Cancelar (the
// phone's fields; the card says "Anotado por você" with an "operador"
// badge, and the Equipe sees it too).
// Every text came from a phone or a field and is rendered as plain text.
export default function PedidosTab({ c, data, messages, onPrepare, onAddSong, onAddMedia, onAddStage, onLyricsSearch, onWrite, noting = false, setNoting = () => {}, ask, drags = true }) {
    const rows = pedidosOf(messages || []);
    const listRef = usePinnedList(rows.length, { ask });
    const tools = useMessageTools(c, data);

    const setDone = async (r, done) => {
        try {
            await keryx.entities.ServiceMessage.update(r.id, { status: done ? "done" : "open" });
            // From the GERAR: Atendido = completed there, Desfazer = in_review (wave 3).
            pushToGerar(statusBack(r, done), c.say);
            if (done) c.say("Pedido atendido.", { label: "Desfazer", run: () => setDone(r, false) });
        } catch (err) { c.say(err?.message || "Não foi possível salvar."); }
    };

    return (
        <div className="ped-view">
            {noting
                ? <NewPedido songs={data.songs || []} media={data.media || []} onWrite={onWrite} onDone={(ok) => { setNoting(false); if (ok) c.say("Pedido anotado."); }} />
                : !rows.length
                    ? <Empty icon="user" title="Nenhum pedido">O que a equipe pedir, ou você anotar no +, aparece aqui.</Empty>
                    : (
                        <div className="ped-list" ref={listRef} role="log" aria-label="Pedidos de louvor">
                            {rows.map((r) => {
                                const done = isDone(r);
                                // From the GERAR (D2/D3/D6 = A): its badge, its culto on the
                                // 2nd line; closed there = dimmed with only Excluir; not music
                                // = "Fulano pede: …", no Prévia nor Setlist.
                                const gerar = isGerar(r);
                                const closed = gerarClosed(r);
                                const ask = gerarNotMusic(r);
                                const quiet = done || closed;
                                const media = ask ? null : mediaOfPedido(r, data.media || []);
                                const song = media || ask ? null : songOfPedido(r, data.songs || []);
                                const tag = pedidoMediaTag(media);
                                // A GERAR file still coming (wave 4); one that did not come is the
                                // orange start of the 2nd line, with Tentar de novo (mark 34 = A).
                                const warn = pedidoMediaWarn(media) || (r.gerar_file === "downloading" ? "baixando…" : "");
                                const noFile = !quiet && r.gerar_file === "failed" && Boolean(r.external_id);
                                const by = pedidoBy(r);
                                const what = r.song || "um louvor";
                                const asker = String(r.sender || "").trim() || "Alguém";
                                const line = ask ? `${asker} pede: ${what}` : r.singer ? `${r.singer} canta ${what}` : what;
                                const sub = [gerar ? gerarEventLabel(r.gerar_event) : `${by.lead}${by.who}`, r.text && `“${r.text}”`].filter(Boolean).join(" · ");
                                const ready = closed ? null : song || media;
                                const yt = closed ? null : pedidoYouTube(r);
                                const ytStage = yt ? stageFromYouTube(yt.url, yt.title) : null;
                                const makeStage = () => withPedido(song ? stageFromSong(song, {}, data.themes) : media ? stageFromMedia(media, { songs: data.songs, themes: data.themes }) : ytStage, r);
                                const thumb = pedidoThumb(r, media);
                                const glyph = ask ? gerarGlyph(r) : media ? mediaIcon(media) : !ready && yt ? "youtube" : "music";
                                const drag = drags && !quiet && (song || media || ytStage) ? stageDragProps(makeStage) : {};
                                return (
                                    <div key={r.id} className={`ped-card ${quiet ? "is-done" : ""} ${closed ? "is-cancelled" : ""} ${by.operator ? "is-op" : ""} ${thumb ? "has-thumb" : ""} ${noFile ? "is-nofile" : ""}`} {...drag}>
                                        <PedidoPic url={thumb} glyph={glyph} />
                                        <span className="ped-c-l1" title={line}>{ask ? <><span className="ped-c-who">{asker} pede: </span><b>{what}</b></> : r.singer ? <><span className="ped-c-who">{r.singer} canta </span><b>{what}</b></> : <b>{what}</b>}</span>
                                        <span className="ped-c-meta">
                                            {tag && <span className="ped-badge is-kind">{tag}</span>}
                                            {gerar && <span className="ped-badge is-kind" title="Veio do GERAR">GERAR</span>}
                                            {by.operator && <span className="ped-badge is-op">operador</span>}
                                            {closed
                                                ? <span className="ped-badge is-off">{r.gerar_status === "declined" ? "recusado no GERAR" : "cancelado no GERAR"}</span>
                                                : done
                                                ? <span className="ped-badge is-done"><Icon name="check" size={12} />atendido</span>
                                                : warn ? <span className="ped-badge is-warn">{warn}</span>
                                                    : !ready && yt ? <span className="ped-badge is-kind">YouTube</span>
                                                        : !ready && r.song && !ask ? <span className="ped-badge is-warn" title="Não está na biblioteca">fora da biblioteca</span> : null}
                                            <span className="ped-c-time">{sentTime(r)}</span>
                                        </span>
                                        <span className="ped-c-l2" title={[noFile && "Arquivo não veio", sub, sentTime(r)].filter(Boolean).join(" · ")}>{noFile && <><span className="kx-warn">Arquivo não veio</span>{" · "}</>}{sub}</span>
                                        <span className="ped-c-acts">
                                            {noFile && <Btn small kind="outline" onClick={() => retryGerarFile(r.external_id, c.say)} title="Buscar de novo no GERAR o arquivo deste pedido" aria-label={`Tentar de novo o arquivo do pedido de ${what}`}>Tentar de novo</Btn>}
                                            {!done && ready && <>
                                                <IconBtn name="prev" small title={`Pôr ${ready.title} na prévia`} onClick={() => onPrepare(song ? stageFromSong(song, {}, data.themes) : stageFromMedia(media, { songs: data.songs, themes: data.themes }))} />
                                                <IconBtn name="plus" small title={r.singer ? `Adicionar à setlist, com ${r.singer}` : "Adicionar à setlist"} aria-label={`Adicionar ${ready.title} à setlist`} onClick={() => (song ? onAddSong(song, pedidoItem(r)) : onAddMedia(media, pedidoItem(r)))} />
                                            </>}
                                            {!done && yt && song && <IconBtn name="youtube" small title="Pôr o vídeo do link na prévia" aria-label={`Pôr o vídeo do link de ${what} na prévia`} onClick={() => onPrepare(ytStage)} />}
                                            {!done && !ready && yt && <>
                                                <IconBtn name="prev" small title="Pôr o vídeo na prévia" aria-label={`Pôr ${yt.title} na prévia`} onClick={() => onPrepare(ytStage)} />
                                                {onAddStage && <IconBtn name="plus" small title={r.singer ? `Adicionar à setlist, com ${r.singer}` : "Adicionar à setlist"} aria-label={`Adicionar ${yt.title} à setlist`} onClick={() => onAddStage(makeStage())} />}
                                                <IconBtn name="media" small title="Adicionar à Mídia" aria-label={`Adicionar ${yt.title} à Mídia`} onClick={() => tools.saveLink(r)} />
                                            </>}
                                            {!quiet && !ask && !ready && !yt && r.song && <IconBtn name="search" small title="Procurar a letra na internet…" aria-label={`Procurar a letra de ${r.song} na internet`} onClick={() => onLyricsSearch(r.song)} />}
                                            {!quiet && <IconBtn name="check" small title="Marcar como atendido" aria-label={`Marcar o pedido de ${what} como atendido`} onClick={() => setDone(r, true)} />}
                                            <TrashBtn r={r} onRemove={tools.remove} />
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
        </div>
    );
}

// Novo pedido (S14 = A): the phone's fields — quem canta, o louvor (typed,
// or picked from the library), a note. Anotar pedido writes a pedido row of
// the operator's (side "operator"). O louvor is one field with a picker
// under it while it has the focus (S15 = A): Letras · Vídeos · Áudios and
// Buscar (empty, what O louvor says); images, PDFs, fonts and backgrounds
// never show. Typing by hand still works: free text, no id.
// Another tab closes the form; its fields wait for the next (+) (DEZ-366).
const NO_PEDIDO = { singer: "", song: "", pick: null, note: "", link: "" };
function NewPedido({ songs, media, onWrite, onDone: done }) {
    const [draft, setDraft, kept] = useDraft("pedido", NO_PEDIDO);
    const { singer, song, pick, note, link } = draft; // pick: { kind: song | media, id, icon }
    const put = (patch) => setDraft((d) => ({ ...d, ...patch }));
    const setSinger = (v) => put({ singer: v });
    const setSong = (v) => put({ song: v });
    const setPick = (v) => put({ pick: v });
    const setNote = (v) => put({ note: v });
    const setLink = (v) => put({ link: v });
    // Anotado or Cancelar: nothing waits any more.
    const onDone = (saved) => { kept.drop(); done(saved); };
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState("songs");
    const [find, setFind] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const first = useRef(null);
    const songRef = useRef(null);
    const fieldRef = useRef(null);
    useEffect(() => { first.current?.focus(); }, []);
    // The picker closes on a click or the focus anywhere outside the field and
    // its list (not on blur: the console gives a clicked button's focus back),
    // or on Esc.
    useEffect(() => {
        if (!open) return undefined;
        const out = (e) => { if (e.target instanceof Node && !fieldRef.current?.contains(e.target)) setOpen(false); };
        document.addEventListener("pointerdown", out, true);
        document.addEventListener("focusin", out, true);
        return () => { document.removeEventListener("pointerdown", out, true); document.removeEventListener("focusin", out, true); };
    }, [open]);
    const rows = open && !pick ? pickRows(tab, find.trim() || song, { songs, media }) : [];
    const choose = (r) => {
        setSong(r.title.slice(0, PEDIDO_MAX.song));
        setPick({ kind: r.kind, id: r.id, icon: r.icon });
        setOpen(false);
        setFind("");
        setError("");
    };
    const save = async () => {
        const fields = { singer, song, note, link, songId: pick?.kind === "song" ? pick.id : "", mediaId: pick?.kind === "media" ? pick.id : "" };
        const check = operatorPedido(fields, songs, undefined, media);
        if (check.error) { setError(check.message); return; }
        setBusy(true);
        // Only a link: YouTube's title names the louvor (2 s at most).
        const linkTitle = !song.trim() && check.fields.link ? await youtubeTitle(check.fields.link) : "";
        const v = linkTitle ? operatorPedido({ ...fields, linkTitle }, songs, undefined, media) : check;
        try { await onWrite(v.fields); onDone(true); } catch (err) { setError(err?.message || "Não foi possível anotar."); setBusy(false); }
    };
    const enter = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); } };
    const esc = (e) => { if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); songRef.current?.focus(); } };
    const badLink = /não é do YouTube/.test(error);
    const fromLib = pick && (pick.kind === "song" ? "da biblioteca" : pick.icon === "volume" ? "áudio da Mídia" : "vídeo da Mídia");
    return (
        <form className="ped-form" onSubmit={(e) => { e.preventDefault(); save(); }} aria-label="Novo pedido">
            <label className="ped-f">
                <span>Quem canta</span>
                <input ref={first} className="kx-input" value={singer} onChange={(e) => setSinger(e.target.value)} maxLength={PEDIDO_MAX.singer} onKeyDown={enter} autoComplete="off" spellCheck={false} />
            </label>
            <div className="ped-f" ref={fieldRef} onKeyDown={esc}>
                <label htmlFor="ped-song">O louvor</label>
                {pick
                    ? (
                        <span className="ped-picked">
                            <Icon name={pick.icon} /><b>{song}</b><small>{fromLib}</small>
                            <IconBtn name="x" small title="Escrever outro" onClick={() => { setPick(null); setSong(""); setOpen(true); setTimeout(() => songRef.current?.focus(), 0); }} />
                        </span>
                    )
                    : <input id="ped-song" ref={songRef} className={`kx-input ${error && !song.trim() ? "is-bad" : ""}`} value={song} onChange={(e) => { setSong(e.target.value); setError(""); setOpen(true); }} onFocus={() => setOpen(true)} maxLength={PEDIDO_MAX.song} onKeyDown={enter}
                        placeholder="Escreva ou escolha da biblioteca" autoComplete="off" spellCheck={false} aria-invalid={error && !song.trim() ? "true" : undefined} aria-describedby={error && !song.trim() ? "ped-err" : undefined} aria-expanded={open} aria-controls="ped-pick" />}
                {open && !pick && (
                    <div className="ped-pick" id="ped-pick">
                        <Seg small value={tab} onChange={setTab} label="Da biblioteca" options={PICK_TABS.map((t) => [t.id, t.label])} />
                        <input className="kx-input ped-find" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Buscar…" aria-label="Buscar na biblioteca" maxLength={40} autoComplete="off" spellCheck={false} />
                        {rows.length
                            ? (
                                <span className="ped-matches" role="list" aria-label={PICK_TABS.find((t) => t.id === tab)?.label}>
                                    {rows.map((r) => (
                                        <button type="button" role="listitem" key={r.id} className="ped-match kx-t" onClick={() => choose(r)}>
                                            <Icon name={r.icon} /><span><b>{r.title}</b>{r.sub && <small> · {r.sub}</small>}</span>
                                        </button>
                                    ))}
                                </span>
                            )
                            : <p className="ped-none">{tab === "songs" ? "Nenhuma música" : tab === "video" ? "Nenhum vídeo" : "Nenhum áudio"}{(find.trim() || song.trim()) ? ` com "${(find.trim() || song.trim())}"` : " na biblioteca"}.</p>}
                    </div>
                )}
            </div>
            <label className="ped-f">
                <span>Link do YouTube (opcional)</span>
                <input className={`kx-input ${badLink ? "is-bad" : ""}`} aria-invalid={badLink || undefined} aria-describedby={badLink ? "ped-err" : undefined} value={link} onChange={(e) => { setLink(e.target.value); setError(""); }} maxLength={PEDIDO_MAX.link} onKeyDown={enter}
                    placeholder="https://youtu.be/…" type="url" inputMode="url" autoComplete="off" spellCheck={false} />
            </label>
            <label className="ped-f">
                <span>Observação (opcional)</span>
                <textarea className="kx-input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={PEDIDO_MAX.note} spellCheck />
            </label>
            {error && <p id="ped-err" className="ped-err" role="alert">{error}</p>}
            <span className="ped-form-acts">
                <Btn kind="brand" type="submit" disabled={busy}>Anotar pedido</Btn>
                <Btn kind="outline" onClick={() => onDone(false)}>Cancelar</Btn>
            </span>
        </form>
    );
}

// The card's picture, else its glyph — also when the picture does not load
// (no internet for YouTube's cover, a still gone).
function PedidoPic({ url, glyph }) {
    const [failed, setFailed] = useState(null);
    if (!url || failed === url) return <Icon name={glyph} className="ped-c-i" />;
    return <img className="ped-c-thumb" src={url} alt="" loading="lazy" draggable={false} onError={() => setFailed(url)} />;
}

// The list keeps its newest row in view as rows come in and as its box
// changes (the pane's splitter, a line over the field), unless the operator
// scrolled up (pinnedList.js); `ask` (the pane asked for again) and `place`
// (the culto on the strip) put it back at its end. -> the list's ref; the
// element is kept as state, for Novo pedido takes the list off and brings
// another.
export function usePinnedList(count, { ask = 0, place = "" } = {}) {
    const [el, setEl] = useState(null);
    const at = useRef({ end: true, top: 0 });
    const asked = useRef({ ask, place });
    useLayoutEffect(() => {
        if (!el) return undefined;
        at.current = { end: true, top: 0 };
        const on = () => {
            const end = staysAtEnd(at.current.end, at.current.top, { top: el.scrollTop, client: el.clientHeight, height: el.scrollHeight });
            at.current = { end, top: el.scrollTop };
        };
        el.addEventListener("scroll", on, { passive: true });
        const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => pinTo(el, at.current));
        ro?.observe(el);
        return () => { el.removeEventListener("scroll", on); ro?.disconnect(); };
    }, [el]);
    useLayoutEffect(() => {
        const was = asked.current;
        asked.current = { ask, place: place || was.place };
        if (!el) return;
        if (asksForEnd(was, { ask, place })) at.current.end = true;
        pinTo(el, at.current);
    }, [el, count, ask, place]);
    return setEl;
}
const pinTo = (el, at) => {
    if (!at.end) return;
    el.scrollTop = el.scrollHeight;
    at.top = el.scrollTop;
};

// Excluir… (asks first) and Adicionar à Mídia, for both tabs.
export function useMessageTools(c, data) {
    const confirm = useConfirm();
    const remove = async (r) => {
        const what = isPedido(r) ? "o pedido" : "a mensagem";
        const whose = r.side === "operator"
            ? (isPedido(r) ? "O pedido que você anotou" : "A sua mensagem")
            : `${isPedido(r) ? "O pedido" : "A mensagem"} de ${r.sender || "alguém da equipe"}`;
        if (!(await confirm({ title: `Excluir ${what}?`, text: `${whose} sai desta lista e dos celulares da equipe.` }))) return;
        try {
            // A GERAR row two computers both brought goes with its copy (oneGerarCopy shows one).
            const copies = r.source === "gerar" && r.external_id
                ? await keryx.entities.ServiceMessage.filter({ source: "gerar", kind: r.kind, external_id: r.external_id }).catch(() => [])
                : [];
            const ids = new Set([r.id, ...(Array.isArray(copies) ? copies.map((x) => x.id) : [])]);
            for (const id of ids) await keryx.entities.ServiceMessage.delete(id);
            // From the GERAR: cancelled there, "Excluído na mesa" (wave 3).
            pushToGerar(removeBack(r), c.say);
        } catch (err) { c.say(err?.message || "Não foi possível excluir."); }
    };
    const saveLink = async (r) => {
        // By the video's id, in any form of the link and once downloaded too
        // (mediaRepeats.js); asks before a second copy.
        const there = youtubeRow(r.link, data.media);
        if (there && !(await confirm(repeatQuestion([there.title], { link: true })))) { c.say(`Esse vídeo já está na Mídia: "${there.title}".`); return; }
        try {
            const row = await mediaFromYouTube(r.link, { title: r.song?.trim() || "Vídeo do YouTube", force: Boolean(there) });
            c.say(`Salvo na Mídia: "${row.title}".`);
        } catch (err) { c.say(err?.message || "Não foi possível salvar."); }
    };
    return { remove, saveLink };
}

export function TrashBtn({ r, onRemove }) {
    const what = isPedido(r) ? "o pedido" : "a mensagem";
    return <IconBtn name="trash" small title="Excluir…" aria-label={`Excluir ${what}${r.side === "operator" ? "" : ` de ${r.sender || "alguém da equipe"}`}`} onClick={() => onRemove(r)} />;
}

export function YouTubeCard({ r, onPrepare, onSave }) {
    if (!r.link) return null;
    return (
        <span className="ped-link">
            <span className="ped-acts">
                <Btn small onClick={() => onPrepare(stageFromYouTube(r.link))} title="Pôr o vídeo na prévia"><Icon name="prev" />Pôr na prévia</Btn>
                <Btn small onClick={() => onSave(r)} title="Adicionar o vídeo à Mídia"><Icon name="media" />Adicionar à Mídia</Btn>
            </span>
        </span>
    );
}
