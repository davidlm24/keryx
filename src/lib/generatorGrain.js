// The grain over a generated background (GeneratorGrain.jsx, in its lazy
// chunk): a fixed, monochrome texture in output pixels. Independent samples
// avoid the streaks of a floating-point shader hash and the repeat of a tiled
// bitmap. Pure, tested in generatorGrain.test.mjs.

// The noise into a w × h ImageData's bytes. A pixel depends only on where it
// is, so a smaller texture is the top left corner of a larger one.
export function fillGrain(data, w, h) {
    for (let y = 0, offset = 0; y < h; y++) {
        let noise = Math.imul(y + 1, 0x9e3779b9);
        for (let x = 0; x < w; x++, offset += 4) {
            noise ^= noise << 13;
            noise ^= noise >>> 17;
            noise ^= noise << 5;
            // Sum two independent samples for a fine, midweight grain.
            const sample = (noise & 255) + ((noise >>> 16) & 255) - 255;
            const value = sample >= 0 ? 255 : 0;
            data[offset] = value;
            data[offset + 1] = value;
            data[offset + 2] = value;
            data[offset + 3] = Math.abs(sample);
        }
    }
}

// The texture painted once per window and copied from then on: a 4K screen
// takes 0,1 to 0,5 s of the main thread, which stopped every fade that drew
// the background again (DEZ-210). sheet(w, h) is a canvas at least that big
// (null without a 2D context), painted again only for a larger one.
export const grainSheet = (makeCanvas) => {
    let sheet = null;
    return (w, h) => {
        if (sheet && sheet.width >= w && sheet.height >= h) return sheet;
        const canvas = makeCanvas();
        canvas.width = Math.max(w, sheet?.width || 0);
        canvas.height = Math.max(h, sheet?.height || 0);
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        const texture = ctx.createImageData(canvas.width, canvas.height);
        fillGrain(texture.data, canvas.width, canvas.height);
        ctx.putImageData(texture, 0, 0);
        sheet = canvas;
        return sheet;
    };
};
