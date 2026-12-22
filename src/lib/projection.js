// The projection service: the one way operator pages change what is on
// screen. Each call is one operation on the live state (shared/live-state.mjs,
// held by electron/live.cjs on desktop) and resolves with the new document;
// every output and network screen gets it too. Errors are ClientError with a
// pt-BR message, ready for a toast.
//
// Outputs read the document with useLiveState(); they do not call this,
// except to report that an item ended (media.advance, audio.ended, a clear
// with `ended`).

import { keryx } from "@/api/keryxClient";

const op = (name) => (args) => keryx.live.call(name, args);

// Only what is called: this file is in every output's JavaScript. The
// console's other operations go straight to keryx.live.call (useLiveOps).
export const projection = {
    // Lyrics on the slide layer.
    // { title, artist, slides: [{ text, duration?, is_chorus? }], index?,
    //   style: { font_size, font_family, text_effect, text_color, text_color_2, background_image },
    //   stage: { song_key, bpm, chords, musician_notes }, ref: { songId, serviceItemId, reference } }
    showLyrics: (args) => keryx.live.call("content.show", { ...args, kind: "lyrics" }),
    next: () => keryx.live.call("content.next"),

    // The main projector's media layer: { kind, url, title }, or a list.
    showMedia: op("media.show"),
    advanceMedia: (fromIndex, { fade, ...rest } = {}) => keryx.live.call("media.advance", { fromIndex, ...(fade ? { fade } : {}), ...rest }),
    clearMedia: op("media.clear"),

    // The audio channel: music or a playback track on the KERYX computer,
    // under whatever the screens show ({ url, title, kind: "audio" | "video" }).
    advanceAudio: (fromIndex) => keryx.live.call("audio.advance", { fromIndex }),
    // A single file played out: only marked (live.ended, the Setlist automática).
    audioEnded: (url) => keryx.live.call("audio.ended", { url }),

    // The video channel (video screens, tablets): { kind, url, title }.
    clearVideo: op("video.clear"),

    advanceCommunication: (fromIndex, { fade } = {}) => keryx.live.call("communication.advance", { fromIndex, ...(fade ? { fade } : {}) }),

    // Encerrar: takes down content, media, video, tools and communication
    // ({ fade }: fading out, src/lib/console/transitions.js).
    clear: op("clear"),

    startSession: (serviceId = null) => keryx.live.call("session.start", { serviceId }),
};

// "Voltar ao anterior": src/lib/console/restore.js (pure, tested).
export { restoreArgs } from "@/lib/console/restore";

export default projection;
