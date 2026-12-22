import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import { useOpenLayer } from "./useDialogFocus";
import { readQuickRef, quickRefLabel, typeQuickRef } from "@/lib/console/quickRef";

// The Bible quick jump, as in Holyrics: the first letter typed in the Bible
// environment opens it, and the operator keeps typing "jo 3 16" — Livro,
// Capítulo, Versículo fill in as they go. Once the letters leave only one
// book the field completes it on its own ("joã" -> "João ", typeQuickRef);
// Tab (or a click) completes the book before that. Enter opens the
// reference with the verses selected, ready in the Prévia; Enter again
// sends (the console's own key). Esc cancels — it never reaches the console
// here, so it can't take the projection down, nor after a click on the box
// took the focus out of the field (a layer of the console's, DEZ-399).
export default function BibleQuickJump({ initial, onPick, onCancel }) {
    const [field, setField] = useState(() => typeQuickRef(null, initial || "", true));
    const text = field.text;
    const [active, setActive] = useState(0);
    const input = useRef(null);
    const r = useMemo(() => readQuickRef(text), [text]);
    useEffect(() => { input.current?.focus(); }, []);
    useOpenLayer(input, true, onCancel);
    useEffect(() => { setActive(0); }, [r.query]);

    const complete = (name) => {
        const rest = text.slice(text.indexOf(r.query) + r.query.length).trimStart();
        setField({ text: `${name} ${rest}`, typed: null });
        input.current?.focus();
    };
    // Typing at the end of the field may complete the book; Backspace, a
    // paste or an edit in the middle never does.
    const onChange = (e) => {
        const value = e.target.value;
        const typing = e.nativeEvent.inputType === "insertText" && e.target.selectionStart === value.length;
        setField((f) => typeQuickRef(f, value, typing));
    };
    const onKey = (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onCancel(); return; }
        if (e.key === "Tab") {
            e.preventDefault();
            const cand = r.candidates[active];
            if (cand && r.step === "livro") complete(cand.name);
            else if (r.book && !r.chapter) complete(r.book.name);
            return;
        }
        // Space completes the book while the book is still being typed (the
        // last character is a letter): "jo" + space becomes "João ". After a
        // digit ("1 " on the way to "1 Samuel", "João 3") it stays a space.
        if (e.key === " " && /\p{L}$/u.test(text)) {
            const cand = r.book || (r.step === "livro" && r.candidates[active]) || null;
            if (cand) { e.preventDefault(); complete(cand.name); return; }
        }
        if ((e.key === "ArrowDown" || e.key === "ArrowRight") && r.step === "livro" && r.candidates.length > 1 && e.currentTarget.selectionStart === text.length) {
            e.preventDefault(); setActive((a) => (a + 1) % r.candidates.length); return;
        }
        if ((e.key === "ArrowUp" || e.key === "ArrowLeft") && r.step === "livro" && r.candidates.length > 1 && e.currentTarget.selectionStart === text.length) {
            e.preventDefault(); setActive((a) => (a - 1 + r.candidates.length) % r.candidates.length); return;
        }
        if (e.key === "Enter") {
            e.preventDefault(); e.stopPropagation();
            if (r.valid) { onPick(r); return; }
            const cand = r.book || (r.step === "livro" && r.candidates[active]);
            if (cand && !r.chapter) complete(cand.name);
        }
    };
    // The books left by the letters, said as the search's options (DEZ-222).
    const listId = useId();
    const books = r.step === "livro" ? r.candidates : [];
    const verseText = r.verses ? r.verses : r.verseStart ? `${r.verseStart}${r.verseEnd && r.verseEnd !== r.verseStart ? `-${r.verseEnd}` : ""}` : "";

    return (
        <>
            <div className="scrim" onMouseDown={onCancel} />
            <div className="kx-pop qj" role="dialog" aria-label="Ir para referência">
                <div className="qj-steps">
                    <div className={`qj-step ${r.step === "livro" ? "is-on" : ""}`} style={{ flex: 2 }}><span className="kx-section">Livro</span><b>{r.book?.name || r.query}</b></div>
                    <div className={`qj-step ${r.step === "capitulo" ? "is-on" : ""}`} style={{ flex: 1 }}><span className="kx-section">Capítulo</span><b>{r.chapter || ""}</b></div>
                    <div className={`qj-step ${r.step === "versiculo" ? "is-on" : ""}`} style={{ flex: 1 }}><span className="kx-section">Versículo</span><b>{verseText}</b></div>
                </div>
                <div className="qj-input">
                    <Icon name="book" />
                    <input ref={input} value={text} onChange={onChange} onKeyDown={onKey} aria-label="Referência" spellCheck={false} autoComplete="off"
                        role="combobox" aria-expanded={books.length > 0} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={books[active] ? `${listId}-${active}` : undefined} />
                </div>
                <div className="qj-cands" id={listId} role={books.length ? "listbox" : undefined} aria-label={books.length ? "Livros" : undefined}>
                    {books.map((b, i) => (
                        <button type="button" key={b.name} id={`${listId}-${i}`} role="option" aria-selected={i === active} tabIndex={-1} className={`kx-t ${i === active ? "is-on" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => complete(b.name)}>{b.name}</button>
                    ))}
                    {r.step !== "livro" && r.book && <span>{quickRefLabel(r)} · {r.book.chapters} capítulos{r.chapter ? ` · ${r.book.verses[r.chapter - 1]} versículos no ${r.chapter}` : ""}</span>}
                </div>
                <div className="qj-foot">
                    {r.error ? <span className="err">{r.error}</span> : <span>{r.valid ? "Enter seleciona · Enter de novo projeta" : r.book ? "Digite o capítulo" : "Tab completa o livro"}</span>}
                    <span className="grow" />
                    <span>Ex.: jo 3 16-18 · 1co 13</span>
                    <span>Esc para cancelar</span>
                </div>
            </div>
        </>
    );
}
