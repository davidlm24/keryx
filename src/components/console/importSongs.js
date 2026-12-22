import { createContext, useContext } from "react";
import { keryx } from "@/api/keryxClient";
import { readSongFile, importPlan, playbackName, playbackHere } from "@/lib/songImport";
import { getPrefs } from "@/hooks/useUser";

// Song files from the computer (cifra, ChordPro, texto, JSON exportado,
// OpenLyrics/OpenLP, the Holyrics JSON export; a KERYX package, .keryx,
// opens in its own dialog, PackageDialogs.jsx): the Biblioteca's "+ › Do
// computador / Uma pasta inteira…" and the menu bar's Música › Importar uma
// pasta… pick the files, then ImportSongsDialog shows what will come in
// before anything is written (owner's marks 2026-10-20, the "Importar
// músicas" mockup). What a file is comes from its content (readSongFile).
export const SONG_FILE = /\.(txt|chordpro|cho|crd|pro|json|xml)$/i;
export const SONG_ACCEPT = ".txt,.chordpro,.cho,.crd,.pro,.json,.xml,.keryx,text/plain";

// The console's door to the dialog: useImportSongs()(files).
export const ImportSongsContext = createContext(null);
const nobody = () => {};
export const useImportSongs = () => useContext(ImportSongsContext) || nobody;

// The folder a "Uma pasta inteira…" pick came from ("" for loose files).
export const pickedFolder = (files) => String(files[0]?.webkitRelativePath || "").split("/").slice(0, -1)[0] || "";

// A JSON of songs may name the playbacks of the computer that wrote it: only
// the ones this one has come in. An answer that failed takes nothing off.
async function settlePlaybacks(read) {
    const base = window.keryxDesktop?.mediaBaseUrl;
    const names = [...new Set(read.flatMap((f) => f.rows || []).map((r) => playbackName(r.audio_url)).filter(Boolean))];
    if (!base || !names.length) return;
    const info = await keryx.integrations.Core.FileInfo({ urls: names.map((n) => base + n) }).catch(() => null);
    if (!info) return;
    for (const f of read) if (f.rows) f.rows = f.rows.map((r) => playbackHere(r, (n) => info[base + n]?.exists !== false));
}

// Every file read, against the library as it is now. -> { files, plan }
export async function readImport(files) {
    const lines = getPrefs().import_lines;
    const read = [];
    for (const file of files) {
        try { read.push({ name: file.name, ...readSongFile(file.name, new Uint8Array(await file.arrayBuffer()), { lines }) }); }
        catch (err) { read.push({ name: file.name, error: err?.message || "falhou" }); }
    }
    await settlePlaybacks(read);
    const existing = read.some((f) => f.rows?.length) ? await keryx.entities.Song.list() : [];
    return { files: read, plan: importPlan(read, existing) };
}

// The chosen rows into the library, 100 at a time: one transaction and one
// change event each (store.cjs bulkCreate), so a 2,000-song library does
// not redraw the console 2,000 times. A batch that fails is retried one by
// one to name the songs that did not go in.
// -> { made, failed: ["title (reason)"] }
const BATCH = 100;
export async function createSongs(rows, onProgress) {
    let made = 0;
    const failed = [];
    for (let i = 0; i < rows.length; i += BATCH) {
        const batch = rows.slice(i, i + BATCH);
        try { await keryx.entities.Song.bulkCreate(batch); made += batch.length; }
        catch {
            for (const row of batch) {
                try { await keryx.entities.Song.create(row); made += 1; } catch (err) { failed.push(`${row.title} (${err?.message || "falhou"})`); }
            }
        }
        onProgress?.(Math.min(rows.length, i + BATCH));
    }
    return { made, failed };
}
