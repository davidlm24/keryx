// The text edited in place (InlineField.jsx): what leaving it saves, or null
// for nothing. `cancelled`: Esc took it back. Tested (inlineEdit.test.mjs).
export function inlineCommit({ typed, saved, cancelled }) {
    const text = String(typed ?? "").trim();
    return cancelled || text === String(saved ?? "").trim() ? null : text;
}
