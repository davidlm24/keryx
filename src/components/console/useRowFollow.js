import { useEffect, useRef } from "react";
import { keryx } from "@/api/keryxClient";

// An editor with nothing changed follows its row: another window or computer
// saved it, and what it shows is what Salvar would write (DEZ-159, DEZ-279).
// `own`: the row as it was read, null while something was changed here (then
// Salvar joins the two: src/lib/console/rowSave.js) or is being saved.
export function useRowFollow(entity, own, adopt) {
    const now = useRef(null);
    now.current = { own, adopt };
    useEffect(() => keryx.entities[entity].subscribe(({ type, id, data }) => {
        const { own: row, adopt: take } = now.current;
        if (row && type === "update" && id === row.id && data && data.updated_date !== row.updated_date) take(data);
    }), [entity]);
}
