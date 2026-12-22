import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { serviceTheme, lookOf, lookFields, templateLookFields, lookForService, backgroundFields, fundoSaid } from "./serviceLook.js";

test("a service's look: its background and one theme", () => {
    assert.equal(serviceTheme({ theme_id: " vinho " }), "vinho");
    assert.equal(serviceTheme({ kind_themes: { lyrics: "antigo", bible: "b" } }), "antigo", "an old Visual do culto: its Música theme");
    assert.equal(serviceTheme({ theme_id: "novo", kind_themes: { lyrics: "antigo" } }), "novo", "theme_id wins");
    assert.equal(serviceTheme({ kind_themes: { bible: "b" } }), "", "no Música theme: none");
    assert.equal(serviceTheme(null), "");
    const look = lookOf({ background: { kind: "color", value: "#101820" }, theme_id: "vinho" });
    assert.deepEqual(look, { background: { kind: "color", value: "#101820" }, theme_id: "vinho" });
    assert.equal(lookOf({ standby_background: "keryx-media://a.webp" }).background.value, "keryx-media://a.webp", "the old standby picture counts");
    assert.deepEqual(lookFields({ background: { kind: "image", value: "u.png" }, theme_id: "t" }), { background: { kind: "image", value: "u.png" }, theme_id: "t", standby_background: "u.png" });
    assert.deepEqual(templateLookFields({ background: null }), { background: null, theme_id: "" });
    assert.ok(!("kind_themes" in lookFields({ background: null, kind_themes: { lyrics: "x" } })), "the old per-kind themes are never written");
});

test("a template fills what the service has not chosen", () => {
    const template = { background: { kind: "generator", value: "fluid" }, theme_id: "vinho" };
    assert.deepEqual(lookForService({}, template), { background: { kind: "generator", value: "fluid", gen: lookOf(template).background.gen }, theme_id: "vinho", standby_background: "" });
    const own = lookForService({ background: { kind: "color", value: "#000000" } }, template);
    assert.equal(own.background.value, "#000000", "the service's own background stays");
    assert.equal(own.theme_id, "vinho", "the missing theme comes");
    assert.equal(lookForService({ theme_id: "meu" }, template).theme_id, "meu", "its own theme stays");
    assert.equal(lookForService({ background: { kind: "color", value: "#000000" }, theme_id: "a" }, template), null, "nothing to fill");
    assert.equal(lookForService({}, { kind_themes: { lyrics: "antigo" } }).theme_id, "antigo", "an old template's Música theme");
    assert.equal(lookForService({}, {}), null);
});

test("changing the papel de parede writes it alone, never the theme the page had (DEZ-401)", () => {
    const spec = { kind: "image", value: "keryx-media://a.webp" };
    assert.deepEqual(backgroundFields(spec), { background: spec, standby_background: "keryx-media://a.webp" });
    assert.deepEqual(backgroundFields({ kind: "color", value: "#101820" }), { background: { kind: "color", value: "#101820" }, standby_background: "" });
    assert.deepEqual(backgroundFields(null), { background: null, standby_background: "" });
    // The three doors: Camadas' pencil, Planejar o culto and a template's row.
    for (const file of ["useSetlistWrites.js", "ServicePlanner.jsx", "settings/CultoSection.jsx"]) {
        const code = readFileSync(new URL(`../../components/console/${file}`, import.meta.url), "utf8");
        assert.match(code, /backgroundFields\(/, file);
        assert.doesNotMatch(code, /ookFields\(\{[^}]*background:/, `${file} writes the theme back with it`);
    }
    // The culto it goes to is the active one once the library answered, and so
    // is the list a section enters after its name was typed.
    const writes = readFileSync(new URL("../../components/console/useSetlistWrites.js", import.meta.url), "utf8");
    assert.match(writes, /const now = late\.current;\s*const row = await keryx\.entities\.Service\.update\(await now\.ensureService\(\), backgroundFields\(/);
    assert.match(writes, /await late\.current\.insertRow\(row, \{ after \}\)/);
    // … and after asking which lyric of the file plays (chooseSongVersion).
    assert.match(writes, /if \(asked\) return late\.current\.addStageToSetlist\(stages, index, how\);/);
    assert.match(writes, /late\.current = \{ service, ensureService, addStageToSetlist, insertRow, saidAdded \};/);
});

test("the toast names the culto when another one became the active one while the library was open", () => {
    const [a, b, shared] = [{ id: "a", title: "Culto da manhã" }, { id: "b", title: "" }, { id: "s", title: "Setlist", service_type: "console" }];
    assert.equal(fundoSaid(a, a, false), "Papel de parede do culto salvo.");
    assert.equal(fundoSaid(a, a, true), "O culto volta ao papel de parede da igreja.");
    assert.equal(fundoSaid(shared, null, false), "Papel de parede da Setlist salvo.", "the shared Setlist made by this very pick");
    assert.equal(fundoSaid(shared, shared, true), "A Setlist volta ao papel de parede da igreja.");
    assert.equal(fundoSaid(a, b, false), "Papel de parede de “Culto da manhã” salvo.");
    assert.equal(fundoSaid(b, a, true), "“Culto sem nome” volta ao papel de parede da igreja.");
    assert.equal(fundoSaid(shared, a, false), "Papel de parede da Setlist salvo.", "the culto ended meanwhile");
});
