// Configurações › Bíblia e músicas › Bíblias instaladas (owner 2026-10-20,
// the "Bíblias" mockup, b1 = grupos): the editions in three groups, each
// row with its licence chip. Pure, so the words are tested
// (bibleRows.test.mjs); BibliasSection draws them.
import { siglaProblem } from "../bibleEditions.js";

export const BIBLE_GROUPS = [
    { id: "own", title: "Da igreja", hint: "instaladas de um arquivo seu" },
    { id: "open", title: "Abertas", hint: "podem ser copiadas, com o crédito · eBible.org" },
    { id: "publisher", title: "Com direitos da editora", hint: "baixadas de repositórios públicos; a licença é da igreja" },
];

// The chip after an edition's name: whose it is, or its licence.
// -> { text, tone: "own" | "open" | "pd" | "cr" }
export function licenceChip(v) {
    if (v.group === "own") return { text: "Da igreja", tone: "own" };
    if (v.group === "open") return { text: v.chip || v.license, tone: /domínio público/i.test(v.chip || v.license || "") ? "pd" : "open" };
    return v.holder ? { text: v.holder, tone: "cr" } : null;
}

const count = (n) => `${Number(n).toLocaleString("pt-BR")} versículos`;
// The grey line under an edition's name (the list's words as before).
export function editionMeta(v, verses) {
    if (verses) return `Instalada neste computador · ${count(verses)}${v.own && v.file ? ` · de ${v.file}` : ""}`;
    if (v.own) return "Não instalada neste computador · escolha o arquivo de novo";
    return v.online ? "Pela internet · baixe para usar sem rede" : "Não instalada · baixe para usar";
}

// The toast after an install: what the bridge answered ({ version, verses,
// unread? }, electron/bible.cjs).
export function installedSay({ version, verses, unread = 0 }) {
    const out = unread ? ` ${unread.toLocaleString("pt-BR")} ${unread === 1 ? "versículo do arquivo ficou de fora: não deu para ler o número dele" : "versículos do arquivo ficaram de fora: não deu para ler o número deles"}.` : "";
    return `${version} instalada: ${count(verses)}.${out}`;
}

// editions: editionList(own rows); installed: { NVI: 31105, … }.
// -> [{ ...group, rows: [{ edition, title, chip, nt, meta, verses }] }],
// an empty group left out (the church's own until it has one).
export function bibleGroups(editions, installed = {}) {
    return BIBLE_GROUPS.map((g) => ({
        ...g,
        rows: editions.filter((v) => (v.group || "publisher") === g.id).map((v) => ({
            edition: v,
            title: `${v.id} · ${v.name}`,
            chip: licenceChip(v),
            nt: Boolean(v.nt),
            meta: editionMeta(v, installed[v.id] || 0),
            verses: installed[v.id] || 0,
        })),
    })).filter((g) => g.rows.length);
}

// Editions a church installs from its own file that KERYX knows by name
// (2026-12-15): the dialog proposes their name and sigla, and installing
// one takes over the retired sigla the list once used for it. The BKJ 1611
// is BV Books' text: no source KERYX may read has it (bolls.life lists the
// KJA, another text), so it only ever comes from the church's own file.
const KNOWN_OWN = [{
    sigla: "BKJ",
    name: "Bíblia King James Fiel 1611",
    retired: "BKJ1611",
    // Its abbreviation, its file's name or its title; never the King James
    // Atualizada (KJA, or BKJA) nor an English or Spanish King James.
    is: (read, base) => !/^(Inglês|Espanhol)$/.test(read?.language || "")
        && !/atualizada|\bb?kja/i.test(`${read?.title || ""} ${base}`)
        && (/^bkj(?!a)/i.test(read?.abbrev || "") || /bkj(?!a)/i.test(base) || /king\s*james\s*(fiel|1611)/i.test(read?.title || "")),
}];
const fileBase = (read) => String(read?.file || "").replace(/(\.bbl)?\.[^.]+$/i, "").replace(/_vpl$/i, "");

// The edition of KNOWN_OWN a file read by the dialog is, or null.
// -> { sigla, name, retired } | null
export function knownOwnEdition(read) {
    const base = fileBase(read);
    const hit = KNOWN_OWN.find((k) => k.is(read, base));
    return hit ? { sigla: hit.sigla, name: hit.name, retired: hit.retired } : null;
}

// The sigla the dialog proposes for a file: a known edition's (BKJ), else
// the one the file names (a MySword module's abbreviation), else its file's
// name or title as letters and digits, else its letters only; the first one
// free. "" when none is.
export function ownSiglaGuess(read, taken = []) {
    const alnum = (s) => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const base = fileBase(read);
    const initials = String(read?.title || "").split(/\s+/).map((w) => (/^\d+$/.test(w) ? "" : w[0] || "")).join("");
    const tries = [knownOwnEdition(read)?.sigla, read?.abbrev, base, base.replace(/\d+/g, ""), initials].map(alnum).map((s) => s.slice(0, 8));
    return tries.find((s) => s.length >= 2 && !siglaProblem(s, taken)) || "";
}

// The name the dialog proposes: a known edition's, else the file's title,
// else its file's name with spaces.
export function ownNameGuess(read) {
    return knownOwnEdition(read)?.name || read?.title || String(read?.file || "").replace(/(\.bbl)?\.[^.]+$/i, "").replace(/[_-]+/g, " ");
}

// After an own edition is installed under a sigla of KNOWN_OWN: the church's
// preferences that still name its retired sigla (a "BKJ1611" saved while
// the list had it, read as the KJA since) name the edition now. Only the
// stored value counts (`user` is the raw User row, never prefsOf's):
// a church that chose the KJA since keeps it.
// -> a patch for updateUser, or null
export function retiredPrefsPatch(sigla, user) {
    const known = KNOWN_OWN.find((k) => k.sigla === String(sigla || "").trim().toUpperCase());
    if (!known || !user) return null;
    const patch = {};
    for (const field of ["bible_version", "bible_version_2"]) {
        if (String(user[field] ?? "").trim().toUpperCase() === known.retired) patch[field] = known.sigla;
    }
    return Object.keys(patch).length ? patch : null;
}

// "4,1 MB", "820 kB".
export function ownSizeLabel(bytes) {
    const n = Number(bytes) || 0;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
    return `${Math.max(1, Math.round(n / 1024)).toLocaleString("pt-BR")} kB`;
}
