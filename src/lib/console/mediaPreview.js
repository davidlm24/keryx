// A prepared media row is live data: once sync has delivered its file (or a
// PDF's pages are ready), rebuild the preview from the current row.
export const mediaPreviewReady = (stage, row, blocked = false) => Boolean(
    row && (stage?.blocked || stage?.missing) && !row.missing && !row.syncing && !blocked,
);
