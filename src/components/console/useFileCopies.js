import { useRef, useState } from "react";
import { uploadFile } from "@/lib/mediaImport";

// The files an editor is copying in: Salvar waits for them and leaving asks —
// saved or closed in the middle, the file was left out without a word (audit
// 2026-12-22, DEZ-164). `apply(url)` puts it in the draft as it is when the
// copy ends, never the one it started from.
export function useFileCopies(say) {
    const jobs = useRef(new Set());
    const [copying, setCopying] = useState(0);
    const copy = (file, apply) => {
        if (!file) return;
        const job = uploadFile(file).then(({ file_url }) => apply(file_url)).then(() => true, (err) => { say(err?.message || "Não foi possível copiar o arquivo."); return false; });
        jobs.current.add(job);
        setCopying((n) => n + 1);
        job.then(() => { jobs.current.delete(job); setCopying((n) => n - 1); });
    };
    // -> false when one of them did not come (said already).
    const settle = async (what) => {
        if (!jobs.current.size) return true;
        say(`Copiando o arquivo: ${what} quando terminar.`);
        return (await Promise.all(jobs.current)).every(Boolean);
    };
    return { copying: copying > 0, copy, settle, running: () => jobs.current.size > 0 };
}
