# Keryx — Findings Register

| ID | Pass | Sev | Effort | Title | Location | Status |
|----|------|-----|--------|-------|----------|--------|
| ARCH-001 | 1 | P0 | S | Crashed/hung windows never recover; "Abrir" re-focuses the dead projector | electron/main.cjs:273; outputs-manager.cjs:198 | Fixed (PR #245) |
| ARCH-002 | 1 | P1 | S | Projector signal drop throws all outputs onto the operator's screen | outputs-manager.cjs:150; outputs.cjs:62 | Partly fixed; the rest is (0.2.39, main-start) |
| ARCH-003 | 1 | P1 | M | Unopenable DB stops Keryx at launch though backups exist | electron/main.cjs:284 | Open (waits for the owner's mark) |
| ARCH-004 | 1 | P2 | M | Slow sync work (DB, Bible search, backup) on the slide-relay thread | db/store.cjs:117; main.cjs:388 | Open (0.2.39, bible-sources) |
| ARCH-005 | 1 | P2 | S | Page with a failed first live read stays empty until next change | src/api/liveClient.js:52 | Fixed (first read retried, 2026-10-20) |
| ARCH-006 | 1 | P3 | M | No type checking on preload/main/page contract | electron/preload.cjs; data-ipc.cjs | Open (left out of 0.2.39: see 11) |
| ARCH-007 | 1 | P3 | M | Oversized files and leftovers (Console.jsx, CLAUDE.md 88 KB, supabase/) | src/pages/Console.jsx | Open (left out of 0.2.39: see 11) |
| ARCH-008 | 1 | P3 | S | Backups only at open/close | electron/system.cjs:165 | Open (left out of 0.2.39: see 11) |
| ARCH-009 | 1 | P3 | S | 15 unused Base44 entities + web-build leftovers (owner: delete) | base44/entities; syncScope.cjs | Open (left out of 0.2.39: see 11) |
| TEST-001 | 7* | P2 | S | `npm test` unquoted globs skip ~490/732 tests outside cmd.exe | package.json "test" | Open (0.2.39, tests-smoke) |
| TEST-002 | 7* | P3 | S | Flaky LAN test: fixed 100 ms sleep | electron/lan.test.cjs:112 | Open (0.2.39, lan-server) |

*Found during the test run; full write-up in pass 7.
| SEC-001 | 2 | P2 | M | LAN screens expose whole DB (team phones/emails, students) with no PIN by default; no Host check | electron/lan.cjs:52, 284, 400 | Open (0.2.39, lan-server) |
| SEC-002 | 2 | P2 | M | YouTube script runs in privileged app origin; no CSP | src/utils/youtube.js:50 | Open (left out of 0.2.39: see 11) |
| SEC-003 | 2 | P3 | M | Unsigned builds and updates | package.json build.win | Open (waits for the owner's mark) |
| SEC-004 | 2 | P3 | S | Electron fuses not set | package.json build | Open (left out of 0.2.39: see 11) |
| SEC-005 | 2 | P3 | S | Browser-side packages shipped as runtime deps; audit noise | package.json dependencies | Open (left out of 0.2.39: see 11) |
| SEC-006 | 2 | P3 | S | Remote code guessable slowly across rotating IPs | electron/lan.cjs:85 | Open (0.2.39, lan-server) |

## Audit of 2026-11-26 (passes 3, 4, 5 and the synthesis)

Severities are the ones reviewed in `08-backlog.md`; a pass report may rate a finding higher.

| ID | Pass | Sev | Effort | Title | Location | Status |
|----|------|-----|--------|-------|----------|--------|
| FUNC-001 | 3 | P1 | S | An edit made on air that changes the slide count shows the wrong slide | shared/live-state.mjs:797; src/pages/Console.jsx:598 | Fixed (PR #484) |
| FUNC-002 | 3 | P1 | S | YouTube offline (or one failed script load) is black and silent until the window reloads | src/utils/youtube.js:42 | Fixed (PR #484) |
| FUNC-003 | 3 | P1 | M | Undecodable videos pass the import door; a video that fails on air has no error path | src/lib/mediaImport.js:128; src/components/projection/LiveVideo.jsx:215 | Open (0.2.39, media-import) |
| FUNC-004 | 3 | P2 | M | Picture and sound play in two elements; lip sync never corrected on local windows (measure first) | shared/live-state.mjs:1368; LiveVideo.jsx:169 | Open (left out of 0.2.39: see 11) |
| FUNC-005 | 3 | P2 | S | "This video ended" carries no identity: the first window to finish takes it off every screen | src/components/projection/LiveMediaView.jsx:38; SoundEngine.jsx:60 | Open (0.2.39, song-end) |
| FUNC-006 | 3 | P3 | S | Esc during Tela preta/Logo lights the wallpaper; with nothing else on air there is no Desfazer | shared/live-state.mjs:1192; src/lib/console/restore.js:54 | Open (0.2.39, undo-restore) |
| FUNC-007 | 3 | P2 | S | Bible references: cross-chapter ranges and comma lists silently cut; English names unsupported | src/lib/console/quickRef.js:54; src/lib/bibleBooks.js:180 | Open (0.2.39, bible-sources) |
| FUNC-008 | 3 | P2 | S | Desfazer after Esc restarts videos from 0 (only the music keeps its position) | src/lib/console/restore.js:26 | Open (0.2.39, undo-restore) |
| FUNC-009 | 3 | P2 | S | Importing a cifra/ChordPro file drops its chords and part names | src/lib/songImport.js:50, 117 | Open (0.2.39, song-import) |
| FUNC-010 | 3 | P3 | S | Desfazer stays armed after something new goes on air | src/components/console/useConsole.js:449; Console.jsx:954 | Fixed (PR #484) |
| FUNC-011 | 3 | P3 | S | The sound engine gives up silently after 5 crashes a minute | electron/soundEngine.cjs:52 | Open (0.2.39, main-start) |
| FUNC-101 | 3 | P3 | S | shadcn folder (48 files), src/lib/utils.js and about 35 runtime deps unused, packed in the installer | src/components/ui/*; package.json:25 | Open (left out of 0.2.39: see 11) |
| FUNC-102 | 3 | P3 | M | OutputPref (designs, Recebe rules) still per computer though the content rule of G10 landed | electron/db/syncScope.cjs:40 | Open (left out of 0.2.39: see 11) |
| FUNC-103 | 3 | P3 | S | Live Setlist row menu cannot Duplicar or Desativar an item; Planejar can | src/components/console/Rundown.jsx:289 | Open (left out of 0.2.39: see 11) |
| FUNC-104 | 3 | P3 | M | Songs, avisos, media and Escola materials cannot be duplicated | src/components/console/Library.jsx:323 | Open (left out of 0.2.39: see 11) |
| FUNC-105 | 3 | P3 | S | Song.copyright imported but invisible; play_count/last_played_at write-only | src/lib/songImport.js:123; Console.jsx:633 | Open (0.2.39, store) |
| FUNC-106 | 3 | P3 | S | Fields with no reader or no writer (Service.templateId, ServiceTemplate.isDefault, BibleNote.highlight_color) | ServicePlanner.jsx:368; CultoSection.jsx:137 | Open (left out of 0.2.39: see 11) |
| FUNC-107 | 3 | P3 | S | Unused exports from retired features (deviceStyles pairing helpers, network/views) | src/lib/deviceStyles.js:82 | Open (left out of 0.2.39: see 11) |
| FUNC-108 | 3 | P3 | M | Verification still owed on real hardware (OBS transparency, ARA fallback, two-PC Drive, phones) | docs/checklist-pc-igreja.md:20 | Open (left out of 0.2.39: see 11) |
| PERF-001 | 4 | P1 | M | Biblioteca rebuilds every song's slides and every row on each console render | src/components/console/Library.jsx:334; useConsole.js:223 | Open (0.2.39, console-perf) |
| PERF-002 | 4 | P2 | S | Biblioteca search strips and lowercases all lyrics per keystroke | src/components/console/Library.jsx:192 | Open (0.2.39, console-perf) |
| PERF-003 | 4 | P2 | M | A song sent on air refetches the whole Song table in every window | src/pages/Console.jsx:633; useConsoleData.js:26 | Open (0.2.39, store) |
| PERF-004 | 4 | P2 | M | Whole live document (8 history items) to every window and phone per change | electron/live.cjs:55; data-ipc.cjs:328; lan.cjs:770 | Open (0.2.39, lan-server) |
| PERF-005 | 4 | P2 | S | Text fit measured 2–3× per slide change per renderer | src/components/screen/ScreenRenderer.jsx:391; useBoxFit.js:30 | Open (0.2.39, renderer) |
| PERF-006 | 4 | P2 | M | Detached panels and pages share the console's renderer process | src/pages/Console.jsx:341; detach.js:64 | Open (left out of 0.2.39: see 11) |
| PERF-007 | 4 | P2 | M | Every backup copies every installed Bible (VACUUM INTO, open and close) | electron/db/store.cjs:826; main.cjs:674 | Open (0.2.39, archive-backup) |
| PERF-008 | 4 | P2 | S | Poster, codec and PDF backfills run during the service, no idle guard | src/hooks/usePosterBackfill.js:27; usePagesBackfill.js:64 | Open (0.2.39, media-import) |
| PERF-009 | 4 | P3 | S | Output pages re-render every second unconditionally | src/pages/Projection.jsx:18 | Open (0.2.39, renderer) |
| PERF-010 | 4 | P3 | S | Startup serial before the console window; eager supabase-js require | electron/main.cjs:966, 1029 | Open (0.2.39, console-perf) |
| PERF-011 | 4 | P3 | S | 1.1 MB console chunk includes every THE-window page | src/components/console/WinPages.jsx:2 | Open (left out of 0.2.39: see 11) |
| PERF-012 | 4 | P3 | S | 395 kB stylesheet in every output and network screen; unused ui/ utilities | tailwind.config.js:4 | Open (left out of 0.2.39: see 11) |
| PERF-013 | 4 | P3 | S | 36 px backdrop blur of the Programa pill over a moving monitor | docs/design-system/components/bundle.css:645 | Open (left out of 0.2.39: see 11) |
| PERF-014 | 4 | P3 | S | Blurred video Fundo is a per-frame full-screen filter | src/components/screen/ScreenRenderer.jsx:258 | Open (0.2.39, renderer) |
| PERF-015 | 4 | P3 | S | GROUP BY over all Bible verses on main about once a minute | electron/main.cjs:842 | Open (0.2.39, console-perf) |
| PERF-016 | 4 | P3 | S | Online Bible chapter cache grows in localStorage without a bound | src/lib/bibleText.js:87 | Open (0.2.39, bible-sources) |
| PERF-017 | 4 | P3 | S | Song editor re-renders and re-fits every slide preview per keystroke | src/components/console/SongEditor.jsx:614 | Open (0.2.39, song-editor) |
| UX-001 | 5 | P2 | S | Stale "slide no ar" in the Prévia retargets the next song | stage.js:169; useConsole.js:383 | Fixed (PR #484) |
| UX-002 | 5 | P1 | S | Click in No ar / No ar tab wipes the prepared item | OnAirPanel.jsx:39; SlidesPanel.jsx:76 | Fixed (PR #484) |
| UX-003 | 5 | P2 | S | Tela preta/Logo dead while any popover/dialog is open | Console.jsx:931 | Fixed (PR #484) |
| UX-004 | 5 | P1 | S | Esc twice from a search field ends the air; fields keep focus | liveKeys.js:176; Library.jsx:301; QuickTools.jsx:53 | Fixed (PR #484) |
| UX-005 | 5 | P2 | S | Pedido/chat toast drops the Desfazer of Esc | toastQueue.js:35 | Fixed (PR #484) |
| UX-006 | 5 | P2 | M | Added items land at the end; reorder drag-only | useSetlistWrites.js:98,143 | Open (left out of 0.2.39: see 11) |
| UX-007 | 5 | P1 | M | 1366×768: Painel in tray, Setlist ~4 rows | layout.js:25; dock.js:676,700 | Partly fixed; the rest is (0.2.39, dock-panels) |
| UX-008 | 5 | P2 | S | No one-step undo of a wrong send | useConsole.js:379; Popovers.jsx:362 | Open (waits for the owner's mark) |
| UX-009 | 5 | P2 | S | Theme click changes the air; double-click applies first; no undo | themeActions.js:22; ThemeStrip.jsx:132 | Open (0.2.39, theme-screen-editors) |
| UX-010 | 5 | P2 | S | Atalhos/Primeiros passos call the selection green | keys.js:81; firstSteps.js:34 | Fixed (checked 2026-12-21) |
| UX-011 | 5 | P2 | S | L/C type in the Bíblia; key list silent | keys.js:126 | Open (0.2.39, console-keys) |
| UX-012 | 5 | P2 | S | Arrows move the hidden song under a video | useConsole.js:194 | Open (0.2.39, console-keys) |
| UX-013 | 5 | P2 | S | "Jo 3" leaves the console, no key back | Popovers.jsx:484; Console.jsx:808 | Open (waits for the owner's mark) |
| UX-014 | 5 | P2 | S | Culto activation: one click, all PCs, no undo | useActiveService.js:28 | Open (0.2.39, setlist-lists) |
| UX-015 | 5 | P2 | S | Biblioteca search has no keyboard path to send | Library.jsx:301; liveKeys.js:181 | Open (waits for the owner's mark) |
| UX-016 | 5 | P2 | S | Update popup can auto-restart with an aviso/logo on screen | updates.js:26; live-state.mjs:102 | Open (0.2.39, updates-quicktools) |
| UX-017 | 5 | P2 | S | Delete/Alt+↑↓/Ctrl+A hints dead after mouse click | Console.jsx:981; useRowStep.js:43 | Open (0.2.39, console-keys) |
| UX-018 | 5 | P2 | M | No key to jump to a slide/chorus | liveKeys.js:171 | Open (waits for the owner's mark) |
| UX-019 | 5 | P3 | S | Papel de parede door is a hover-only pencil | console.css:579; Layers.jsx:253 | Closed: the owner decided the present behaviour |
| UX-020 | 5 | P3 | S | Slides footer buttons change meaning after Esc | SlidesPanel.jsx:119 | Open (0.2.39, copy) |
| UX-021 | 5 | P3 | S | Aviso rápido preset × deletes without asking | QuickTools.jsx:47 | Open (0.2.39, updates-quicktools) |
| UX-022 | 8 | P2 | S | Keys typed right after "/" reach the live keys (B, L, C) until the search mounts | src/pages/Console.jsx:931, 962, 972 | Fixed (PR #484) |
| UX-023 | 8 | P2 | S | A direct send (search Ctrl+Enter) wipes another item prepared in the Prévia | src/components/console/useConsole.js:383 | Fixed (PR #484) |
| UX-024 | 8 | P3 | S | Planejar o culto shows clock times and "termina às" though the church plans order only | src/components/console/ServicePlanner.jsx:522 | Open (waits for the owner's mark) |
| UX-025 | 8 | P3 | S | Editor da tela, Palco, "No ar": the hidden video element's content shows behind the lyrics | src/components/console/editor/ScreenEditor.jsx | Fixed (checked 2026-12-21) |
| UX-101 | 5 | P2 | M | Click-again confirm instead of useConfirm (Trocar o código, Remover PIN, Importar/Restaurar) | settings/PhonesBlock.jsx:136; RedeSection.jsx:79; DadosSection.jsx:52 | Open (0.2.39, copy) |
| UX-102 | 5 | P2 | M | Editor da tela: autosaving Ajustes and a draft Desenho under one Cancelar/Salvar bar | editor/ScreenEditor.jsx:77, 654 | Open (0.2.39, theme-screen-editors) |
| UX-103 | 5 | P2 | M | Save model undeclared and different per page | ServicePlanner.jsx:161; SongEditor.jsx:513; NoticeEditor.jsx:162 | Open (waits for the owner's mark) |
| UX-104 | 5 | P2 | M | 13 raw input[type=color]; ColorPop only in the generators | editor/TextBar.jsx:86; ThemeEditor.jsx:371; NoticeEditor.jsx:201 | Open (left out of 0.2.39: see 11) |
| UX-105 | 5 | P2 | M | Screen editor picks backgrounds through an inline gallery, not the library | editor/ScreenEditor.jsx:462, 609 | Open (waits for the owner's mark) |
| UX-106 | 5 | P2 | S | "Conexões" is a menu group of 3 but a Configurações section of 1 (GERAR) | src/lib/console/settings.js:15; menuBar.js:161 | Partly fixed; the rest is (0.2.39, copy) |
| UX-107 | 5 | P2 | S | Primeiros passos step 2 ignores the shared Setlist and "Ativar o culto" | src/lib/console/firstSteps.js:26 | Open (0.2.39, copy) |
| UX-108 | 5 | P3 | S | Atalhos list short; stale "menu do logo, Atalhos do teclado" | settings/ConsoleSection.jsx:102; keys.js:56 | Open (0.2.39, copy) |
| UX-109 | 5 | P3 | S | Labels that open pages end in "…" against the label rule | ThemeStrip.jsx:92; Layers.jsx:328; MediaView.jsx:497 | Open (0.2.39, copy) |
| UX-110 | 5 | P3 | S | Copy-rule slips: Remover, "Tema sem nome" as caption, guardar/gravar | RedeSection.jsx:119; ThemeEditor.jsx:312; BibleSetupDialog.jsx:68 | Open (0.2.39, copy) |
| UX-111 | 5 | P3 | S | Renomear inline vs dialog vs "Renomear…" | MediaView.jsx:302; SchoolView.jsx:105; PhonesBlock.jsx:149 | Open (0.2.39, copy) |
| UX-112 | 5 | P3 | S | Buscar / Pesquisar / Procurar for the same search | MediaView.jsx:340; Library.jsx:301; ReportsView.jsx:81 | Open (0.2.39, copy) |
| UX-113 | 5 | P3 | S | Relatórios: Copiar has the save glyph; "salvo" toast before the dialog; no loading or error state | ReportsView.jsx:45 | Open (0.2.39, copy) |
| UX-114 | 5 | P3 | S | Raw number inputs instead of NumBox | editor/ScreenEditor.jsx:565; QuickTools.jsx:122 | Open (waits for the owner's mark) |
| UX-115 | 5 | P3 | S | "Equipe" names three different groups | ServicePlanner.jsx:509; CultoSection.jsx:153; PhonesBlock.jsx:37 | Open (waits for the owner's mark) |
| UX-116 | 5 | P3 | S | Phone: stale "código da igreja" / "Tela de Início" | network/remote/MoreTab.jsx:61 | Open (0.2.39, phone-pages) |
| UX-117 | 5 | P3 | S | Canned alert/timer presets deleted with no question | QuickTools.jsx:47 | Merged → UX-021 |
| UX-118 | 5 | P3 | S | Console section hint contradiction (church pref vs "deste computador") | settings/ConsoleSection.jsx:55; Console.jsx:446 | Open (0.2.39, copy) |

## Audit of 2026-12-21 (`11-auditoria-2026-12.md`; details in `11-achados.md`)

The severity is the one the reviewers settled on. A row that waits for the owner's mark is a change of look or a choice of his.

| ID | Pass | Sev | Effort | Title | Location | Status |
|----|------|-----|--------|-------|----------|--------|
| DEZ-001 | 11 | P1 | M | The song's Fim takes off whatever the operator put over the song, and lifts Tela preta or the Logo by itself | src/components/console/useConsole.js:519 | Open (0.2.39, song-end) |
| DEZ-002 | 11 | P1 | S | Opening KERYX with Autoplay on can put the next Setlist item on the projector by itself | shared/live-state.mjs:1258 | Open (0.2.39, autoplay) |
| DEZ-003 | 11 | P1 | S | Autoplay lifts Tela preta or the Logo and replaces a verse or aviso the operator put over the item | src/lib/console/autoplay.js:136 | Open (waits for the owner's mark) |
| DEZ-004 | 11 | P1 | S | Editing a song prepared or on air drops the chosen playback version: the wrong key plays, and the letra automática and Fim stop | src/pages/Console.jsx:654 | Open (0.2.39, send-chain) |
| DEZ-005 | 11 | P2 | S | Autoplay never moves on after a song played in a version that is not the default | src/lib/console/autoplay.js:77 | Open (0.2.39, autoplay) |
| DEZ-008 | 11 | P2 | S | Desfazer after an accidental Esc puts a countdown back at its full length, a stopwatch at zero and a paused letra automática running | src/lib/console/restore.js:18 | Open (0.2.39, undo-restore) |
| DEZ-009 | 11 | P2 | S | 'Voltar' after a passage puts the song back over the Bíblia theme's background | src/lib/console/stage.js:191 | Open (0.2.39, undo-restore) |
| DEZ-010 | 11 | P2 | M | While someone trains, the real screens lose the letra automática and the songs' and files' Fim | src/components/console/useConsole.js:336 | Open (0.2.39, training) |
| DEZ-011 | 11 | P2 | S | A culto or papel de parede chosen during Treino never becomes the real Fundo padrão | src/pages/Console.jsx:611 | Open (0.2.39, training) |
| DEZ-012 | 11 | P2 | S | With Autoplay on, a song sent again from the Biblioteca or the search is replaced by the next item after 5 seconds | src/lib/console/autoplay.js:120 | Open (0.2.39, autoplay) |
| DEZ-013 | 11 | P3 | S | Autoplay's countdown is dropped, with no word, when a background music list changes track during the pause | src/lib/console/autoplay.js:145 | Open (0.2.39, autoplay) |
| DEZ-014 | 11 | P2 | S | Desfazer and 'Voltar ao anterior' play a cut video from 0:00, showing the part cut off by its Início | src/lib/console/restore.js:16 | Open (0.2.39, undo-restore) |
| DEZ-015 | 11 | P3 | S | The palette's 'Voltar 10 segundos' seeks before the song's Início | src/pages/Console.jsx:1646 | Open (0.2.39, aviso-sound) |
| DEZ-016 | 11 | P3 | S | A list made only of YouTube links that cannot play spins forever | shared/live-state.mjs:928 | Open (0.2.39, song-end) |
| DEZ-017 | 11 | P1 | S | One-click "Enviar ao ar" leaves the sent item in the Prévia and discards the song prepared next | src/components/console/useConsole.js:415 | Open (0.2.39, send-chain) |
| DEZ-018 | 11 | P1 | S | With "Editar este slide…" open and no text box focused, Esc ends the projection and typed letters act on the air | src/components/console/SlideEditPop.jsx:90 | Open (0.2.39, console-keys) |
| DEZ-021 | 11 | P2 | S | A slow Bible chapter asked from the search replaces what was prepared meanwhile, or goes on air late over it | src/pages/Console.jsx:935 | Open (0.2.39, send-chain) |
| DEZ-022 | 11 | P3 | S | A toast that takes the place of one under the pointer or the focus never leaves and holds back the next ones | src/components/console/useConsole.js:129 | Open (0.2.39, updates-quicktools) |
| DEZ-024 | 11 | P2 | S | "Instalar e reiniciar" (and the automatic 5 s countdown) throws away unsaved edits in open editors without asking | electron/main.cjs:330 | Open (0.2.39, main-start) |
| DEZ-026 | 11 | P2 | S | If settings.json cannot be written, the console's X closes the console without asking and leaves KERYX running with no way back in | electron/main.cjs:483 | Open (0.2.39, main-start) |
| DEZ-030 | 11 | P2 | S | After three crashes in a minute the console stays blank and the only warning goes to the bell inside the dead console | electron/main.cjs:212 | Open (waits for the owner's mark) |
| DEZ-031 | 11 | P2 | S | The opening window giving up after 60 s quits KERYX during a slow start | electron/splash.cjs:103 | Open (0.2.39, main-start) |
| DEZ-032 | 11 | P2 | S | With only network screens in use nothing keeps the PC awake | electron/outputs-manager.cjs:122 | Open (not proved; main-start checks it) |
| DEZ-033 | 11 | P2 | S | Closing KERYX with two detached editors unsaved can drop the second one's changes without asking | electron/closeGuard.cjs:76 | Open (0.2.39, main-start) |
| DEZ-035 | 11 | P3 | S | "Exportar vídeo com a letra" is not stopped when KERYX closes: ffmpeg goes on alone and its files stay | electron/main.cjs:1066 | Open (0.2.39, main-start) |
| DEZ-036 | 11 | P3 | S | After a crash, outputs opened in the last seconds do not come back: the marker is written only every 15 s and starts empty | electron/runMarker.cjs:104 | Open (0.2.39, main-start) |
| DEZ-037 | 11 | P0 | S | An import or restore that was never confirmed, or that KERYX said was not applied, is swapped in at a later launch | electron/archive.cjs:251 | Open (0.2.39, archive-backup) |
| DEZ-038 | 11 | P1 | M | Sending a song on air writes its whole row, so an offline church PC erases lyric edits made on another computer | src/pages/Console.jsx:729 | Open (0.2.39, store) |
| DEZ-039 | 11 | P1 | M | "Juntar em uma" deletes the copy that has the chords, marks or playback without saying so | shared/syncDuplicates.mjs:18 | Open (0.2.39, sync) |
| DEZ-040 | 11 | P1 | S | A failed write to settings.json at start leaves only the opening window: no console, no outputs, no message | electron/main.cjs:530 | Open (0.2.39, main-start) |
| DEZ-041 | 11 | P2 | S | An unreadable settings.json is treated as empty and overwritten, losing outputs, backup folder, pairings and accounts | electron/settings.cjs:12 | Open (0.2.39, main-start) |
| DEZ-042 | 11 | P3 | S | Restoring a before-import copy loses its latest changes, because only the .db is copied and its -wal is left behind | electron/archive.cjs:213 | Open (not proved; archive-backup checks it) |
| DEZ-044 | 11 | P2 | S | Exportar tudo waits forever when one media file cannot be read | electron/archive.cjs:81 | Open (0.2.39, archive-backup) |
| DEZ-045 | 11 | P2 | S | With the disk full, every save fails with "cannot rollback - no transaction is active" instead of the real reason | electron/db/store.cjs:433 | Open (0.2.39, store) |
| DEZ-046 | 11 | P2 | S | Restoring a backup file marked read-only leaves KERYX unable to open | electron/archive.cjs:213 | Open (0.2.39, archive-backup) |
| DEZ-047 | 11 | P2 | S | "Restaurar de um arquivo…" asks about the wrong day, because the date pattern lost its backslashes | electron/system.cjs:368 | Open (0.2.39, archive-backup) |
| DEZ-049 | 11 | P2 | S | A computer whose clock is behind another's silently loses its edits and deletes everywhere else | electron/db/store.cjs:271 | Open (0.2.39, store) |
| DEZ-050 | 11 | P1 | M | One file Drive will not take (account full) stops the whole sync, texts and receiving included | electron/sync.cjs:398 | Open (0.2.39, sync) |
| DEZ-051 | 11 | P1 | M | Text waits behind videos in both directions, and an interrupted upload starts from zero after KERYX closes | electron/sync.cjs:396 | Open (0.2.39, sync) |
| DEZ-052 | 11 | P2 | M | Adding or dragging a Setlist item brings back an item just removed on another computer and undoes its notes and singer | src/components/console/useSetlistWrites.js:152 | Open (0.2.39, setlist-lists) |
| DEZ-053 | 11 | P1 | M | "Voltar todos" loses what this computer created after the backup and removes it from Drive, though the dialog says it stays | electron/sync.cjs:373 | Open (0.2.39, sync) |
| DEZ-054 | 11 | P2 | S | Answering the Bible question on a new computer changes the church's Bible version on every computer | src/components/console/BibleSetupDialog.jsx:63 | Open (0.2.39, bible-sources) |
| DEZ-055 | 11 | P3 | S | Joining the two shared Setlists can leave an item in a list no computer shows | src/pages/Console.jsx:557 | Open (0.2.39, setlist-lists) |
| DEZ-056 | 11 | P3 | S | A church preference cleared while signed out never reaches the other computers after signing in again | electron/db/store.cjs:651 | Open (0.2.39, store) |
| DEZ-057 | 11 | P1 | S | Every media request the browser aborts leaks an open file in the main process; at the limit no media loads any more | electron/server.cjs:71 | Open (0.2.39, lan-server) |
| DEZ-058 | 11 | P1 | S | The phone's "Próximo item · <title>" can send a different item from the one it names | src/components/network/remote/liveParts.jsx:33 | Open (0.2.39, phone-pages) |
| DEZ-059 | 11 | P2 | M | A passage sent from the phone still goes on air after the phone was told "Não sei se foi", even after Encerrar | src/lib/console/remoteRunner.js:206 | Open (0.2.39, phone-pages) |
| DEZ-060 | 11 | P2 | S | A slow command from one phone holds the slides of every other phone, and the taps that timed out still run later | src/lib/console/remoteRunner.js:490 | Open (0.2.39, phone-pages) |
| DEZ-061 | 11 | P2 | S | A TV or tablet on the network keeps the last slide with no warning when its link dies silently | src/api/backends/network.js:99 | Open (0.2.39, network-pages) |
| DEZ-062 | 11 | P2 | S | "Liberar no firewall…" cannot work when Windows itself made the Block rules | electron/firewall.cjs:58 | Open (0.2.39, lan-server) |
| DEZ-063 | 11 | P2 | S | A phone paired by QR as Controle cannot come back from the Equipe without a code it never had | electron/lan.cjs:460 | Open (0.2.39, lan-server) |
| DEZ-064 | 11 | P2 | S | A second pedido for the same song with another singer is dropped while the phone says it was sent | src/lib/console/remote.js:347 | Open (0.2.39, phone-pages) |
| DEZ-065 | 11 | P3 | S | Importing or syncing many songs at once disconnects every screen and phone on the network | electron/lan.cjs:280 | Open (0.2.39, lan-server) |
| DEZ-066 | 11 | P3 | S | A new PIN does not disconnect the screens already watching, although the page says it will | electron/network.cjs:199 | Open (0.2.39, lan-server) |
| DEZ-067 | 11 | P3 | S | During Treinar o culto the phones mark the practised item as "no ar" | src/components/console/useRemote.js:31 | Open (0.2.39, phone-pages) |
| DEZ-068 | 11 | P3 | S | The phone's Desfazer runs whatever undo the console's toast holds, not the phone's Encerrar | src/components/console/useRemote.js:41 | Open (0.2.39, phone-pages) |
| DEZ-069 | 11 | P3 | S | The phone previews an aviso pronto cut at 80 characters but the whole text goes on the screens | src/components/network/remote/liveParts.jsx:131 | Open (0.2.39, phone-pages) |
| DEZ-070 | 11 | P3 | S | The phone's Setlist does not come back to the item on air when its tab is opened again | src/components/network/remote/SetlistTab.jsx:33 | Open (0.2.39, phone-pages) |
| DEZ-071 | 11 | P3 | S | On the phone, a row or passage added once stays "Na setlist" and cannot be added again | src/components/network/remote/MediaTab.jsx:160 | Open (0.2.39, phone-pages) |
| DEZ-073 | 11 | P1 | S | GERAR attachments never reach the Mídia: main hands gerarFiles importMedia's { data: { fileName } } where it expects { fileName } | electron/gerarFiles.cjs:69 | Open (0.2.39, gerar) |
| DEZ-074 | 11 | P1 | S | A .keryx package from another church can run its own HTML/JS with the full KERYX bridge through "Abrir no YouTube" | src/components/console/MediaView.jsx:86 | Open (0.2.39, untrusted-rows) |
| DEZ-075 | 11 | P2 | S | GERAR chat messages are lost for good when a Realtime message moves the cursor past ones not yet fetched | electron/gerarInbox.cjs:160 | Open (0.2.39, gerar) |
| DEZ-076 | 11 | P2 | S | A GERAR attachment whose download is cut mid-way is marked done and never retried | electron/gerarFiles.cjs:92 | Open (0.2.39, gerar) |
| DEZ-078 | 11 | P3 | S | Outbox drop() also removes a later identical entry: Atendido, Desfazer, Atendido offline ends as "in_review" in the GERAR | electron/gerarOutbox.cjs:50 | Open (0.2.39, gerar) |
| DEZ-079 | 11 | P3 | S | Desconectar (or a new code) while a GERAR request is on its way writes the old session back | electron/gerarLink.cjs:193 | Open (0.2.39, gerar) |
| DEZ-080 | 11 | P3 | S | Connecting again with a new GERAR code drops the pending attachments and the chat sent meanwhile | electron/gerarLink.cjs:289 | Open (0.2.39, gerar) |
| DEZ-081 | 11 | P2 | S | A chat reply the GERAR refuses is thrown away but its bubble says "esperando para ir ao GERAR" forever | electron/gerarOutbox.cjs:99 | Open (0.2.39, gerar) |
| DEZ-082 | 11 | P3 | S | A file from the GERAR handed to a console that is not answering is marked done, leaving an orphan file and no Media row | electron/gerarFiles.cjs:90 | Open (0.2.39, gerar) |
| DEZ-083 | 11 | P3 | S | The GERAR's 60 s catch-up stops for as long as an attachment is downloading, and a stalled download never ends | electron/gerarInbox.cjs:199 | Open (0.2.39, gerar) |
| DEZ-084 | 11 | P3 | S | The GERAR catch-up reads only the oldest 200 active requests, already imported ones included | electron/gerarInbox.cjs:173 | Open (0.2.39, gerar) |
| DEZ-085 | 11 | P3 | S | The relato function's daily limit is skipped by leaving out the install id | supabase/functions/relato/index.ts:99 | Open (0.2.39, aviso-sound) |
| DEZ-086 | 11 | P1 | S | A JSON or .keryx song with a malformed `slides` is accepted as ready and then crashes the whole console, on every synced computer | src/lib/songImport.js:137 | Open (0.2.39, untrusted-rows) |
| DEZ-087 | 11 | P1 | S | Importing a .txt or cifra silently drops the first verse when it has no label | src/lib/songImport.js:73 | Open (0.2.39, song-import) |
| DEZ-088 | 11 | P2 | S | A ChordPro file whose stanzas are separated only by blank lines becomes one giant slide | src/lib/songImport.js:49 | Open (0.2.39, song-import) |
| DEZ-089 | 11 | P2 | S | "Só as letras" carries the playback address, marks and usage: on another computer the song goes on air with no lyrics on screen | src/lib/keryxPackage.js:215 | Open (0.2.39, untrusted-rows) |
| DEZ-090 | 11 | P2 | S | Exportar vídeo com a letra: Cancelar deletes the video that was already there, and a failure leaves a broken MP4 under the final name | electron/lyricVideo.cjs:237 | Open (0.2.39, media-import) |
| DEZ-091 | 11 | P3 | S | Reinstalling or replacing a Bible deletes the working edition before the new one is written | electron/bible.cjs:162 | Open (0.2.39, bible-sources) |
| DEZ-092 | 11 | P2 | S | A .keryx of songs loses the playback's versions and brings the wrong key when the song names a version that is not the default | src/lib/keryxPackage.js:407 | Open (0.2.39, untrusted-rows) |
| DEZ-093 | 11 | P3 | S | Cancelar o download of a YouTube video does nothing while it is being saved | electron/youtube.cjs:426 | Open (0.2.39, media-import) |
| DEZ-094 | 11 | P3 | S | Half-copied media and downloads are never cleaned up after a crash or a quit | electron/mediaImport.cjs:124 | Open (0.2.39, archive-backup) |
| DEZ-095 | 11 | P3 | M | A PDF that fails on a page leaves all its earlier pages in the media folder, once per attempt | src/lib/pdfPagesCapture.js:79 | Open (0.2.39, media-import) |
| DEZ-096 | 11 | P0 | S | Tela preta and Logo do not cover a clip on the video channel: the congregation keeps seeing the video while the console shows black | src/components/projection/TabletVideoReceiver.jsx:26 | Open (0.2.39, clip-cover) |
| DEZ-097 | 11 | P1 | S | The Aviso rápido is hidden behind a clip on Projeção and Letras, while the Programa shows it | src/components/projection/TabletVideoReceiver.jsx:27 | Open (0.2.39, clip-cover) |
| DEZ-098 | 11 | P1 | S | What an output receives is ignored by the video channel: a Projeção set not to receive videos or YouTube still shows the clip full screen | src/components/projection/TabletVideoReceiver.jsx:18 | Open (0.2.39, clip-cover) |
| DEZ-099 | 11 | P1 | M | A verse, a song, an aviso or a timer sent over a clip on the video channel never reaches the projector | src/components/console/useConsole.js:437 | Open (0.2.39, clip-cover) |
| DEZ-100 | 11 | P2 | S | Playing the same file again after it ended gives 2 seconds of silence or a frozen frame, then starts 2 seconds in | shared/live-state.mjs:1405 | Open (0.2.39, song-end) |
| DEZ-101 | 11 | P2 | S | Tela preta and Logo cut the sound of a video on the projector, although the buttons say the sound goes on | src/lib/soundPlan.js:37 | Open (0.2.39, clip-cover) |
| DEZ-102 | 11 | P2 | S | A YouTube script that fails to load in any one output window takes the video off every screen | src/components/projection/LiveVideo.jsx:344 | Open (0.2.39, clip-cover) |
| DEZ-103 | 11 | P2 | S | With a theme that has a text band or block, an empty box stays on screen during the introduction and in [Ministração] or [Instrumental] | src/components/screen/ScreenRenderer.jsx:521 | Open (0.2.39, renderer) |
| DEZ-105 | 11 | P3 | S | After a change to what a screen receives, the next Esc flashes the old content on it for the length of the fade | src/lib/exitFade.js:82 | Open (0.2.39, clip-cover) |
| DEZ-106 | 11 | P2 | S | Dragging a width handle in the Editor de temas also changes the alignment and moves the text up or down | src/components/editor/ThemeEditor.jsx:361 | Open (0.2.39, theme-screen-editors) |
| DEZ-107 | 11 | P2 | M | A screen's own theme mixes with the theme on air: its factory choices never win | src/lib/outputPrefs.js:501 | Open (0.2.39, renderer) |
| DEZ-108 | 11 | P2 | S | The Editor de temas' canvas ignores the picture's own library settings, so the theme goes on air darker, lighter, blurred or fitted differently | src/components/editor/ThemeEditor.jsx:273 | Open (0.2.39, theme-screen-editors) |
| DEZ-109 | 11 | P2 | S | Clicking a theme, or Camadas > Restaurar, drops the size step of the song on air | src/components/console/themeActions.js:39 | Open (0.2.39, theme-screen-editors) |
| DEZ-110 | 11 | P2 | S | With a passage or a Texto on air, Camadas compares, edits and restores with the songs' theme | src/components/console/Layers.jsx:80 | Open (0.2.39, theme-screen-editors) |
| DEZ-111 | 11 | P2 | M | A Palco or Pastor switch turned off while the drawing has unsaved changes comes back on when the screen is saved | src/components/editor/ScreenEditor.jsx:202 | Open (0.2.39, theme-screen-editors) |
| DEZ-112 | 11 | P2 | S | A theme with Faixa shrinks songs too soon, and with a larger Margem the band does not reach the edges | src/components/screen/ScreenRenderer.jsx:341 | Open (0.2.39, renderer) |
| DEZ-113 | 11 | P2 | S | Tela ociosa: the last change is lost when the page closes right after it | src/components/editor/IdleEditor.jsx:43 | Open (0.2.39, theme-screen-editors) |
| DEZ-114 | 11 | P3 | S | "Por que está assim?" says the screen shows the papel de parede when it goes black or to the logo | src/lib/console/lookExplain.js:34 | Open (0.2.39, theme-screen-editors) |
| DEZ-115 | 11 | P3 | S | Saving a theme says nothing on air changes, but a screen that uses it as its own theme changes at once | src/components/editor/ThemeEditor.jsx:161 | Open (0.2.39, theme-screen-editors) |
| DEZ-116 | 11 | P3 | S | Próximos da Setlist set to 0 items still draws one | src/lib/layouts.js:535 | Open (0.2.39, theme-screen-editors) |
| DEZ-117 | 11 | P3 | S | Opacidade da caixa at 0 % shows 55 % in the slider and the summary | src/components/editor/ThemeEditor.jsx:462 | Open (0.2.39, theme-screen-editors) |
| DEZ-118 | 11 | P3 | S | The Adicionar list describes the slide progress as red dots | src/lib/layoutEditor.js:30 | Open (0.2.39, theme-screen-editors) |
| DEZ-119 | 11 | P1 | S | The Corte group (Início, Fim, Fade) of Editar vídeo and Marcar os tempos collapses to 0×0 and takes no clicks: a class name reused by the new ruler triangles | src/components/console/console.css:2979 | Open (0.2.39, css-console) |
| DEZ-120 | 11 | P2 | S | "De outra gravação da Mídia…" cannot use a recording that is outside the first 60 rows: the click does nothing and no reason is given | src/components/console/AlignDialog.jsx:33 | Open (0.2.39, timing-page) |
| DEZ-121 | 11 | P2 | M | Swapping the file twice attributes the marks to the wrong recording, so the adjustment maps them from a file they were never made on | src/components/console/SyncView.jsx:487 | Open (0.2.39, timing-page) |
| DEZ-122 | 11 | P2 | S | Inserting a part, or Ctrl+Z, while the adjustment runs does not cancel it: the late result lands on other lines or overwrites the undo | src/components/console/SyncView.jsx:858 | Open (0.2.39, timing-page) |
| DEZ-123 | 11 | P2 | S | "As duas gravações não batem, as marcas ficaram onde estavam" is untrue when the match is poor but above 10 %: the marks were moved | src/components/console/SyncView.jsx:1180 | Open (0.2.39, timing-page) |
| DEZ-124 | 11 | P3 | S | The cuts' band counts every cut of the file, but "Usar os cortes" uses only those between the Início and the Fim | src/components/console/VideoCuts.jsx:120 | Open (0.2.39, timing-page) |
| DEZ-126 | 11 | P3 | S | Salvar in the "Todos os slides marcados" note skips the guard that keeps unreviewed dashed marks from being saved | src/components/console/SyncView.jsx:1104 | Open (0.2.39, timing-page) |
| DEZ-127 | 11 | P3 | S | The local draft is deleted while the dashed marks are being reviewed, so a crash then loses all the unsaved work of the page | src/components/console/SyncView.jsx:204 | Open (0.2.39, timing-page) |
| DEZ-128 | 11 | P3 | S | Closing the page or unlinking the media leaves the adjustment running in the background | src/components/console/SyncView.jsx:286 | Open (0.2.39, timing-page) |
| DEZ-129 | 11 | P3 | M | Any Mídia file can be the reference with no size limit, and the last two decoded files stay in memory for the console's whole life | src/components/console/marksAlignClient.js:10 | Open (0.2.39, media-import) |
| DEZ-130 | 11 | P1 | M | Editor de música can never save once the song went on air (or was touched elsewhere) while it had unsaved changes | src/components/console/SongEditor.jsx:383 | Open (0.2.39, song-editor) |
| DEZ-131 | 11 | P1 | S | A song whose playback file is gone or still syncing cannot go on air at all, not even its lyrics | src/lib/console/stage.js:31 | Open (0.2.39, files-missing) |
| DEZ-132 | 11 | P1 | S | "Revelar por linha" on a theme with degradê letters leaves the lyrics invisible on the projector while the Prévia shows them | src/components/screen/ScreenRenderer.jsx:320 | Open (0.2.39, renderer) |
| DEZ-135 | 11 | P2 | S | Pronto para o culto reports '1 arquivo faltando' for a playback that is on disk, because the probe for old files never runs | src/components/console/useConsoleData.js:133 | Open (0.2.39, files-missing) |
| DEZ-136 | 11 | P2 | S | The new lyric transitions do not play on the outputs when Windows animations are off | src/components/screen/screen.css:91 | Open (0.2.39, renderer) |
| DEZ-137 | 11 | P2 | S | The new lyric transitions change the theme's text look for as long as the slide is up | src/components/screen/screen.css:80 | Open (0.2.39, renderer) |
| DEZ-138 | 11 | P2 | M | After a crash in the service the unsaved lyric draft is silently not offered back if the song was played meanwhile | src/components/console/useDraftRecovery.jsx:19 | Open (0.2.39, song-editor) |
| DEZ-139 | 11 | P3 | S | A timeline draft made after swapping the file is never offered back | src/components/console/MediaEditor.jsx:241 | Open (0.2.39, form-editors) |
| DEZ-141 | 11 | P3 | S | Destacar em janela on the timeline inside the Editor de música closes the timeline instead, and pops a window later | src/components/console/SongEditor.jsx:450 | Open (0.2.39, song-editor) |
| DEZ-142 | 11 | P3 | S | Marks discarded in the timeline can come back as a recovered draft of the song | src/components/console/SongEditor.jsx:450 | Open (0.2.39, song-editor) |
| DEZ-143 | 11 | P3 | S | The pedido toast sends the operator to 'Ver › Painel', but no control on screen is called Ver any more | src/components/console/usePedidos.js:56 | Open (waits for the owner's mark) |
| DEZ-145 | 11 | P3 | S | The Programa's pill and top bar no longer follow the owner's recorded decisions, and CLAUDE.md was not updated | src/components/console/console.css:271 | Open (waits for the owner's mark) |
| DEZ-147 | 11 | P2 | S | 'Juntar como versões' changes the version that existing Setlist items play | src/components/console/MediaTakes.jsx:130 | Open (0.2.39, media-takes) |
| DEZ-148 | 11 | P2 | M | 'Separar versão' silently changes what the Setlist items that picked it play | src/components/console/MediaTakes.jsx:98 | Open (0.2.39, media-takes) |
| DEZ-149 | 11 | P2 | S | 'Tirar da mídia…' on a version does not say which Setlist items use it; they fall back to another key with no sign | src/components/console/MediaTakes.jsx:89 | Open (0.2.39, media-takes) |
| DEZ-150 | 11 | P2 | S | 'Juntar como versões' deletes Mídia rows that culto templates and pedidos still point at | src/components/console/MediaTakes.jsx:124 | Open (0.2.39, media-takes) |
| DEZ-151 | 11 | P2 | S | 'Verificar tudo' checks the default file, not the version the Setlist item picked | src/components/console/VerifyView.jsx:65 | Open (0.2.39, files-missing) |
| DEZ-152 | 11 | P2 | S | A malformed 'takes' list in a .keryx package makes the console throw on every render | src/components/console/useConsoleData.js:72 | Open (0.2.39, untrusted-rows) |
| DEZ-153 | 11 | P3 | S | A King James Atualizada file named BKJA is taken for the BKJ 1611 | src/lib/console/bibleRows.js:58 | Open (0.2.39, bible-sources) |
| DEZ-154 | 11 | P3 | S | A file that is already a version of a playback enters the Mídia again without the 'Já está na Mídia' question | src/lib/mediaRepeats.js:21 | Open (0.2.39, media-takes) |
| DEZ-155 | 11 | P3 | S | A training window stays open and stuck after the console reloads | src/pages/Console.jsx:175 | Open (0.2.39, training) |
| DEZ-157 | 11 | P2 | S | A video put in an aviso's Sequência from the computer is cut after 5 seconds on the screens, with no way to change it | src/components/console/NoticeEditor.jsx:127 | Open (0.2.39, form-editors) |
| DEZ-158 | 11 | P2 | S | Planejar o culto writes old values back over changes made in another window or computer | src/components/console/ServicePlanner.jsx:283 | Open (0.2.39, planner) |
| DEZ-159 | 11 | P2 | S | Saving an aviso overwrites every field with what was loaded when its editor opened, with no warning | src/components/console/NoticeEditor.jsx:83 | Open (0.2.39, form-editors) |
| DEZ-160 | 11 | P2 | S | Adicionar rápido silently adds the first of two songs with the same title | src/lib/console/plannerAdd.js:44 | Open (0.2.39, planner) |
| DEZ-161 | 11 | P3 | S | A passage still being fetched is added against an old copy of the setlist | src/components/console/ServicePlanner.jsx:378 | Open (0.2.39, planner) |
| DEZ-162 | 11 | P2 | S | A duration cannot be cleared, and one KERYX cannot read is ignored while it says "Música salva." | src/components/console/ServicePlanner.jsx:712 | Open (0.2.39, planner) |
| DEZ-163 | 11 | P3 | S | Adicionar › Timer turns "10 min", "5:30" or "2,5" into a 5 minute timer | src/components/console/ServicePlanner.jsx:538 | Open (0.2.39, planner) |
| DEZ-164 | 11 | P3 | S | Aviso sequence: files added while another is still being copied are lost when the copy ends | src/components/console/NoticeEditor.jsx:127 | Open (0.2.39, form-editors) |
| DEZ-165 | 11 | P2 | S | An aviso sequence with a single video plays once and stays frozen on its last frame | src/components/screen/ScreenRenderer.jsx:622 | Open (0.2.39, renderer) |
| DEZ-166 | 11 | P2 | M | Por tempo: a slide's own seconds move to another slide when a stanza is added or removed above it | src/components/console/SongEditor.jsx:150 | Open (0.2.39, song-editor) |
| DEZ-167 | 11 | P3 | S | Planejar o culto offers PowerPoint and missing files as items, though they can never go on air | src/components/console/ServicePlanner.jsx:50 | Open (0.2.39, planner) |
| DEZ-168 | 11 | P3 | S | Pasting a lyric that contains a YouTube link opens the link dialog instead of the new song, and the paste is gone | src/lib/console/plannerAdd.js:34 | Open (0.2.39, planner) |
| DEZ-170 | 11 | P3 | S | Renaming or deleting the Mídia category "Louvor" empties the church's library in the GERAR without a word | src/components/console/library/FundoCategories.jsx:106 | Open (0.2.39, gerar) |
| DEZ-171 | 11 | P1 | M | In modo treino, a detached window still changes the church's real screens | src/pages/Janela.jsx:95 | Open (0.2.39, training) |
| DEZ-173 | 11 | P2 | S | The Excluir turma button in Dados da turma deletes nothing and says it did | src/components/console/SchoolView.jsx:227 | Open (0.2.39, school-editor) |
| DEZ-174 | 11 | P2 | S | Opening Configurações from a detached window throws away unsaved edits in the console's window | src/pages/Console.jsx:395 | Open (0.2.39, dock-panels) |
| DEZ-175 | 11 | P2 | S | Bringing a panel back to the console closes its window over a page with unsaved changes | src/components/console/PanelPage.jsx:103 | Open (0.2.39, dock-panels) |
| DEZ-176 | 11 | P2 | S | Pronto para o culto says the files are ready when one cannot play | src/lib/console/readiness.js:46 | Open (0.2.39, files-missing) |
| DEZ-177 | 11 | P2 | S | Esc in the inline name fields saves what was typed instead of cancelling | src/components/console/settings/CultoSection.jsx:35 | Open (0.2.39, planner) |
| DEZ-179 | 11 | P2 | S | In modo treino, the update window and Restaurar judge 'nothing on air' by the practice copy and restart KERYX | src/pages/Console.jsx:1928 | Open (0.2.39, training) |
| DEZ-180 | 11 | P3 | S | Destacar loses which culto the new song, aviso or Mídia pick was for | src/lib/console/nav.js:130 | Open (0.2.39, dock-panels) |
| DEZ-181 | 11 | P3 | S | In the fundos library opened to manage, Usar and a double click close it and apply nothing | src/components/console/library/BackgroundLibrary.jsx:144 | Open (0.2.39, theme-screen-editors) |
| DEZ-182 | 11 | P3 | S | A send from a detached window that the console refuses says nothing where the operator is | src/pages/Janela.jsx:231 | Open (0.2.39, dock-panels) |
| DEZ-183 | 11 | P3 | S | Dragging the Aviso rápido's colour replays the aviso on the church's screens at every step | src/components/console/settings/TelasSection.jsx:71 | Open (0.2.39, theme-screen-editors) |
| DEZ-185 | 11 | P1 | M | Changing the version, the 2ª versão or 1/2/3/Auto while a split verse is on its second piece throws the projector back to verse 1 of the chapter | src/lib/console/bibleVerses.js:141 | Open (0.2.39, bible-air) |
| DEZ-186 | 11 | P1 | M | Sending a verse of the chapter already on air can project a different verse when verses are grouped 2/3/Auto | src/lib/console/bibleVerses.js:157 | Open (0.2.39, bible-air) |
| DEZ-187 | 11 | P1 | M | The background download of the Bibles freezes the main process for about 4 seconds per edition, at any moment of a service | electron/bible.cjs:159 | Open (0.2.39, bible-sources) |
| DEZ-188 | 11 | P2 | S | Changing 1/2/3/Auto or the 2ª versão swaps the edition on air for the one selected in the band | src/components/console/BibleEnv.jsx:534 | Open (0.2.39, bible-air) |
| DEZ-189 | 11 | P2 | S | A slow version change on air brings the screen back to an old verse, or leaves the wrong edition on air | src/components/console/BibleEnv.jsx:527 | Open (0.2.39, bible-air) |
| DEZ-190 | 11 | P2 | M | A number inside a verse that equals the next verse's number is treated as a verse mark: dropped from the text, or shown as a superscript | src/lib/verseMarks.js:15 | Open (0.2.39, bible-sources) |
| DEZ-191 | 11 | P2 | S | Offline, KERYX falls back to a New Testament only edition and shows no text for the Old Testament, although a whole Bible is installed | src/lib/bibleBooks.js:125 | Open (0.2.39, bible-sources) |
| DEZ-192 | 11 | P2 | S | Planejar o culto saves a passage in another edition without saying so | src/components/console/ServicePlanner.jsx:385 | Open (0.2.39, bible-sources) |
| DEZ-193 | 11 | P2 | M | An own Bible file with joined or lettered verses is installed with text missing, and the dialog says nothing | electron/bibleFormats.cjs:146 | Open (0.2.39, bible-sources) |
| DEZ-194 | 11 | P3 | S | A send made while the 2ª versão is still loading goes on air with one edition, with no notice and no later correction | src/components/console/BibleEnv.jsx:257 | Open (0.2.39, bible-air) |
| DEZ-195 | 11 | P3 | S | With the Bíblia open, the editions that finish downloading in the background are not noticed | src/components/console/BibleEnv.jsx:188 | Open (0.2.39, bible-air) |
| DEZ-197 | 11 | P3 | S | A favourite made of verses that are not in a row cannot be opened again | src/components/console/BibleEnv.jsx:358 | Open (0.2.39, bible-air) |
| DEZ-198 | 11 | P3 | S | Copiar versículo writes the wrong edition's name when the chapter fell back | src/components/console/BibleEnv.jsx:440 | Open (0.2.39, bible-air) |
| DEZ-199 | 11 | P3 | S | A range of chapters typed in the search is read as one verse | src/lib/console/quickRef.js:53 | Open (0.2.39, bible-sources) |
| DEZ-200 | 11 | P3 | S | Common Brazilian ways of writing a reference are refused: 'I Co 13:4', '1ª João 4:8', 'Fl 4:13', 'Fil 4:13' | src/lib/bibleBooks.js:150 | Open (0.2.39, bible-sources) |
| DEZ-201 | 11 | P2 | S | Planejar o culto builds Bible items by its own rules: always one verse per slide, never the 2ª versão, and it does not read 'jo 3 16' | src/components/console/ServicePlanner.jsx:390 | Open (0.2.39, bible-sources) |
| DEZ-202 | 11 | P3 | S | A verse the edition does not have leaves Enviar ao ar off with the reference on it and no explanation | src/components/console/BibleEnv.jsx:290 | Open (0.2.39, bible-air) |
| DEZ-204 | 11 | P2 | S | Editar vídeo reads and decodes the whole file in the console, with no limit for long recordings | src/components/console/SyncTimeline.jsx:35 | Open (0.2.39, media-import) |
| DEZ-205 | 11 | P2 | S | A moving generated background jumps back to its first frame when something covers it | src/components/screen/GeneratorBackground.jsx:226 | Open (0.2.39, renderer) |
| DEZ-206 | 11 | P2 | S | The slowest graphics cards never get the smaller generated background | src/lib/generatorCanvas.js:42 | Open (0.2.39, renderer) |
| DEZ-207 | 11 | P2 | S | Video export, cut detection and YouTube downloads compete with the projector at the same priority | electron/lyricVideo.cjs:199 | Open (0.2.39, media-import) |
| DEZ-208 | 11 | P3 | S | Exporting a lyric video blocks the main process once per slide and keeps every finished job | electron/lyricVideo.cjs:247 | Open (0.2.39, media-import) |
| DEZ-209 | 11 | P3 | S | The Mídia grid opens every audio file each time, even when its length is already known | src/components/console/MediaView.jsx:427 | Open (0.2.39, media-import) |
| DEZ-210 | 11 | P3 | S | Granulação is recalculated pixel by pixel on the output each time a background is drawn again | src/components/screen/GeneratorGrain.jsx:22 | Open (0.2.39, renderer) |
| DEZ-212 | 11 | P1 | S | "Pronto para o culto" opens by itself, takes the focus from the field being typed in, and the next letters become Tela preta / Logo on the projector | src/pages/Console.jsx:1542 | Open (0.2.39, console-keys) |
| DEZ-213 | 11 | P1 | S | Phone sheets steal the focus from the field being typed in, on every re-render of the page behind | src/components/network/remote/parts.jsx:83 | Open (0.2.39, phone-pages) |
| DEZ-214 | 11 | P3 | S | Marcar os tempos / Editar vídeo: the page's keys swallow ← → and Space from focused controls, so its segmented choices cannot be changed from the keyboard | src/components/console/SyncView.jsx:654 | Open (0.2.39, timing-page) |
| DEZ-215 | 11 | P2 | M | The background library and five other dialogs never take or hold the focus; opened over a window, the library cannot be reached with the keyboard at all | src/components/console/library/BackgroundLibrary.jsx:313 | Open (0.2.39, console-keys) |
| DEZ-216 | 11 | P3 | S | A menu opened from the keyboard, Editar este slide and the colour picker drop the focus to the body when they close | src/components/console/ContextMenu.jsx:58 | Open (0.2.39, console-keys) |
| DEZ-217 | 11 | P2 | S | The "No ar" and "Prévia" state tags are white 11 px text at 3.16:1 and 2.17:1 | docs/design-system/components/bundle.css:219 | Open (waits for the owner's mark) |
| DEZ-218 | 11 | P3 | S | The update dialog that opens by itself counts 5 seconds to a restart without announcing it or taking the focus | src/components/console/Popovers.jsx:718 | Open (0.2.39, updates-quicktools) |
| DEZ-219 | 11 | P3 | S | Pinch zoom is blocked on every page served to phones and tablets | index.html:5 | Open (0.2.39, network-pages) |
| DEZ-220 | 11 | P3 | M | The slide to record from cannot be chosen with the keyboard, and each slide row is a button that contains a field and four buttons | src/components/console/SyncView.jsx:910 | Open (0.2.39, timing-page) |
| DEZ-221 | 11 | P3 | S | Faixa do texto: the band can be moved with the arrows but resized only with the mouse | src/components/console/VideoCuts.jsx:201 | Open (0.2.39, timing-page) |
| DEZ-222 | 11 | P3 | S | Chosen state shown only by colour class in several pickers (no aria-pressed or aria-current) | src/components/console/BibleSearchPanel.jsx:69 | Open (0.2.39, copy) |
| DEZ-223 | 11 | P3 | S | Field errors are only a colour plus a separate message; a wrong phone code is silent to a screen reader | electron/lan.cjs:374 | Open (0.2.39, phone-pages) |
| DEZ-224 | 11 | P3 | S | Live regions that speak again as they count: the Púlpito's message clock, Lendo os cortes and the marks' calculation | src/components/network/remote/PulpitView.jsx:48 | Open (0.2.39, phone-pages) |
| DEZ-225 | 11 | P3 | S | The phone's toast and "Na setlist" are live regions created together with their text, so refusals are often not read | src/components/network/remote/parts.jsx:111 | Open (0.2.39, phone-pages) |
| DEZ-226 | 11 | P3 | S | The 11 px second line of a row falls under 4.5:1 when the row is selected, marked or on air | docs/design-system/components/bundle.css:213 | Open (waits for the owner's mark) |
| DEZ-227 | 11 | P1 | M | Pastor and Palco: 'Culto há' and 'Próximos' come from a live session that never ends, so they show last week's culto | src/components/console/useConsole.js:438 | Open (0.2.39, files-missing) |
| DEZ-228 | 11 | P2 | S | Missing-file messages point to a 'Localizar…' that is not there | src/components/console/Library.jsx:372 | Open (0.2.39, copy) |
| DEZ-229 | 11 | P2 | S | Aviso rápido: a double click on a mensagem pronta goes to the screens even with 'Duplo clique: só prepara' | src/components/console/QuickTools.jsx:63 | Open (0.2.39, updates-quicktools) |
| DEZ-230 | 11 | P2 | S | Primeiros passos and several tooltips promise Esc and double click whatever the church chose | src/lib/console/firstSteps.js:43 | Open (0.2.39, copy) |
| DEZ-231 | 11 | P2 | M | Telas e saídas is tagged 'deste computador', but part of it syncs to every computer and rides the backup | src/lib/console/settings.js:30 | Open (waits for the owner's mark) |
| DEZ-232 | 11 | P2 | S | The song-timing page is called 'Sincronizar' again, while the release notes and the page's own name say 'Marcar os tempos' | src/lib/console/menuBar.js:133 | Open (waits for the owner's mark) |
| DEZ-233 | 11 | P2 | S | The only guidance when the lyrics do not advance names a control that does not exist | src/lib/console/menuBar.js:117 | Open (0.2.39, copy) |
| DEZ-234 | 11 | P2 | S | Messages send the operator to Configurações pages that moved or were renamed | electron/lan.cjs:393 | Open (0.2.39, lan-server) |
| DEZ-235 | 11 | P1 | S | 'Nenhum culto escolhido' and other texts still describe the Setlist from before the shared one | src/components/screen/LayoutRenderer.jsx:250 | Open (0.2.39, copy) |
| DEZ-236 | 11 | P3 | S | Relatar um problema…: the tooltip describes the old e-mail flow | src/lib/console/menuBar.js:193 | Open (0.2.39, copy) |
| DEZ-237 | 11 | P3 | S | Small pointers to buttons, tabs and menus that have another name | src/components/console/ServicePlanner.jsx:647 | Open (0.2.39, copy) |
| DEZ-238 | 11 | P3 | S | KERYX no celular describes what the Equipe and the Controle no longer do | src/components/console/settings/PhonesBlock.jsx:42 | Open (0.2.39, copy) |
| DEZ-239 | 11 | P3 | S | pt-PT words left on screen | src/components/ErrorBoundary.jsx:43 | Open (0.2.39, copy) |
| DEZ-240 | 11 | P3 | S | Position, size and effect words differ between editors | src/components/console/NoticeEditor.jsx:221 | Open (0.2.39, copy) |
| DEZ-241 | 11 | P3 | S | Same action, several names: menu labels typed by hand outside MENU_LABELS | src/components/console/Library.jsx:329 | Open (waits for the owner's mark) |
| DEZ-242 | 11 | P3 | S | The same part is 'Verso' in one song and 'Estrofe' in another | src/lib/console/songImport.js:28 | Open (waits for the owner's mark) |
| DEZ-243 | 11 | P3 | S | English and developer words in toasts and hints: 'look', 'layout' | src/pages/Console.jsx:538 | Open (0.2.39, copy) |
| DEZ-244 | 11 | P3 | S | 'O Setlist' in Primeiros passos; the Setlist is feminine everywhere else | src/lib/console/firstSteps.js:25 | Open (0.2.39, copy) |
| DEZ-245 | 11 | P3 | S | 'arquivo(s)' instead of a real plural in backup, restore and import messages | electron/system.cjs:173 | Open (0.2.39, archive-backup) |
| DEZ-247 | 11 | P1 | S | Network screens keep showing the old content after KERYX restarts, and miss the next slides after a crash | src/api/liveClient.js:52 | Open (0.2.39, network-pages) |
| DEZ-248 | 11 | P2 | S | Output windows ignore 'Teclas de uma letra': with letters off, B, L or C on a focused output still changes the congregation's screen | src/lib/screenKeys.js:20 | Open (0.2.39, console-keys) |
| DEZ-250 | 11 | P2 | S | npm test cannot notice that output windows are no longer muted | electron/outputs-manager.cjs:279 | Open (0.2.39, tests-smoke) |
| DEZ-251 | 11 | P2 | S | No test checks that the keyboard goes back to the console after an output opens | electron/outputs-manager.cjs:159 | Open (0.2.39, tests-smoke) |
| DEZ-252 | 11 | P3 | S | No test holds one failing output apart from the others when they open at launch or a monitor changes | electron/outputs-manager.cjs:440 | Open (0.2.39, tests-smoke) |
| DEZ-253 | 11 | P2 | M | Several live-state rules that decide what the congregation sees have no test | shared/live-state.mjs:909 | Open (0.2.39, clock-sleep) |
| DEZ-254 | 11 | P2 | M | src/lib/console/stage.js, which turns the Prévia into the command that goes on air, has no unit test and node --test cannot load it | src/lib/console/stage.js:5 | Open (0.2.39, clock-sleep) |
| DEZ-255 | 11 | P3 | S | No test proves that one failing listener or a full disk cannot stop the live state from reaching the other screens | electron/live.cjs:40 | Open (0.2.39, main-start) |
| DEZ-256 | 11 | P2 | S | Desfazer and the Setlist's Autoplay have untested rules that would put the wrong item on air | src/lib/console/restore.js:1 | Open (0.2.39, undo-restore) |
| DEZ-257 | 11 | P3 | S | Sync safeguards against damaged files on the shared account are untested | electron/sync.cjs:484 | Open (0.2.39, sync) |
| DEZ-259 | 11 | P3 | S | KERYX_SMOKE=1 npm run desktop:dev can never pass: the adapter check still expects the NVI to be read online | electron/smoke.cjs:3939 | Open (0.2.39, tests-smoke) |
| DEZ-260 | 11 | P3 | S | Four console smoke checks do not check anything: three results never reach the verdict and one looks for classes that no longer exist | electron/smoke.cjs:2841 | Open (0.2.39, tests-smoke) |
| DEZ-261 | 11 | P1 | S | An aviso whose `files` is not a list kills the projector and the console together, and Recarregar does not bring the console back | src/lib/console/notice.js:69 | Open (0.2.39, untrusted-rows) |
| DEZ-262 | 11 | P1 | M | When what is on air makes a drawing throw, the console has no way back: one error page for the whole window, whose only action reads the same live state again | src/components/ErrorBoundary.jsx:38 | Open (waits for the owner's mark) |
| DEZ-263 | 11 | P1 | S | An output whose page throws stays black and reloads every 10 s for ever, while the console says "2 telas" in green and "No ar" | src/components/ErrorBoundary.jsx:17 | Open (0.2.39, network-pages) |
| DEZ-264 | 11 | P2 | S | The sound engine has no recovery from a page error: it would show "Algo correu mal" in a hidden window and all sound would stop with no word to the operator | src/components/ErrorBoundary.jsx:5 | Open (0.2.39, network-pages) |
| DEZ-265 | 11 | P2 | S | One malformed Escola material makes the search (/) crash the console every time it opens, and the Escola page that could delete it crashes too | src/lib/console/school.js:56 | Open (0.2.39, untrusted-rows) |
| DEZ-266 | 11 | P2 | S | A song with a malformed `line_starts` crashes the console as soon as the Biblioteca draws its row, on every computer and after every restart | src/lib/console/videoSound.js:42 | Open (0.2.39, untrusted-rows) |
| DEZ-267 | 11 | P2 | S | A theme with a value this KERYX does not know refuses every song it dresses, with a technical message and an unexplained Prévia | shared/live-state.mjs:316 | Open (0.2.39, untrusted-rows) |
| DEZ-268 | 11 | P2 | M | When the item on air leaves the Setlist (taken out, disabled or its culto closed elsewhere), "Próximo item" jumps back to the first item and sends it to the projector | src/lib/console/setlist.js:38 | Open (0.2.39, autoplay) |
| DEZ-269 | 11 | P2 | S | A dark video's miniature is remade by one computer after another for ever: each still is new to the other computer, so both keep decoding the file, uploading to Drive and rewriting the Mídia row | src/hooks/usePosterBackfill.js:20 | Open (0.2.39, sync) |
| DEZ-270 | 11 | P1 | S | Turning Autoplay on, or changing the length of the item on air, from another computer sends the next item to the projector 5 seconds later when the item has already been on air longer than its length | src/components/console/useSetlistAutoplay.js:73 | Open (0.2.39, autoplay) |
| DEZ-271 | 11 | P2 | M | Writes KERYX makes by itself (miniature, codec, PDF pages, length, GERAR status) store the whole row and undo a rename, a cut or an Atendido made on another computer moments before | src/lib/mediaPosterCapture.js:121 | Open (0.2.39, store) |
| DEZ-272 | 11 | P2 | S | With Autoplay on, taking out the item on air or the item being counted down stops the Setlist for good, without a word, while the footer still says "o próximo entra sozinho" | src/components/console/useSetlistAutoplay.js:111 | Open (0.2.39, autoplay) |
| DEZ-273 | 11 | P2 | S | Moving a video's Fim to before the point it is playing takes the video off the projector at once | src/lib/console/mediaEnd.js:66 | Open (0.2.39, song-end) |
| DEZ-274 | 11 | P3 | S | A Setlist change arriving during a drag makes the drop move the wrong item, and the wrong order is saved and sent to every computer | src/components/console/useSortable.js:155 | Open (0.2.39, setlist-lists) |
| DEZ-275 | 11 | P2 | S | Two computers that each add an item at the end of the Setlist show it in different orders, and the order flips by itself when one of the items is edited | electron/db/store.cjs:378 | Open (0.2.39, store) |
| DEZ-276 | 11 | P2 | S | A lyric corrected on another computer does not reach the song already in the Prévia: Enter projects the old words with no warning | src/pages/Console.jsx:654 | Open (0.2.39, send-chain) |
| DEZ-277 | 11 | P2 | S | A papel de parede, Tela ociosa picture or church font chosen on another computer goes on the screens before its file has arrived, leaving them black or in the wrong font, and is not redrawn when the file comes | src/pages/Console.jsx:614 | Open (0.2.39, setlist-lists) |
| DEZ-278 | 11 | P2 | S | Editar vídeo refuses to save, every time, once the file's name, category or cut changed on another computer, and the work cannot be recovered | src/components/console/MediaEditor.jsx:205 | Open (0.2.39, form-editors) |
| DEZ-279 | 11 | P2 | S | The Editor de temas and the Escola material editor save every field as it was when opened, silently undoing what another computer changed meanwhile | src/components/editor/ThemeEditor.jsx:155 | Open (0.2.39, form-editors) |
| DEZ-280 | 11 | P2 | S | Choosing another Bible version on any computer changes the version of the live Bíblia at the church, and the operator there is not told | src/components/console/BibleEnv.jsx:175 | Open (waits for the owner's mark) |
| DEZ-281 | 11 | P3 | S | The background on air loses the theme's own Escurecer, Desfoque or Ajuste when the console reloads, or when any one setting of that picture changes on another computer | src/components/console/useConsole.js:365 | Open (0.2.39, theme-screen-editors) |
| DEZ-282 | 11 | P2 | S | An extra output waiting for its TV hides the projector's failure in the top bar | src/lib/console/outputs.js:279 | Open (0.2.39, outputs-truth) |
| DEZ-283 | 11 | P3 | S | "Esquecer" does nothing for an output that "parou de responder" | src/lib/console/outputs.js:214 | Open (0.2.39, outputs-truth) |
| DEZ-284 | 11 | P2 | S | "Pronto para o culto" says "Telas: Projeção aberta" when the projector is off or its page has failed | src/lib/console/readiness.js:19 | Open (0.2.39, files-missing) |
| DEZ-285 | 11 | P3 | S | Verificar tudo marks a failed output "Pronto" and names the monitor by an internal number | src/components/console/VerifyView.jsx:50 | Open (0.2.39, files-missing) |
| DEZ-286 | 11 | P2 | S | A song covered by a video, picture, timer or aviso still raises "Nenhuma tela" and "Não recebe Letras" on a screen that shows the item correctly | src/lib/outputPrefs.js:172 | Open (0.2.39, outputs-truth) |
| DEZ-287 | 11 | P2 | M | The Multiview and the Telas e saídas cards show lyrics or the wallpaper on outputs that are playing a clip full screen | src/components/screen/ScreenRenderer.jsx:130 | Open (0.2.39, clip-cover) |
| DEZ-288 | 11 | P2 | S | Projeção and Letras print the clip's title over the video all the time, and no preview shows it | src/components/projection/TabletVideoReceiver.jsx:31 | Open (0.2.39, clip-cover) |
| DEZ-289 | 11 | P2 | S | The phone and the Púlpito say a lyric line is on air while a picture, video, timer or aviso covers it | src/lib/network/remoteView.js:126 | Open (0.2.39, phone-pages) |
| DEZ-290 | 11 | P1 | S | With a countdown or clock on air and no song, the Palco screen is completely black | src/lib/layouts.js:247 | Open (waits for the owner's mark) |
| DEZ-292 | 11 | P2 | M | "2 telas", the green "No ar" and "Mostra: …" include outputs that never show that kind of content | src/lib/console/outputs.js:262 | Open (0.2.39, outputs-truth) |
| DEZ-293 | 11 | P2 | M | Two browser windows on one PC share one screen id: one can turn into the other's page, and its drop is never reported | src/api/backends/network.js:23 | Open (0.2.39, network-pages) |
| DEZ-294 | 11 | P2 | S | A network screen that was off when its settings changed keeps the old rule, theme and drawing after it reconnects | src/hooks/useOutputPref.js:19 | Open (0.2.39, network-pages) |
| DEZ-296 | 11 | P2 | M | The Prévia ignores the Projeção's own drawing, so it is not what the projector will show | src/components/console/CenterPanel.jsx:274 | Open (0.2.39, outputs-truth) |
| DEZ-297 | 11 | P3 | S | With "Texto principal" hidden, the pill and the phone still say the slide is on air | src/lib/console/caption.js:101 | Open (waits for the owner's mark) |
| DEZ-298 | 11 | P3 | S | A screen whose rule leaves out the Aviso rápido is never mentioned when one goes on air | src/lib/outputPrefs.js:192 | Open (0.2.39, outputs-truth) |
| DEZ-299 | 11 | P3 | S | The Multiview's Palco and Pastor tiles never show the Mensagem ao palco nor the Palco's Aviso rápido | src/components/console/MultiView.jsx:35 | Open (0.2.39, outputs-truth) |
| DEZ-300 | 11 | P3 | S | In modo treino, Saídas and the Multiview say the real screens show the item being practised | src/pages/Console.jsx:785 | Open (0.2.39, training) |
| DEZ-301 | 11 | P2 | S | "Montar com a cifra" writes broken chords when they pass the end of the line, and the congregation reads "Santo[C]" | src/lib/chords.js:155 | Open (0.2.39, song-import) |
| DEZ-302 | 11 | P2 | M | Part names KERYX does not know ([Primeira Parte], [Segunda Parte], [Estrofe 1], "[Intro] G D", Holyrics' [Instrumental]) are projected as sung text, and the verse is marked as chorus | src/lib/songImport.js:59 | Open (0.2.39, song-import) |
| DEZ-303 | 11 | P2 | S | With a note above the part's name, inserting a Ministração cuts the previous stanza one line early: its last sung line goes after the ministração under another part's name | src/lib/songImport.js:382 | Open (0.2.39, song-import) |
| DEZ-304 | 11 | P2 | M | In the Editor de música, retyping, cutting or undoing a marked line silently erases that slide's time, and Ctrl+Z does not bring it back | src/components/console/SongEditor.jsx:154 | Open (0.2.39, song-editor) |
| DEZ-305 | 11 | P2 | S | Editar vídeo › "Gravar por cima" writes the marks by position on lyrics that changed: from there on every slide comes in one slide late | src/components/console/MediaEditor.jsx:215 | Open (0.2.39, song-editor) |
| DEZ-306 | 11 | P2 | M | A song whose saved slides carry rows the lyrics do not count ([Estrofe 1], // notas from an import) gets its times shifted to the next slides by the first edit in the editor | src/components/console/SongEditor.jsx:137 | Open (0.2.39, song-editor) |
| DEZ-307 | 11 | P2 | S | Common Brazilian chord spellings (C7+, D7/9, A7/4, F#m7/9, G5+, Bm7/5-) are not read as chords: they go to the projector and are not transposed | src/lib/chords.js:24 | Open (0.2.39, song-import) |
| DEZ-308 | 11 | P2 | M | Buscar marcas gives a repeated chorus the time of a later chorus, leaves the bridge unmarked, reports "16 de 19 slides batem" and uses it without showing the list | src/lib/songImport.js:557 | Open (0.2.39, song-editor) |
| DEZ-309 | 11 | P2 | S | A [Refrão] with no empty line above it is projected as text, and "2 linhas" then cuts the song in the wrong places | src/lib/songImport.js:322 | Open (0.2.39, song-import) |
| DEZ-310 | 11 | P2 | M | Holyrics import: when the chorus fills two slides, every "[Refrão] (2x)" brings back only the first one | src/lib/songFormats/holyrics.js:54 | Open (0.2.39, song-import) |
| DEZ-311 | 11 | P3 | S | Songs imported with "2 linhas por slide": "Editar este slide…" moves lines between the other slides and drops a time, saying only "Slide salvo" | src/lib/console/slideEdit.js:70 | Open (0.2.39, song-editor) |
| DEZ-312 | 11 | P2 | S | Lines written between // and // (the usual "repete" mark in printed lyrics) disappear from the projector without a word, also in songs saved before notes existed | src/lib/chords.js:50 | Open (waits for the owner's mark) |
| DEZ-313 | 11 | P3 | S | Transposing down to F, Bb and Eb writes sharps (A# instead of Bb), and a Tom written "Sol" or "Ré" stays while the chords move | src/lib/chords.js:95 | Open (0.2.39, song-import) |
| DEZ-314 | 11 | P3 | S | The Desfazer of "2 linhas / 4 linhas" does not give back each slide's own seconds, and discards what was typed after it | src/components/console/SongEditor.jsx:205 | Open (0.2.39, song-editor) |
| DEZ-315 | 11 | P3 | S | "Editar este slide…" saves over a newer version of the song without checking | src/components/console/SlideEditPop.jsx:72 | Open (0.2.39, song-editor) |
| DEZ-316 | 11 | P2 | M | When the computer sleeps or its clock moves forward, what was on air skips ahead or ends, and Autoplay sends the next items to the projector by itself | electron/main.cjs:1049 | Open (0.2.39, clock-sleep) |
| DEZ-317 | 11 | P2 | M | When the computer's clock is set back, the video or playback on air rewinds, or repeats its first 2 seconds for the length of the correction, and the lyrics leave the screen | shared/live-state.mjs:1318 | Open (0.2.39, clock-sleep) |
| DEZ-319 | 11 | P2 | S | A backup made while the computer's clock is behind is deleted the moment it is made, and KERYX says it worked | electron/backup.cjs:68 | Open (0.2.39, archive-backup) |
| DEZ-320 | 11 | P2 | S | One start with the PC's clock in the past signs out the paired phones and forgets the TVs' names and pages once the clock is corrected | electron/phoneDevices.cjs:71 | Open (0.2.39, lan-server) |
| DEZ-321 | 11 | P2 | S | When the PC's clock is set back, every phone command is refused for as long as the correction, Encerrar and Tela preta included | electron/lan.cjs:234 | Open (0.2.39, lan-server) |
| DEZ-322 | 11 | P2 | S | A TV or tablet whose own clock is corrected after its page opened shows a wrong timer and video position until the next thing goes on air; reconnecting does not fix it | src/api/liveClient.js:52 | Open (0.2.39, network-pages) |
| DEZ-323 | 11 | P2 | S | The update window that waited because something was on air restarts KERYX by itself at the first gap of the service | src/components/console/Popovers.jsx:713 | Open (0.2.39, updates-quicktools) |
| DEZ-324 | 11 | P2 | S | With the PC's clock more than 2 minutes off, pedidos and chat from the GERAR arrive with no toast and no bell | src/lib/console/pedidos.js:83 | Open (0.2.39, gerar) |
| DEZ-325 | 11 | P2 | S | When the chosen Saída de som is connected after a sound has started, that sound stays on the wrong device | src/lib/soundSink.js:14 | Open (0.2.39, clock-sleep) |
| DEZ-326 | 11 | P3 | S | "Pronto para o culto" does not open by itself if anything else is open at that moment, and counts as already shown | src/pages/Console.jsx:1541 | Open (0.2.39, console-keys) |
| DEZ-327 | 11 | P3 | S | Files saved after 21:00 are named with tomorrow's date | src/components/console/ReportsView.jsx:62 | Open (0.2.39, aviso-sound) |
| DEZ-328 | 11 | P2 | S | A new material being typed is wiped by a change to any turma made in another window or computer | src/components/console/MaterialView.jsx:46 | Open (0.2.39, school-editor) |
| DEZ-329 | 11 | P2 | S | If the option marked as right is left empty, the class is shown option A as the right answer | src/lib/console/school.js:59 | Open (0.2.39, school-air) |
| DEZ-330 | 11 | P2 | S | The Transmissão shows the hidden words of 'Complete a frase' before the reveal, and never hides those of 'Para memorizar' | src/lib/streamCaption.js:19 | Open (0.2.39, school-air) |
| DEZ-331 | 11 | P2 | M | With a video, picture, aviso or timer over a quiz, → and Revelar reveal the covered question's answer unseen, and the class finds it already lit | src/components/console/useConsole.js:198 | Open (0.2.39, console-keys) |
| DEZ-332 | 11 | P2 | S | Desfazer and 'Voltar ao anterior' forget what was revealed: a discussion's timer comes back stopped at its full time and answered questions come back unanswered | src/lib/console/restore.js:15 | Open (0.2.39, undo-restore) |
| DEZ-333 | 11 | P3 | S | Bringing two verses from the Bíblia at once loses the first one, and anything typed while a chapter loads is overwritten | src/components/console/MaterialView.jsx:166 | Open (0.2.39, school-editor) |
| DEZ-334 | 11 | P2 | S | Salvar while the material's video is still being copied saves it with no file, and nothing says a copy is under way | src/components/console/MaterialView.jsx:143 | Open (0.2.39, school-editor) |
| DEZ-336 | 11 | P2 | M | Presences are lost when two students are marked close together or the same turma is changed on two computers | src/components/console/SchoolView.jsx:96 | Open (0.2.39, school-editor) |
| DEZ-337 | 11 | P2 | S | A video or picture material sent from the Setlist is never marked as on air, and Autoplay never moves on from it | src/lib/console/setlist.js:67 | Open (0.2.39, autoplay) |
| DEZ-338 | 11 | P2 | M | A material keeps its own copy of the file's address, so 'Baixar para a Mídia' and 'Localizar…' never reach it, and a missing file goes on air anyway | src/lib/console/stage.js:179 | Open (0.2.39, media-refs) |
| DEZ-340 | 11 | P2 | M | The teacher's notes of a video or picture material disappear the moment it goes on air, and never reach the Palco | src/components/console/CenterPanel.jsx:64 | Open (0.2.39, school-air) |
| DEZ-341 | 11 | P2 | M | 'Tocar todos' stops for good at a cronômetro (or any aviso with duration 0:00), and there is no control to go on to the next one | src/lib/console/notice.js:61 | Open (waits for the owner's mark) |
| DEZ-342 | 11 | P2 | S | An explanation or option over 500 characters makes the whole material impossible to project, and the editor neither limits nor warns | shared/live-state.mjs:338 | Open (0.2.39, school-editor) |
| DEZ-343 | 11 | P2 | S | A public screen with a drawing of its own that uses 'Letra atual' shows the quiz's answer before it is revealed | src/components/screen/LayoutRenderer.jsx:163 | Open (0.2.39, school-air) |
| DEZ-344 | 11 | P2 | M | Correcting a material that is on air does not change the screens, and the new version can only be sent from question 1 | src/components/console/MaterialView.jsx:84 | Open (0.2.39, school-air) |
| DEZ-345 | 11 | P2 | S | After a turma is deleted its materials stay hidden from every turma, and the editor cannot give them back to 'Todas as turmas' | src/components/console/SchoolView.jsx:58 | Open (0.2.39, school-editor) |
| DEZ-346 | 11 | P3 | S | Dados da turma keeps the old name in its field after a rename, and leaving the field writes the old name back | src/components/console/SchoolView.jsx:220 | Open (0.2.39, school-editor) |
| DEZ-347 | 11 | P3 | S | Moving a slide's text in the material's editor loses its picture for good, and Ctrl+Z brings back only the text | src/lib/console/school.js:193 | Open (0.2.39, school-editor) |
| DEZ-348 | 11 | P3 | S | In 'Complete a frase' a blank vanishes while its word is being corrected, or jumps to an earlier equal word | src/lib/console/school.js:158 | Open (0.2.39, school-editor) |
| DEZ-349 | 11 | P2 | S | A quiz question with options but no text is dropped without a word when the material is reopened, and a deleted old question comes back | src/lib/console/school.js:48 | Open (0.2.39, untrusted-rows) |
| DEZ-350 | 11 | P2 | S | The discussion's bell never rings if Tela preta, the Logo or another item is over it when the time ends, and the Escola's own 'Timer de discussão' never rings at all | src/lib/soundPlan.js:27 | Open (0.2.39, school-air) |
| DEZ-351 | 11 | P3 | S | Salvar in the unsaved question of a material ignores where the person was going: × leaves the window open, and Destacar opens an empty material | src/components/console/MaterialView.jsx:104 | Open (0.2.39, school-editor) |
| DEZ-352 | 11 | P3 | S | The phone and the Púlpito say 'revelar a resposta' when the next tap starts the discussion's timer or erases words of the verse | src/lib/network/remoteView.js:134 | Open (0.2.39, phone-pages) |
| DEZ-353 | 11 | P3 | S | With the Escola left open past midnight, the first presence marked goes to the previous day | src/components/console/SchoolView.jsx:52 | Open (0.2.39, school-editor) |
| DEZ-354 | 11 | P1 | S | After the console restarts, Autoplay treats an item that ended long ago as just ended and puts the next Setlist item on the projector, over what is on air | src/components/console/useSetlistAutoplay.js:74 | Open (0.2.39, autoplay) |
| DEZ-355 | 11 | P2 | S | A console restart during the service makes the update window open by itself again and restart KERYX in 5 seconds, darkening the screens for about 30 seconds | src/pages/Console.jsx:802 | Open (0.2.39, updates-quicktools) |
| DEZ-356 | 11 | P3 | S | The song's Fim, and a video's or audio's "Termina em", never fire if the moment passes while the console is restarting: the part that was cut off plays to the end | src/components/console/useConsole.js:512 | Open (0.2.39, song-end) |
| DEZ-357 | 11 | P3 | S | Every console restart repaints the screens' background when nothing is on air: the Fundo the operator left is replaced, one hidden by the eye comes back, and another wallpaper can flash first | src/pages/Console.jsx:609 | Open (0.2.39, theme-screen-editors) |
| DEZ-358 | 11 | P2 | S | A console restart ends the modo treino without a word: the operator goes on practising and the next Enter goes to the church's real screens | src/components/console/useConsole.js:531 | Open (0.2.39, training) |
| DEZ-359 | 11 | P2 | S | A PDF, video or picture that brings the console down while KERYX prepares it is taken again right after each restart, until the console stays blank | src/hooks/usePagesBackfill.js:41 | Open (0.2.39, media-import) |
| DEZ-360 | 11 | P2 | M | While the console is frozen or restarting, the phone's Encerrar and Tela preta do nothing: each tap waits 3 seconds and ends in "Não sei se foi" | electron/main.cjs:778 | Open (waits for the owner's mark) |
| DEZ-361 | 11 | P2 | M | What is being written in the aviso, Escola material, theme and screen editors is lost when the console restarts, in the detached windows too | src/components/console/NoticeEditor.jsx:62 | Open (0.2.39, form-editors) |
| DEZ-362 | 11 | P3 | S | After a console restart, a lyric video being exported goes on with no way to see it or cancel it | src/components/console/ExportVideoDialog.jsx:19 | Open (0.2.39, updates-quicktools) |
| DEZ-363 | 11 | P2 | M | A slide with many lines on air collapses the console into tabs: the Prévia goes behind a tab, and with a longer slide the Programa, its Tela preta/Limpar/Encerrar buttons, the Slides and No ar all go behind the Biblioteca | src/lib/console/dock.js:1245 | Open (0.2.39, dock-panels) |
| DEZ-364 | 11 | P2 | S | A chat message from the team arrives in silence, and is marked as seen, when the Painel is behind another dock tab or under an open window | src/pages/Console.jsx:1172 | Open (0.2.39, dock-panels) |
| DEZ-365 | 11 | P2 | S | 'Ver' on a pedido or chat toast, and Ferramentas › Avisos, do nothing visible when the Painel is folded or behind another dock tab | src/pages/Console.jsx:1174 | Open (0.2.39, dock-panels) |
| DEZ-366 | 11 | P2 | S | Text being typed in the Painel is lost when another Painel tab is opened or the operator goes to the Bíblia and back | src/components/console/TabsPanel.jsx:185 | Open (0.2.39, dock-panels) |
| DEZ-367 | 11 | P2 | S | One click in Ver throws away the operator's panel arrangement, with no question and no Desfazer | src/pages/Console.jsx:1285 | Open (0.2.39, dock-panels) |
| DEZ-368 | 11 | P3 | S | 'Duplo clique restaura' on a splitter does nothing on most splitters of the untouched default, and restores a wrong width on one | src/components/console/Dock.jsx:511 | Open (0.2.39, dock-panels) |
| DEZ-369 | 11 | P3 | S | With the No ar strip set to 'Na janela toda', bringing it back from the tray in Editar painéis puts it 'Sob as colunas', and the untouched console reads as 'alterada' | src/pages/Console.jsx:1318 | Open (0.2.39, dock-panels) |
| DEZ-370 | 11 | P3 | S | Taking to the tray a panel that is in a window of its own leaves its window open, and it opens again at every start | src/components/console/Dock.jsx:357 | Open (0.2.39, dock-panels) |
| DEZ-371 | 11 | P2 | M | An aviso, papel de parede, theme background, logo or Tela ociosa picture whose file is gone goes on the screens black, and both checklists say all is well | src/components/console/VerifyView.jsx:85 | Open (0.2.39, files-missing) |
| DEZ-372 | 11 | P2 | S | A Setlist item whose song, aviso or material no longer exists looks normal everywhere and only says "Registro não encontrado." when it is sent | src/lib/console/readiness.js:41 | Open (0.2.39, files-missing) |
| DEZ-373 | 11 | P1 | S | An aviso corrected in the editor stays old in the Prévia, and Enter projects the old text | src/components/console/WinPages.jsx:109 | Open (0.2.39, send-chain) |
| DEZ-374 | 11 | P1 | S | An item prepared with a version that is not here yet is swapped in the Prévia for the default version, with the message "chegou e está pronto na Prévia" | src/pages/Console.jsx:239 | Open (0.2.39, send-chain) |
| DEZ-375 | 11 | P2 | S | Localizar… on a PDF keeps the pictures of the old pages, so the presentation goes on air broken or outdated while KERYX says it is ready | src/components/console/MediaView.jsx:314 | Open (0.2.39, media-refs) |
| DEZ-376 | 11 | P2 | M | A file prepared in the Prévia is not refreshed when its row changes here: the YouTube link after the download, the new Início, the new default version | src/lib/console/mediaPreview.js:3 | Open (0.2.39, send-chain) |
| DEZ-377 | 11 | P2 | S | A song prepared while its playback is still coming never becomes ready: when the file arrives KERYX refuses it as "Arquivo não encontrado" | src/pages/Console.jsx:236 | Open (0.2.39, send-chain) |
| DEZ-378 | 11 | P2 | M | Localizar… repairs only the Mídia row and the songs: avisos, themes, papéis de parede, the logo and the Tela ociosa that used the same file stay broken, and the toast says it was found | src/components/console/MediaView.jsx:315 | Open (0.2.39, media-refs) |
| DEZ-379 | 11 | P2 | S | Excluir… of a song, aviso, file or material never says that a modelo de culto uses it, and the model brings the deleted item back into the next culto | src/components/console/bulkActions.js:17 | Open (0.2.39, media-refs) |
| DEZ-380 | 11 | P2 | S | Deleting a background from the library also deletes its Escurecer, Desfoque and Ajuste, so the themes and cultos that still use it change look, on air at once | src/components/console/library/BackgroundLibrary.jsx:123 | Open (0.2.39, media-refs) |
| DEZ-381 | 11 | P2 | S | Deleting a playback from the Mídia silently puts back the default key in the Setlist songs that had chosen another version | src/lib/console/bulkDelete.js:57 | Open (0.2.39, media-refs) |
| DEZ-382 | 11 | P2 | S | Deleting the default theme says that whoever uses it goes back to the default, but then there is none and the songs go out in the factory look | src/components/console/settings/TemasSection.jsx:106 | Open (0.2.39, media-refs) |
| DEZ-383 | 11 | P3 | S | A church font used by an aviso can be deleted without a word, and Verificar tudo does not look at it | src/lib/fonts.js:161 | Open (0.2.39, files-missing) |
| DEZ-384 | 11 | P2 | S | "Tocar em sequência" with videos and photos: every photo after a video stays on the projector for the video's whole length, and the player offers no Próximo | shared/live-state.mjs:930 | Open (0.2.39, song-end) |
| DEZ-385 | 11 | P3 | M | The song's Fim is forgotten when its text leaves the screen: the playback goes on and the congregation hears the part the church cut | src/lib/console/songEnd.js:17 | Open (0.2.39, song-end) |
| DEZ-386 | 11 | P2 | M | A song put back from "Voltar ao anterior", Recentes, Esteve no ar or "parou aqui" comes without its playback, and can play over another song's music | src/lib/console/lastOnAir.js:48 | Open (waits for the owner's mark) |
| DEZ-387 | 11 | P2 | S | The eye "Tirar o vídeo · o som continua" on a muted video kills the music that was playing over it | shared/live-state.mjs:1001 | Open (0.2.39, song-end) |
| DEZ-388 | 11 | P3 | S | Desfazer after Esc shows the lyrics the operator had hidden with Camadas' eye | src/lib/console/restore.js:44 | Open (0.2.39, undo-restore) |
| DEZ-389 | 11 | P2 | S | Last service's Aviso rápido comes back on the projector with the first item sent after KERYX is opened again | shared/live-state.mjs:1267 | Open (0.2.39, clock-sleep) |
| DEZ-390 | 11 | P2 | S | An Aviso rápido sent while Tela preta or the Logo is up is never seen, and the console and the phone say it is on air | src/components/console/QuickTools.jsx:38 | Open (0.2.39, updates-quicktools) |
| DEZ-391 | 11 | P2 | S | A music file that has finished cannot be played again with Tocar, Space, −10 or the phone: the player says it is playing and there is silence | src/lib/console/player.js:42 | Open (0.2.39, song-end) |
| DEZ-392 | 11 | P2 | M | An aviso with background audio plays on top of the player's music, both at full volume, and its sound has no control | shared/live-state.mjs:1097 | Open (waits for the owner's mark) |
| DEZ-393 | 11 | P3 | S | Bíblia: "Antes: … · Voltar" names an older song, or does not appear, when the verse covered a video with sound | src/lib/console/bibleBack.js:20 | Open (0.2.39, clip-cover) |
| DEZ-394 | 11 | P2 | S | The Setlist's Autoplay countdown no longer shortens in a narrow Setlist, so the name of the item about to go on air is squeezed out of its row | src/components/console/console.css:3295 | Open (0.2.39, css-console) |
| DEZ-395 | 11 | P3 | S | On the Equipe's phone, musicians' notes in the lyrics are drawn as grey boxes between the lines, because rm-note is also the class of the explanation card | src/components/network/remote.css:449 | Open (0.2.39, phone-pages) |
| DEZ-396 | 11 | P3 | S | In Relatórios, the Período row takes the grid of the chart rows, because rp-bar names both | src/components/console/console.css:2126 | Open (0.2.39, css-console) |
| DEZ-397 | 11 | P3 | S | The "Tirar" button of the Mensagem ao palco is near-white text on orange, because the Aviso rápido's button rule also reaches it | src/components/console/console.css:522 | Open (0.2.39, css-console) |
| DEZ-398 | 11 | P3 | S | The slide marked "parou aqui" loses its grey ring when the pointer rests on it | src/components/console/console.css:571 | Open (0.2.39, css-console) |
| DEZ-399 | 11 | P1 | S | With a text question or a YouTube question open in the console, Enter sends the Prévia to the projector and the arrows, C and Space still act on the air | src/pages/Console.jsx:1057 | Open (0.2.39, console-keys) |
| DEZ-400 | 11 | P1 | S | "Exportar vídeo com a letra" is unknown to the console's keys: Esc to close it ends the projection and Enter sends the Prévia | src/components/console/ExportVideoDialog.jsx:74 | Open (0.2.39, console-keys) |
| DEZ-401 | 11 | P3 | S | A papel de parede chosen in the library is saved on the culto that was active when the library opened, and it writes that culto's old theme back | src/components/console/useSetlistWrites.js:75 | Open (0.2.39, planner) |
| DEZ-402 | 11 | P3 | S | Answering "Encerrar o culto?" after another computer activated a different culto takes every console off that new culto | src/components/console/useActiveService.js:55 | Open (0.2.39, console-keys) |
| DEZ-403 | 11 | P3 | S | The update window opens by itself under a question or a running import and restarts KERYX in 5 seconds | src/pages/Console.jsx:810 | Open (0.2.39, updates-quicktools) |
| DEZ-404 | 11 | P2 | S | While "Escolher letra sincronizada" is open, Tela preta, Logo and every button of the console are dead | src/components/console/chooseSongVersion.js:35 | Open (0.2.39, console-keys) |
| DEZ-405 | 11 | P3 | S | A theme chosen in the library is applied to the console as it was when the library opened, giving the item now on air the previous item's look | src/components/console/ThemeStrip.jsx:80 | Open (0.2.39, theme-screen-editors) |
| DEZ-406 | 11 | P3 | S | An item added to the Setlist while "Excluir…" is being asked stays there pointing at a deleted song, video or aviso | src/components/console/bulkActions.js:52 | Open (0.2.39, media-refs) |
| DEZ-407 | 11 | P1 | S | With a slide of the song on air chosen in No ar, the Prévia turns by itself into the next song, and the Enter meant for the slide projects that song | src/components/console/useConsole.js:240 | Open (0.2.39, send-chain) |
| DEZ-408 | 11 | P2 | M | Esc, Tela preta, Logo or Limpar pressed while a send is on its way are undone by the rest of that send: the item goes on air after "Projeção encerrada" | src/components/console/useConsole.js:438 | Open (0.2.39, send-chain) |
| DEZ-409 | 11 | P2 | S | A send stopped half-way leaves the new song's music and background on, under the old lyrics, and only says the refusal | src/components/console/useConsole.js:449 | Open (0.2.39, send-chain) |
| DEZ-410 | 11 | P2 | M | Two sends at the same time run mixed: the item asked for first can win, or the lyrics of one stay with the music, background or Setlist row of the other | src/components/console/useConsole.js:411 | Open (0.2.39, send-chain) |
| DEZ-411 | 11 | P3 | S | The item prepared while a send is still running disappears from the Prévia | src/components/console/useConsole.js:416 | Open (0.2.39, send-chain) |
| DEZ-412 | 11 | P2 | M | A slide move made for the item that was on air lands on the new one: "Próximo" skips the first slide and jumps the song's music past its introduction | shared/live-state.mjs:826 | Open (0.2.39, send-chain) |
| DEZ-413 | 11 | P3 | S | Enter pressed twice before the first send finishes sends the same song twice: the playback starts over and Histórico counts it twice | src/pages/Console.jsx:705 | Open (0.2.39, send-chain) |
| DEZ-414 | 11 | P2 | S | After an update, a TV or tablet left on goes black for 10 s in the service the first time a quiz or a background with Granulação goes on air, then comes back out of full screen and able to sleep | src/components/screen/ScreenRenderer.jsx:22 | Open (0.2.39, network-pages) |
| DEZ-416 | 11 | P2 | M | Going back to an older KERYX, or restoring a newer computer's backup on an older one, damages the newer fields and spreads that to every synced computer: all versions of a playback are lost | electron/db/store.cjs:175 | Open (0.2.39, store) |
| DEZ-417 | 11 | P2 | S | What a newer KERYX adds to a row is lost when the older computer edited that row afterwards: after it updates, its next save erases the value everywhere | electron/db/store.cjs:711 | Open (0.2.39, store) |
| DEZ-418 | 11 | P2 | S | New church preferences set one after the other reach an older computer only in part: the first ones never arrive, even after it updates | electron/db/store.cjs:739 | Open (0.2.39, store) |
| DEZ-419 | 11 | P2 | S | An older computer is never told that it is holding data from a newer KERYX: it plays the default key for a Setlist item that picked another version, with no sign | electron/db/store.cjs:865 | Open (0.2.39, sync) |
| DEZ-420 | 11 | P3 | S | Marks corrected on a computer with 0.2.29 or older are undone by the next save on a newer one, because the newer one reads the old line times | src/lib/console/songMarks.js:20 | Open (0.2.39, store) |
| DEZ-421 | 11 | P3 | S | A playback file replaced on a computer still on 0.2.37 is ignored by 0.2.38: it keeps looking for the old file | src/lib/console/mediaTakes.js:45 | Open (0.2.39, media-refs) |
| DEZ-422 | 11 | P2 | S | From a detached window, a sequence of 6 or more videos, pictures, audios or avisos never reaches the console, and the Mídia says it is playing | src/lib/janelaRelay.js:118 | Open (0.2.39, dock-panels) |
| DEZ-423 | 11 | P3 | S | On the phone, the Setlist's "+" refuses a video or audio that has two lyrics and offers no way to choose one | src/components/network/remote/SetlistTab.jsx:187 | Open (0.2.39, phone-pages) |
| DEZ-424 | 11 | P3 | S | Editar vídeo cannot be saved when a song taken off the file was deleted meanwhile: the page expects null and the store throws | src/components/console/MediaEditor.jsx:208 | Open (0.2.39, form-editors) |
| DEZ-425 | 11 | P3 | S | Deleting a Mídia row while its YouTube download runs gives "Registro não encontrado." and leaves the file behind with no word: the code waits for a null the store never returns | electron/youtube.cjs:432 | Open (0.2.39, media-import) |
| DEZ-426 | 11 | P3 | S | The "O backup não foi feito" notice cuts the last letter of the reason when it ends in "s": a second lost backslash | electron/system.cjs:212 | Open (0.2.39, archive-backup) |
| DEZ-427 | 11 | P3 | S | The exported file of the outputs' settings never says which KERYX wrote it: the page reads keryx.versions, which does not exist | src/components/console/settings/TelasSection.jsx:331 | Open (0.2.39, media-import) |
| DEZ-428 | 11 | P2 | S | An aviso set to "0:00 = sem limite" enters the Setlist as a 60 second item, and Autoplay replaces it on the projector | src/lib/console/setlist.js:26 | Open (0.2.39, autoplay) |
| DEZ-429 | 11 | P2 | S | The same presentation or picture gets 30 s, 120 s or 180 s depending on where it was added, and Autoplay takes it off the projector at that invented time | src/components/console/WinPages.jsx:61 | Open (0.2.39, autoplay) |
| DEZ-430 | 11 | P2 | S | A song dragged to the Setlist or added from the phone loses its own Duração and becomes 4:00, so Autoplay takes the lyrics off mid-song | src/components/console/useSetlistWrites.js:126 | Open (0.2.39, autoplay) |
| DEZ-431 | 11 | P2 | S | With "Música enviada à mão começa com" set to Título or Só o fundo, Desfazer and Voltar hide verse 1 behind the introduction again | src/lib/console/restore.js:15 | Open (0.2.39, undo-restore) |
| DEZ-432 | 11 | P2 | S | A timer item with seconds goes on the screens rounded to whole minutes, while its row and Autoplay keep the exact time | src/components/console/useBuildStage.js:40 | Open (0.2.39, school-air) |
| DEZ-433 | 11 | P2 | M | Editar vídeo › Corte: a fade longer than 3 s is cut to 3 s on air, and in "Tocar todos" an audio's end is cut with no fade | src/lib/console/mediaEnd.js:81 | Open (0.2.39, song-end) |
| DEZ-434 | 11 | P2 | S | A theme cannot say "no blur", "Cobrir" or "Centro" over a picture that has its own settings in the library: those choices are saved as empty and the picture's values win on air | src/components/editor/ThemeEditor.jsx:520 | Open (0.2.39, theme-screen-editors) |
| DEZ-435 | 11 | P3 | S | Number fields put a value back while they are being emptied, so typing a new number gives another one (a 15 minute timer instead of 5) | src/components/console/QuickTools.jsx:123 | Open (0.2.39, updates-quicktools) |
| DEZ-436 | 11 | P3 | S | Configurações › Culto accepts a default length over 60:00, says it was saved, and goes back to the factory value | src/components/console/settings/CultoSection.jsx:57 | Open (0.2.39, planner) |
| DEZ-437 | 11 | P1 | S | The sync downloads videos until the church PC's disk has nothing left, keeps the half file there and tries again every 30 s, saying nothing | electron/sync.cjs:478 | Open (0.2.39, sync) |
| DEZ-438 | 11 | P2 | S | When settings.json cannot be written (disk full), every phone paired by QR stops working, Encerrar and Tela preta included | electron/phoneDevices.cjs:168 | Open (0.2.39, main-start) |
| DEZ-439 | 11 | P3 | S | With the data disk full the bell never shows the warning: "O backup não foi feito" is recorded but no window is told | electron/notifications.cjs:21 | Open (0.2.39, archive-backup) |
| DEZ-440 | 11 | P2 | M | KERYX never frees disk space and never warns that it is running out: files of deleted videos stay for ever, and nothing lists or cleans them | electron/mediaImport.cjs:68 | Open (0.2.39, sync) |
| DEZ-441 | 11 | P2 | S | On a full pen drive the database backup stops for good: the videos take the room and the old copies are only pruned after a new one succeeds | electron/backup.cjs:68 | Open (0.2.39, archive-backup) |
| DEZ-442 | 11 | P2 | M | Aviso, Escola material and theme editors: when the row was deleted meanwhile, Salvar only says "Registro não encontrado." and the work can only be discarded | src/components/console/NoticeEditor.jsx:83 | Open (0.2.39, form-editors) |
| DEZ-443 | 11 | P3 | S | Dragging in the Setlist (or Alt+↑/↓, Subir/Descer) says nothing when the new order cannot be saved, and may save only part of it | src/components/console/Rundown.jsx:206 | Open (0.2.39, setlist-lists) |
| DEZ-444 | 11 | P3 | S | Planejar o culto says items or the culto went when nothing was removed | src/components/console/ServicePlanner.jsx:359 | Open (0.2.39, planner) |
| DEZ-445 | 11 | P3 | S | A rename of a Mídia category that stops half way cannot be finished: trying the same name again is refused | src/components/console/library/FundoCategories.jsx:52 | Open (0.2.39, setlist-lists) |
| DEZ-446 | 11 | P3 | M | Separar versão, Juntar como versões and Localizar… are several separate writes: a stop in the middle leaves the file in two places or songs pointing at the old file | src/components/console/MediaTakes.jsx:103 | Open (0.2.39, media-takes) |
| DEZ-447 | 11 | P3 | S | A save of live.json that fails is never tried again, so after a crash the projector comes back lit with the previous item | electron/live.cjs:40 | Open (0.2.39, main-start) |
| DEZ-448 | 11 | P3 | S | Background library: after a background's settings row was deleted, bringing the same picture back refuses every change with "Registro não encontrado." | src/components/console/settings/FundosGallery.jsx:28 | Open (0.2.39, theme-screen-editors) |
| DEZ-449 | 11 | P2 | S | Object.hasOwn (Chrome 93, Safari 15.4) turns Projeção, Letras and Pastor black on every song or passage, and stops /Remote from opening at all, on slightly older TVs and phones | src/lib/textSize.js:27 | Open (0.2.39, network-pages) |
| DEZ-450 | 11 | P1 | M | Browsers without container units (before Chrome 105 / Safari 16) draw the Palco, Projeção, Letras, Avisos and timers with 16 px text and no margins | src/components/screen/screen.css:32 | Open (waits for the owner's mark) |
| DEZ-451 | 11 | P2 | S | On TVs with Chromium 79 or older (webOS 5 and 6, Tizen 5.5 and 6) every network page is an empty dark page, with no word on the TV or in the console | electron/lan.cjs:687 | Open (waits for the owner's mark) |
| DEZ-452 | 11 | P2 | S | A song with chords kills the Palco on iPads and iPhones before iOS 16.4: a black screen that reloads every 10 seconds while the song is on air | src/components/network/ChordedLines.jsx:14 | Open (0.2.39, network-pages) |
| DEZ-453 | 11 | P2 | S | In OBS 28 to 30 (Chromium 103) the Transmissão caption is 16 px text in the top-left corner of the live picture | src/components/network/StreamBand.jsx:11 | Open (0.2.39, network-pages) |
| DEZ-454 | 11 | P2 | S | The console says an old TV is connected and well, and draws a perfect picture of it, although KERYX already receives the TV's browser version | src/lib/console/outputs.js:147 | Open (waits for the owner's mark) |
| DEZ-455 | 11 | P3 | S | State colours made only with color-mix (Chrome 111, Safari 16.2) vanish on older phones and tablets: the verse on air, the verses marked and the hold-to-end fill | docs/design-system/tokens.css:29 | Open (0.2.39, network-pages) |
| DEZ-456 | 11 | P3 | S | The documents promise "any browser" and no text names the oldest TV, tablet or phone that works | docs/desktop-architecture.md:72 | Open (waits for the owner's mark) |
| DEZ-457 | 11 | P3 | S | A verse whose text ends in a number hides the next verse's mark | src/lib/verseMarks.js:11 | Open (0.2.39, bible-sources) |
| DEZ-458 | 11 | P3 | S | In Planejar o culto, Salvar is lit on a new tab that has no culto | src/components/console/ServicePlanner.jsx:166 | Open (0.2.39, planner) |
| DEZ-459 | 11 | P3 | S | The meters' letters L and R are cut at the end of the idle player strip | src/components/console/console.css:1 | Open (0.2.39, css-console) |
| DEZ-460 | 11 | P3 | S | The planner's group title 'Papel de parede' is cut by its own summary at 1240 | docs/design-system/components/bundle.css:1 | Open (0.2.39, css-console) |
| DEZ-461 | 11 | P3 | S | Editor da tela › Ajustes › Conteúdo: the hints of Cifra and Anotações fall under the switch at 1240 | src/components/console/console.css:1 | Open (0.2.39, css-console) |
| DEZ-462 | 11 | P3 | S | The Prévia's badge covers the start of the item's title on the screen | src/components/console/console.css:1 | Open (waits for the owner's mark) |
