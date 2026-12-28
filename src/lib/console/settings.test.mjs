import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { SECTIONS, SECTION_SCOPE, GROUP_SCOPE, SCOPE_LABEL, SCOPE_TIP, resolveSection, sectionOf } from "./settings.js";
import { SETTINGS_INDEX } from "./settingsSearch.js";

test("settings: every section has an id, an icon and a name, none repeated", () => {
    assert.equal(new Set(SECTIONS.map((s) => s.id)).size, SECTIONS.length);
    assert.equal(new Set(SECTIONS.map((s) => s.name)).size, SECTIONS.length);
    for (const s of SECTIONS) assert.ok(s.id && s.icon && s.name, s.id);
    // The smoke finds a nav row by its name: no name contains another.
    for (const a of SECTIONS) for (const b of SECTIONS) if (a !== b) assert.ok(!a.name.includes(b.name), `${a.name} / ${b.name}`);
});

test("settings: the ids of older versions still open their place", () => {
    assert.deepEqual(resolveSection("dados"), { id: "backup", tab: null });
    assert.deepEqual(resolveSection("biblias"), { id: "biblia", tab: null });
    assert.deepEqual(resolveSection("temas"), { id: "temas", tab: null }, "Temas is a section of its own now");
    assert.deepEqual(resolveSection("aparencia/temas"), { id: "temas", tab: null }, "the old Aparência › Temas");
    assert.deepEqual(resolveSection("fundos"), { id: "temas", tab: null }, "the backgrounds' library button lives in Temas e fundos");
    assert.deepEqual(resolveSection("aparencia"), { id: "culto", tab: null }, "Aparência dissolved: its wallpaper and Tela ociosa live in Culto");
    assert.deepEqual(resolveSection("telas"), { id: "telas", tab: null });
    assert.deepEqual(resolveSection("rede"), { id: "rede", tab: null });
    assert.deepEqual(resolveSection("igreja"), { id: "igreja", tab: null });
});

test("settings: an old link to a tab of Telas e saídas (it has none since the thumbnails) opens the section", () => {
    assert.deepEqual(resolveSection("telas/layouts"), { id: "telas", tab: null });
    assert.deepEqual(resolveSection("telas/StageView"), { id: "telas", tab: null });
    assert.deepEqual(resolveSection("telas/../x"), { id: "telas", tab: null });
    assert.deepEqual(resolveSection("aparencia/fundos"), { id: "culto", tab: null });
    assert.deepEqual(resolveSection("culto/x"), { id: "culto", tab: null });
});

test("settings: unknown or empty ids open Telas e saídas", () => {
    for (const raw of ["", null, undefined, "nada", "1"]) assert.deepEqual(resolveSection(raw), { id: "telas", tab: null });
    assert.equal(sectionOf("nada").id, "telas");
    // Every alias lands on a real section and tab.
    for (const raw of ["dados", "biblias", "temas", "fundos", "letras", "aparencia"]) {
        const r = resolveSection(raw);
        assert.ok(SECTIONS.some((s) => s.id === r.id), raw);
    }
});

// DEZ-234: a message that sends someone to "Configurações › X" names a
// section that is there (KERYX no celular moved to Conexões on 08/12 and the
// phone's page kept saying Telas na rede). Comments are not read.
test("settings: every place a message names in Configurações is a section", () => {
    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
    const files = ["src", "electron", "shared"].flatMap((dir) => fs.readdirSync(path.join(root, dir), { recursive: true }).map((f) => path.join(dir, String(f))))
        .filter((f) => /\.(js|jsx|mjs|cjs|html)$/.test(f) && !/\.test\.|smoke\.cjs$/.test(f));
    const isComment = (line, at) => /^\s*(\*|\/\*|\{\/\*)/.test(line) || /(^|[\s;,{}()])\/\//.test(line.slice(0, at));
    const wrong = [];
    let read = 0;
    for (const file of files) {
        fs.readFileSync(path.join(root, file), "utf8").split("\n").forEach((line, i) => {
            for (const m of line.matchAll(/Configurações › /g)) {
                if (isComment(line, m.index)) continue;
                read += 1;
                const rest = line.slice(m.index + m[0].length);
                const section = SECTIONS.find((s) => rest.startsWith(s.name) && !/^[\p{L}\d]/u.test(rest.slice(s.name.length)));
                // The row it names next is on that page, when the search knows it.
                const row = section && / › ([^›….,;:"'`<]+)/.exec(rest.slice(section.name.length))?.[1].trim();
                const known = SETTINGS_INDEX.filter((e) => e.label === row);
                if (!section || (known.length && !known.some((e) => e.section === section.id))) wrong.push(`${file}:${i + 1} ${rest.slice(0, 60)}`);
            }
        });
    }
    assert.ok(read > 30, `only ${read} read`);
    assert.deepEqual(wrong, []);
});

// A note of the bell whose action has no word is drawn with no button.
test("settings: the notes of the network and of a crash open a section, by a button with a word", () => {
    const read = (f) => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", f), "utf8");
    const labels = /const ACTION_LABEL = \{(.*)\};/.exec(read("src/components/console/Popovers.jsx"))[1];
    const opened = ["electron/network.cjs", "electron/main.cjs"].flatMap((f) => [...read(f).matchAll(/action: "settings:([a-z]+)"/g)].map((m) => m[1]));
    assert.deepEqual([...new Set(opened)].sort(), ["backup", "conexoes", "rede"]);
    for (const id of opened) {
        assert.ok(SECTIONS.some((s) => s.id === id), id);
        assert.match(labels, new RegExp(`"settings:${id}": "Abrir [^"]+"`), id);
    }
});

// Mark 10 (audit DEZ, finding 231): Telas e saídas said "deste computador"
// over the transitions and the aviso's look, which are the church's and go to
// every computer. A page that mixes says it group by group.
test("settings: Telas e saídas is of both, and each group says whose it is by what it saves", () => {
    const { LOCAL_USER_FIELDS } = createRequire(import.meta.url)("../../../electron/db/syncScope.cjs");
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "components", "console", "settings");
    // One component of the source per group: its id, and the User fields it saves.
    const saved = new Map();
    for (const file of ["TelasSection.jsx", "TransicoesBlock.jsx"]) {
        const src = fs.readFileSync(path.join(dir, file), "utf8");
        for (const part of src.split(/^(?=(?:export default )?function )/m)) {
            const ids = [...part.matchAll(/<CfgGroup id="(telas\.[a-z]+)"/g)].map((m) => m[1]);
            const fields = [...part.matchAll(/\b(?:save|updateUser)\(\{ ([a-z_]+):/g)].map((m) => m[1]);
            assert.ok(!fields.length || ids.length === 1, `${file}: ${fields} saved outside a group`);
            for (const id of ids) saved.set(id, [...new Set(fields)].sort());
        }
    }
    assert.deepEqual([...saved.keys()].sort(), ["telas.arquivo", "telas.avisos", "telas.som", "telas.telas", "telas.transicoes"]);
    assert.deepEqual(saved.get("telas.avisos"), ["alert_look", "chime_on", "chime_volume"]);
    assert.ok(saved.get("telas.transicoes").length >= 5);

    assert.equal(SECTION_SCOPE.telas, "mixed", "no tag for the whole page");
    assert.equal(SCOPE_LABEL[SECTION_SCOPE.telas], undefined);
    // The rows of a group that are not as its tag says, and say so in their own hint.
    const saysItself = { "telas.som": ["youtube_hide_title"] };
    for (const [id, fields] of saved) {
        if (id === "telas.telas") { assert.equal(GROUP_SCOPE[id], undefined, "the page's own cards: no title to stand by"); assert.deepEqual(fields, []); continue; }
        const church = fields.filter((f) => !LOCAL_USER_FIELDS.has(f) && !(saysItself[id] || []).includes(f));
        assert.equal(GROUP_SCOPE[id], church.length ? "church" : "machine", `${id}: ${church}`);
        assert.ok(!church.length || church.length === fields.length, `${id} mixes ${fields}`);
    }
    const row = fs.readFileSync(path.join(dir, "TelasSection.jsx"), "utf8").match(/<FormRow k="Título do YouTube">[\s\S]*?<\/FormRow>/)[0];
    assert.match(row, /<span className="kx-meta">[^<]* · da igreja<\/span>/);
});

// The Bibles installed and the version in use are each computer's (mark 26 = B);
// how a passage goes on air and how lyrics are cut are the church's.
test("settings: Bíblia e músicas is of both too, group by group", () => {
    const { LOCAL_USER_FIELDS } = createRequire(import.meta.url)("../../../electron/db/syncScope.cjs");
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "components", "console", "settings");
    const read = (file) => fs.readFileSync(path.join(dir, file), "utf8");
    const fieldsOf = (src) => [...src.matchAll(/\b(?:save|updateUser)\(\{ ([a-z_]+):/g)].map((m) => m[1]);
    const groups = new Map(read("BibliaSection.jsx").split(/(?=<CfgGroup )/).slice(1).map((part) => [part.match(/id="([^"]+)"/)[1], fieldsOf(part)]));
    groups.set("biblia.instaladas", fieldsOf(read("BibliasSection.jsx")));
    assert.match(read("BibliasSection.jsx"), /<CfgGroup id="biblia\.instaladas"/);
    assert.deepEqual([...groups.keys()], ["biblia.passagens", "biblia.livros", "biblia.instaladas"]);
    assert.equal(SECTION_SCOPE.biblia, "mixed");
    for (const [id, fields] of groups) {
        assert.ok(fields.length, id);
        for (const f of fields) assert.equal(GROUP_SCOPE[id], LOCAL_USER_FIELDS.has(f) ? "machine" : "church", `${id}: ${f}`);
    }
    // The page's first group has no title on screen, unless it wears a tag.
    const css = fs.readFileSync(path.join(dir, "..", "console.css"), "utf8");
    assert.match(css, /> \.kx-group-h:not\(:has\(\.cfg-scope\)\) \.kx-group-t,/);
});

test("settings: the tag's tooltip promises nothing the backup breaks", () => {
    // The outputs' settings are of this computer (OutputPref never travels) and
    // are in its backup all the same.
    assert.equal(SCOPE_TIP.machine, "Ajustes deste computador: não vão para os outros");
    for (const scope of [...Object.values(SECTION_SCOPE), ...Object.values(GROUP_SCOPE)]) assert.ok(scope === "mixed" || (SCOPE_LABEL[scope] && SCOPE_TIP[scope]), scope);
});
