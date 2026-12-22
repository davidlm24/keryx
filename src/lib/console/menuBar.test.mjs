import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildMenus, flattenMenus, songInHand, nextMenu, MENU_IDS } from "./menuBar.js";
import { FOLLOW_LABEL } from "./lyricSync.js";

const find = (menus, id, label) => menus.find((m) => m.id === id).items.find((it) => it.label === label);

test("the bar: the menus of the owner's picks, in order (Rodada D4, A; E0; M0)", () => {
    const menus = buildMenus({});
    // Ajuda is the bar's last menu since Rodada M0 (owner 2026-10-20); Ver stays beside the bell.
    assert.deepEqual(menus.map((m) => m.label), ["Culto", "Música", "Mídia", "Ferramentas", "Ajuda"]);
    assert.deepEqual(menus.map((m) => m.id), MENU_IDS);
    // Where each thing lives (the artifact's table).
    for (const [id, labels] of Object.entries({
        culto: ["Planejar o culto", "Novo culto", "Modelos de culto", "Exportar a setlist em PDF", "Pedidos da equipe", "Chat da equipe"],
        musica: ["Nova música", "Buscar letras na internet…", "Importar músicas…", "Importar uma pasta…", "Abrir pacote do KERYX…", "Marcar os tempos", "Letra automática", "Temas e fundos",
            "Tema da Bíblia…", "Escolher as Bíblias…", "Bíblias instaladas"],
        midia: ["Mídia", "Do computador…", "Link do YouTube…", "Fundos"],
        ferramentas: ["Avisos", "Novo aviso", "Aviso rápido…", "Timers", "Escola bíblica", "Relatórios", "KERYX no celular", "Sincronizar agora", "Sincronização"],
        ajuda: ["Primeiros passos", "Atalhos", "Novidades", "Verificar tudo", "Salvar diagnóstico…", "Abrir a pasta de dados", "Verificar atualização", "Sobre o KERYX"],
    })) for (const l of labels) assert.ok(find(menus, id, l), `${id} › ${l}`);
    // No Telas menu (owner 2026-10-16): the screens' actions are the
    // Programa's pill, the logo's menu and the Saídas popover, never the bar.
    const all = menus.flatMap((m) => m.items.map((it) => it.label));
    for (const l of ["Saídas", "Travar telas", "Tela preta", "Logo", "Limpar texto", "Telas e saídas"]) assert.ok(!all.includes(l), l);
});

test("items say their state and act through the console", () => {
    const calls = [];
    const act = new Proxy({}, { get: (_t, name) => (...args) => calls.push([name, ...args]) });
    const menus = buildMenus({
        act, serviceId: "s1", activeId: "s1", itemsCount: 3, locked: true, songId: "song9",
        services: [{ id: "s1", title: "Culto de domingo", date: "2026-10-18" }, { id: "s2", title: "Quarta" }],
        timers: [{ minutes: 5, label: "5 min" }], playerOn: true, playing: true,
        follow: { source: "clock", paused: true, clock: null },
    });
    const sunday = find(menus, "culto", "Culto de domingo");
    assert.equal(sunday.checked, true);
    assert.equal(sunday.kbd, "18/10");
    sunday.onSelect();
    find(menus, "musica", "Marcar os tempos").onSelect();
    find(menus, "midia", "Pausar o player").onSelect();
    find(menus, "ferramentas", "Timers").sub[0].onSelect();
    // The live clock waits for Iniciar, refused while locked.
    const letra = find(menus, "musica", "Letra automática").sub;
    assert.equal(letra[0].label, "Segue o relógio ao vivo");
    assert.equal(letra[1].label, "Iniciar a letra automática");
    assert.equal(letra[1].disabled, true);
    assert.deepEqual(calls, [["activate", "s1"], ["syncSong", "song9"], ["playerToggle"], ["timer", 5]]);
});

test("Culto: the shared Setlist or the church's active culto, on every computer", () => {
    const calls = [];
    const act = new Proxy({}, { get: (_t, name) => (...args) => calls.push([name, ...args]) });
    const services = [{ id: "s1", title: "Culto de domingo", date: "2026-10-18" }];
    const none = buildMenus({ act, services });
    assert.equal(find(none, "culto", "Setlist").checked, true, "no culto active: the Setlist");
    assert.equal(find(none, "culto", "Culto de domingo").checked, false);
    assert.equal(find(none, "culto", "Encerrar o culto…"), undefined, "nothing to end");
    find(none, "culto", "Planejar o culto").onSelect();
    const on = buildMenus({ act, services, activeId: "s1" });
    assert.equal(find(on, "culto", "Setlist").checked, false);
    find(on, "culto", "Setlist").onSelect();
    find(on, "culto", "Encerrar o culto…").onSelect();
    find(on, "culto", "Planejar o culto").onSelect();
    assert.deepEqual(calls, [["planner", null], ["activate", null], ["endService"], ["planner", "s1"]]);
});

test("the menu review of 2026-11-09: the team, the imports, the Bíblia and Conexões", () => {
    const calls = [];
    const act = new Proxy({}, { get: (_t, name) => (...args) => calls.push([name, ...args]) });
    const heads = (menus, id) => menus.find((m) => m.id === id).items.filter((it) => it.head != null).map((it) => it.head);
    const menus = buildMenus({ act, sync: { act: "now" } });
    // Each group under its own heading, in the menu its meaning belongs to.
    assert.deepEqual(heads(menus, "musica"), ["Letra no tempo", "Bíblia"]);
    assert.deepEqual(heads(menus, "ferramentas"), ["Conexões"]);
    // Ajuda never holds a connection or a setting.
    const ajuda = menus.find((m) => m.id === "ajuda").items.map((it) => it.label);
    for (const l of ["KERYX no celular", "Sincronização", "Sincronizar agora", "Entrar com Google", "Bíblias instaladas"]) assert.ok(!ajuda.includes(l), l);
    for (const [id, l] of [["culto", "Pedidos da equipe"], ["culto", "Chat da equipe"], ["musica", "Importar músicas…"], ["musica", "Abrir pacote do KERYX…"],
        ["musica", "Tema da Bíblia…"], ["musica", "Escolher as Bíblias…"], ["musica", "Bíblias instaladas"],
        ["ferramentas", "KERYX no celular"], ["ferramentas", "Sincronizar agora"], ["ferramentas", "Sincronização"]]) find(menus, id, l).onSelect();
    assert.deepEqual(calls, [["teamTab", "pedidos"], ["teamTab", "chat"], ["importFiles"], ["openPackage"],
        ["bibleTheme"], ["bibleSetup"], ["settings", "biblia"], ["settings", "conexoes"], ["syncNow"], ["settings", "sincronizacao"]]);
    // The pacote's name, icon and "…" are the shared table's (menuLabels.js).
    assert.equal(find(menus, "musica", "Abrir pacote do KERYX…").icon, "download");
});

test("Conexões: the sync item follows the cloud", () => {
    const calls = [];
    const act = new Proxy({}, { get: (_t, name) => (...args) => calls.push([name, ...args]) });
    const sync = (s) => buildMenus({ act, sync: s }).find((m) => m.id === "ferramentas").items.filter((it) => it.onSelect).at(-2);
    assert.equal(sync({ act: "now" }).label, "Sincronizar agora");
    assert.equal(sync({ act: "now" }).disabled, false);
    assert.equal(sync({ act: "retry" }).label, "Tentar agora");
    const signin = sync({ act: "signin" });
    assert.equal(signin.label, "Entrar com Google");
    signin.onSelect();
    assert.deepEqual(calls, [["syncSignIn"]]);
    // A pass the bar started: off until its answer.
    assert.deepEqual([sync({ act: "now", running: true }).label, sync({ act: "now", running: true }).disabled], ["Sincronizando…", true]);
    // Nothing it can do: off, saying why.
    assert.equal(sync({ act: null, signing: true }).disabled, true);
    assert.equal(sync({ act: null, signing: true }).title, "Termine a entrada no navegador");
    assert.equal(sync(null).disabled, true);
    assert.match(sync(null).title, /não sincroniza/);
});

test("Pedidos and Chat wear the gold dot while something new waits", () => {
    const culto = (u) => buildMenus({ teamUnread: u }).find((m) => m.id === "culto").items;
    const at = (items, l) => items.find((it) => it.label === l);
    assert.equal(at(culto({}), "Pedidos da equipe").dot, undefined);
    assert.equal(at(culto({ pedidos: 2 }), "Pedidos da equipe").dot, "pedidos novos");
    assert.equal(at(culto({ pedidos: 2 }), "Chat da equipe").dot, undefined);
    assert.equal(at(culto({ chat: 1 }), "Chat da equipe").dot, "mensagens novas");
});

test("what is off when there is nothing to act on", () => {
    const menus = buildMenus({});
    assert.equal(find(menus, "musica", "Marcar os tempos").disabled, true);
    assert.equal(find(menus, "culto", "Exportar a setlist em PDF").disabled, true);
    // The shared Setlist exports too: what stops it is having no items (DEZ-235).
    for (const ctx of [{}, { serviceId: "s1", itemsCount: 0 }]) assert.equal(find(buildMenus(ctx), "culto", "Exportar a setlist em PDF").title, "A Setlist está vazia");
    const some = find(buildMenus({ serviceId: "s1", itemsCount: 2 }), "culto", "Exportar a setlist em PDF");
    assert.deepEqual([some.disabled, some.title], [false, undefined]);
    assert.equal(find(menus, "midia", "Tocar o player").disabled, true);
    assert.equal(find(menus, "musica", "Letra automática").sub[0].disabled, true);
    const playing = buildMenus({ follow: { source: "audio", paused: false } });
    assert.equal(find(playing, "musica", "Letra automática").sub[1].label, "Pausar a letra automática");
    const paused = buildMenus({ follow: { source: "video", paused: true } });
    assert.equal(find(paused, "musica", "Letra automática").sub[1].label, "Retomar a letra automática");
    // Nothing to follow says why (owner 2026-11-10).
    assert.equal(find(menus, "musica", "Letra automática").sub[0].label, "Nenhuma música no ar");
    // … and opens the page that has the choice, on the song on air, never the Prévia's (DEZ-233).
    const synced = [];
    const still = find(buildMenus({ songOnAir: "b2", songId: "a1", act: { syncSong: (id) => synced.push(id) } }), "musica", "Letra automática").sub;
    assert.deepEqual(still.map((x) => x.label), ["A música no ar não avança sozinha", `Marcar os tempos › ${FOLLOW_LABEL}`]);
    still[1].onSelect();
    assert.deepEqual(synced, ["b2"]);
    const read = (f) => readFileSync(new URL(`../../components/console/${f}`, import.meta.url), "utf8");
    assert.match(read("SyncView.jsx"), /<span>\{FOLLOW_LABEL\}<\/span><Seg small label="Avanço da letra"/, "the row is named from the same place");
    for (const f of ["SongEditor.jsx", "MediaEditor.jsx"]) assert.match(read(f), /title: (song \? )?labelOf\("marcarTempos"\)/, `${f}: the page's name`);
    const timed = buildMenus({ follow: { source: "time" } });
    assert.equal(find(timed, "musica", "Letra automática").sub[1].label, "Iniciar a letra por tempo");
    const clock = buildMenus({ follow: { source: "clock" } });
    assert.equal(find(clock, "musica", "Letra automática").sub[1].label, "Iniciar a letra automática");
});

test("Ajuda: the update item, the help key and what only the desktop does", () => {
    const calls = [];
    const act = new Proxy({}, { get: (_t, name) => (...args) => calls.push([name, ...args]) });
    const ajuda = (ctx) => buildMenus({ act, ...ctx }).find((m) => m.id === "ajuda").items;
    const at = (items, label) => items.find((it) => it.label === label);
    // In a browser preview: no data folder, no diagnostics, no updater.
    const web = ajuda({});
    for (const l of ["Salvar diagnóstico…", "Abrir a pasta de dados", "Verificar atualização"]) {
        assert.equal(at(web, l).disabled, true, l);
        assert.equal(at(web, l).title, "Só no aplicativo do computador", l);
    }
    const desk = ajuda({ desktop: true, helpKey: "?", update: { status: "idle" } });
    assert.equal(at(desk, "Atalhos").kbd, "?");
    assert.equal(at(ajuda({ desktop: true }), "Atalhos").kbd, undefined, "letter keys off: no hint");
    // The report goes over the internet; the e-mail is only the reserve (DEZ-236).
    assert.match(at(web, "Relatar um problema…").title, /pela internet direto para o suporte/);
    assert.doesNotMatch(at(web, "Relatar um problema…").title, /e-mail|Downloads/);
    assert.equal(at(desk, "Salvar diagnóstico…").disabled, false);
    assert.equal(at(desk, "Verificar atualização").disabled, false);
    assert.equal(at(ajuda({ desktop: true, update: { status: "disabled" } }), "Verificar atualização").disabled, true);
    // An update due replaces Verificar atualização (O topo's wording kept).
    const due = ajuda({ desktop: true, update: { status: "available", version: "0.3.0" } });
    assert.equal(at(due, "Verificar atualização"), undefined);
    assert.equal(at(due, "Atualizar agora").kbd, "0.3.0");
    const down = ajuda({ desktop: true, update: { status: "downloading", version: "0.3.0", percent: 40 } });
    assert.equal(at(down, "Atualizando…").kbd, "40%");
    for (const l of ["Primeiros passos", "Atalhos", "Novidades", "Verificar tudo", "Salvar diagnóstico…", "Abrir a pasta de dados", "Verificar atualização", "Sobre o KERYX"]) at(desk, l).onSelect();
    at(due, "Atualizar agora").onSelect();
    assert.deepEqual(calls, [["firstSteps"], ["shortcuts"], ["whatsNew"], ["verify"], ["diagnostics"], ["dataDir"], ["updateCheck"], ["settings", "sobre"], ["updateNow"]]);
});

test("the song in hand and moving between menus", () => {
    assert.equal(songInHand({ id: "song:a1" }, null), "a1");
    assert.equal(songInHand({ id: "passage:x" }, { content: { kind: "lyrics", ref: { songId: "b2" } } }), "b2");
    assert.equal(songInHand(null, { content: { kind: "bible", ref: {} } }), null);
    assert.equal(nextMenu("culto", -1), "ajuda");
    assert.equal(nextMenu("ferramentas", 1), "ajuda");
    assert.equal(nextMenu("ajuda", 1), "culto");
    assert.equal(nextMenu("x", 1), "culto");
});

// The Menu button's popover (Rodada M0): the bar's four menus as one list.
const labelsOf = (items) => items.flatMap((it) => [it.label, ...(it.sub ? labelsOf(it.sub) : [])]).filter(Boolean);
const flatLabels = (list) => list.map((it) => it.label ?? it.head).filter(Boolean);

test("flattenMenus: no item of the bar is lost (the logo's menu once lost 14 of 21)", () => {
    const ctx = {
        serviceId: "s1", itemsCount: 2, songId: "x", playerOn: true, follow: { source: "audio", paused: false },
        services: [{ id: "s1", title: "Culto A" }, { id: "s2", title: "Culto B" }],
        timers: [{ minutes: 5, label: "5 min" }, { minutes: 10, label: "10 min" }],
    };
    const menus = buildMenus(ctx);
    const flat = flattenMenus(menus);
    const got = flatLabels(flat);
    for (const m of menus) {
        assert.ok(got.includes(m.label), `head ${m.label}`);
        for (const l of labelsOf(m.items)) assert.ok(got.includes(l), `${m.id} › ${l}`);
    }
    // The empty bar loses nothing either (the placeholder rows).
    for (const l of labelsOf(buildMenus({}).flatMap((m) => m.items))) assert.ok(flatLabels(flattenMenus(buildMenus({}))).includes(l), l);
    // Menus are stacked: head first, a separator between menus.
    assert.deepEqual(flat.filter((it) => it.head != null && !it.minor).map((it) => it.head), ["Culto", "Música", "Mídia", "Ferramentas", "Ajuda"]);
    assert.equal(flat.filter((it) => it.sep).length >= 4, true);
    // A group inside a menu (Bíblia, Conexões) is a minor head under it.
    for (const h of ["Bíblia", "Conexões"]) assert.equal(flat.find((it) => it.head === h)?.minor, true, h);
});

test("flattenMenus: submenus inline, state carried over, same handlers", () => {
    const calls = [];
    const act = new Proxy({}, { get: (_t, name) => (...args) => calls.push([name, ...args]) });
    const menus = buildMenus({ act, timers: [{ minutes: 5, label: "5 min" }], follow: { source: "clock", paused: true, clock: null }, locked: true, services: [{ id: "s1", title: "A", date: "2026-10-18" }], serviceId: "s1", activeId: "s1" });
    const flat = flattenMenus(menus);
    const at = (label) => flat.findIndex((it) => it.label === label || it.head === label);
    // A sub list sits right under its parent, which is no longer an item.
    const timers = at("Timers");
    assert.equal(flat[timers].minor, true);
    assert.equal(flat[timers].onSelect, undefined);
    assert.equal(flat[timers + 1].label, "5 min");
    assert.equal(flat[timers + 1].indent, true);
    flat[timers + 1].onSelect();
    // disabled / checked / kbd ride along unchanged.
    const iniciar = flat[at("Letra automática") + 2];
    assert.equal(iniciar.label, "Iniciar a letra automática");
    assert.equal(iniciar.disabled, true);
    const svc = flat[at("A")];
    assert.equal(svc.checked, true);
    assert.equal(svc.kbd, "18/10");
    assert.equal(flat[at("Marcar os tempos")].disabled, true);
    assert.deepEqual(calls, [["timer", 5]]);
});

test("flattenMenus: the services are capped, then Todos os cultos…", () => {
    const services = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, title: `Culto ${i}` }));
    let opened = 0;
    const flat = flattenMenus(buildMenus({ services, serviceId: "s0" }), { onAllServices: () => { opened += 1; } });
    const shown = flat.filter((it) => /^Culto \d$/.test(it.label || ""));
    assert.equal(shown.length, 5);
    assert.deepEqual(shown.map((it) => it.label), ["Culto 0", "Culto 1", "Culto 2", "Culto 3", "Culto 4"]);
    const all = flat.findIndex((it) => it.label === "Todos os cultos…");
    assert.equal(all, flat.indexOf(shown[4]) + 1, "right after the last service shown");
    flat[all].onSelect();
    assert.equal(opened, 1);
    // Few services: no extra row.
    assert.ok(!flattenMenus(buildMenus({ services: services.slice(0, 5) })).some((it) => it.label === "Todos os cultos…"));
    assert.equal(flattenMenus(buildMenus({ services }), { maxServices: 2 }).filter((it) => /^Culto \d$/.test(it.label || "")).length, 2);
});

// O modo treino (quadro 1 = C): Culto › Treinar o culto, then Sair do treino.
test("Culto: Treinar o culto, and Sair do treino while training", async () => {
    const { buildMenus } = await import("./menuBar.js");
    const calls = [];
    const act = { training: (on) => calls.push(on) };
    const item = (ctx) => buildMenus({ act, ...ctx }).find((m) => m.id === "culto").items.find((i) => /treino|Treinar/.test(i.label || ""));
    const off = item({});
    assert.equal(off.label, "Treinar o culto");
    off.onSelect();
    const on = item({ training: true });
    assert.equal(on.label, "Sair do treino");
    on.onSelect();
    assert.deepEqual(calls, [true, false]);
});
