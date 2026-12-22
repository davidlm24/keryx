import { test } from "node:test";
import assert from "node:assert/strict";
import PROTOCOL from "../../../shared/remoteProtocol.json" with { type: "json" };
import { nextCommand } from "./remoteTabs.js";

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
