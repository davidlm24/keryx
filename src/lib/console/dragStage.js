// What a drag from the Biblioteca carries: the stage, kept here because
// dataTransfer only moves strings and the drop targets live in other
// components. One drag at a time; cleared on dragend and on drop.
// Several marked rows dragged together (Rodada O2) carry a list, in the
// Biblioteca's order: the Setlist takes them all, the Prévia and the
// Programa only the first (getDragStage).
export const STAGE_MIME = "application/x-keryx-stage";

let current = null;
export const setDragStage = (stage) => {
    const list = (Array.isArray(stage) ? stage : [stage]).filter(Boolean);
    current = list.length ? list : null;
};
export const getDragStage = () => current?.[0] ?? null;
export const getDragStages = () => current || [];
export const clearDragStage = () => { current = null; };

// What makes a row one that drags its stage. The stage is made as the drag
// starts, never while the row is drawn: `build()` gives it (a list drew every
// song's slides at every slide change of the culto: audit PERF-001).
// `many()`: the stages of every marked row when this one is marked with
// others, else null. `ghost(e, stage, count)` draws the card.
export const dragSource = (build, { many = null, ghost = () => {} } = {}) => ({
    draggable: true,
    onDragStart: (e) => {
        const stage = build();
        const list = many?.() || null;
        setDragStage(list || stage);
        e.dataTransfer.setData(STAGE_MIME, stage.id || "1");
        e.dataTransfer.effectAllowed = "copyMove";
        ghost(e, stage, list ? list.length : 0);
    },
    onDragEnd: () => clearDragStage(),
});
