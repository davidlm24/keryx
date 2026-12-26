// Pedidos and Chat keep their newest row in view as rows come in, unless the
// operator scrolled up (usePinnedList, PedidosTab.jsx). Pure: whether a scroll
// event leaves the list following its end.
//
// Only going UP stops it. The event of a pin comes a frame later, when a line
// that came in over the field may have made the box smaller: far from the end
// then, and nobody scrolled (owner 2026-12-26, the Chat opened short of its
// last message and stopped following).
export const END_NEAR = 24;

// `was`: following until now; `last`: the scrollTop of the last pin or event;
// `now` { top, client, height } the list as this event finds it.
export function staysAtEnd(was, last, { top, client, height }) {
    if (height - top - client < END_NEAR) return true;
    return top < last ? false : was;
}

// The operator asked for the list, scrolled up or not: `ask` counts the times
// the pane was opened (Ver, Culto › Chat da equipe, with it open already),
// `place` is the culto on the Chat's strip. A place gone or not known yet is
// no other conversation.
export const asksForEnd = (was, now) => now.ask !== was.ask || Boolean(was.place && now.place && now.place !== was.place);
