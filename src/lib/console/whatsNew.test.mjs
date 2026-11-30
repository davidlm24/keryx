import test from "node:test";
import assert from "node:assert/strict";
import { onPopoverDismiss } from "./whatsNew.js";

test("dismissing release notes acknowledges them whichever close route was used", () => {
    let seen = 0;
    onPopoverDismiss("novidades", () => { seen += 1; });
    assert.equal(seen, 1);
});

test("dismissing another popover does not acknowledge release notes", () => {
    let seen = 0;
    onPopoverDismiss("atalhos", () => { seen += 1; });
    onPopoverDismiss(null, () => { seen += 1; });
    assert.equal(seen, 0);
});
