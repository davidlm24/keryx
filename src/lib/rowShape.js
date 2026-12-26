// The shape of a row that came from outside — a .keryx package of another
// church, a JSON made by another program — before the page reads it: a text
// where a list goes (or the other way round) broke whatever drew it (DEZ-086
// and the others like it). The store reads its own rows in shape already
// (electron/db/store.cjs asList); these have not been there yet.
// Pure. The fields are base44/entities' (rowShape.test.mjs checks them).

// Each entity's list and object fields; any other field is one value. An
// object of `texts` (a font's family, weight, style, face) holds only values.
export const SHAPES = {
    Song: { objectLists: ["slides", "repeat_starts"], lists: ["line_starts"], objects: ["background", "part_themes"] },
    ProjectionTheme: { objectLists: ["elements"], objects: ["background", "background_generator"] },
    CommunicationVideo: { objectLists: ["files"] },
    Media: { objectLists: ["pages", "takes"], objects: ["font"], texts: ["font"] },
    BibleMaterial: { objectLists: ["slides", "quiz_questions"], lists: ["quiz_options"] },
    BackgroundPref: {},
};

export const isPlain = (v) => v !== null && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;

// A row's list, whatever is there: [] when it is not one.
export const listOf = (v) => (Array.isArray(v) ? v : []);

const textsOf = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && typeof v !== "object").map(([k, v]) => [k, String(v)]));

// The row with only the fields in shape: what is not is left out, as if the
// file had not said it.
export function shapeRow(entity, row) {
    const { objectLists = [], lists = [], objects = [], texts = [] } = SHAPES[entity];
    const out = {};
    for (const [k, v] of Object.entries(row)) {
        if (v == null) out[k] = v;
        else if (objectLists.includes(k)) { if (Array.isArray(v)) out[k] = v.filter(isPlain); }
        else if (lists.includes(k)) { if (Array.isArray(v)) out[k] = v; }
        else if (objects.includes(k)) { if (isPlain(v)) out[k] = texts.includes(k) ? textsOf(v) : v; }
        else if (typeof v !== "object") out[k] = v;
    }
    return out;
}
