import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import PROTOCOL from "../../../shared/remoteProtocol.json" with { type: "json" };
import { libraryRows, nextCommand, rowPlanArgs, scrollsToAir, stillAdded } from "./remoteTabs.js";
import { libraryPage } from "../console/remote.js";

test("the strip's gold button sends the item whose title it shows, never the one after it (DEZ-058)", () => {
    const items = [{ id: "a", title: "Hino" }, { id: "b", title: "Oferta" }, { id: "c", title: "Aviso", st: "missing" }];
    // The phone's state is a moment old: "b" is still the next it shows.
    const old = { items, airItemId: "a", nextItemId: "b" };
    const cmd = nextCommand(old, { session: { itemId: "a" } });
    assert.equal(cmd.next.title, "Oferta");
    assert.equal(cmd.action, "sendItem", "sendNext would let the console choose");
    assert.deepEqual(cmd.args, { itemId: "b" });
    assert.ok(PROTOCOL.actions.sendItem.args.itemId, "an arg of the contract");
    assert.equal(cmd.off, false);
    // Already sent (by this tap, the console or another phone), the state not yet read again.
    assert.equal(nextCommand(old, { session: { itemId: "b" } }).off, true);
    // A file missing, or nothing after the last one.
    assert.equal(nextCommand({ items, airItemId: "b", nextItemId: "c" }, null).off, true);
    const last = nextCommand({ items, airItemId: "c", nextItemId: null }, null);
    assert.equal(last.next, null);
    assert.equal(last.off, true);
});

test("an item that left the Setlist: the refusal reads the state again, so the strip never offers it for 20 s", () => {
    const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
    assert.equal(PROTOCOL.codes.not_found, 404, "what the console answers sendItem for an item gone");
    assert.match(read("components/network/remote/usePhone.js"), /if \(r\.code === "not_found"\) refresh\(\);/);
    assert.match(read("pages/RemoteView.jsx"), /useCommands\(\{ setGate, refresh \}\)/);
});

test("a phone with no role draws no page: a refused state counts as an answer, and the Controle's page is drawn by name", () => {
    const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
    assert.match(read("components/network/remote/usePhone.js"), /if \(r\.code === "forbidden"\) return setState\(\{\}\);\s+if \(!r\.ok/);
    const page = read("pages/RemoteView.jsx");
    assert.match(page, /const role = pageRole\(state, \{ kept, waited \}\);/);
    // Any other role stops here: the Controle's page is only what comes after.
    const stop = page.indexOf('if (role !== "control") return');
    assert.ok(stop > 0 && stop < page.indexOf("<ControlDock"), "the check comes before the Controle's page");
});

test("a list comes back to the item on air when its tab is opened, and as the air moves; never under a finger (DEZ-070)", () => {
    // Opened with something on air, or the air moved while it shows.
    assert.equal(scrollsToAir({ active: false, air: "a" }, { active: true, air: "a" }), true, "the tab opened again");
    assert.equal(scrollsToAir({ active: true, air: "a" }, { active: true, air: "b" }), true);
    assert.equal(scrollsToAir({ active: false, air: "a" }, { active: true, air: "f" }), true);
    assert.equal(scrollsToAir(null, { active: true, air: "a" }), true, "drawn for the first time");
    // Hidden, a scroll does nothing: it waits for the tab.
    assert.equal(scrollsToAir({ active: false, air: "a" }, { active: false, air: "b" }), false);
    assert.equal(scrollsToAir({ active: true, air: "a" }, { active: true, air: "a" }), false, "nothing changed");
    assert.equal(scrollsToAir({ active: true, air: "a" }, { active: true, air: null }), false, "nothing on air");
    // A row held or picked: the list stays where the finger is.
    assert.equal(scrollsToAir({ active: true, air: "a" }, { active: true, air: "b", busy: true }), false);
});

test("“Na setlist” answers the tap on + Setlist: another pick, or this one picked again, brings the button back (DEZ-071)", () => {
    let added = stillAdded("a", "a");
    assert.equal(added, "a", "the row just added, still picked");
    added = stillAdded(added, null);
    assert.equal(added, null, "the × of the pick");
    assert.equal(stillAdded(added, "a"), null, "picked once more: + Setlist again");
    assert.equal(stillAdded("a", "b"), null, "another row");
    assert.equal(stillAdded("João 3:16|", "João 3:16|ARA"), null, "the passage in another version");
});

test("a file with two lyrics is one row a song, in the Biblioteca and in the Setlist's +; each goes by its song (DEZ-423)", () => {
    const songs = [
        { id: "s1", title: "Grande é o Senhor", artist: "Igreja", audio_url: "http://x/p.mp4", slides: [{ text: "a", start: 1 }] },
        { id: "s2", title: "Great is the Lord", artist: "Church", audio_url: "http://x/p.mp4", slides: [{ text: "a", start: 1 }] },
    ];
    const media = [{ id: "m1", title: "Playback", type: "video", file_url: "http://x/p.mp4" }, { id: "m2", title: "Vinheta", type: "video", file_url: "http://x/v.mp4" }];
    const page = libraryPage({ tab: "media", kind: "video", songs, media });
    const rows = libraryRows(page.rows);
    assert.deepEqual(rows.map((r) => r.title), ["Grande é o Senhor", "Great is the Lord", "Vinheta"]);
    assert.equal(new Set(rows.map((r) => r.id)).size, 3, "each its own id: adding one does not mark the other");
    assert.equal(rows[0].fileId, "m1");
    assert.match(rows[0].sub, /^Playback · /);
    assert.deepEqual(rows.map((r) => rowPlanArgs("video", r)), [{ kind: "song", id: "s1" }, { kind: "song", id: "s2" }, { kind: "media", id: "m2" }]);
    assert.equal(rowPlanArgs("pieces", { id: "p1" }), null, "an aviso never");
});
