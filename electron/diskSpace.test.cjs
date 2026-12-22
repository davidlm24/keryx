// node --test electron/diskSpace.test.cjs   (npm test)
const test = require("node:test");
const assert = require("node:assert/strict");
const { createDiskWatch, LOW_BYTES } = require("./diskSpace.cjs");

const GB = 1024 ** 3;

function watch(free) {
    const bell = [];
    const disk = { free };
    const w = createDiskWatch({
        dir: "C:/dados",
        notify: (n) => bell.push(n),
        dismiss: (key) => bell.push({ dismissed: key }),
        freeSpace: async () => disk.free,
    });
    return { w, bell, disk };
}

test("the disk almost full: one note while it lasts, gone when there is room again", async () => {
    const { w, bell, disk } = watch(LOW_BYTES + GB);
    await w.check();
    assert.deepEqual(bell, [{ dismissed: "disk-low" }], "one left by the last run goes");
    disk.free = 3.2 * GB;
    await w.check();
    await w.check();
    const notes = bell.filter((n) => n.key === "disk-low");
    assert.equal(notes.length, 1);
    assert.equal(notes[0].title, "O disco deste computador está quase cheio");
    assert.match(notes[0].body, /^Há 3,2 GB livres\./);
    // A little room is not yet out of it: the note does not come and go.
    disk.free = LOW_BYTES + 1;
    await w.check();
    assert.equal(bell.filter((n) => n.dismissed).length, 1);
    disk.free = 2 * LOW_BYTES;
    await w.check();
    assert.equal(bell.filter((n) => n.dismissed).length, 2);
});

test("a disk that cannot say how much is free never warns", async () => {
    const { w, bell } = watch(Infinity);
    await w.check();
    assert.equal(bell.filter((n) => n.key).length, 0);
});
