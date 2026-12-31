// The browser preview's made-up GERAR: the cultos to choose from hold every case
// a list of them has to show, in the shape the main process sends.
import test from "node:test";
import assert from "node:assert/strict";
import { cultoList } from "../../lib/console/cultoList.js";
import { previewGerarCall, previewGerarOnAgenda } from "./previewGerar.js";

const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
const agenda = async () => (await previewGerarCall("agenda")).data;

test("the sample cultos: two of one name on a day, one with no hour, not published, cancelled, past midnight", async () => {
    assert.equal(await agenda(), null, "not connected");
    const heard = [];
    const off = previewGerarOnAgenda((a) => heard.push(a));
    await previewGerarCall("link", { code: "ABC-234" });
    const a = await agenda();
    assert.equal(heard[0].list.length, a.list.length);
    assert.deepEqual(Object.keys(a.list[0]).sort(), ["created_at", "date", "end_time", "id", "location", "series_id", "start_time", "status", "title"]);
    const { all } = cultoList({ services: [], agenda: a, now: Date.now() });
    assert.equal(all.length, a.list.length);
    const celebration = all.filter((e) => e.title === "Culto de celebração");
    assert.equal(new Set(celebration.map((e) => e.day)).size, 1);
    assert.equal(new Set(celebration.map((e) => e.label)).size, 2);
    assert.deepEqual([...new Set(all.map((e) => e.state))].sort(), ["cancelled", "published", "unpublished"]);
    assert.equal(all.filter((e) => !e.time).length, 1);
    const vigilia = all.find((e) => e.title === "Vigília");
    assert.equal(vigilia.end - vigilia.at, 150 * 60000);
    await previewGerarCall("forget");
    assert.equal(heard.at(-1), null);
    off();
    kept.set("keryx.preview.gerar", "conectado");
    kept.set("keryx.preview.gerar.cultos", "nenhum");
    assert.deepEqual((await agenda()).list, []);
});
