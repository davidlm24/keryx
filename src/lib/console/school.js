// Escola bíblica (EBD): what a material becomes on the screens, and the
// attendance of a class. Plain JS (its one import is plain too), so node
// --test can check it.
//
// A material goes on air like anything else in the console (Prévia, then
// Programa): slides and text as slides, video and image through the media
// layer, and the activities (owner 2026-10-16, Rodada E4) as slides that
// carry one (slide.activity, shared/live-state.mjs): a quiz question with
// its options as cards, a Verdadeiro ou falso, a verse to complete, a verse
// to memorize, a discussion with its timer. "Revelar" (content.reveal, and
// → on air) walks the activity without changing slide. The teacher's notes
// (the material's description, and each question's own) stay in the
// console and on the stage screen, never on the projector.
import { wordCount, wordsOf, LETTERS } from "../activity.js";
import { REVEAL_WORDS } from "../revealWords.js";
import { listOf } from "../rowShape.js";
import { missingSay } from "./sendBlock.js";
import { applyOp, emptyState, MAX_ACTIVITY_TEXT } from "../../../shared/live-state.mjs";

export const AGE_GROUPS = [["children", "Crianças"], ["teens", "Adolescentes"], ["youth", "Jovens"], ["adults", "Adultos"], ["seniors", "Melhor idade"]];
export const ageLabel = (g) => AGE_GROUPS.find(([k]) => k === g)?.[1] || "Turma";
// [type, name, icon, what it does] — the editor's type cards read the last.
export const MATERIAL_TYPES = [
    ["slides", "Slides", "layers", "Texto e imagens, um slide por bloco"],
    ["quiz", "Quiz", "list", "Pergunta com até 8 opções; Revelar acende a certa"],
    ["truefalse", "Verdadeiro ou falso", "check", "Afirmações; Revelar acende V ou F"],
    ["blanks", "Complete a frase", "edit", "Um versículo com lacunas; cada clique revela uma palavra"],
    ["memorize", "Versículo para memorizar", "book", "Cada clique apaga mais algumas palavras"],
    ["discussion", "Discussão com timer", "clock", "Pergunta aberta com o timer na tela"],
    ["text", "Texto", "text", "Um texto corrido, um slide por bloco"],
    ["video", "Vídeo", "film", "Um vídeo da Mídia ou do computador"],
    ["image", "Imagem", "image", "Uma imagem da Mídia ou do computador"],
];
export const materialLabel = (t) => MATERIAL_TYPES.find(([k]) => k === t)?.[1] || "Material";
export const materialIcon = (t) => MATERIAL_TYPES.find(([k]) => k === t)?.[2] || "text";
// Where each type keeps its items: questions, or slides (a verse, a
// discussion question) with the type's own fields.
export const QUESTION_TYPES = ["quiz", "truefalse"];
export const VERSE_TYPES = ["blanks", "memorize", "discussion"];
export const MAX_OPTIONS = 8;
export const MEMORIZE_ROUNDS = [3, 4, 5, 6, 8];
export const DISCUSSION_MINUTES = [1, 2, 3, 5, 10, 15];
// A fresh material, seeded with the class it is made from (the Material
// page and the Escola's "Novo material" share it).
export const blankMaterial = (classRow) => ({ title: "", type: "slides", subject: "", class_id: classRow?.id || "", class_name: classRow?.name || "", age_group: classRow?.age_group || "all", slides: [], quiz_questions: [], video_url: "", image_url: "", description: "", text_color: "#ffffff", background_color: "", background_image: "" });
// A new material's draft once the turma it was made from is known (the turmas
// load after the page opens): once only (`seeded`), and only the turma when
// something was typed first. The list of turmas comes again at every presence,
// and it used to put a blank material over the work (DEZ-328).
// -> { draft, was } (was: what counts as nothing to save), null = leave it.
export function seedMaterial({ draft, classes, classId, seeded = false }) {
    const k = !seeded && classId && classes.find((x) => x.id === classId);
    if (!k) return null;
    const blank = blankMaterial(k);
    const { class_id, class_name, age_group } = blank;
    return { draft: draft.class_id ? draft : { ...draft, class_id, class_name, age_group }, was: blank };
}
// The turma of a material. One that is gone (deleted here or on another
// computer) is as if none had been chosen: Todas as turmas, so its lessons
// never vanish from every list (DEZ-345).
export const turmaOf = (m, classes) => classes.find((k) => k.id === m?.class_id) || null;
export const materialsOf = (materials, classes, classId) => materials.filter((m) => { const k = turmaOf(m, classes); return !k || k.id === classId; });
// What a material is saved with of its turma ({}: the turmas were not read yet).
export function turmaFields(m, classes) {
    if (!classes) return {};
    const k = turmaOf(m, classes);
    return { class_id: k?.id || "", class_name: k?.name || "", age_group: k?.age_group || "all" };
}
// A new item of each list the editor builds.
export const blankQuestion = (type) => (type === "truefalse" ? { question: "", correct: 0, explain: "", notes: "" } : { question: "", options: ["", ""], correct: 0, explain: "", notes: "" });
export const blankVerse = (type) => ({ text: "", ref: "", notes: "", ...(type === "blanks" ? { blanks: [] } : type === "memorize" ? { rounds: 4 } : type === "discussion" ? { minutes: 5 } : {}) });

// The questions of a quiz; old rows kept one question in quiz_question.
export function quizQuestions(m) {
    if (Array.isArray(m?.quiz_questions) && m.quiz_questions.length) return m.quiz_questions.filter((q) => q && String(q.question || "").trim());
    return oldQuestion(m);
}
const oldQuestion = (m) => (m?.quiz_question ? [{ question: m.quiz_question, options: listOf(m.quiz_options), correct: m.quiz_correct ?? 0 }] : []);

// What the editor opens: every question as it was saved, the ones with no text
// yet too (only the screens leave them out), and an old row's question moved
// into the list, its own fields emptied — taken out there, it came back.
export function materialDraft(m) {
    const qs = listOf(m.quiz_questions).filter(Boolean);
    return { ...blankMaterial(null), ...m, title: m.title || "", slides: listOf(m.slides), quiz_questions: qs.length ? qs : oldQuestion(m), quiz_question: "", quiz_options: [], quiz_correct: null };
}
// The questions somebody started and gave no text: the orange second line of
// the material in the Escola's list (owner 2026-12-22, mark 33 = A; ""= none).
export function noTextSay(m) {
    const one = { quiz: "pergunta", truefalse: "afirmação" }[m.type];
    const n = one ? listOf(m.quiz_questions).filter((q) => q && !trim(q.question) && [...listOf(q.options), q.explain, q.notes].some(trim)).length : 0;
    return !n ? "" : `${n} ${n === 1 ? one : one === "pergunta" ? "perguntas" : "afirmações"} sem texto`;
}
// What saving says of them.
export function leftOutSay(m) {
    const said = noTextSay(m);
    return said && `${said} ${said.startsWith("1 ") ? "fica" : "ficam"} de fora`;
}
// Why Salvar cannot run ("" = it can): a quiz question whose right option is
// empty has no answer to light (DEZ-329). A file still being copied is waited
// for (useFileCopies, DEZ-334).
export function materialSaveBlock(draft) {
    return trim(draft?.title) ? rightEmptySay(draft) : "Dê um título ao material.";
}
// The toast of a save. `stage`: what it became in the Prévia (stageFromMaterial);
// one whose file is gone from the disk says so as a send would (missingSay).
export function savedSay(m, stage) {
    if (stage.missing && stage.args?.url) return `Material salvo. ${missingSay(stage)}`;
    if (stage.missing) return `Material salvo sem o arquivo: escolha ${m.type === "video" ? "o vídeo" : "a imagem"} antes de projetar.`;
    if (stage.blocked) return `Material salvo. ${stage.blocked}`;
    return `${["Material salvo · está na Prévia", leftOutSay(m)].filter(Boolean).join(" · ")}.`;
}
const verses = (m) => listOf(m?.slides).filter((s) => s && String(s.text || "").trim());

// A question's options without the empty ones, the right one followed; the one
// marked right left empty = null: no other one takes its place (DEZ-329).
export function cleanOptions(q) {
    const all = listOf(q?.options).slice(0, MAX_OPTIONS).map((o) => String(o ?? "").trim());
    const right = Number(q?.correct) || 0;
    const options = all.filter(Boolean);
    const correct = all[right] ? all.slice(0, right).filter(Boolean).length : null;
    return { options, correct };
}
// Why Salvar refuses a quiz: a question with options to choose from whose right
// one is empty ("" when none).
export function rightEmptySay(m) {
    const qs = m?.type === "quiz" ? listOf(m.quiz_questions) : [];
    const i = qs.findIndex((q) => { if (!trim(q?.question)) return false; const { options, correct } = cleanOptions(q); return options.length >= 2 && correct === null; });
    if (i < 0) return "";
    return `${qs.length > 1 ? `Pergunta ${i + 1}: a` : "A"} opção marcada como certa está vazia. Escreva essa opção ou marque outra.`;
}

const trim = (v) => String(v ?? "").trim();
const counted = (list, i, name) => `${name}${list.length > 1 ? ` ${i + 1}` : ""}`;

// A fixed shuffle of a verse's words, the order they go away in: the same
// verse always goes the same way (a small generator seeded by the text).
export function memorizeOrder(text) {
    const n = wordCount(text);
    let seed = 7;
    for (const ch of String(text || "")) seed = (Math.imul(seed, 31) + ch.codePointAt(0)) >>> 0;
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const j = seed % (i + 1);
        [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
}

// -> the slides a material shows ([{ text, label, image_url?, activity?,
// notes? }]); [] for video and image. `notes` is the teacher's note of that
// slide: materialStage takes it out before anything goes on air.
export function materialSlides(m) {
    if (!m) return [];
    const withNotes = (slide, notes) => (trim(notes) ? { ...slide, notes: trim(notes) } : slide);
    if (m.type === "quiz") {
        return quizQuestions(m).map((q, i, all) => {
            const { options, correct } = cleanOptions(q);
            const slide = { text: trim(q.question), label: counted(all, i, "Pergunta") };
            // Fewer than two options, or none marked right: an open question, plain text.
            if (options.length >= 2 && correct !== null) slide.activity = { kind: "choice", options, correct, ...(trim(q.explain) ? { explain: trim(q.explain) } : {}) };
            return withNotes(slide, q.notes);
        });
    }
    if (m.type === "truefalse") {
        return quizQuestions(m).map((q, i, all) => withNotes({ text: trim(q.question), label: counted(all, i, "Afirmação"), activity: { kind: "truefalse", correct: Number(q.correct) === 1 ? 1 : 0, ...(trim(q.explain) ? { explain: trim(q.explain) } : {}) } }, q.notes));
    }
    if (VERSE_TYPES.includes(m.type)) {
        const names = { blanks: "Frase", memorize: "Versículo", discussion: "Discussão" };
        return verses(m).map((s, i, all) => {
            const text = trim(s.text);
            const slide = { text, label: counted(all, i, names[m.type]) };
            const explain = trim(s.ref) ? { explain: trim(s.ref) } : {};
            const n = wordCount(text);
            if (m.type === "blanks") {
                const blanks = [...new Set(listOf(s.blanks).filter((k) => Number.isInteger(k) && k >= 0 && k < n))].sort((a, b) => a - b);
                if (blanks.length) slide.activity = { kind: "blanks", blanks, ...explain };
            } else if (m.type === "memorize") {
                if (n) slide.activity = { kind: "memorize", order: memorizeOrder(text), rounds: Number(s.rounds) || 4, ...explain };
            } else {
                slide.activity = { kind: "discussion", minutes: Number(s.minutes) || 5, ...explain };
            }
            return withNotes(slide, s.notes);
        });
    }
    if (m.type === "slides" || m.type === "text") {
        return listOf(m.slides)
            .filter((s) => s && (String(s.text || "").trim() || s.image_url))
            .map((s, i, all) => ({ text: String(s.text || ""), label: all.length > 1 ? `Slide ${i + 1}` : "", ...(s.image_url ? { image_url: s.image_url } : {}) }));
    }
    return [];
}

// The slides as they go on air (no teacher's notes in them) and each
// slide's note apart, for content.stage.slide_notes (the console and the
// Palco). slideNotes is [] when no slide has one.
export function materialStage(m) {
    const all = materialSlides(m);
    const slides = all.map(({ notes: _n, ...s }) => s);
    const slideNotes = all.some((s) => s.notes) ? all.map((s) => s.notes || "") : [];
    return { slides, slideNotes };
}

// Why a material's slides cannot go on air ("" = they can): the live state
// takes all of them or none, and its own words do not say which question to
// shorten, so that is said here with the number the editor shows (DEZ-342).
// `args`: its content.show (stageFromMaterial; `op`: a video's or a picture's
// own), tried for whatever else the live state refuses, in its words.
export function materialProblem(m, args, op = "content.show") {
    const quiz = QUESTION_TYPES.includes(m.type);
    const items = quiz || VERSE_TYPES.includes(m.type) ? materialDraft(m)[quiz ? "quiz_questions" : "slides"] : [];
    const long = (s) => String(s || "").length > MAX_ACTIVITY_TEXT;
    for (const [i, item] of items.entries()) {
        const [slide] = materialSlides({ type: m.type, [quiz ? "quiz_questions" : "slides"]: [item] });
        const what = slide?.activity?.options?.some(long) ? "uma opção" : long(slide?.activity?.explain) ? (quiz ? "a explicação" : "a referência") : "";
        if (what) return `${counted(items, i, slide.label)}: ${what} passa de ${MAX_ACTIVITY_TEXT} letras. Encurte antes de projetar.`;
    }
    try { applyOp(emptyState(0), op, args, 0); return ""; } catch (err) { return err.message; }
}

// The grey line under a material in a list.
export function materialMeta(m) {
    const n = materialSlides(m).length;
    const of = (one, many) => `${n} ${n === 1 ? one : many}`;
    if (m.type === "quiz") return `Quiz · ${of("pergunta", "perguntas")}`;
    if (m.type === "truefalse") return `Verdadeiro ou falso · ${of("afirmação", "afirmações")}`;
    if (m.type === "blanks") return `Complete a frase · ${of("frase", "frases")}`;
    if (m.type === "memorize") return `Para memorizar · ${of("versículo", "versículos")}`;
    if (m.type === "discussion") return `Discussão · ${of("pergunta", "perguntas")}`;
    if (m.type === "video") return m.video_url ? "Vídeo" : "Vídeo · sem arquivo";
    if (m.type === "image") return m.image_url ? "Imagem" : "Imagem · sem arquivo";
    return `${materialLabel(m.type)} · ${of("slide", "slides")}`;
}

// The text on air while the class sees it: not under a video (the video
// channel's too), a timer or an aviso (DEZ-331, EXT-004).
export const seenContent = (live) => (live?.content && !live.tool && !live.communication && !live.media && !live.video ? live.content : null);

// The notes for the teacher that the console shows (TeacherNotes): the Prévia's
// material and its question in hand, else those of what is on air. A video or
// a picture over the text brings its own, or none: never those of the lesson
// it covers (DEZ-340). -> { title, notes, slide: { label, text } | null } | null
export function teacherNotes(prev, live) {
    const slide = (list, i, slides) => (list?.[i] ? { label: slides?.[i]?.label || `Slide ${i + 1}`, text: list[i] } : null);
    const said = (title, notes, note) => (notes || note ? { title, notes, slide: note } : null);
    const own = prev && said(prev.title, prev.notes, slide(prev.slideNotes, prev.index, prev.slides));
    if (own) return own;
    const over = live?.media || live?.video;
    if (over) return said(over.title, over.notes, null);
    const c = live?.content;
    return c ? said(c.title, c.stage?.notes, slide(c.stage?.slide_notes, c.index, c.slides)) : null;
}

// The Escola's Revelar button for the slide on air: what a click does now
// (`to`: the step it goes to) — one step on, and from the last back to the
// start. `max` is activitySteps(slide), `step` revealStep(content). The words
// are the phone's (REVEAL_WORDS); an answer drops its article on the button.
const capital = (s) => s[0].toUpperCase() + s.slice(1);
export function revealAction(activity, step, max) {
    if (!activity || !max) return null;
    const done = step >= max;
    const to = done ? 0 : step + 1;
    if (activity.kind === "choice" || activity.kind === "truefalse") return { label: done ? "Esconder a resposta" : "Revelar resposta", to, done };
    const does = capital((REVEAL_WORDS[activity.kind] || REVEAL_WORDS.discussion)[0]);
    if (activity.kind === "blanks") return { label: done ? "Esconder as palavras" : `${does} · ${step}/${max}`, to, done };
    if (activity.kind === "memorize") return { label: done ? "Mostrar o versículo" : `${does} · ${step}/${max}`, to, done };
    return { label: done ? "Zerar o timer" : does, to, done };
}

// Where a slide's activity stands, for the Escola's list of questions.
export function revealNote(activity, step, max) {
    if (!activity || !step) return "";
    if (activity.kind === "discussion") return "timer correndo";
    if (activity.kind === "blanks" || activity.kind === "memorize") return step >= max ? (activity.kind === "blanks" ? "completa" : "toda apagada") : `${step}/${max}`;
    return "revelada";
}

// The longest run two lists have in common, in order: [[i, j], …].
function commonRun(a, b) {
    const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const pairs = [];
    for (let i = 0, j = 0; i < a.length && j < b.length;) {
        if (a[i] === b[j]) pairs.push([i++, j++]); else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
    }
    return pairs;
}

// Complete a frase, a verse corrected by hand: each blank stays on its word.
// The words that did not change hold their places; between two of them, as
// many words as before are the same words being corrected; a word moved
// elsewhere takes its blank along, and one that is gone loses it (DEZ-348).
export function editedBlanks(before, after, blanks) {
    const a = wordsOf(before);
    const b = wordsOf(after);
    const pairs = commonRun(a, b);
    const to = new Map(pairs);
    const taken = new Set(to.values());
    const bounds = [[-1, -1], ...pairs, [a.length, b.length]];
    // With nothing in common it is another text, unless it is one word long.
    if (pairs.length || a.length === 1) for (let k = 0; k + 1 < bounds.length; k++) {
        const [i0, j0] = bounds[k];
        const [i1, j1] = bounds[k + 1];
        if (i1 - i0 === j1 - j0) for (let d = 1; i0 + d < i1; d++) { to.set(i0 + d, j0 + d); taken.add(j0 + d); }
    }
    for (const k of blanks || []) {
        if (a[k] === undefined || to.has(k)) continue;
        const j = b.findIndex((w, i) => w === a[k] && !taken.has(i));
        if (j >= 0) { to.set(k, j); taken.add(j); }
    }
    return [...new Set((blanks || []).filter((k) => to.has(k)).map((k) => to.get(k)))].sort((x, y) => x - y);
}
// The same while it is typed: always from the phrase as it was before the
// typing (`base`, what the last key answered), so a word wiped to be typed
// again gets its blank back. `v`: the verse as drawn; anything else that
// changed it (a word clicked, the Bíblia's text) starts from there.
export function typedBlanks(base, v, text) {
    const from = base && base.last === v.text && base.out === v.blanks ? base : { text: v.text, blanks: v.blanks };
    return { text: from.text, blanks: from.blanks, last: text, out: editedBlanks(from.text, text, from.blanks) };
}

// Complete a frase, its whole text replaced (the Bíblia's): the blanks chosen
// follow their words (the second "mundo" stays the second "mundo"); a word
// that is gone takes its blank with it.
export function remapBlanks(before, after, blanks) {
    const a = wordsOf(before);
    const b = wordsOf(after);
    const out = [];
    for (const k of blanks || []) {
        const w = a[k];
        if (w === undefined) continue;
        const n = a.slice(0, k).filter((x) => x === w).length;
        let seen = 0;
        const j = b.findIndex((x) => x === w && seen++ === n);
        if (j >= 0) out.push(j);
    }
    return [...new Set(out)].sort((x, y) => x - y);
}

// The verse something was read for (its text, from the Bíblia), changed in the
// list as it is now: the same one, or the one with its reference when it was
// edited meanwhile. Taken out, or with another reference: nothing (DEZ-333).
export function patchVerse(slides, was, change) {
    const list = listOf(slides);
    const same = list.indexOf(was);
    const at = same >= 0 ? same : list.findIndex((v) => v?.ref && v.ref === was.ref);
    return at < 0 ? list : list.map((v, i) => (i === at ? { ...v, ...change(v) } : v));
}

// An item of a list one place up (d -1) or down (d 1).
export function moveItem(list, i, d) {
    const j = i + d;
    if (!Array.isArray(list) || i < 0 || i >= list.length || j < 0 || j >= list.length) return list;
    const out = [...list];
    [out[i], out[j]] = [out[j], out[i]];
    return out;
}

// The slides as the editor writes them: blocks separated by a blank line.
export const slidesFromText = (text) => String(text || "").split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).map((t) => ({ text: t }));
// A slide with only a picture has no block of its own.
export const textFromSlides = (slides) => listOf(slides).filter((s) => String(s?.text || "").trim()).map((s) => s.text).join("\n\n");

// The slides after the text was edited: each block keeps what its slide had
// (its picture) by matching the text (the longest run of blocks that did
// not change), not by position — a block added or taken out above no longer
// moves every picture down or up. A block whose text changed keeps the
// picture of the slide it replaced; a slide that is only a picture (no
// block of its own) stays after the slide it followed.
export function slidesFromEdit(old, text) {
    const blocks = slidesFromText(text);
    const prior = listOf(old).filter((s) => s && (String(s.text || "").trim() || s.image_url));
    const textual = prior.filter((s) => String(s.text || "").trim());
    const a = textual.map((s) => String(s.text).trim());
    const b = blocks.map((s) => s.text);
    const match = new Array(b.length).fill(-1);
    const pairs = commonRun(a, b);
    for (const [i, j] of pairs) match[j] = i;
    // Between two matches, the changed blocks take the replaced slides in order.
    const bounds = [[-1, -1], ...pairs, [a.length, b.length]];
    for (let k = 0; k + 1 < bounds.length; k++) {
        const [i0, j0] = bounds[k];
        const [i1, j1] = bounds[k + 1];
        for (let d = 1; i0 + d < i1 && j0 + d < j1; d++) match[j0 + d] = i0 + d;
    }
    // Picture-only slides follow the text slide before them (or open the list).
    const after = new Map();
    let anchor = -1;
    for (const s of prior) {
        if (String(s.text || "").trim()) { anchor = textual.indexOf(s); continue; }
        let at = anchor;
        while (at >= 0 && !match.includes(at)) at--;
        if (!after.has(at)) after.set(at, []);
        after.get(at).push(s);
    }
    const out = [...(after.get(-1) || [])];
    blocks.forEach((blk, j) => {
        const was = match[j] >= 0 ? textual[match[j]] : null;
        out.push(was ? { ...was, text: blk.text, ...(was.blanks ? { blanks: editedBlanks(was.text, blk.text, was.blanks) } : {}) } : blk);
        if (was) out.push(...(after.get(match[j]) || []));
    });
    return out;
}

// The pictures of the slides since the editor opened, [{ text, image, n }]
// (n: on how many slides at once, an old lesson repeats one): a
// block cut to be pasted elsewhere, or cut by mistake, took its picture for
// good, and the editor cannot bring one back (DEZ-347). A piece of a text
// already here is that text being typed or wiped, not a slide of its own.
export function picturesSeen(pool, slides) {
    let out = pool;
    const list = listOf(slides).filter((s) => s?.image_url);
    for (const { text: words, image_url: image } of list) {
        const text = trim(words);
        const had = out.filter((p) => p.image === image);
        if (!text || had.some((p) => p.text.includes(text))) continue;
        const n = Math.max(list.filter((s) => s.image_url === image).length, ...had.map((p) => p.n));
        out = [...out.filter((p) => p.image !== image || !text.includes(p.text)), { text, image, n }];
    }
    return out;
}
// The slides after an edit, each text back with the picture it had, unless
// that picture is already on as many slides as it was.
export function picturesBack(slides, pool) {
    const on = slides.map((s) => s.image_url);
    return slides.map((s) => {
        const image = !s.image_url && pool.find((p) => p.text === s.text && on.filter((x) => x === p.image).length < p.n)?.image;
        if (!image) return s;
        on.push(image);
        return { ...s, image_url: image };
    });
}

// -- Attendance ---------------------------------------------------------------
const two = (n) => String(n).padStart(2, "0");
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const isPresent = (student, day) => listOf(student?.attendance).includes(day);
export function toggleAttendance(student, day) {
    const list = listOf(student.attendance);
    return { ...student, attendance: list.includes(day) ? list.filter((d) => d !== day) : [...list, day].sort() };
}
// "presente", "última vez dd/mm", "nunca veio"
export function attendanceNote(student, day) {
    if (isPresent(student, day)) return "presente";
    const before = listOf(student?.attendance).filter((d) => d < day).sort();
    if (!before.length) return "sem presença";
    const [, m, dd] = before[before.length - 1].split("-");
    return `última vez ${dd}/${m}`;
}
export const presentCount = (cls, day) => listOf(cls?.students).filter((s) => isPresent(s, day)).length;
export { LETTERS };
