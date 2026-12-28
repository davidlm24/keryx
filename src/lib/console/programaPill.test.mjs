import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// The Programa's pill as the owner chose it (Rodada E1, and again on
// 2026-12-22, mark 8 = A, after 0.2.37 changed it): Voltar ao anterior and
// Camadas are buttons of it, and the "…" is only what a folded pill puts
// them in — never beside the buttons its menu repeats. Read from the sources
// as they ship: which one shows is CSS (container queries on the screen).
const read = (p) => fs.readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
const css = read("src/components/console/console.css");
const pill = read("src/components/console/CenterPanel.jsx").match(/export function ProgramaPill\([\s\S]*?\n}\n/)[0];
const page = read("src/pages/Console.jsx");

test("the pill's … shows only where the pill is folded (145)", () => {
    const lines = css.split("\n").filter((l) => l.includes(".pp-more"));
    const shown = lines.filter((l) => /\.pp-more \{ display: inline-flex; \}/.test(l));
    assert.ok(lines.some((l) => l.trim() === ".console .prog-pill .pp-more { display: none; }"), "away by default");
    assert.equal(shown.length, 4);
    // With the same width that takes the buttons away, and over the Multiview.
    assert.ok(shown.some((l) => l.startsWith("@container prog-screen (max-width: 480px)") && l.includes(".pp-full { display: none; }")));
    assert.ok(shown.some((l) => l.startsWith(".console .mx .prog-pill")));
    // A sequence of avisos with an Aviso rápido beside its arrows folds sooner, whole too.
    assert.ok(shown.some((l) => l.startsWith("@container prog-screen (max-width: 560px)") && l.includes(":has(.pp-seq + .pp-alert) .pp-full { display: none; }")));
    // So does one no screen shows: its button is longer (owner 2026-12-27).
    assert.ok(shown.some((l) => l.startsWith("@container prog-screen (max-width: 610px)") && l.includes(":has(.is-unseen) .pp-full { display: none; }")));
    // A container query adds no weight: the default comes before what overrides it.
    assert.ok(css.indexOf(".console .prog-pill .pp-more { display: none; }") < css.indexOf("@container prog-screen (max-width: 480px)"));
});

test("Voltar ao anterior and Camadas are in the pill, and fold with it (145)", () => {
    const group = pill.match(/<span className="pp-btns[^"]*">[\s\S]*?<\/span>/)?.[0] || "";
    assert.match(group, /pp-full/);
    assert.match(group, /"aria-label": "Voltar ao anterior"/);
    assert.match(group, /\{camadas && wordBtn\(/);
    assert.match(group, /"aria-label": "Camadas"/);
    // Order of the drawing: these two, Multiview, then the screen actions.
    const at = (text) => pill.indexOf(text);
    assert.ok(at("pp-btns") < at("mx-toggle") && at("mx-toggle") < at("<ScreenActions"));
    // Only while Camadas is in the tray, and it opens the same drawer as the menu.
    assert.match(page, /camadas=\{camadasOn \? null : \{ open: drawer, onToggle: \(\) => setDrawer\(\(d\) => !d\) \}\}/);
});

// Measured on 2026-12-22: at 1240 × 800 and 1366 × 768 (a screen of 656 and 677
// px) the slide's place ran under the Aviso rápido's button.
test("with the text hidden the count of screens goes first: its word is the longest", () => {
    assert.match(pill, /st\.word === TEXT_HIDDEN \? " is-hid" : ""/);
    const rule = css.split("\n").find((l) => l.includes(".prog-pill.is-hid .prog-where { display: none; }")) || "";
    assert.ok(Number(/max-width: (\d+)px/.exec(rule)?.[1]) >= 720, rule || "the rule is there");
});

// Measured on 2026-12-22 from 430 to 1000 px of screen: "Avisos ‹ 2/4 ›" beside
// Voltar and Camadas drew the state's word under the arrows (up to 59 px, at 1240
// and 1366 px windows too). The words give way, the arrows and buttons never.
test("a sequence of avisos beside Camadas: the words give their room", () => {
    assert.match(pill, /<\/span>\n\s*\{seq && <span className="pp-seq"/, "right after the caption: the rules read it so");
    assert.match(pill, /className="pp-seq"[^\n]*\n(\s*\{?\/\*[\s\S]*?\*\/\}\n)?\s*\{cur\?\.alert && <button/, "and the Aviso rápido right after it");
    const seq = css.split("\n").filter((l) => l.includes(".prog-pill:has(.pp-seq"));
    const upTo = (what) => Math.max(0, ...seq.filter((l) => l.includes(what)).map((l) => Number(/max-width: (\d+)px/.exec(l)?.[1])));
    assert.ok(upTo(".pp-camadas .pp-w { display: none; }") >= 768);
    assert.ok(upTo(":has(.pp-camadas) .prog-where { display: none; }") >= 760);
    assert.ok(upTo(":is(.pp-title, .pp-w) { display: none; }") >= 700);
    assert.ok(!seq.some((l) => /\.pp-(seq|step|alert)\s*\{[^}]*display: none/.test(l)));
});

// Measured on 2026-12-27 from 260 to 1000 px of screen, alone, with the text
// hidden and beside a sequence: nothing runs over the button's longer words.
test("an Aviso rápido no screen shows: its button says so, and the words around it give their room (DEZ-298)", () => {
    assert.match(pill, /\{alertUnseen && <span className="pp-unseen">&nbsp;· nenhuma tela<\/span>\}/);
    const upTo = (what) => Math.max(0, ...css.split("\n").filter((l) => l.includes(":has(.is-unseen)") && l.includes(what)).map((l) => Number(/max-width: (\d+)px/.exec(l)?.[1])));
    assert.ok(upTo(".pp-camadas .pp-w") >= 840);
    assert.ok(upTo(".pp-wbtn .pp-w") >= 755);
    assert.match(page, /alertUnseen=\{!c\.training && alertUnseen\}/, "practising reaches no screen: the pill says Treino");
});

test("the training banner says the agreed sentence (145)", () => {
    const banner = page.match(/train-banner"[\s\S]*?Sair do treino/)[0];
    assert.match(banner, /<b className="train-tag">TREINO<\/b>/);
    assert.match(banner, />as telas da igreja e os celulares não recebem nada</);
});
