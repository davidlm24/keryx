// What a Setlist item is: its type's name and glyph, and whether it goes on air
// (a "SECTION" is a header). Apart from setlist.js (the planner's) because the
// screens and the phone read it, and every screen loads what they load.
export const TYPE_INFO = {
    SONG: { label: "Música", icon: "music" },
    BIBLE: { label: "Bíblia", icon: "book" },
    VIDEO: { label: "Vídeo", icon: "film" },
    AUDIO: { label: "Áudio", icon: "volume" },
    IMAGE: { label: "Imagem", icon: "image" },
    PDF: { label: "Apresentação", icon: "presentation" },
    POWERPOINT: { label: "Apresentação", icon: "presentation" },
    ANNOUNCEMENT: { label: "Aviso", icon: "megaphone" },
    TEXT: { label: "Texto", icon: "text" },
    TIMER: { label: "Timer", icon: "clock" },
    SECTION: { label: "Seção", icon: "list" },
    MATERIAL: { label: "Escola bíblica", icon: "book" },
};
export const typeLabel = (t) => TYPE_INFO[String(t || "").toUpperCase()]?.label || String(t || "Item");
export const typeIcon = (t) => TYPE_INFO[String(t || "").toUpperCase()]?.icon || "list";
export const isSection = (item) => String(item?.type || "").toUpperCase() === "SECTION";
// What the console can put on air (sections and disabled items cannot).
export const playableItems = (items) => (items || []).filter((i) => !isSection(i) && i.enabled !== false);
