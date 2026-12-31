// What the sound engine plays (owner 2026-11-08, after the service of 07/11:
// a video's sound came out twice or three times, once per output window).
// KERYX plays every sound in ONE hidden window, the sound engine
// (src/pages/SoundEngine.jsx, electron/soundEngine.cjs), as ProPresenter
// does; every output window is muted. This is the list of what it plays
// from the live state, the same moments the outputs used to play them:
//   - media: the projector's media layer when it is a video or a YouTube
//     link and the main layer;
//   - video: the video channel, always (it played over everything);
//   - audio: the audio channel, always (and its `leaving`, exitFade.js);
//   - track: a song's playback sent with the text (content.audio);
//   - notice: an aviso's background audio (until another sound starts over
//     it: `hushed`), and chime its sound alert;
//   - bell: the end of an Escola's discussion time, an activity's or its
//     Timer de discussão's (tool.bell; no other timer rings): the chime
//     once, within 4 s of the end: a window opened later stays quiet.
// Tela preta and Logo only cover the screens: what is on air sounds on under
// them (owner 2026-12-07, airActions.js; until 12/2026 they silenced the
// media layer, and an aviso's chime rang again when the cover came off).
// Pure, so node --test checks it. The engine never applies an output's rule
// (outputPrefs.js): the sound plays whatever each screen shows.
import { mainLayer, currentSlide, revealOf } from "../../shared/live-state.mjs";
import { discussionTime } from "./activity.js";

const AV = new Set(["video", "youtube"]);
const isUrl = (v) => typeof v === "string" && (v.startsWith("http") || v.startsWith("data:") || v.startsWith("blob:") || v.startsWith("/"));
export const BELL_MS = 4000;
export const toolRings = (tool, now) => Boolean(tool.bell && now >= tool.endsAt && now - tool.endsAt < BELL_MS);

// The live state as it is heard: nothing covers it.
export const heard = (live) => (live && live.screen !== "show" ? { ...live, screen: "show" } : live);

// `since`: when the engine opened. An aviso or a track on air from before it
// (KERYX opens again on the Tela preta) starts no sound under the cover; the
// channels and the media come back paused by themselves (restoreState).
// Seen uncovered once, all of it has started: a cover later stops none of it,
// nor does the chime ring again when it comes off (`since` 0, heardSince).
export const heardSince = (since, live) => (live?.screen === "show" ? 0 : since);
export function soundPlan(live, now = 0, since = 0) {
    const layer = mainLayer(heard(live));
    const starts = (at) => at >= since || mainLayer(live) === layer;
    const content = layer === "content" ? live.content : null;
    const comm = layer === "communication" ? live.communication : null;
    const item = comm?.item || {};
    let bell = null;
    const activity = content ? currentSlide(content)?.activity : null;
    if (activity && activity.kind !== "choice" && activity.kind !== "truefalse" && activity.kind !== "blanks" && activity.kind !== "memorize") {
        const t = discussionTime(activity, revealOf(content), now);
        if (t.done && now - t.endsAt < BELL_MS) bell = t.endsAt;
    }
    if (layer === "tool" && toolRings(live.tool, now)) bell = live.tool.endsAt;
    return {
        media: layer === "media" && AV.has(live.media?.kind) ? live.media : null,
        video: live?.video || null,
        audio: live?.audio || null,
        track: content?.audio && starts(content.startedAt) ? { src: content.audio, key: content.startedAt } : null,
        notice: comm && !comm.hushed && isUrl(item.background_audio) && starts(comm.startedAt) ? { src: item.background_audio, key: comm.startedAt } : null,
        chime: comm && item.sound_alert && starts(comm.startedAt) ? comm.startedAt : null,
        bell,
    };
}

// The media layer's sound in a view the engine drew before (a ghost fading
// out, useExitGhost): the same rule as now.
export const mediaSoundOf = (view) => (mainLayer(heard(view)) === "media" && AV.has(view.media?.kind) ? view.media : null);

// What fades out ([{ key, item }], the ghosts and live.leaving) and still
// sounds beside `plan`. A file that plays again — Desfazer inside the fade of
// a song's Fim (up to 10 s), the same clip sent again — takes the place of its
// copy going down: one player, one sound, as the audio channel's startAudio.
// `gone`: the keys given up before, so none comes back when the new one stops.
export function stillFading(fading, plan, gone = []) {
    const urls = [plan.media, plan.video, plan.audio].map((l) => l?.url);
    const over = (e) => gone.includes(e.key) || urls.includes(e.item.url);
    return { fading: fading.filter((e) => !over(e)), gone: fading.filter(over).map((e) => e.key) };
}
