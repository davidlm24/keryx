import { useRef, useState } from "react";
import { uploadFile } from "@/lib/mediaImport";

// The files an editor is copying in: Salvar waits for them and leaving asks —
// saved or closed in the middle, the file was left out without a word (audit
// 2026-12-22, DEZ-164). `apply(url)` puts it in the draft as it is when the
// copy ends, never the one it started from. `rows` is what is on its way, in
// the order it was chosen ({ key, name, type, tag }, `tag` the editor's own),
// for a list to show "Copiando o arquivo…" meanwhile (owner 2026-12-27).
export function useFileCopies(say) {
    const jobs = useRef(new Set());
    const lastKey = useRef(0);
    const [rows, setRows] = useState([]);
    const copy = (file, apply, tag = "") => {
        if (!file) return;
        const job = uploadFile(file).then(({ file_url }) => apply(file_url)).then(() => true, (err) => { say(err?.message || "Não foi possível copiar o arquivo."); return false; });
        jobs.current.add(job);
        const key = ++lastKey.current;
        setRows((list) => [...list, { key, name: file.name || "", type: file.type || "", tag }]);
        job.then(() => { jobs.current.delete(job); setRows((list) => list.filter((r) => r.key !== key)); });
    };
    // -> false when one of them did not come (said already).
    const settle = async (what) => {
        if (!jobs.current.size) return true;
        say(`Copiando o arquivo: ${what} quando terminar.`);
        return (await Promise.all(jobs.current)).every(Boolean);
    };
    return { copying: rows.length > 0, rows, copy, settle, running: () => jobs.current.size > 0 };
}
