// Who names a church font (Media rows of category font, src/lib/fonts.js):
// the themes and the avisos (each has a `font_family` of its own). Temas e
// fundos refuses to delete a family one of them names — only the
// themes were asked, and an aviso's countdown fell back to the Geist (audit
// 2026-12-21, DEZ-383) — and Verificar tudo looks at the fonts of both. Pure;
// console only (fonts.js rides in every output).
import { themeName } from "./themes.js";

export function fontUsers(family, { themes = [], pieces = [] } = {}) {
    const uses = (r) => r?.font_family === family;
    return { themes: themes.filter(uses), pieces: pieces.filter(uses) };
}

// Why the family cannot go, naming each one that uses it; "" when nobody does.
export function fontInUseSay(family, lists) {
    const used = fontUsers(family, lists);
    const temas = used.themes.map((t) => themeName(t)).join(", ");
    const avisos = used.pieces.map((p) => p.title || p.text || "Aviso sem título").join(", ");
    if (!temas && !avisos) return "";
    const what = !avisos ? temas : !temas ? `avisos: ${avisos}` : `temas: ${temas}; avisos: ${avisos}`;
    return `A fonte ${family} está em uso: ${what}. Troque a fonte ${!avisos ? "desses temas" : !temas ? "desses avisos" : "deles"} antes de excluí-la.`;
}

// Every family the themes and the avisos name, once each, and by which kind.
export function familiesInUse({ themes = [], pieces = [] } = {}) {
    const families = [...new Set([...themes, ...pieces].map((r) => r?.font_family).filter(Boolean))];
    return families.map((family) => {
        const used = fontUsers(family, { themes, pieces });
        return { family, by: [used.themes.length && "um tema", used.pieces.length && "um aviso"].filter(Boolean).join(" e ") };
    });
}
