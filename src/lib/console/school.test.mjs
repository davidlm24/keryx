import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blankMaterial, seedMaterial, turmaOf, materialsOf, turmaFields, materialSaveBlock, savedSay, materialSlides, materialStage, materialMeta, materialDraft, noTextSay, leftOutSay, rightEmptySay, quizQuestions, cleanOptions, slidesFromText, textFromSlides, slidesFromEdit, seenContent, teacherNotes, revealAction, revealNote, moveItem, remapBlanks, editedBlanks, typedBlanks, patchVerse, picturesSeen, picturesBack, toggleAttendance, attendanceNote, presentCount, dayOf } from "./school.js";
import { stageFromMaterial, stageOp } from "./stage.js";
import { sendBlock } from "./sendBlock.js";
import { changedFields } from "./rowSave.js";
import { applyOp, emptyState, activitySteps, MAX_ACTIVITY_TEXT } from "../../../shared/live-state.mjs";

test("a quiz question is one slide with its options as cards; the answer is revealed on it", () => {
    const m = { type: "quiz", quiz_questions: [{ question: "Quem construiu a arca?", options: ["Moisés", "Noé"], correct: 1, explain: "Gênesis 6:13-22", notes: "40 dias" }, { question: "Por quê?", options: [] }] };
    const s = materialSlides(m);
    assert.equal(s.length, 2, "one slide per question");
    assert.deepEqual(s.map((x) => x.label), ["Pergunta 1", "Pergunta 2"]);
    assert.deepEqual(s[0], { text: "Quem construiu a arca?", label: "Pergunta 1", activity: { kind: "choice", options: ["Moisés", "Noé"], correct: 1, explain: "Gênesis 6:13-22" }, notes: "40 dias" });
    assert.equal(s[1].activity, undefined, "an open question (no options) is plain text");
    assert.deepEqual(quizQuestions({ quiz_question: "Velha?", quiz_options: ["a"], quiz_correct: 0 }), [{ question: "Velha?", options: ["a"], correct: 0 }], "old rows");
    assert.match(materialMeta(m), /2 perguntas/);
    // What goes on air has no teacher's notes; they ride apart.
    const st = materialStage(m);
    assert.equal(st.slides[0].notes, undefined);
    assert.deepEqual(st.slideNotes, ["40 dias", ""]);
    assert.deepEqual(materialStage({ type: "quiz", quiz_questions: [{ question: "Q", options: ["a", "b"] }] }).slideNotes, []);
    // The live state takes it as it is.
    const live = applyOp(emptyState(0), "content.show", { kind: "text", slides: st.slides }, 0);
    assert.equal(activitySteps(live.content.slides[0]), 1);
});

test("the editor's draft keeps a question with no text yet, and an old question taken out stays out (DEZ-349)", () => {
    const later = { question: "", options: ["Pedro", "Paulo"], correct: 1, notes: "Atos 9" };
    const row = { id: "m", title: "Quiz", type: "quiz", quiz_questions: [{ question: "Quem negou?", options: ["Pedro", "João"], correct: 0 }, later], slides: null };
    const d = materialDraft(row);
    assert.deepEqual(d.quiz_questions, row.quiz_questions, "what was saved is what reopens");
    assert.deepEqual([d.id, d.title, d.slides], ["m", "Quiz", []]);
    assert.equal(materialSlides(d).length, 1, "the screens still show only the one with a text");
    // An old row: its one question becomes the list's, and the old fields go
    // with it, so taking it out and saving leaves the material with none.
    const old = { id: "o", title: "Velho", type: "quiz", quiz_question: "Quem matou Golias?", quiz_options: ["Davi", "Saul"], quiz_correct: 0, quiz_questions: [] };
    const od = materialDraft(old);
    assert.deepEqual(od.quiz_questions, [{ question: "Quem matou Golias?", options: ["Davi", "Saul"], correct: 0 }]);
    assert.deepEqual([od.quiz_question, od.quiz_options, od.quiz_correct], ["", [], null]);
    assert.deepEqual(materialSlides(od), materialSlides(old), "untouched, it shows the same");
    assert.equal(materialMeta({ ...od, quiz_questions: [] }), materialMeta({ type: "quiz" }));
    assert.deepEqual(materialSlides({ ...od, quiz_questions: [] }), []);
    assert.equal(materialSlides(old).length, 1, "an old row nobody opened still shows its question");
    assert.equal(materialDraft({ ...row, title: null }).title, "", "a row with no title: Salvar asks for one");
});

test("what saving says of the questions with no text (DEZ-349)", () => {
    const q = (question, extra) => ({ question, options: ["", ""], correct: 0, explain: "", notes: "", ...extra });
    assert.equal(leftOutSay({ type: "quiz", quiz_questions: [q("Quem?"), q("")] }), "", "one nobody started says nothing");
    assert.equal(leftOutSay({ type: "quiz", quiz_questions: [q("Quem?"), q(" ", { options: ["Pedro", ""] })] }), "1 pergunta sem texto fica de fora");
    assert.equal(leftOutSay({ type: "quiz", quiz_questions: [q("", { notes: "Atos 9" }), q("", { explain: "Jo 1" })] }), "2 perguntas sem texto ficam de fora");
    assert.equal(leftOutSay({ type: "truefalse", quiz_questions: [{ question: "", correct: 1, notes: "ver" }] }), "1 afirmação sem texto fica de fora");
    assert.equal(leftOutSay({ type: "slides", quiz_questions: [q("", { notes: "x" })] }), "");
    assert.equal(leftOutSay({ type: "quiz", quiz_questions: null }), "");
    // The list says it too, in the material's second line (mark 33).
    assert.equal(noTextSay({ type: "quiz", quiz_questions: [q("Quem?"), q("", { notes: "Atos 9" })] }), "1 pergunta sem texto");
    assert.equal(noTextSay({ type: "truefalse", quiz_questions: [q("", { notes: "a" }), q("", { notes: "b" })] }), "2 afirmações sem texto");
    assert.equal(noTextSay({ type: "quiz", quiz_questions: [q("Quem?"), q("")] }), "");
});

test("a new material takes the turma it came from once, and never over what was typed (DEZ-328)", () => {
    const jovens = { id: "t1", name: "Jovens", age_group: "youth" };
    const blank = blankMaterial(null);
    assert.equal(seedMaterial({ draft: blank, classes: [], classId: "t1" }), null, "the turmas are still coming");
    assert.equal(seedMaterial({ draft: blank, classes: [jovens], classId: "" }), null, "from Todos: no turma");
    const first = seedMaterial({ draft: blank, classes: [jovens], classId: "t1" });
    assert.deepEqual(first.draft, blankMaterial(jovens));
    assert.deepEqual(changedFields(first.was, first.draft), [], "nothing to save yet");
    // Set to Todas as turmas and typed over: another presence, another list, the same draft.
    const typed = { ...first.draft, class_id: "", title: "Quiz", quiz_questions: [{ question: "Quem?" }] };
    assert.equal(seedMaterial({ draft: typed, classes: [{ ...jovens }], classId: "t1", seeded: true }), null);
    // Typed before the turmas came: only the turma is filled in, and it still counts as not saved.
    const early = seedMaterial({ draft: { ...blank, title: "Quiz" }, classes: [jovens], classId: "t1" });
    assert.deepEqual(early.draft, { ...blankMaterial(jovens), title: "Quiz" });
    assert.deepEqual(changedFields(early.was, early.draft), ["title"]);
    const chosen = { ...blank, title: "Quiz", class_id: "t2" };
    assert.equal(seedMaterial({ draft: chosen, classes: [jovens], classId: "t1" }).draft, chosen, "the turma chosen meanwhile stays");
});

test("a material of a turma that was deleted is every turma's again (DEZ-345)", () => {
    const classes = [{ id: "t2", name: "Adolescentes", age_group: "teens" }, { id: "t3", name: "Jovens" }];
    const orphan = { id: "a", class_id: "t1", class_name: "Turma 1", age_group: "adults" };
    const materials = [orphan, { id: "b", class_id: "t2" }, { id: "c", class_id: "t3" }, { id: "d", class_id: "" }];
    assert.deepEqual(materialsOf(materials, classes, "t2").map((m) => m.id), ["a", "b", "d"]);
    assert.deepEqual(materialsOf(materials, classes, "t3").map((m) => m.id), ["a", "c", "d"]);
    assert.equal(turmaOf(orphan, classes), null, "no name of it beside the material either");
    assert.equal(turmaOf(materials[1], classes).name, "Adolescentes");
    // Saved: Todas as turmas, as the editor shows it.
    assert.deepEqual(turmaFields(orphan, classes), { class_id: "", class_name: "", age_group: "all" });
    assert.deepEqual(turmaFields(materials[1], classes), { class_id: "t2", class_name: "Adolescentes", age_group: "teens" });
    assert.deepEqual(turmaFields(orphan, undefined), {}, "the turmas not read yet: what it has stays");
});

// DEZ-334: saved in the middle of the copy, the video of the lesson was never in it.
test("Salvar waits for the file being copied, and says when a video or an image was saved with none", () => {
    const d = { ...blankMaterial(null), title: "Paulo", type: "video" };
    assert.equal(materialSaveBlock(d), "");
    // The copy is waited for before the draft is read (useFileCopies), and the
    // draft is checked again: it may have changed meanwhile.
    const editor = readFileSync(new URL("../../components/console/MaterialView.jsx", import.meta.url), "utf8");
    assert.match(editor, /if \(!\(await copies\.settle\("o material é salvo"\)\) \|\| refused\(\)\) return null;[^]*const sent = draftRef\.current;/);
    assert.equal(materialSaveBlock({ ...d, title: "  " }), "Dê um título ao material.");
    // Its right option left empty (DEZ-329): said by the same door.
    const noRight = { title: "Reis", type: "quiz", quiz_questions: [{ question: "Quem?", options: ["", "Davi", "Saul"], correct: 0 }] };
    assert.equal(materialSaveBlock(noRight), rightEmptySay(noRight));
    assert.match(materialSaveBlock(noRight), /^A opção marcada como certa está vazia/);
    const say = (m) => savedSay(m, stageFromMaterial({ id: "m", ...m }));
    assert.equal(say(d), "Material salvo sem o arquivo: escolha o vídeo antes de projetar.");
    assert.equal(say({ ...d, type: "image" }), "Material salvo sem o arquivo: escolha a imagem antes de projetar.");
    assert.equal(say({ ...d, video_url: "keryx-media://v.mp4" }), "Material salvo · está na Prévia.");
    const gone = { id: "m", ...d, video_url: "keryx-media://v.mp4" };
    assert.equal(savedSay(gone, stageFromMaterial(gone, [{ file_url: gone.video_url, missing: true }])), "Material salvo. Arquivo não encontrado: Paulo. Edite o material.", "it has a file: the one that is gone");
    assert.equal(say({ ...d, type: "quiz", quiz_questions: [{ question: "Quem?" }, { question: "", notes: "x" }] }), "Material salvo · está na Prévia · 1 pergunta sem texto fica de fora.");
    assert.match(say({ ...d, type: "truefalse", quiz_questions: [{ question: "a", explain: "x".repeat(501) }] }), /^Material salvo\. Afirmação: a explicação passa/);
});

test("a material or a class out of shape shows what it can and never breaks a list (DEZ-265)", () => {
    for (const bad of ["texto", 5, true, { a: 1 }, [null, 3], null]) {
        for (const type of ["slides", "text", "blanks", "memorize", "discussion", "quiz", "truefalse", "video"]) {
            const m = { type, slides: bad, quiz_questions: bad, quiz_options: bad };
            assert.deepEqual(materialStage(m), { slides: [], slideNotes: [] }, `${type} ${JSON.stringify(bad)}`);
            assert.equal(typeof materialMeta(m), "string");
        }
        assert.deepEqual(cleanOptions({ options: bad === null ? bad : Array.isArray(bad) ? "x" : bad }), { options: [], correct: null });
        assert.equal(materialSlides({ type: "quiz", quiz_question: "Velha?", quiz_options: bad })[0].text, "Velha?");
        assert.equal(materialSlides({ type: "blanks", slides: [{ text: "um dois", blanks: bad }] })[0].activity, undefined);
        assert.equal(textFromSlides(bad), "");
        assert.deepEqual(slidesFromEdit(bad, "a"), [{ text: "a" }]);
        assert.equal(presentCount({ students: bad }, "2026-12-20"), 0);
        assert.equal(attendanceNote({ attendance: bad }, "2026-12-20"), "sem presença");
    }
    assert.deepEqual(toggleAttendance({ name: "A", attendance: "sim" }, "2026-12-20").attendance, ["2026-12-20"]);
});

test("quiz options: up to eight, empty ones left out, the right one followed", () => {
    assert.deepEqual(cleanOptions({ options: ["a", "", "c", "d"], correct: 2 }), { options: ["a", "c", "d"], correct: 1 });
    assert.deepEqual(cleanOptions({ options: ["a", "b", ""], correct: 2 }), { options: ["a", "b"], correct: null }, "the right one empty: none is");
    assert.equal(cleanOptions({ options: Array.from({ length: 10 }, (_, i) => `o${i}`), correct: 0 }).options.length, 8);
});

test("the option marked right left empty: no other one is shown as the answer, and Salvar says which question (DEZ-329)", () => {
    const q = (options, correct, question = "Quem negou Jesus?") => ({ question, options, correct });
    const m = (...qs) => ({ type: "quiz", quiz_questions: qs });
    const hole = q(["Pedro", "João", "", "Tiago"], 2);
    const [s] = materialSlides(m(hole));
    assert.equal(s.activity, undefined, "an open question: nothing to light");
    assert.equal(s.text, "Quem negou Jesus?");
    assert.equal(materialSlides(m(q(["Pedro", "João", ""], 1)))[0].activity.correct, 1, "another one empty changes nothing");
    assert.equal(rightEmptySay(m(hole)), "A opção marcada como certa está vazia. Escreva essa opção ou marque outra.");
    assert.equal(rightEmptySay(m(q(["a", "b"], 1), hole)), "Pergunta 2: a opção marcada como certa está vazia. Escreva essa opção ou marque outra.");
    // Nothing to answer yet: an open question, or one the screens leave out.
    assert.equal(rightEmptySay(m(q(["", ""], 0), q(["a", ""], 1), q(["a", "b", ""], 2, " "), q(["a", "b"], 0))), "");
    assert.equal(rightEmptySay({ ...m(hole), type: "truefalse" }), "");
    assert.equal(rightEmptySay({ type: "quiz", quiz_questions: null }), "");
});

test("Verdadeiro ou falso, Complete a frase, Memorizar and Discussão become activity slides", () => {
    const tf = materialSlides({ type: "truefalse", quiz_questions: [{ question: "Noé construiu a arca.", correct: 0 }, { question: "Choveu 7 dias.", correct: 1, explain: "Gn 7:12" }] });
    assert.deepEqual(tf.map((x) => [x.label, x.activity]), [["Afirmação 1", { kind: "truefalse", correct: 0 }], ["Afirmação 2", { kind: "truefalse", correct: 1, explain: "Gn 7:12" }]]);
    const bl = materialSlides({ type: "blanks", slides: [{ text: "Porque Deus amou o mundo", blanks: [4, 1, 99], ref: "João 3:16" }, { text: "Sem lacunas", blanks: [] }] });
    assert.deepEqual(bl[0], { text: "Porque Deus amou o mundo", label: "Frase 1", activity: { kind: "blanks", blanks: [1, 4], explain: "João 3:16" } });
    assert.equal(bl[1].activity, undefined, "no blank chosen: plain text");
    const mz = materialSlides({ type: "memorize", slides: [{ text: "O Senhor é o meu pastor", rounds: 3 }] })[0];
    assert.equal(mz.activity.kind, "memorize");
    assert.equal(mz.activity.rounds, 3);
    assert.deepEqual([...mz.activity.order].sort(), [0, 1, 2, 3, 4, 5]);
    const ds = materialSlides({ type: "discussion", slides: [{ text: "O que é graça?", minutes: 3, notes: "ouvir todos" }] })[0];
    assert.deepEqual(ds, { text: "O que é graça?", label: "Discussão", activity: { kind: "discussion", minutes: 3 }, notes: "ouvir todos" });
    assert.match(materialMeta({ type: "blanks", slides: [{ text: "a" }] }), /Complete a frase · 1 frase/);
    // Every one of them passes the live state's checks.
    const slides = [...tf, ...bl, mz, ds].map(({ notes: _n, ...s }) => s);
    assert.equal(applyOp(emptyState(0), "content.show", { kind: "text", slides }, 0).content.slides.length, 6);
});

// DEZ-342: one long explanation refused the whole quiz, in class, in words
// that did not say which question.
test("a material the screens would refuse says which question is too long, and one that passes always goes", () => {
    const max = "x".repeat(MAX_ACTIVITY_TEXT);
    const long = `${max}x`;
    const q = (more) => ({ question: "Quem?", options: ["a", "b"], correct: 0, ...more });
    const said = (m) => stageFromMaterial({ id: "m", title: "T", ...m }).blocked || "";
    const words = (where, what) => `${where}: ${what} passa de 500 letras. Encurte antes de projetar.`;
    assert.equal(said({ type: "quiz", quiz_questions: [q(), q({ question: "" }), q({ explain: long })] }), words("Pergunta 3", "a explicação"), "the number the editor shows");
    assert.equal(said({ type: "quiz", quiz_questions: [q({ options: ["a", long] })] }), words("Pergunta", "uma opção"));
    assert.equal(said({ type: "quiz", quiz_question: "Velha?", quiz_options: ["a", long] }), words("Pergunta", "uma opção"), "an old row");
    assert.equal(said({ type: "truefalse", quiz_questions: [q(), q({ explain: long })] }), words("Afirmação 2", "a explicação"));
    assert.equal(said({ type: "memorize", slides: [{ text: "um dois", ref: long }] }), words("Versículo", "a referência"));
    assert.equal(sendBlock(stageFromMaterial({ id: "m", type: "quiz", quiz_questions: [q({ explain: long })] })).code, "blocked", "refused before the Fundo goes out");
    // Whatever it lets pass, the live state takes; whatever it stops would have been refused.
    const cases = [
        { type: "quiz", quiz_questions: [q({ explain: max, options: [max, max] })] },
        { type: "quiz", quiz_questions: [q({ explain: long, options: ["só uma", ""] })] },
        { type: "blanks", slides: [{ text: "um dois", ref: long, blanks: [] }] },
        { type: "blanks", slides: [{ text: "um dois", ref: long, blanks: [1] }] },
        { type: "slides", slides: [{ text: long }] },
        { type: "text", slides: [{ text: "y".repeat(20001) }] },
        { type: "slides", title: long, slides: [{ text: "a" }] },
        { type: "slides", slides: [] },
        { type: "discussion", slides: [{ text: "um", minutes: 5 }], description: "z".repeat(200001) },
        { type: "image", image_url: "keryx-media://m.jpg", description: "Mostrar o mapa" },
        { type: "video", video_url: "keryx-media://v.mp4", description: "z".repeat(200001) },
    ];
    for (const m of cases) {
        const stage = stageFromMaterial({ id: "m", title: "T", ...m });
        let refused = false;
        try { applyOp(emptyState(0), ...stageOp(stage), 0); } catch { refused = true; }
        assert.equal(Boolean(stage.blocked), refused, `${m.type} ${stage.blocked}`);
    }
    assert.equal(stageFromMaterial({ id: "m", type: "video", video_url: "keryx-media://v.mp4" }).blocked, undefined);
});

test("the Escola's Revelar button and the question list", () => {
    assert.deepEqual(revealAction({ kind: "choice" }, 0, 1), { label: "Revelar resposta", to: 1, done: false });
    assert.deepEqual(revealAction({ kind: "choice" }, 1, 1), { label: "Esconder a resposta", to: 0, done: true });
    assert.equal(revealAction({ kind: "blanks" }, 1, 3).label, "Revelar a próxima palavra · 1/3");
    assert.equal(revealAction({ kind: "discussion" }, 0, 1).label, "Iniciar o timer");
    assert.equal(revealAction(null, 0, 0), null);
    assert.equal(revealNote({ kind: "choice" }, 1, 1), "revelada");
    assert.equal(revealNote({ kind: "memorize" }, 2, 4), "2/4");
    assert.equal(revealNote({ kind: "choice" }, 0, 1), "");
    assert.deepEqual(moveItem(["a", "b", "c"], 2, -1), ["a", "c", "b"]);
    assert.deepEqual(moveItem(["a", "b"], 0, -1), ["a", "b"], "the first stays first");
});

test("Complete a frase: the blanks follow their words when the verse is edited", () => {
    const before = "o mundo e o mundo";
    assert.deepEqual(remapBlanks(before, "Deus amou o mundo e o mundo", [4]), [6], "the second mundo stays the second");
    assert.deepEqual(remapBlanks(before, "o mundo", [1, 4]), [1], "a word gone takes its blank");
    assert.deepEqual(remapBlanks("Porque Deus amou", "Porque Deus amou, amém", [1]), [1]);
});

// DEZ-348: the blank went at the first letter deleted, or to an equal word before it.
test("a blank stays on its word while the phrase is corrected", () => {
    // Key by key, as the editor does: each step from the verse as last drawn.
    const type = (v, texts) => {
        let base = null;
        for (const text of texts) { base = typedBlanks(base, v, text); v = { ...v, text, blanks: base.out }; }
        return v.blanks;
    };
    const keys = (a, b, tail) => [...Array.from({ length: a.length }, (_, i) => a.slice(0, a.length - 1 - i)), ...Array.from({ length: b.length }, (_, i) => b.slice(0, i + 1))].map((w) => `Deus ${w}${tail}`);
    const v = { text: "Deus amuo o mundo", blanks: [1] };
    assert.deepEqual(type(v, keys("amuo", "amou", " o mundo")), [1], "wiped and typed again");
    assert.deepEqual(type({ text: "amuo", blanks: [0] }, ["amu", "am", "amo", "amou"]), [0], "a phrase of one word");
    const start = "Deus fez o mundo. ";
    assert.deepEqual(type({ text: "Deus amou o mundo", blanks: [3] }, Array.from({ length: start.length }, (_, i) => `${start.slice(0, i + 1)}Deus amou o mundo`)), [7], "an equal word typed before it");
    // A chip clicked in between: the count starts again from there.
    const first = typedBlanks(null, { text: "um dois três", blanks: [0] }, "um dois três!");
    assert.deepEqual(typedBlanks(first, { text: "um dois três!", blanks: [0, 2] }, "um dois três?").out, [0, 2]);
    // Whole edits: a word added and another corrected; one taken out; a piece moved; another verse pasted.
    assert.deepEqual(editedBlanks("a b c d e", "x a bb c dd e", [1, 3]), [2, 4]);
    assert.deepEqual(editedBlanks("a b c", "a c", [1, 2]), [1]);
    assert.deepEqual(editedBlanks("Deus amou o mundo porque quis", "o mundo porque quis Deus amou", [1, 3]), [1, 5]);
    assert.deepEqual(editedBlanks("a b c", "x y z", [1]), [], "nothing of it is left");
    assert.deepEqual(editedBlanks("a b", "", [1]), []);
    // The same verses edited as Slides and back.
    assert.deepEqual(slidesFromEdit([{ text: "a b c d", blanks: [3] }], "x y a b c d"), [{ text: "x y a b c d", blanks: [5] }]);
});

test("slides and text; blank slides dropped; images kept", () => {
    const m = { type: "slides", slides: [{ text: "Um" }, { text: "  " }, { text: "", image_url: "http://x/a.png" }] };
    assert.deepEqual(materialSlides(m), [{ text: "Um", label: "Slide 1" }, { text: "", label: "Slide 2", image_url: "http://x/a.png" }]);
    assert.deepEqual(materialSlides({ type: "video", video_url: "v" }), []);
    assert.deepEqual(slidesFromText("A\nlinha\n\n\nB"), [{ text: "A\nlinha" }, { text: "B" }]);
    assert.equal(textFromSlides([{ text: "A" }, { text: "", image_url: "p" }, { text: "B" }]), "A\n\nB", "a picture-only slide has no block");
});

test("editing the slides' text keeps each picture with its slide", () => {
    const old = [{ text: "Um", image_url: "1.png" }, { text: "Dois" }, { text: "", image_url: "so.png" }, { text: "Três", image_url: "3.png" }];
    // A block added at the top: the pictures do not move down.
    assert.deepEqual(slidesFromEdit(old, "Zero\n\nUm\n\nDois\n\nTrês"), [{ text: "Zero" }, { text: "Um", image_url: "1.png" }, { text: "Dois" }, { text: "", image_url: "so.png" }, { text: "Três", image_url: "3.png" }]);
    // A block taken out: the next one does not inherit its picture.
    assert.deepEqual(slidesFromEdit(old, "Dois\n\nTrês"), [{ text: "Dois" }, { text: "", image_url: "so.png" }, { text: "Três", image_url: "3.png" }]);
    // A block's text changed: it keeps its own picture.
    assert.deepEqual(slidesFromEdit(old, "Um!\n\nDois\n\nTrês"), [{ text: "Um!", image_url: "1.png" }, { text: "Dois" }, { text: "", image_url: "so.png" }, { text: "Três", image_url: "3.png" }]);
    // "Dois" gone: the picture after it follows "Um".
    assert.deepEqual(slidesFromEdit(old, "Um\n\nTrês").map((s) => s.image_url || s.text), ["1.png", "so.png", "3.png"]);
    assert.deepEqual(slidesFromEdit([], "A\n\nB"), [{ text: "A" }, { text: "B" }]);
});

// DEZ-347: the picture went with the block at the first key, and nothing in the editor brings one back.
test("a slide's text cut and pasted, or cut and undone, finds its picture again", () => {
    const open = [{ text: "Davi", image_url: "1.png" }, { text: "Golias", image_url: "2.png" }, { text: "Saul" }];
    const edit = (steps, slides = open, pool = []) => {
        for (const text of steps) { pool = picturesSeen(pool, slides); slides = picturesBack(slidesFromEdit(slides, text), pool); }
        return slides.map((s) => (s.image_url ? `${s.text}:${s.image_url}` : s.text));
    };
    const cut = "Golias\n\nSaul";
    assert.deepEqual(edit([cut]), ["Golias:2.png", "Saul"]);
    assert.deepEqual(edit([cut, `${cut}\n\nDavi`]), ["Golias:2.png", "Saul", "Davi:1.png"], "pasted at the end");
    assert.deepEqual(edit([cut, "Davi\n\nGolias\n\nSaul"]), ["Davi:1.png", "Golias:2.png", "Saul"], "undone");
    assert.deepEqual(edit([cut, "Outro\n\nGolias\n\nSaul"]), ["Outro", "Golias:2.png", "Saul"], "a new text in its place gets nothing");
    assert.deepEqual(edit(["Davi rei\n\nGolias\n\nSaul", cut, `${cut}\n\nDavi rei`]), ["Golias:2.png", "Saul", "Davi rei:1.png"], "as it was when it was cut");
    assert.deepEqual(edit(["Davi\nGolias\n\nSaul", "Davi\n\nGolias\n\nSaul"]), ["Davi:1.png", "Golias:2.png", "Saul"], "joined and parted again");
    assert.deepEqual(edit(["Davi\n\nGolias\n\nSaul\n\nDavi"]), ["Davi:1.png", "Golias:2.png", "Saul", "Davi"], "a copy does not take it twice");
    // An old lesson with one picture on two slides: each keeps its own.
    const same = [{ text: "Davi", image_url: "1.png" }, { text: "Golias", image_url: "1.png" }, { text: "Saul" }];
    assert.deepEqual(edit([cut, `${cut}\n\nDavi`], same), ["Golias:1.png", "Saul", "Davi:1.png"]);
    assert.deepEqual(edit(["Davi\n\nGolias\n\nSaul\n\nDavi"], same), ["Davi:1.png", "Golias:1.png", "Saul", "Davi"], "on both already: a copy gets none");
    // Wiped letter by letter, then another text that starts the same.
    assert.deepEqual(edit(["Dav", "Da", "D", "", "D", "De", "Dep"].map((w) => [w, "Golias", "Saul"].filter(Boolean).join("\n\n"))), ["Dep", "Golias:2.png", "Saul"]);
});

// DEZ-333: the text of a verse arrives a second or two after it was asked for.
test("a verse's text from the Bíblia goes to that verse, whatever changed while it was read", () => {
    const a = { text: "", ref: "João 3:16" };
    const b = { text: "", ref: "Salmos 23:1" };
    const put = (text) => () => ({ text });
    const both = patchVerse(patchVerse([a, b], a, put("Porque Deus")), b, put("O Senhor"));
    assert.deepEqual(both.map((v) => v.text), ["Porque Deus", "O Senhor"], "two in a row");
    const typed = { ...a, notes: "ler juntos" };
    assert.deepEqual(patchVerse([b, typed], a, put("Porque Deus")), [b, { ...typed, text: "Porque Deus" }], "moved, and a note typed meanwhile");
    assert.deepEqual(patchVerse([b], a, put("x")), [b], "taken out: nothing");
    assert.deepEqual(patchVerse([{ ...a, ref: "João 3:17" }], a, put("x")), [{ text: "", ref: "João 3:17" }], "another reference now: not its text");
    // The blanks of the verse as it is now.
    const now = { text: "Deus amou", ref: "João 3:16", blanks: [1] };
    assert.deepEqual(patchVerse([now], a, (v) => ({ blanks: remapBlanks(v.text, "Porque Deus amou", v.blanks) }))[0].blanks, [2]);
});

test("attendance by day", () => {
    const day = dayOf(new Date(2026, 9, 11));
    assert.equal(day, "2026-10-11");
    let s = { name: "Ana", attendance: ["2026-10-04"] };
    assert.equal(attendanceNote(s, day), "última vez 04/10");
    s = toggleAttendance(s, day);
    assert.deepEqual(s.attendance, ["2026-10-04", "2026-10-11"]);
    assert.equal(attendanceNote(s, day), "presente");
    assert.equal(presentCount({ students: [s, { name: "Bia" }] }, day), 1);
    assert.equal(attendanceNote({ name: "Bia" }, day), "sem presença");
    assert.deepEqual(toggleAttendance(s, day).attendance, ["2026-10-04"]);
});

// DEZ-331 and EXT-004: under anything, the question is not what the class sees.
test("the question on air is the class's only while nothing covers it, a clip of the video channel included", () => {
    const quiz = applyOp(emptyState(0), "content.show", { kind: "text", ref: { materialId: "m" }, slides: [{ text: "Quem?", activity: { kind: "choice", options: ["a", "b"], correct: 1 } }] }, 0);
    assert.equal(seenContent(quiz), quiz.content);
    assert.equal(seenContent(applyOp(quiz, "screen.set", { mode: "black" }, 1)), quiz.content, "Tela preta is the operator's own cover");
    for (const [op, args] of [["video.show", { kind: "youtube", url: "https://youtu.be/x" }], ["media.show", { kind: "video", url: "keryx-media://v.mp4" }], ["tool.show", { mode: "timer", durationMs: 60000 }], ["communication.show", { item: { text: "Oi" } }]]) assert.equal(seenContent(applyOp(quiz, op, args, 1)), null, op);
    assert.equal(seenContent(null), null);
    assert.equal(seenContent(emptyState(0)), null);
});

test("the teacher's notes on the console: the Prévia's, else those of what covers the screen, never the covered item's (DEZ-340)", () => {
    const lesson = { title: "Quiz", index: 1, slides: [{ text: "Um" }, { text: "Dois", label: "Pergunta" }], stage: { notes: "Falar baixo", slide_notes: ["", "Atos 9"] } };
    const quiz = { title: "Quiz", notes: "Falar baixo", slide: { label: "Pergunta", text: "Atos 9" } };
    assert.deepEqual(teacherNotes(null, { content: lesson }), quiz);
    const map = { kind: "image", title: "Viagens de Paulo", notes: "Mostrar Antioquia" };
    assert.deepEqual(teacherNotes(null, { content: lesson, media: map }), { title: "Viagens de Paulo", notes: "Mostrar Antioquia", slide: null });
    assert.deepEqual(teacherNotes(null, { media: map }), { title: "Viagens de Paulo", notes: "Mostrar Antioquia", slide: null });
    assert.equal(teacherNotes(null, { content: lesson, media: { kind: "image", title: "Foto" } }), null, "a picture of the Mídia over the quiz: not the quiz's notes");
    assert.equal(teacherNotes(null, { content: lesson, video: { kind: "youtube", title: "Clipe" } }), null);
    // The Prévia first, a slide with no name by its number.
    const prev = { title: "Outro", notes: "", index: 0, slides: [{ text: "A" }], slideNotes: ["Nota A"] };
    assert.deepEqual(teacherNotes(prev, { content: lesson }), { title: "Outro", notes: "", slide: { label: "Slide 1", text: "Nota A" } });
    assert.deepEqual(teacherNotes({ title: "Hino", slides: [], index: 0 }, { content: lesson }), quiz);
    assert.equal(teacherNotes(null, null), null);
});
