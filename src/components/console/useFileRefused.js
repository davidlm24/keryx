import { useEffect, useRef } from "react";
import { keryx } from "@/api/keryxClient";
import { rangeReader, readVideoCodec } from "@/lib/videoCodec";
import { mediaOfFile } from "@/lib/console/mediaTakes";
import { isFileRefusal } from "@/lib/console/caption";
import { comesRound, fileRefusedWords } from "@/lib/console/fileRefused";

// An output took a file off the screens because it would not play (audit
// 2026-11-28, FUNC-003; live.refused, as a YouTube link's: useYouTubeRefused):
// the console looks at the file for the reason — gone from the folder, a
// format the player does not open, broken — and says it, with "Abrir a
// Mídia" on its row. Console only, never /Janela.
export function useFileRefused({ c, media, openMedia }) {
    const live = c.cur;
    const refused = live?.refused || null;
    // One from before the console opened is old news.
    const seen = useRef(keryx.live.now());
    const said = useRef({}); // url -> when it was said (comesRound)
    const mediaRef = useRef(media);
    mediaRef.current = media;
    useEffect(() => {
        if (!isFileRefusal(refused) || !(refused.at > seen.current)) return;
        seen.current = refused.at;
        if (comesRound(said.current[refused.url], refused, live)) return;
        said.current[refused.url] = refused.at;
        const row = mediaOfFile(mediaRef.current, refused.url);
        const say = (why) => c.say(fileRefusedWords(refused, { ...why, live }), row ? { label: "Abrir a Mídia", run: () => openMedia(`select:${row.id}`) } : null, { ms: 12000 });
        readVideoCodec(rangeReader(refused.url)).then((found) => say({ found }), (err) => say({ missing: /\b404\b/.test(err?.message) }));
    }, [refused?.at]); // eslint-disable-line react-hooks/exhaustive-deps
}
