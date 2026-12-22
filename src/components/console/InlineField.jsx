import React, { useEffect, useRef, useState } from "react";
import { inlineCommit } from "@/lib/console/inlineEdit";

// A text edited in place, saved when it loses the focus or with Enter, not on
// every key; Esc gives up. onCommit(text) answers false when it refuses: the
// saved text comes back. Esc's own blur() runs the onBlur of the render
// before it, with the text typed still there, so the ref says it was
// cancelled: Esc saved the name it was meant to drop (audit DEZ-177).
export default function InlineField({ value, onCommit, label, width = 220, type = "text", ...props }) {
    const [v, setV] = useState(value || "");
    const cancelled = useRef(false);
    useEffect(() => setV(value || ""), [value]);
    const leave = async () => {
        const text = inlineCommit({ typed: v, saved: value, cancelled: cancelled.current });
        cancelled.current = false;
        if (text !== null && (await onCommit(text)) === false) setV(value || "");
    };
    return (
        <input className="cfg-inline" style={{ maxWidth: width }} type={type} value={v} aria-label={label} {...props}
            onFocus={() => { cancelled.current = false; }} onChange={(e) => setV(e.target.value)} onBlur={leave}
            onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== "Escape") return;
                cancelled.current = e.key === "Escape";
                if (cancelled.current) setV(value || "");
                e.currentTarget.blur();
            }} />
    );
}
