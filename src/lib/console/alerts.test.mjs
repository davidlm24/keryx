import test from "node:test";
import assert from "node:assert/strict";
import { alertCards } from "./alerts.js";

const hhmm = () => "19:40";

test("nothing wrong, no alert (the top bar shows the outputs status)", () => {
    assert.deepEqual(alertCards({}), []);
});

test("reconnecting: a live alert, Tela preta and Mostrar logo in its right click", () => {
    const [card, ...rest] = alertCards({ banner: { kind: "reconnecting", row: { id: "p1", key: "/Projection", name: "Projeção" } }, tries: 3, lastOkAt: 1, hhmm });
    assert.equal(rest.length, 0);
    assert.equal(card.role, "alert");
    assert.equal(card.title, "Projeção · reconectando (3)");
    assert.equal(card.tip, "ATENÇÃO · última conexão boa às 19:40 · o monitor escolhido não está ligado");
    assert.equal(card.main.label, "Ver saídas");
    assert.deepEqual(card.menu.map((m) => m.label), ["Tela preta", "Mostrar logo"]);
    // Another output's alert has no "última conexão boa" (only the projector keeps lastOkAt).
    const [other] = alertCards({ banner: { kind: "reconnecting", row: { id: "l1", key: "/LyricProjection", name: "Letras" } }, tries: 1, lastOkAt: 1, hhmm });
    assert.equal(other.tip, "ATENÇÃO · o monitor escolhido não está ligado");
});

test("reconnecting: how many more have a problem, and tries only where they are counted (DEZ-282)", () => {
    const [card] = alertCards({ banner: { kind: "reconnecting", row: { id: "p1", key: "/Projection", name: "Projeção" }, more: 2 }, tries: 3 });
    assert.equal(card.title, "Projeção · reconectando (3) · e mais 2");
    // The console counts the Projeção's tries alone: "(1)" stood still on any other.
    const [other] = alertCards({ banner: { kind: "reconnecting", row: { id: "l1", key: "/LyricProjection", name: "Letras" }, more: 0 }, tries: 1 });
    assert.equal(other.title, "Letras · reconectando");
});

test("closed: Reabrir is the main action, the rest in the right click, the sub is the tooltip", () => {
    const banner = { kind: "closed", row: { id: "p1", droppedAt: 5 }, title: "Projeção fechada às 19:42", sub: "Reabrir mostra de novo o que está no ar", more: 1 };
    const [card] = alertCards({ banner });
    assert.equal(card.title, "Projeção fechada às 19:42 · e mais 1");
    assert.equal(card.tip, banner.sub);
    assert.equal(card.main.label, "Reabrir");
    assert.deepEqual(card.menu.map((m) => m.label), ["Ver saídas", "Esquecer"]);
    assert.ok(card.menu[1].title.includes("nesta sessão"));
});

test("disconnected: Ver saídas is the main action (there is nothing to reopen here)", () => {
    const banner = { kind: "disconnected", row: { id: "n1", droppedAt: 5 }, title: "Letras desconectada às 19:42", sub: "Rede · 192.168.0.4", more: 0 };
    const [card] = alertCards({ banner });
    assert.equal(card.title, "Letras desconectada às 19:42");
    assert.equal(card.main.label, "Ver saídas");
    assert.deepEqual(card.menu.map((m) => m.label), ["Esquecer"]);
});

test("failed: Reabrir is offered when a renderer exhausted automatic recovery", () => {
    const banner = { kind: "failed", row: { id: "p1", droppedAt: 5 }, title: "Projeção parou de responder", sub: "Abra de novo para tentar recuperar a saída", more: 0 };
    const [card] = alertCards({ banner });
    assert.equal(card.main.label, "Reabrir");
    assert.deepEqual(card.menu.map((m) => m.label), ["Ver saídas", "Esquecer"]);
    // The failure is main's, not this session's memory: only closing the dead
    // window ends it, or the alert came straight back (DEZ-283).
    assert.equal(card.menu[1].act, "close");
    const [closed] = alertCards({ banner: { ...banner, kind: "closed" } });
    assert.equal(closed.menu[1].act, "forget");
});

test("locked: a status alert, the word Travadas and Destravar", () => {
    const [card] = alertCards({ locked: true });
    assert.equal(card.role, "status");
    assert.equal(card.title, "Travadas");
    assert.match(card.tip, /Tela preta, Logo, Limpar e Encerrar continuam valendo/);
    assert.equal(card.main.label, "Destravar");
    assert.equal(card.menu, null);
});

test("the sound stopped: an alert with Reiniciar o som, between the output's and Travadas (mark 34, DEZ-264)", () => {
    const [card] = alertCards({ sound: true });
    assert.deepEqual([card.state, card.role, card.title, card.main], ["warn", "alert", "O som parou", { label: "Reiniciar o som", act: "sound" }]);
    const banner = { kind: "closed", row: { id: "p1", droppedAt: 5 }, title: "t", sub: "s", more: 0 };
    assert.deepEqual(alertCards({ banner, sound: true, locked: true }).map((c) => c.id), ["out:p1:5", "sound", "locked"]);
    assert.deepEqual(alertCards({ sound: false }), [], "it goes when the sound is back");
});

test("an output alert and the locked one side by side, the output first; a new droppedAt is a new id", () => {
    const banner = { kind: "closed", row: { id: "p1", droppedAt: 5 }, title: "t", sub: "s", more: 0 };
    const cards = alertCards({ banner, locked: true });
    assert.deepEqual(cards.map((c) => c.state), ["warn", "rh"]);
    const again = alertCards({ banner: { ...banner, row: { id: "p1", droppedAt: 9 } } });
    assert.notEqual(cards[0].id, again[0].id, "dropping again pulses the ring again");
});
