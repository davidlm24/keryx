import React, { useEffect, useMemo, useRef, useState } from "react";
import { dblSends, dblWord } from "./dblSend";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { keryx } from "@/api/keryxClient";
import Icon from "./Icon";
import { Panel, Btn, IconBtn, Field, Seg, Row, Empty, Monitor, WinBar, SelectManyBtn, SelBar, RowMark } from "./kx";
import { useMultiSelect } from "./useMultiSelect";
import { pickedOf } from "@/lib/console/multiSelect";
import { deleteSeveral } from "./bulkActions";
import { CfgGroup, setGroupOpen } from "./settings/parts";
import { previewDoc, captionOf, TeacherNotes } from "./CenterPanel";
import { stageFromMaterial, stageFromTool, liveStageId, stageAt } from "@/lib/console/stage";
import { SEND_LABEL, sendTip } from "@/lib/console/copy";
import { missingSay } from "@/lib/console/sendBlock";
import { AGE_GROUPS, ageLabel, turmaOf, materialsOf, materialIcon, materialMeta, noTextSay, seenContent, dayOf, isPresent, attendanceNote, presentCount, revealAction, revealNote } from "@/lib/console/school";
import { newStudent, withNewStudent, withStudent, toggleToday, fieldPatch, stillTyped, turmaWriter } from "@/lib/console/turmaWrites";
import { currentSlide, activitySteps, revealStep } from "@shared/live-state.mjs";
import { useConfirm, deleteQuestion } from "./ConfirmDialog";
import { LOCKED_SAY } from "./useConsole";
import { useWinCol } from "./winLayout";
import { useContextMenu } from "./ContextMenu";
import { rowKey } from "@/lib/console/gridNav";
import { keyHint } from "@/lib/console/keys";
import { labelOf, menuItem } from "@/lib/console/menuLabels";

const EMPTY = [];
const CLASSES = ["console", "bibleClasses"];
const MATERIALS = ["console", "bibleMaterials"];
const writeTurma = turmaWriter({ get: (id) => keryx.entities.BibleSchoolClass.get(id), update: (id, patch) => keryx.entities.BibleSchoolClass.update(id, patch) });

// A field of Dados da turma: it shows the turma as it is now (renamed in the
// list, changed on another computer) until someone types in it, and leaving
// it saves what was typed (fieldPatch).
function TurmaField({ cls, field, label, onSave }) {
    const [typed, setTyped] = useState(null);
    const ref = useRef(null);
    const saved = cls[field] || "";
    useEffect(() => { const focused = document.activeElement === ref.current; setTyped((t) => stillTyped(t, saved, focused)); }, [saved]);
    return <input ref={ref} className="pl-input" value={typed ?? saved} aria-label={label} onChange={(e) => setTyped(e.target.value)} onBlur={() => { const patch = fieldPatch(cls, field, typed); if (patch) onSave(patch); else setTyped(null); }} />;
}

// Escola bíblica (canvas artboard "Escola bíblica"), a view inside the
// console: turmas and their students (attendance for today), the lesson
// materials, and on the right the console's own Programa and Prévia — a
// click prepares a material, Enter or a double click sends it. An activity
// (a quiz, Verdadeiro ou falso, Complete a frase, Memorizar, Discussão;
// Rodada E4) is revealed on its own slide: the Revelar button or → (← hides
// it again), and the material's list of questions jumps to one. Materials
// are edited here; they also go into the Setlist (planner, "Setlist" here)
// and the palette.
export default function SchoolView({ c, logoUrl, media, onSend, onAddToSetlist, onClose, escRef, onEditMaterial = null, askText = null }) {
    // The columns a splitter resizes, kept per page on this computer (Rodada D3).
    const colTurmas = useWinCol("school.turmas", { name: "Turmas", def: 340, min: 280, max: 600 });
    const colMaterial = useWinCol("school.material", { name: "Material", def: 400, min: 300, max: 700, sign: -1 });
    const client = useQueryClient();
    useEffect(() => keryx.entities.BibleSchoolClass.subscribe(() => client.invalidateQueries({ queryKey: CLASSES })), [client]);
    useEffect(() => keryx.entities.BibleMaterial.subscribe(() => client.invalidateQueries({ queryKey: MATERIALS })), [client]);
    const classes = useQuery({ queryKey: CLASSES, queryFn: () => keryx.entities.BibleSchoolClass.list("name") }).data ?? EMPTY;
    const materials = useQuery({ queryKey: MATERIALS, queryFn: () => keryx.entities.BibleMaterial.list("-created_date") }).data ?? EMPTY;
    const [classId, setClassId] = useState(() => { try { return localStorage.getItem("keryx.school.class") || null; } catch { return null; } });
    const [student, setStudent] = useState("");
    const [onlyClass, setOnlyClass] = useState(true);
    const ask = useConfirm();
    const menu = useContextMenu();
    const [minutes, setMinutes] = useState(5);
    // The marks turn over by themselves at midnight: looked at once a minute,
    // drawn again only when the day is another.
    const [today, setToday] = useState(() => dayOf());
    useEffect(() => { const id = setInterval(() => setToday(dayOf()), 60_000); return () => clearInterval(id); }, []);
    const refresh = () => { client.invalidateQueries({ queryKey: CLASSES }); client.invalidateQueries({ queryKey: MATERIALS }); };
    const fail = (err) => c.say(err?.message || "Não foi possível.");

    const cls = classes.find((k) => k.id === classId) || classes[0] || null;
    useEffect(() => { if (cls) try { localStorage.setItem("keryx.school.class", cls.id); } catch { /* not remembered */ } }, [cls?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    const shown = useMemo(() => (onlyClass && cls ? materialsOf(materials, classes, cls.id) : materials), [materials, classes, onlyClass, cls]);
    const lessons = useMemo(() => {
        const by = new Map();
        for (const m of shown) { const k = String(m.subject || "").trim() || "Sem lição"; if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
        return [...by.entries()];
    }, [shown]);
    // Selecting several materials (multiSelect.js, owner 2026-10-21, M4):
    // "air" mode, so a plain click still prepares; Ctrl/Shift + click and
    // Selecionar vários mark. The order is the list's, lesson by lesson.
    const listed = useMemo(() => lessons.flatMap(([, list]) => list), [lessons]);
    const listedIds = useMemo(() => listed.map((m) => m.id), [listed]);
    const materialIds = useMemo(() => materials.map((m) => m.id), [materials]);
    const ms = useMultiSelect({ order: listedIds, existing: materialIds, mode: "air", register: false });
    const picked = pickedOf(ms.sel, listed);
    // Another class, or Desta turma / Todos: the marks go (none stays on a
    // material the list no longer shows), as the library does on a tab change.
    const clearMarks = ms.clear;
    useEffect(() => { clearMarks(); }, [onlyClass, cls?.id, clearMarks]);

    // -- Turmas and students -------------------------------------------------------
    const saveClass = (patch) => keryx.entities.BibleSchoolClass.update(cls.id, patch).then(refresh).catch(fail);
    const newClass = async () => {
        try {
            const row = await keryx.entities.BibleSchoolClass.create({ name: `Turma ${classes.length + 1}`, age_group: "adults", students: [] });
            setClassId(row.id); setGroupOpen("school.turma", true, false); refresh();
            c.say("Nova turma: dê um nome e a faixa etária.");
        } catch (err) { fail(err); }
    };
    const removeClass = async (k = cls) => {
        if (!(await ask(deleteQuestion("a turma", k.name, "Os materiais ficam.")))) return;
        try { await keryx.entities.BibleSchoolClass.delete(k.id); if (k.id === cls?.id) setClassId(null); refresh(); c.say("Turma excluída."); } catch (err) { fail(err); }
    };
    const addStudent = () => {
        const name = student.trim();
        if (!name || !cls) return;
        setStudent("");
        writeTurma(cls.id, withNewStudent(newStudent(name))).then(refresh).catch(fail);
    };
    // One student, on the turma as it is now (turmaWrites.js).
    const changeStudent = (i, change) => {
        const who = cls.students[i];
        return writeTurma(cls.id, withStudent(who, i, change)).then((row) => { if (!row) c.say(`"${who.name}" não está mais na turma ${cls.name}.`); refresh(); }).catch(fail);
    };
    const togglePresence = (i) => changeStudent(i, toggleToday(cls.students[i]));
    // "Tirar", never "Excluir" (copy rules): the student leaves this class.
    const removeStudent = async (i) => {
        const { name } = cls.students[i];
        if (!(await ask({ title: "Tirar da turma?", text: `"${name}" sai da turma ${cls.name}, com as presenças registradas.`, ok: "Tirar", danger: true }))) return;
        changeStudent(i, () => null);
    };

    // Renomear (F2 or the row's menu): one question (PromptDialog).
    const renameRow = async (title, current, save) => {
        const name = ((await askText?.({ title, initial: current, placeholder: "Nome", ok: "Renomear" })) || "").trim();
        if (name && name !== current) save(name);
    };
    const renameClass = (k) => renameRow("Renomear a turma", k.name, (name) => keryx.entities.BibleSchoolClass.update(k.id, { name }).then(refresh).catch(fail));
    const renameStudent = (i) => renameRow("Renomear o aluno", cls.students[i].name, (name) => changeStudent(i, (s) => ({ ...s, name })));
    const renameMaterial = (m) => renameRow("Renomear o material", m.title, (title) => keryx.entities.BibleMaterial.update(m.id, { title }).then(refresh).catch(fail));
    // One question for one material or many (bulkActions.js, M5 = A): it
    // names them, warns about the setlists that use them, and their Setlist
    // items leave with them.
    const removeMany = (rows = picked) => deleteSeveral({ confirm: ask, say: c.say, entity: "BibleMaterial", kind: "material", rows })
        .then((gone) => { if (gone.length) refresh(); })
        .catch(fail);
    const removeMaterial = (m) => removeMany([m]);

    // The rows' menus and keys (audit C-72, as the console's lists): a right
    // click acts on the row under the pointer; on a focused row Delete asks
    // to take it out and F2 renames (gridNav.js rowKey).
    const classItems = (k) => [
        { label: "Dados da turma", icon: "edit", onSelect: () => { setClassId(k.id); setGroupOpen("school.turma", true, false); } },
        askText && menuItem("renomearPergunta", { onSelect: () => renameClass(k) }),
        menuItem("excluir", { label: "Excluir turma…", kbd: keyHint("delete"), onSelect: () => removeClass(k) }),
    ];
    const studentItems = (i) => [
        { label: isPresent(cls.students[i], today) ? "Desmarcar a presença de hoje" : "Marcar presença hoje", icon: "check", onSelect: () => togglePresence(i) },
        askText && menuItem("renomearPergunta", { onSelect: () => renameStudent(i) }),
        menuItem("tirar", { label: "Tirar da turma…", kbd: keyHint("delete"), onSelect: () => removeStudent(i) }),
    ];
    // A right click on a marked row, with others marked, acts on them all.
    const materialMenu = (e, m) => (ms.has(m.id) && picked.length > 1
        ? menu(e, { title: `${picked.length} materiais`, items: [menuItem("excluir", { kbd: keyHint("delete"), onSelect: () => removeMany() })] })
        : menu(e, { title: m.title, items: materialItems(m) }));
    const materialItems = (m) => [
        menuItem("porNaPrevia", { onSelect: () => prepare(m) }),
        onEditMaterial && menuItem("editar", { onSelect: () => onEditMaterial(m.id) }),
        askText && menuItem("renomearPergunta", { onSelect: () => renameMaterial(m) }),
        onAddToSetlist && menuItem("adicionarSetlist", { onSelect: () => onAddToSetlist(m) }),
        menuItem("excluir", { kbd: keyHint("delete"), onSelect: () => removeMaterial(m) }),
        menuItem("enviarAoAr", { air: true, onSelect: () => send(m) }),
    ];
    const rowKeys = (e, onDelete, onRename) => {
        const k = rowKey(e);
        if (!k) return;
        e.preventDefault();
        e.stopPropagation();
        if (k === "delete") onDelete();
        else if (askText) onRename();
    };
    // Turmas and materials are Rows: their keys come from the list around
    // them, by the focused row's data-row ("class:<id>", "material:<id>").
    const matList = useRef(null);
    const listKeys = (e) => {
        const [kind, id] = String(e.target.dataset?.row || "").split(":");
        const k = kind === "class" && classes.find((x) => x.id === id);
        const m = kind === "material" && materials.find((x) => x.id === id);
        if (k) rowKeys(e, () => removeClass(k), () => renameClass(k));
        else if (m) rowKeys(e, () => (picked.length ? removeMany() : removeMaterial(m)), () => renameMaterial(m));
    };

    // -- Materials ---------------------------------------------------------------
    // Editing is the Material page of THE window (MaterialView.jsx, Rodada
    // C fase c): "Novo material" and Editar push it, "← Escola bíblica"
    // comes back here, and its unsaved guard asks there.
    // One too long to go on air says so here: the console's Prévia, which
    // shows why, is behind this window.
    const prepare = (m) => { const st = stageFromMaterial(m, media); c.setPrev(st); if (st.blocked) c.say(st.blocked); };
    const send = (m) => { const st = stageFromMaterial(m, media); if (st.missing) { c.say(missingSay(st)); return; } onSend(st); };

    // Esc comes routed from the console (keys.js ESC_ORDER "window"):
    // nothing to guard here, it just leaves. Every other key is the
    // console's (Enter sends, ←/→ walk the slides, B, L, C).
    // Marked materials clear first (Esc once more leaves).
    if (escRef) escRef.current = (mode) => { if (mode === "esc" && (ms.count || ms.picking)) { ms.clear(); return; } onClose(mode === "all"); };

    const { cur, prev, locked, stamp } = c;
    // Built with a time fixed per prepared stage, never the ticking clock:
    // a new startedAt each second replayed the slide's transition (the
    // Prévia "pulsed"). A timer still counts (the renderer's own clock).
    const madeAt = useMemo(() => Date.now(), [prev]); // eslint-disable-line react-hooks/exhaustive-deps
    const pdoc = useMemo(() => previewDoc(prev, cur, madeAt, stamp), [prev, cur, madeAt, stamp]);
    const airId = liveStageId(cur);
    const stateOf = (m) => (!cur?.video && (airId === `material:${m.id}` || airId === `media:${m.id}`) ? "is-air" : prev?.id === `material:${m.id}` ? "is-prev" : "");
    // Under a video, a timer or an aviso the question is not what the class
    // sees: nothing here says it is on air, nor walks it (DEZ-331).
    const onScreens = seenContent(cur);
    // Revelar: the activity of the slide on air, a step at a time.
    const airSlide = onScreens ? currentSlide(onScreens) : null;
    const reveal = revealAction(airSlide?.activity, revealStep(cur?.content), activitySteps(airSlide));
    const doReveal = () => {
        if (locked) { c.say(LOCKED_SAY); return; }
        c.callOp("content.reveal", { step: reveal.to }).catch(() => {});
    };
    // The material's questions (or slides): the one on air, else the one in
    // the Prévia (a material of one slide has no list). A click goes to that
    // question on air, or picks where the Prévia starts (a double click
    // sends it from there).
    const airMaterial = onScreens?.ref?.materialId ? onScreens : null;
    const list = airMaterial?.slides.length > 1
        ? { air: true, title: airMaterial.title, slides: airMaterial.slides, index: airMaterial.index, type: materials.find((m) => m.id === airMaterial.ref.materialId)?.type }
        : prev?.lesson && prev.slides?.length > 1 ? { air: false, title: prev.title, slides: prev.slides, index: prev.index, type: materials.find((m) => `material:${m.id}` === prev.id)?.type } : null;
    const listName = { quiz: "Perguntas", truefalse: "Afirmações", blanks: "Frases", memorize: "Versículos", discussion: "Perguntas" }[list?.type] || "Slides";
    const pickSlide = (i) => (list.air ? c.goTo(i) : c.setPrev(stageAt(prev, i)));
    const sendSlide = (i) => { if (list.air) { c.goTo(i); return; } onSend(stageAt(prev, i)); };

    return (
        <>
            <WinBar title="Escola bíblica" />
            <div className="win-body">
            <div className="col" style={colTurmas.style}>
                <Panel title={<>Turmas <span className="kx-count">· {classes.length}</span></>} actions={<><IconBtn name="plus" small title="Nova turma" onClick={newClass} /></>} bodyStyle={{ display: "flex", flexDirection: "column" }}>
                    <div className="sv-scroll" onKeyDown={listKeys}>
                        {!classes.length && <Empty icon="user" title="Nenhuma turma">Crie uma turma com +. Os materiais funcionam mesmo sem turma.</Empty>}
                        {classes.map((k) => (
                            <Row key={k.id} icon="user" title={k.name} className={cls?.id === k.id ? "is-selected" : ""}
                                meta={[ageLabel(k.age_group), `${(k.students || []).length} alunos`, k.room, presentCount(k, today) ? `${presentCount(k, today)} presentes hoje` : ""].filter(Boolean).join(" · ")}
                                onClick={() => setClassId(k.id)} onContextMenu={(e) => menu(e, { title: k.name, items: classItems(k) })} dragProps={{ "data-row": `class:${k.id}` }} />
                        ))}
                        {cls && (
                            <>
                                <CfgGroup id="school.turma" title="Dados da turma" summary={[cls.teacher_name, cls.room].filter(Boolean).join(" · ")} defaultOpen={false}>
                                    <div className="frm sv-frm" key={cls.id}>
                                        <span className="k">Nome</span><TurmaField cls={cls} field="name" label="Nome da turma" onSave={saveClass} />
                                        <span className="k">Faixa</span>
                                        <select className="pl-input" value={cls.age_group || "adults"} onChange={(e) => saveClass({ age_group: e.target.value })} aria-label="Faixa etária">{AGE_GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                                        {[["teacher_name", "Professor"], ["assistant_name", "Auxiliar"], ["room", "Sala"], ["meeting_time", "Horário"], ["curriculum", "Currículo"]].map(([key, label]) => (
                                            <React.Fragment key={key}><span className="k">{label}</span><TurmaField cls={cls} field={key} label={label} onSave={saveClass} /></React.Fragment>
                                        ))}
                                        <span />
                                        <span><Btn small onClick={() => removeClass()}>Excluir turma…</Btn></span>
                                    </div>
                                </CfgGroup>
                                <div className="listhead"><span className="kx-section">Alunos <span className="kx-count">· {(cls.students || []).length} · {presentCount(cls, today)} presentes hoje</span></span></div>
                                {(cls.students || []).map((s, i) => (
                                    <div key={`${s.name}${i}`} className={`kx-row kx-row-1 kx-t sv-student ${isPresent(s, today) ? "is-here" : ""}`} role="button" tabIndex={0} onClick={() => togglePresence(i)} title="Clique marca ou desmarca a presença de hoje"
                                        onContextMenu={(e) => menu(e, { title: s.name, items: studentItems(i) })}
                                        onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); togglePresence(i); } else rowKeys(e, () => removeStudent(i), () => renameStudent(i)); }}>
                                        <span className="kx-glyph"><Icon name={isPresent(s, today) ? "check" : "dot"} /></span>
                                        <div className="kx-row-main"><div className="kx-row-title">{s.name}</div></div>
                                        <span className="kx-meta kx-hide-on-hover">{attendanceNote(s, today)}</span>
                                        <span className="kx-row-acts"><IconBtn name="x" small title="Tirar da turma…" onClick={(e) => { e.stopPropagation(); removeStudent(i); }} /></span>
                                    </div>
                                ))}
                                <div className="pl-pad"><Field icon="plus" value={student} onChange={setStudent} placeholder="Nome do aluno · Enter adiciona" onKeyDown={(e) => { if (e.key === "Enter") addStudent(); }} /></div>
                            </>
                        )}
                    </div>
                </Panel>
            </div>
            {colTurmas.split}
            <div className="col center sv-center">
                <Panel title={<>Materiais da lição <span className="kx-count">· {onlyClass && cls ? cls.name : "todas as turmas"}</span></>} actions={<>
                        {shown.length > 1 && <SelectManyBtn on={ms.picking} onToggle={ms.setPicking} />}
                        {cls && <Seg small label="Materiais de" value={onlyClass ? "turma" : "todos"} onChange={(v) => setOnlyClass(v === "turma")} options={[["turma", "Desta turma"], ["todos", "Todos"]]} />}
                        <IconBtn name="plus" small title="Novo material" onClick={() => onEditMaterial?.(null, onlyClass ? cls?.id : "")} />
                    </>} bodyStyle={{ display: "flex", flexDirection: "column" }}>
                        <SelBar count={picked.length} total={listedIds.length} onAll={ms.all} onClear={ms.clear}>
                            <Btn small onClick={() => removeMany()} title="Excluir os materiais marcados · Delete">Excluir…</Btn>
                        </SelBar>
                        <div ref={matList} className={`sv-scroll ${ms.picking ? "is-picking" : ""}`} onKeyDown={ms.keysFor(matList, (e) => { const took = ms.keyDown(e, { onDelete: () => removeMany() }); if (!took) listKeys(e); return took; })}>
                            {!shown.length && <Empty icon="book" title="Nenhum material">Use + para criar slides, um quiz, um texto, um vídeo ou uma imagem para a lição.</Empty>}
                            {lessons.map(([lesson, list]) => (
                                <React.Fragment key={lesson}>
                                    <div className="listhead"><span className="kx-section">{lesson}</span><span className="kx-count">&nbsp;· {list.length}</span></div>
                                    {list.map((m) => (
                                        <Row key={m.id} icon={materialIcon(m.type)} title={m.title} metaClass={noTextSay(m) ? "kx-warn" : ""} meta={noTextSay(m) || [materialMeta(m), !onlyClass && turmaOf(m, classes)?.name, m.description ? "tem notas" : ""].filter(Boolean).join(" · ")} state={`${stateOf(m)} ${ms.has(m.id) ? "is-marked" : ""}`}
                                            lead={ms.picking ? <RowMark /> : null}
                                            onClick={(e) => { if (!ms.click(m.id, e)) prepare(m); }} onDoubleClick={!dblSends() ? undefined : () => { if (!ms.picking) send(m); }} onContextMenu={(e) => materialMenu(e, m)} dragProps={{ "data-row": `material:${m.id}` }}
                                            actions={<>
                                                <Btn onClick={(e) => { e.stopPropagation(); onEditMaterial?.(m.id); }} aria-label={`Editar ${m.title}`}>Editar</Btn>
                                                {onAddToSetlist && <Btn onClick={(e) => { e.stopPropagation(); onAddToSetlist(m); }} title={labelOf("adicionarSetlist")} aria-label={`Adicionar ${m.title} à setlist`}>Setlist</Btn>}
                                                <Btn onClick={(e) => { e.stopPropagation(); send(m); }} title={`Enviar ao ar${dblWord(" · duplo clique")}`} aria-label={`Enviar ${m.title} ao ar`}>{labelOf("enviarAoAr")}</Btn>
                                            </>} />
                                    ))}
                                </React.Fragment>
                            ))}
                        </div>
                        <div className="listhead sv-hint"><span className="kx-meta">Um clique prepara na Prévia · {dblSends() ? "duplo clique ou Enter envia" : "Enter envia"} ao ar · nas atividades, Revelar ou → mostra a resposta.</span></div>
                    </Panel>
            </div>{/* the Material page (MaterialView.jsx) opens over this, "← Escola bíblica" */}
            {colMaterial.split}
            <div className="col" style={colMaterial.style}>
                <Panel title={<>Projetar <span className="kx-count">· o mesmo Programa e Prévia do console</span></>} bodyStyle={{ display: "flex", flexDirection: "column", overflow: "auto" }}>
                    <div className="sv-mons">
                        <Monitor state={locked ? "rh" : "air"} caption={captionOf(cur, locked ? "No ar · travado" : "No ar")} live={cur} logoUrl={logoUrl} motion />
                        <Monitor state={prev ? "prev" : ""} caption={prev ? `Prévia · ${prev.title}${prev.slides?.length > 1 ? ` · ${prev.index + 1}/${prev.slides.length}` : ""}` : "Prévia"} live={pdoc} logoUrl={logoUrl}>
                            {!prev && <div className="kx-screen-empty">Nada na prévia</div>}
                        </Monitor>
                    </div>
                    <div className="sv-send">
                        <Btn kind="prev" className="kx-btn-send" disabled={!prev || locked} onClick={() => onSend()} title={sendTip(locked)}>{SEND_LABEL}</Btn>
                        <IconBtn name="chevron-left" title="Slide anterior · ←" onClick={() => c.moveSlide(-1)} />
                        <IconBtn name="chevron-right" title="Próximo slide · →" onClick={() => c.moveSlide(1)} />
                        <span className="kx-meta">{reveal ? "→ revela · ← volta um passo" : "Enter envia · ←→ no ar"}</span>
                    </div>
                    {reveal && (
                        <div className="sv-reveal">
                            <Btn kind={reveal.done ? "" : "brand"} className="sv-reveal-btn" disabled={locked} onClick={doReveal} title={locked ? LOCKED_SAY : reveal.done ? "Volta ao começo, no mesmo slide" : "No mesmo slide · →"}><Icon name={reveal.done ? "undo" : "eye"} />{reveal.label}</Btn>
                        </div>
                    )}
                    {list && (
                        <div className="sv-qlist">
                            <div className="listhead"><span className="kx-section">{listName} <span className="kx-count">· {list.title} · {list.air ? "no ar" : "na prévia"}</span></span></div>
                            {list.slides.map((sl, i) => {
                                const note = list.air ? revealNote(sl.activity, revealStep(airMaterial, i), activitySteps(sl)) : "";
                                const here = i === list.index;
                                return (
                                    <div key={i} className={`kx-row kx-row-1 kx-t sv-qrow ${here ? (list.air ? "is-air" : "is-prev") : ""}`} role="button" tabIndex={0} title={list.air ? "Clique vai a este no ar" : `Clique escolhe por onde a Prévia começa${dblWord(" · duplo clique envia")}`}
                                        onClick={() => pickSlide(i)} onDoubleClick={!dblSends() ? undefined : () => sendSlide(i)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) { e.preventDefault(); e.stopPropagation(); pickSlide(i); } }}>
                                        <span className="sv-qn">{i + 1}</span>
                                        <div className="kx-row-main"><div className="kx-row-title">{sl.text || sl.label || "Imagem"}</div></div>
                                        {(note || (here && list.air)) && <span className="kx-meta">{[here && list.air ? "no ar" : "", note].filter(Boolean).join(" · ")}</span>}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    <div className="sv-notes"><TeacherNotes prev={prev} cur={cur} /></div>
                    <div className="kx-row kx-t sv-timer">
                        <span className="kx-glyph"><Icon name="clock" /></span>
                        <div className="kx-row-main"><div className="kx-row-title">Timer de discussão</div><div className="kx-row-meta">vai à Prévia como qualquer item</div></div>
                        <select className="pl-pick" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="Minutos">{[2, 3, 5, 10, 15].map((n) => <option key={n} value={n}>{n} min</option>)}</select>
                        <Btn small onClick={() => c.setPrev(stageFromTool("timer", { minutes, bell: true }))}>Pôr na prévia</Btn>
                    </div>
                </Panel>
            </div>
            </div>
        </>
    );
}
