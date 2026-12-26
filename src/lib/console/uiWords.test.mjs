import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { buildMenus } from "./menuBar.js";
import { MODULES } from "./layoutChoices.js";
import { PANEL_TABS } from "./panelTabs.js";
import { TEAM_TABS } from "../network/remoteView.js";

// The words on screen, read from the sources (audit 2026-12-21: names of
// buttons that moved, pt-PT forms, English words). Comments do not count; a
// word an identifier may hold is only looked for where it is said.

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

function sources(dir, out = []) {
    for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        const at = relative(ROOT, p).replace(/\\/g, "/");
        if (statSync(p).isDirectory()) { if (at !== "src/components/ui" && at !== "electron/fixtures") sources(p, out); }
        else if (/\.(jsx?|mjs|cjs|json|html)$/.test(f) && !/\.test\.|smoke\.cjs$/.test(f)) out.push(at);
    }
    return out;
}
// Comments out, the lines kept where they are ("image/*" and "https://" stay).
const blank = (m) => m.replace(/[^\n]/g, "");
const code = (text) => text.replace(/(^|\n)[ \t]*\{?\/\*[\s\S]*?\*\/\}?/g, blank).replace(/(^|[ \t])\/\/.*$/gm, "");
const files = ["src", "electron", "shared"].flatMap((d) => sources(join(ROOT, d))).map((path) => ({ path, text: code(readFileSync(join(ROOT, path), "utf8")) }));
const read = (path) => files.find((f) => f.path === path).text;

// [what may not be said, what to say, { only: files, not: files }]
function said(rules) {
    const bad = [];
    for (const [re, instead, { only = null, not = [] } = {}] of rules) {
        for (const f of files) {
            if ((only && !only.some((x) => f.path.includes(x))) || not.some((x) => f.path.includes(x))) continue;
            f.text.split("\n").forEach((line, i) => { const m = line.match(re); if (m) bad.push(`${f.path}:${i + 1}: ${m[0]} → ${instead}`); });
        }
    }
    return bad;
}

test("a tooltip promises the double click and Esc only as the church chose them (DEZ-230)", () => {
    assert.deepEqual(said([
        [/^(?!.*dbl(Word|Sends)\().*(duplo clique|dois cliques|2 cliques) (envia|mostra|projeta)/i, "dblWord(…), dblSend.js", { only: ["src/components/"], not: [] }],
        [/title="Enviar ao ar · duplo clique"/, "dblWord(…), dblSend.js"],
        // Over the Mídia the first Esc closes the window; elsewhere it is User.esc_key.
        [/Esc (interrompe|para a música|tira tudo)/, "o botão que para: Parar, no player; Encerrar, no Programa"],
        [/Limpar e Esc/, "Limpar e Encerrar"],
    // A ready message has no "prepare": two clicks always show it.
    ]).filter((x) => !x.includes("Clique coloca no campo")), []);
});

test("a message that names a menu or a tab names one that is there (DEZ-237)", () => {
    const menus = Object.fromEntries(buildMenus({ desktop: true }).map((m) => [m.label, m.items.map((it) => it.label).filter(Boolean)]));
    // Ferramentas is a menu and a panel (owner 2026-12-26); "Painel ›" is its name before that day.
    const places = { ...menus, Ferramentas: [...menus.Ferramentas, ...PANEL_TABS.panel.map((t) => t.name)], Biblioteca: PANEL_TABS.lib.map((t) => t.name), Painel: [], Ver: [...MODULES.map(([, label]) => label), "Editar painéis", "Painéis salvos"] };
    const bad = [];
    for (const f of files) f.text.split("\n").forEach((line, i) => {
        for (const [, place, rest] of line.matchAll(/(?<!\p{L})(?<!› )(Culto|Música|Mídia|Ferramentas|Ajuda|Biblioteca|Painel|Ver) › ([^"`<]*)/gu)) {
            if (!places[place].some((label) => rest.startsWith(label))) bad.push(`${f.path}:${i + 1}: ${place} › ${rest}`);
        }
    });
    assert.deepEqual(bad, []);
    assert.deepEqual(said([
        [/menu KERYX/, "Ferramentas › Escola bíblica"],
        // Only the fallback name of a panel with none says it (nav.js, detach.js).
        [/\bPainel\b/, "Ferramentas", { not: ["src/lib/console/nav.js", "src/lib/console/detach.js"] }],
        [/Clique para pôr no fim|Adicionar ao fim da setlist/, "it goes after the item opened, or the one in the Prévia"],
        [/ou Cancele/, "ou cancele"],
        [/…\.["`]/, "one ellipsis ends it"],
        [/Abrir Apresentar/, "Abrir No ar (the phone's tab)"],
    ]), []);
});

test("what the console promises about the phones is what they have (DEZ-238)", () => {
    const team = /team: \{[\s\S]*?what: "([^"]+)"/.exec(read("src/components/console/settings/PhonesBlock.jsx"))[1].toLowerCase();
    const index = /"Equipe", "([^"]+)"/.exec(read("src/lib/console/settingsSearch.js"))[1].toLowerCase();
    for (const [, label] of TEAM_TABS) {
        assert.ok(team.includes(label.toLowerCase()), `the card: ${label}`);
        assert.ok(index.includes(label.toLowerCase()), `the search: ${label}`);
    }
    if (!TEAM_TABS.some(([, label]) => label === "Bíblia")) assert.doesNotMatch(`${team} ${index}`, /bíblia/);
    assert.deepEqual(said([[/Cada comando aparece aqui/, "only what goes on air says so (the others are quiet, remoteRunner.js)"]]), []);
});

// "Guardar no culto…" is the owner's label (Setlist compartilhada, U3).
test("pt-BR, never pt-PT (DEZ-239)", () => {
    assert.deepEqual(said([
        [/correu mal/i, "deu errado"],
        [/(?:a|sem) ligação/i, "conexão"],
        [/\bcontrolo\b/i, "controle"],
        [/\becrãs?\b/i, "tela"],
        [/\bficheiros?\b/i, "arquivo"],
        [/\btelemóve(?:l|is)\b/i, "celular"],
        [/\beliminar\b/i, "excluir"],
        [/\butilizador/i, "usuário"],
        [/\bdefinições\b/i, "configurações"],
        [/\bcronómetro\b/i, "cronômetro"],
    ]), []);
});

// Up and down are Alto, Meio, Baixo everywhere; each control keeps the values
// it stores ("middle", "center" or "").
test("one word per place, size and effect (DEZ-240)", () => {
    assert.deepEqual(said([
        [/"Topo"/, "Alto"],
        [/"bottom", "Base"/, "Baixo"],
        [/\["(?:center|middle|)", "Centro"\], \["bottom"/, "Meio"],
        [/"XG"/, "SIZE_PRESETS (textSize.js): GGG"],
        [/\["outline", "Contorno"\]/, "Vazado: Contorno is the line around the letters"],
    ]), []);
});

// "painéis" is the console's arrangement, "layout" the screens' (Editor de telas).
test("no English word but Autoplay, no layout for the console's panels (DEZ-243)", () => {
    assert.deepEqual(said([
        [/\blooks?\b(?= ao lado| pronto)/, "fundo"],
        [/(Layout padrão|salvar o layout)/, "painéis"],
        [/Logo do console/, "Logo no canto"],
    ]), []);
});

// Owner 2026-11-10 and again 2026-12-22 (mark 27 = A): Sincronizar is the cloud
// between the computers; a song's times are Marcar os tempos. The state words
// stay ("Sincronizada", "letras sincronizadas").
test("Sincronizar is only the cloud; the page of the times is Marcar os tempos (DEZ-232)", () => {
    assert.deepEqual(said([
        [/\bSincronizar\b(?! agora)/, "labelOf(\"marcarTempos\")"],
        [/ortar e sincronizar|sincronizar com uma letra/, "marcar os tempos"],
    ]), []);
});

// Salvar is the word; Gravar is recording (Marcar os tempos) and "Guardar no
// culto…" the owner's own (U3). Remover is only for an output (saída).
test("Salvar, Tirar and Adicionar, each for its own thing (UX-110)", () => {
    assert.deepEqual(said([
        [/(?:possível (?:guardar(?! no culto)|gravar)|"Guardando…|guardá-lo|para guardar um|Guardar (?!no culto))/, "salvar (or Adicionar à Mídia)", { only: ["src/components/", "src/pages/", "src/lib/console/"] }],
        [/Gravar (?:as marcas|o que está|por cima)|"O que gravar"/, "Salvar", { only: ["src/components/", "src/lib/console/"] }],
        [/"Remover|>Remover|PIN removido/, "Tirar", { only: ["src/components/console/settings/RedeSection.jsx"] }],
    ]), []);
    assert.doesNotMatch(read("src/components/editor/ThemeEditor.jsx"), /themeTitle = [^;]*Tema sem nome/, "never a caption: only menus, tooltips and a select");
    // A theme not saved yet is already the select's "Novo tema": never two of them.
    assert.equal(read("src/components/editor/ThemeEditor.jsx").match(/savedId\.current \? <option value="new">Novo tema<\/option> : <option value="">/g)?.length, 1);
});

// Procurar is the lyrics on the internet (LyricsSearch), another action.
test("a list is searched with Buscar (UX-112)", () => {
    assert.deepEqual(said([
        [/placeholder="Pesquisar/, "Buscar"],
        [/placeholder="Música, artista ou culto"/, "Buscar música, artista ou culto"],
    ]), []);
});

test("whose a setting is reads the same in the search and in the sync's scope (UX-118)", () => {
    const at = read("src/lib/console/settingsSearch.js");
    const local = /LOCAL_USER_FIELDS[\s\S]*?console_density/.test(read("electron/db/syncScope.cjs"));
    assert.equal(local, true, "each computer has its own density");
    assert.match(/e\("console", "Densidade", "([^"]+)"/.exec(at)[1], /deste computador/);
    // The Bíblia's version too (mark 26 = B): the search, the sync page and its own list.
    assert.match(read("electron/db/syncScope.cjs"), /LOCAL_USER_FIELDS[\s\S]*?"bible_version",\s*"bible_version_2",/);
    assert.match(/e\("biblia", "Bíblias instaladas", "([^"]+)"/.exec(at)[1], /a versão em uso na Bíblia deste computador/);
    assert.match(read("src/lib/console/syncView.js"), /GOOGLE_STAYS = "Ficam aqui: [^"]*a versão em uso/);
    assert.match(read("src/components/console/settings/BibliasSection.jsx"), /A versão em uso é só deste computador/);
});
