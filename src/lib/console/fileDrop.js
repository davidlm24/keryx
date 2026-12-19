// Files dragged from Windows into KERYX (owner 2026-12-19, mockup "Mídia ·
// soltar arquivos e versões", D1 = A): dropped anywhere in the console they
// only enter the Mídia — never a Setlist item, never the Prévia — through
// the same door as "Do computador…" (pickRepeats, importMediaFiles). While
// the files are over the window a veil covers it and says so. Pure rules
// here; FileDrop.jsx listens and draws.

// A drag that carries files from the system (the console's own drags carry
// their own types: a stage, an element, a sortable row).
export const hasFiles = (dataTransfer) => Array.from(dataTransfer?.types || []).includes("Files");

// The dropped files the Mídia may take, and the names of the rest (a folder,
// a text, a program): `typeOf` is the Mídia's mediaTypeOf, where "other" is
// neither media nor something it can explain (a PowerPoint and a font go on
// and are refused there, each with its own words).
export function dropPlan(files, typeOf) {
    const media = [];
    const others = [];
    for (const file of Array.from(files || [])) {
        if (typeOf(file) === "other") others.push(String(file?.name || "arquivo")); else media.push(file);
    }
    return { media, others };
}

// What the toast says of the files that are not media ("" for none).
export function othersSay(others = []) {
    if (!others.length) return "";
    const what = "o KERYX aceita vídeo, áudio, imagem e PDF.";
    return others.length === 1 ? `"${others[0]}" não é mídia: ${what}` : `${others.length} arquivos não são mídia: ${what}`;
}

// The veil's words: where the files go (a place on screen that takes them —
// the Mídia in a category, the background library — says its own) and how many.
export const DROP_TITLE = "Solte para adicionar à Mídia";
export function veilWords(count = 0, target = null) {
    return {
        title: target?.label || DROP_TITLE,
        sub: `${count > 0 ? `${count} ${count === 1 ? "arquivo" : "arquivos"} · ` : ""}${target?.kinds || "vídeos, áudios, imagens e PDF"}`,
    };
}

// The places that take a drop themselves, the one opened last first: the
// Mídia page (its category chip, its own progress) and the background
// library (its files are fundos). None = the Mídia, by FileDrop.
const targets = [];
export function pushDropTarget(target) {
    targets.push(target);
    return () => { const i = targets.indexOf(target); if (i >= 0) targets.splice(i, 1); };
}
export const topDropTarget = () => targets[targets.length - 1] || null;
