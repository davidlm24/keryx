// What travels between the church's computers when sync is on (the shared
// sync folder, docs/desktop-architecture.md §8b): the church's content, never
// what belongs to one computer or to the moment on air.
//
// A new entity is in or out on purpose: `npm test` fails while one is in
// neither list.

// The church's content: edited on any computer, the same on all of them.
const SYNC_ENTITIES = new Set([
    "AlertPreset",
    "BackgroundPref",
    "BibleMaterial",
    "BibleNote",
    "BiblePassage",
    "BibleSchoolClass",
    "CommunicationVideo",
    "Media",
    "ProjectionTheme",
    "Service",
    "ServiceItem",
    // The Equipe's messages and song requests to the operator (Rodada Q):
    // whichever computer runs the console shows them.
    "ServiceMessage",
    "ServiceTemplate",
    "Song",
    "SongHistory",
    "TimerPreset",
    "User", // only its church fields, see LOCAL_USER_FIELDS
    "WorshipTeam",
]);

// Kept on each computer on purpose: what one computer has, edited there.
const ON_EACH_COMPUTER = new Set([
    // Installed per computer (copyrighted editions, 31k rows a version); the
    // others learn which editions this one has from its computer.json
    // (electron/sync.cjs), never the text.
    "BibleVerse",
    // An edition the church installed from its own file (the BKJ 1611…):
    // its name and where it came from. The other computers see its sigla in
    // the same list and ask for the file; the text never travels.
    "BibleEdition",
    // Each computer's outputs and their designs. The designs and looks move
    // to SYNC_ENTITIES at the end of Rodada G10, which first replaces its
    // content fields; what stays this computer's (placement) stays here.
    "OutputPref",
]);

// Kept on each computer.
const LOCAL_ENTITIES = new Set([
    ...ON_EACH_COMPUTER,
    // The moment on air, and the retired sync tables.
    "LiveSession",
    "ProjectionState",
    "LyricSync",
    "VideoSync",
    "VideoControl",
    "BibleProjectionSync",
    // Nothing writes these any more (user data kept in place).
    "AlertMessage",
    "BannerTemplate",
    "ChatMessage",
    "Playlist",
    "Poll",
    "ProjectionDevice",
    "ProjectionScene",
    "Quiz",
    "Raffle",
    "ScreenLayout",
    "VolunteerSchedule",
]);

// The operator profile mixes the church's preferences (logo, temas padrão,
// papel de parede, how a passage shows) with this computer's: who operates it,
// its one-off migrations (prefs_version is per database — synced, a computer
// would skip its own migration) and the Bíblia's version and 2ª versão (owner
// 2026-12-22, mark 26 = B: someone picking the NVI at home changed the text
// the church's computer sent next).
const LOCAL_USER_FIELDS = new Set([
    "full_name",
    "prefs_version",
    "console_density",
    "console_hidden_modules",
    "language",
    "device_mode",
    "bible_version",
    "bible_version_2",
    "bible_version_here",
]);

// Columns with a date of their own (fieldVersions.cjs). A write of only these
// is not an edit of the row: KERYX makes them by itself, on any computer and at
// any moment (the still, the codec and the length read from a file, a PDF's
// pages, the GERAR's state and file), or they are one click on a pedido (Atendido).
// As an edit, the whole row went with a new date and undid a rename, a cut or
// an Atendido made elsewhere moments before (audit DEZ-271). A new column that
// KERYX fills without anyone asking goes here.
const OWN_DATE_FIELDS = {
    Media: ["thumbnail_url", "duration", "video_codec", "video_bit_depth", "video_chroma", "pages", "youtube_state"],
    ServiceMessage: ["status", "mediaId", "gerar_status", "gerar_file", "external_id", "serviceId"],
    // Its place in the Setlist: a song added or dragged above numbers every row
    // below it again, and those are rows nobody edited (audit DEZ-052). Nor are
    // the ones moved when two shared Setlists are joined (serviceId, the
    // messages' too: joinSetlists.js, the only write of it to a row that exists).
    ServiceItem: ["order", "serviceId"],
    // What the GERAR says of a culto, kept in step by KERYX (gerar = the event's
    // facts, gerar_change = what moved): the new hour must not undo a note
    // written on another computer. ONLY of a culto of the GERAR (ownDates): one
    // made by hand is renamed and moved by a person, and that is an edit of it.
    Service: ["title", "date", "startTime", "location", "gerar", "gerar_change"],
};
// The id of a culto of the GERAR: this and the event's (shared/cultoTime.mjs).
const GERAR_CULTO = "gerar-";
const isGerarCulto = (id, row) => String(id ?? "").startsWith(GERAR_CULTO) || Boolean(row?.gerar?.id);
// The columns of this row that have a date of their own.
const ownDates = (entity, id, row) => (entity === "Service" && !isGerarCulto(id, row) ? [] : OWN_DATE_FIELDS[entity] || []);
// The column of the file those were read from: another file, another still.
const READ_FROM = { Media: "file_url" };

const isSynced = (entity) => SYNC_ENTITIES.has(entity);

// The part of a row that travels, or null when the entity stays here.
function syncRow(entity, row) {
    if (!isSynced(entity) || !row) return null;
    if (entity !== "User") return { ...row };
    const out = {};
    for (const [key, value] of Object.entries(row)) {
        if (!LOCAL_USER_FIELDS.has(key)) out[key] = value;
    }
    return out;
}

module.exports = { SYNC_ENTITIES, LOCAL_ENTITIES, ON_EACH_COMPUTER, LOCAL_USER_FIELDS, OWN_DATE_FIELDS, READ_FROM, GERAR_CULTO, isGerarCulto, ownDates, isSynced, syncRow };
