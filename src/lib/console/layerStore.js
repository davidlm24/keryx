// The dialogs open in this window, topmost last, whoever drew them. The
// console's key handler (Console.jsx, Janela.jsx) knows the questions it
// holds itself; one drawn by a panel or a page (Exportar vídeo com a letra,
// Editar este slide…) was unknown to it, so with it open Enter sent, C
// cleared and Esc ended the projection (DEZ-018, DEZ-400). Every dialog
// registers here (useDialogFocus.js) while it is open: keys.js's `dialog`
// layer. One store per window, as selectionStore.js.

export function createLayerStore() {
    const open = [];
    const shown = () => open.filter((entry) => entry.on());
    return {
        // close: what Esc does with it (a dialog that is busy does nothing
        // there); without one Esc only never goes past it. on: whether it is
        // on screen — Editar este slide… stays mounted in the No ar strip when
        // Tela preta folds the strip away, and what nobody sees must not hold
        // the keys. -> its release.
        open(close = null, on = () => true) {
            const entry = { close, on };
            open.push(entry);
            return () => {
                const i = open.indexOf(entry);
                if (i >= 0) open.splice(i, 1);
            };
        },
        any: () => shown().length > 0,
        // Esc: the one on top closes. -> true if it has a way to (false:
        // the host decides, but nothing under it may take the key).
        closeTop() {
            const top = shown().pop();
            if (typeof top?.close !== "function") return false;
            try { top.close(); } catch { /* the dialog is gone */ }
            return true;
        },
    };
}

export const openLayers = createLayerStore();
