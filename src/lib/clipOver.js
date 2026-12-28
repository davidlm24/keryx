// The clip of the video channel, drawn full screen over an output's own
// screen (TabletVideoReceiver: Projeção, Letras, Vídeo). Everything is read
// from the page's view of the live state (prefState), so a clip obeys what
// the screen receives, the Tela preta and the Logo as anything else on air.
// Pure (tested).
import { airedAt } from "../../shared/live-state.mjs";

// Under the Tela preta or the Logo of this screen.
export const covered = (state) => state?.screen === "black" || state?.screen === "logo";

// How the clip stands over the page: 1 (seen) or 0, its black box and its
// picture apart. Under the Tela preta the box stays, black; under the Logo
// (where this screen shows it) or left out by the rule both go. The clip is
// never unmounted for it: it plays on, unseen, and comes back at its second.
export const clipOver = (state) => ({
    box: state?.video && state.screen !== "logo" ? 1 : 0,
    clip: state?.video && !covered(state) ? 1 : 0,
});

// The view of a page that draws no clip over itself (the Palco, the Pastor;
// a video there is an element of the drawing): nothing of it is covered.
export const noClip = (state) => (state?.video ? { ...state, video: null } : state);

// The clip fading out over the page (`ghost`: useExitGhost), gone at once when
// the console covers the screen. The rule's own black or Logo (Sem item da
// lista) is no cover: it is what the clip fades out over.
export const clipLeaving = (state, live, ghost) => (covered(state) && covered(live) ? null : ghost?.from?.video || null);

// The Aviso rápido over the clip (`clip`: the one playing or fading out), in
// this screen's look; none under the Tela preta, as on the renderer. Under the
// Logo it stays (owner 2026-12-27): the clip's box is still fading out over
// the renderer's own bar, in the same place.
// One already up when the clip came in does not make its entrance again.
export function clipAlert(state, clip) {
    const alert = state?.alert;
    if (!alert || !clip || state.screen === "black") return null;
    return airedAt(alert) > airedAt(clip) ? alert : { ...alert, look: { ...alert.look, entrance: "none" } };
}
