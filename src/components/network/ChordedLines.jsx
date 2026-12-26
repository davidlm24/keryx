import React from "react";
import { parseChordLine, byWords, transposeInline, noteOf, stripNote, isNoteLine, hasNotes, notesOnly, dropNotes, dropCount } from "@/lib/chords";
import { semitoneLabel } from "@/utils/chordTranspose";

// A slide's lines with their chords riding above the syllables (the Palco,
// and a layout's "Letra atual"): `chorded` is the slide's chorded twin from
// stage.chordedSlides, transposed by `transpose` semitones (`songKey`, the
// song's Tom, says how the new chords are spelled). Chord-less lines
// render plain. Styles: net.css (.ns-chorded and friends), screen.css.
// Each segment is cut into words (byWords), so a long line wraps between
// words where the screen lets it, never past the edge.
// A musicians' note ("// suave", chords.js) is drawn in italics where it was
// written: alone on its row, or after the line.
export default function ChordedLines({ chorded, transpose = 0, songKey, effect = "" }) {
    const lines = transposeInline(chorded, transpose, songKey).split("\n");
    return (
        <span className="ns-chorded">
            {lines.map((raw, i) => {
                const animated = effect === "lines" ? " ks-reveal-line" : effect === "focus" ? " ks-focus-line" : "";
                const delay = { "--ks-delay": lines.length > 1 ? i / lines.length : 0 };
                if (isNoteLine(raw)) return noteOf(raw) ? <span key={i} className={`ns-line ns-note${animated}`} style={delay}>{noteOf(raw)}</span> : null;
                const note = noteOf(raw);
                const line = stripNote(raw);
                const tail = note && <em className="ns-note">{` ${note}`}</em>;
                const segs = parseChordLine(line);
                if (segs.every((g) => !g.chord)) return <span key={i} className={`ns-line${animated}`} style={delay}>{segs.map((g) => g.text).join("")}{tail}</span>;
                return (
                    <span key={i} className={`ns-line${animated}`} style={delay}>
                        {byWords(segs).map((g, k) => (
                            <span key={k} className="ns-seg">
                                <span className={`ns-ch ${g.chord ? "" : "is-empty"}`} aria-hidden={g.chord ? undefined : "true"}>{g.chord || ""}</span>
                                <span className="ns-tx">{g.text}</span>
                            </span>
                        ))}
                        {tail}
                    </span>
                );
            })}
        </span>
    );
}

// The slide's chorded twin when the lyrics carry chords and the twin differs
// from the plain text; null otherwise.
export const chordedOf = (song, index, plain) => {
    const c = Array.isArray(song?.chordedSlides) ? song.chordedSlides[index] : null;
    return c != null && c !== (plain || "") ? c : null;
};

// What a screen draws for the slide's twin by its own switches (Cifra,
// Anotações): the chords and the notes, either alone, or null (the plain
// text). `counted`: the screen draws the times still to sing itself.
export const twinFor = (song, index, plain, { chords = false, annotations = false, counted = false } = {}) => {
    const c = counted ? dropCount(chordedOf(song, index, plain) || "") : chordedOf(song, index, plain);
    if (!c || (!chords && !annotations)) return null;
    const out = chords ? (annotations ? c : dropNotes(c)) : (hasNotes(c) ? notesOnly(c) : null);
    return out != null && out !== (plain || "") ? out : null;
};

// − 0 + : the transposition control (never inside a monitor).
export function Transpose({ value, onChange, className = "" }) {
    return (
        <>
            <button type="button" className={className} onClick={() => onChange(value - 1)} aria-label="Baixar meio tom">−</button>
            <output aria-label="Transposição">{semitoneLabel(value)}</output>
            <button type="button" className={className} onClick={() => onChange(value + 1)} aria-label="Subir meio tom">+</button>
        </>
    );
}
