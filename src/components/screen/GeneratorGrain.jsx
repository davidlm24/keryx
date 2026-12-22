import React, { useLayoutEffect, useRef } from "react";
import { grainSheet } from "@/lib/generatorGrain";

// The window's one texture (src/lib/generatorGrain.js), copied by each canvas.
const sheet = grainSheet(() => document.createElement("canvas"));

export default function GeneratorGrain({ amount }) {
    const ref = useRef(null);
    useLayoutEffect(() => {
        const canvas = ref.current;
        const parent = canvas?.parentElement;
        if (!parent) return undefined;
        const paint = () => {
            const { width, height } = parent.getBoundingClientRect();
            if (!width || !height) return;
            const scale = Math.min(window.devicePixelRatio || 1, 4096 / Math.max(width, height));
            const w = Math.max(1, Math.round(width * scale));
            const h = Math.max(1, Math.round(height * scale));
            if (canvas.width === w && canvas.height === h) return;
            const texture = sheet(w, h);
            const ctx = texture && canvas.getContext("2d");
            if (!ctx) return;
            canvas.width = w;
            canvas.height = h;
            ctx.drawImage(texture, 0, 0);
        };
        // Keep the existing texture while the window is being resized.
        let timer;
        const resize = () => {
            clearTimeout(timer);
            timer = setTimeout(paint, 80);
        };
        paint();
        const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
        observer?.observe(parent);
        window.addEventListener("resize", resize);
        return () => {
            clearTimeout(timer);
            observer?.disconnect();
            window.removeEventListener("resize", resize);
        };
    }, []);
    return <canvas ref={ref} className="ks-bg-grain" width={1} height={1} style={{ opacity: amount * 0.18 }} aria-hidden="true" />;
}
