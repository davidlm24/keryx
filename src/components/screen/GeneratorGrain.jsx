import React, { useEffect, useRef } from "react";

// A fixed, monochrome texture in output pixels. Independent samples avoid
// the streaks of a floating-point shader hash and the repeat of a tiled bitmap.
export default function GeneratorGrain({ amount }) {
    const ref = useRef(null);
    useEffect(() => {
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
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (!ctx) return;
            const texture = ctx.createImageData(w, h);
            for (let y = 0, offset = 0; y < h; y++) {
                let noise = Math.imul(y + 1, 0x9e3779b9);
                for (let x = 0; x < w; x++, offset += 4) {
                    noise ^= noise << 13;
                    noise ^= noise >>> 17;
                    noise ^= noise << 5;
                    // Sum two independent samples for a fine, midweight grain.
                    const sample = (noise & 255) + ((noise >>> 16) & 255) - 255;
                    const value = sample >= 0 ? 255 : 0;
                    texture.data[offset] = value;
                    texture.data[offset + 1] = value;
                    texture.data[offset + 2] = value;
                    texture.data[offset + 3] = Math.abs(sample);
                }
            }
            ctx.putImageData(texture, 0, 0);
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
