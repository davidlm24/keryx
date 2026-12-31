// "Tocar todos" of the avisos, one after the other in a loop (stage.js
// stageFromPieceList; December 2026, mark 18 = A). An aviso with no duration
// (0:00: a cronômetro as KERYX makes it, any other saved so) never ends, and
// the sequence stopped there for good: it stays out and the console says so.
// While a sequence is what the screens show, the Programa's pill has arrows.
// Pure, tested; console only (not in the outputs' path).
import { mainLayer } from "../../../shared/live-state.mjs";
import { noticeLabel, noticeLeft } from "./notice.js";

const nameOf = (p) => String(p.title || p.text || noticeLabel(p.type)).trim();

// -> { list: the avisos that go round, left: the names of the ones that do not }
export function forSequence(list) {
    const ends = (p) => noticeLeft(p, 0) !== null;
    return { list: list.filter(ends), left: list.filter((p) => !ends(p)).map(nameOf) };
}
export const NONE_ENDS = "Nenhum destes avisos tem duração: envie um de cada vez.";

// What the console says as `stage` goes on air: who stayed out, or "".
export function sequenceSay(stage) {
    const left = stage?.left || [];
    if (!left.length) return "";
    const n = stage.args.playlist.length;
    const names = left.map((t) => `“${t}”`);
    const who = names.length > 3 ? `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}` : names.join(", ").replace(/, ([^,]*)$/, " e $1");
    return `Tocando ${n} ${n === 1 ? "aviso" : "avisos"}. ${who} ${left.length === 1 ? "ficou de fora: não tem duração" : "ficaram de fora: não têm duração"}.`;
}

// The sequence the screens show now, or null (one aviso alone, something over
// it, Tela preta or the Logo): { title, pos: "2/4", name: the aviso on, step }.
// step(±1): the operations that put the one beside it on, round and from its
// start, as ONE change; they name where the sequence was, so one that moved on
// meanwhile is not moved twice. Going back is walking the rest of the loop
// (communication.advance): a step never goes into the Esteve no ar.
const MAX_STEPS = 20; // live-batch.mjs
export function sequenceNow(live) {
    const comm = live && !live.video && mainLayer(live) === "communication" ? live.communication : null;
    const n = comm?.playlist?.length || 0;
    if (n < 2) return null;
    const at = comm.playlistIndex;
    const steps = (count) => Array.from({ length: count }, (_, i) => ["communication.advance", { fromIndex: (at + i) % n }]);
    return {
        title: "Avisos", pos: `${at + 1}/${n}`, name: nameOf(comm.item || {}),
        step: (d) => (d > 0 ? steps(1) : n - 1 <= MAX_STEPS ? steps(n - 1) : [["communication.show", { playlist: comm.playlist, index: (at + n - 1) % n, ...(comm.hushed ? { hushed: true } : {}) }]]),
    };
}
