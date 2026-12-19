import React, { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { hasFiles, dropPlan, othersSay, veilWords, topDropTarget, pushDropTarget } from "@/lib/console/fileDrop";
import { mediaTypeOf, pickRepeats, importMediaFiles, importSummary } from "@/lib/mediaImport";

// Files dragged from Windows (owner 2026-12-19, mockup "Mídia · soltar
// arquivos e versões", D1 = A): while they are over the window a veil covers
// it, "Solte para adicionar à Mídia", and a drop anywhere only adds them to
// the Mídia — the same door as "Do computador…" (the question of the
// repeated ones, a video that may freeze refused, a PowerPoint, a font).
// A place on screen that takes files itself answers first (useDropTarget:
// the Mídia page, into its category; the background library, as fundos).
// Mounted once per window: the console and a detached /Janela.
// `media`: the Mídia's rows (useLibrary().media); `confirm`: the window's
// ConfirmDialog; `say`: its toast.

// A question or a menu on top: the window takes no file (and shows no veil).
const blocked = () => Boolean(document.querySelector(".console .confirm-scrim, .console .ctx-scrim, .console dialog[open]"));

export default function FileDrop({ media, confirm, say }) {
    const [over, setOver] = useState(null); // { count } while files hover the window
    const ref = useRef({});
    ref.current = { media, confirm, say };

    useEffect(() => {
        const mine = (e) => hasFiles(e.dataTransfer) && !blocked();
        const end = () => setOver(null);
        // The veil follows the drag itself (dragover comes many times a
        // second, so one missed enter never leaves the window without it).
        const onOver = (e) => {
            if (!hasFiles(e.dataTransfer)) return;
            // Without this the window would take the drop as "open this file".
            e.preventDefault();
            const take = mine(e);
            e.dataTransfer.dropEffect = take ? "copy" : "none";
            const count = e.dataTransfer.items?.length || 0;
            setOver((o) => (take ? o || { count } : null));
        };
        // Out of the window (no element it went to): the veil goes.
        const onLeave = (e) => { if (hasFiles(e.dataTransfer) && !e.relatedTarget) end(); };
        const onDrop = (e) => {
            if (!hasFiles(e.dataTransfer)) return;
            e.preventDefault();
            const take = mine(e);
            const files = Array.from(e.dataTransfer.files || []);
            end();
            if (take && files.length) run(files);
        };
        const run = async (files) => {
            const { say: tell, media: rows, confirm: ask } = ref.current;
            const { media: list0, others } = dropPlan(files, mediaTypeOf);
            const rest = othersSay(others);
            if (!list0.length) { tell(rest); return; }
            try {
                const target = topDropTarget();
                if (target) { await target.onFiles(list0); if (rest) tell(rest); return; }
                // What is already in the Mídia asks first (mediaRepeats.js).
                const { list, skipped } = await pickRepeats(list0, rows, ask);
                if (!list.length) { tell([skipped ? importSummary({}, "", skipped) : "", rest].filter(Boolean).join(" ")); return; }
                tell(`Copiando ${list.length} ${list.length === 1 ? "arquivo" : "arquivos"}…`);
                tell([importSummary(await importMediaFiles(list), " à Mídia", skipped), rest].filter(Boolean).join(" "));
            } catch (err) { tell(err?.message || "Não foi possível adicionar os arquivos."); }
        };
        window.addEventListener("dragenter", onOver);
        window.addEventListener("dragover", onOver);
        window.addEventListener("dragleave", onLeave);
        window.addEventListener("drop", onDrop);
        return () => {
            window.removeEventListener("dragenter", onOver);
            window.removeEventListener("dragover", onOver);
            window.removeEventListener("dragleave", onLeave);
            window.removeEventListener("drop", onDrop);
        };
    }, []);

    if (!over) return null;
    const words = veilWords(over.count, topDropTarget());
    return (
        <div className="drop-veil" role="status" aria-live="polite">
            <div className="drop-veil-card">
                <Icon name="download" size={32} />
                <b>{words.title}</b>
                <span>{words.sub}</span>
            </div>
        </div>
    );
}

// A place that takes dropped files itself while it is on screen: `target` =
// { label, kinds?, onFiles(files) } (null = not now). The handler is read
// when the drop comes, so it never goes stale.
export function useDropTarget(target) {
    const ref = useRef(target);
    ref.current = target;
    const on = Boolean(target);
    const label = target?.label || "";
    const kinds = target?.kinds || "";
    useEffect(() => {
        if (!on) return undefined;
        return pushDropTarget({ label, kinds, onFiles: (files) => ref.current?.onFiles(files) });
    }, [on, label, kinds]);
}
