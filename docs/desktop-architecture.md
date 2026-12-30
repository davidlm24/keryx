# KERYX as an offline-first desktop app

Status: decisions settled 2026-10-06. Phases 0–5 (shell, local data, outputs,
media and Bible, shipping, network screens) are built, and so is the
redesign: the operator console is the whole app (migration phases 2–8,
`docs/migration-inventory.md`). Installing on the booth PC and running a
real service is the church's to do.

**Current state (2026-10-08, after migration phase 8).** KERYX is desktop
only: the web build on Supabase, its login pages and backend were retired
(desktop projection apps don't run in a browser; tablets and TVs join
through the computer's network server). The app is `/Console` plus the
output pages (`/Projection`, `/LyricProjection`, `/StageView`,
`/VideoProjection`, `/CommunicationProjection`, `/PastorView`); every old
page, the brown "mc-" shell, the postMessage path to a projector window, the
`AlertMessage` and `BibleProjectionSync` fallbacks, the live state's
`school` layer with `/BibleMaterialProjection`, `DeviceView` and its
heartbeat (the one write network screens had) are gone. Network screens
only read, and say which page they show when they connect; the console lists
them from that. The sections below keep the plan as it was written, phase by
phase; where they describe a page or path listed here, that is history.

## Why

KERYX is a live-service tool: when the lyrics freeze in front of the
congregation, nothing else about the app matters. Today every slide change
goes through a cloud database, every Bible verse is fetched from the internet,
and the projector window is a browser popup. A desktop app fixes all three:
the live engine runs on the booth PC, works with the cable unplugged, and
owns its displays.

This is what Holyrics, ProPresenter, EasyWorship and FreeShow do. Cloud comes
back later, optionally, for sync between PCs, backups and the Gerar Planner
integration (the parked `cloud-security-model` branch is the basis for that).

## Goals for version 1

- Fully usable with no internet and no account.
- Installed from a Windows installer on the church's booth PC.
- Outputs (projector, TV, stage monitor) open fullscreen on the right display
  automatically at launch.
- Songs, services, Bible, media and themes stored on the PC, backed up
  automatically.
- The existing React UI survives mostly intact; the redesign happens after,
  on top of the new foundation.

Out of scope for v1: cloud sync, multi-PC, accounts, the Gerar Planner link,
Mac/Linux builds (the layout allows them, the work doesn't include them).

## Shape of the system

```
┌──────────────────────── KERYX.exe (Electron) ────────────────────────┐
│                                                                      │
│  main process (Node)                                                 │
│   ├─ SQLite database        %APPDATA%/KERYX/keryx.db                 │
│   ├─ media library          %APPDATA%/KERYX/media/                   │
│   ├─ local HTTP + WebSocket server                                   │
│   │     127.0.0.1:7700  full app   (operator windows load from here) │
│   │     0.0.0.0:7701    screens    (tablets/TVs on the church Wi-Fi) │
│   ├─ display manager        which output goes on which monitor       │
│   ├─ live state             what is on screen right now, broadcast   │
│   ├─ backups, updater, settings, optional AI calls                   │
│                                                                      │
│  renderer windows (the React app, unchanged pages)                   │
│   ├─ operator window        /Home, /Services, /Bible, ...            │
│   ├─ output windows         /Projection, /LyricProjection, ...       │
│   │                         frameless, fullscreen, one per display   │
└──────────────────────────────────────────────────────────────────────┘
          │ Wi-Fi, same bundle, screen routes only, optional PIN
          ▼
   tablets / smart TVs / stage monitor PC  (a browser of 2023 on)
```

The oldest browser of a network screen is Chrome 111 or Safari 16.4 (container
units, `color-mix`): the page served checks it before the app loads
(`electron/oldBrowser.cjs`), and one below it says so on the device and in the
console.

One React bundle runs in three places: the operator window, the output
windows, and browsers on the local network. What differs is the transport
behind `src/api/client.js`.

## 1. Data: SQLite behind the existing adapter

`src/api/client.js` already hides the backend from the 60-odd call sites:
`keryx.entities.<Name>.list/filter/get/create/update/delete/bulk*/subscribe`.
The swap happens behind that surface; **pages don't change**.

- **Engine:** `node:sqlite` (built into Electron 44's Node 24 and into the
  Node that runs the scripts), synchronous, one file. Chosen over
  `better-sqlite3` because it needs no native rebuild for Electron, so the
  same store module runs in the app, the import script and `node --test`.
- **Schema:** the same 31 tables, generated from `base44/entities/*.jsonc`
  like the Supabase one was. Text ids (imported rows keep theirs, new rows
  get UUIDs), `jsonb` columns become JSON text, `created_date`/`updated_date`
  kept. The `church_id` column from the cloud branch is not needed locally.
- **Transport:** the renderer calls `window.keryxDesktop.db.<op>` exposed by the
  preload script; the main process runs the query. Network screens use the
  same operations over HTTP/WebSocket. The adapter picks the transport at
  startup (`window.keryxDesktop` present → IPC, else → network).
- **Filters and sort:** the adapter's Mongo-shaped filter (`$in`, `$gte`,
  `$regex`, …) and `"-field"` sort compile to SQL `WHERE`/`ORDER BY`. Same
  semantics the pages rely on today, including the two read shapes
  (positional vs `{ sort, limit, skip }`).
- **`subscribe(cb)`:** the main process emits a change event after every
  write (`{ type, data, id, timestamp }`, the same shape as today) to every
  window and every network screen. This replaces Supabase realtime and is
  what keeps `LyricProjection`, `StageView`, `VideoProjection` working
  unmodified in phase 1.
- **`auth.*`:** there is no login. `auth.me()` returns a local operator
  profile from settings (name, church branding). `isAuthenticated()` is
  always true. `AuthContext` keeps its shape so pages don't change.
- **`integrations.Core.UploadFile`:** copies the file into the media library
  and returns a local URL (section 4). The church's fonts go the same way
  (Rodada HF1): the Editor de temas copies a PC font's faces (Local Font
  Access, `blob()`) or a font file as bytes through `UploadFile`, one Media
  row of category `font` per face; every window declares them as
  `@font-face` (`src/hooks/useFonts.js`) and the local server serves the
  files (`.ttf`, `.otf`, `.woff2`, `.woff`) to outputs and network screens.
- **`integrations.Core.InvokeLLM`:** optional, see section 6.

**Importing today's data:** a one-off script reads from Supabase (or Base44,
the existing `scripts/migrate-from-base44.mjs` already does the Base44 half)
and writes the SQLite file, downloading media that still points at Base44's
CDN into the library.

## 2. Live sync: one source of truth

Today "what is on screen" lives in five cloud tables (`lyric_sync`,
`video_sync`, `video_control`, `live_session`, `bible_projection_sync`) that
exist only as a message bus, plus a parallel `postMessage` channel for the
local projector window. `Home` and `Services` each carry a copy of the
control logic.

- **Phase 1 (no page changes):** those tables become SQLite tables like any
  other, and the change-event broadcast carries their updates to outputs and
  network screens. Everything works as now, minus the internet.
- **Phase 6 (the redesign):** replace the tables with a single **live state**
  document held in the main process. Operator pages mutate it through one
  `projection` service; outputs render it. This is where the duplicated
  control code in `Home`/`Services` collapses into one module, and where
  `postMessage` goes away.

### The live-state engine (phase 6, part 1)

Decided 2026-10-06. Built in steps; the app runs end to end after each.

**The document** (`shared/live-state.mjs`, one module for the main process,
the pages and node:test):

```
{ version, rev, updatedAt,            // rev: the newest wins, inside one `run`
  screen: "show" | "black" | "logo",  // covers the screens, the sound goes on; Esc takes it off
  session: { id, serviceId, startedAt },
  background: { kind: image|video|color, value },     // under everything
  content: { kind: lyrics|bible|text, ref, title, artist,
             slides: [{ text, duration, is_chorus }], index,
             style: { font_size, font_family, text_effect, text_color, text_color_2, background_image },
             stage: { song_key, bpm, chords, musician_notes } },
  media: { kind, url, title, playlist, playlistIndex,  // main projector
           playback: { paused, position, at, volume } },
  video: { kind, url, title, playback },               // video screens / tablets
  tool: { mode: clock|stopwatch|timer|freetext, text, style, startedAt, endsAt },
  communication: { item, playlist, playlistIndex, startedAt },
  school: { content_type, slides, index, quiz_questions, quiz_index, quiz_reveal, media_url, style },
  overlays: [...], alert: { message, type, since } }
```

- **Main projector priority** (`mainLayer`): screen black/logo › tool ›
  communication › media › content; background under, overlays and alert
  over. Showing content takes down tool/communication/media, so "nothing
  appears after black or a clock" can't happen. Other outputs pick their
  layers: lyrics screen = content; stage = content + next slide + `stage`;
  video screens = `video`; Escola bíblica = `school`.
- **Shared clock:** timers store `endsAt`/`startedAt`, video stores the
  position at time `at`; every snapshot carries `serverNow` so a tablet with
  a wrong clock still counts the same seconds (`keryx.live.now()`).
- **Restart:** `live.json` in the data folder (debounced); restored with the
  same content and `screen: "black"`, playback paused. One click resumes.
  The Aviso rápido does not come back, unless it was a crash.
  **After a crash** (owner 2026-10-20): `running.json` (`electron/runMarker.cjs`)
  sits in the data folder while KERYX runs and is removed on a normal quit.
  Found at start with a sign of life under 20 min old, the screen comes back
  as it was (`restoreState(…, { afterCrash: true })`, the lock kept too),
  playback still paused, and the outputs open then reopen. If main itself
  dies, the installed app's watchdog (`electron/watchdog.cjs`, Electron's
  binary in Node mode) starts KERYX again, at most 3 times in 5 minutes. A
  restart KERYX asks for (import, restore) and Windows shutting down
  (`session-end`) are not crashes.
- **Sleep and the computer's clock** (`electron/liveClock.cjs`, tested): a PC
  that sleeps wakes with what was playing paused where it was (a bell note
  says so), as after a restart; a clock put right while KERYX runs moves the
  times that count in the document (`shift`) in one change, so the music, the
  timers and the Culto há go on where they were. When an item went on air is
  never rewritten (`startedAt`/`shownAt` say which item it is): read it with
  `airedAt`. What an earlier run left with a later time (KERYX opened with the
  clock years behind) keeps it.
- **Media** in the document is `keryx-media://` like the database; each
  window and network screen maps it to a URL it can load.

**Plumbing (step 1, built):** `electron/live.cjs` holds it and broadcasts the
whole snapshot after each change (a few KB; no diffs to get out of order).
The outputs and the network screens get it without `history` (`airOnly` in
`electron/live.cjs`): only the console and its pages read that, and it is
most of the document.
IPC `keryx:live:get` / `keryx:live:call` / `keryx:live-change`; network
screens read `GET /api/live` and `event: live` on `/api/events`, never write.
In the pages: `keryx.live` (`src/api/liveClient.js`), `useLiveState()` /
`useLiveNow()` (`src/hooks/useLiveState.js`), and the operator API
`src/lib/projection.js` (only the calls pages still make: it is in every
output's JavaScript; the console sends the rest with `keryx.live.call`). The web build
runs the same rules in the browser (`backends/localLive.js`, localStorage +
`storage` events: the operator tab and its own windows; no remote screens).

**Migration steps:**

1. Engine only (above). No page uses it yet. **Done.**
2. Lyrics and Bible. **Done.** Home and Services share
   `src/hooks/useProjectionControl.js` (go live with a song or passage,
   Parar, Esc, the close warning; `songContent`/`passageContent` turn rows
   into content); Bible uses the same content helpers. `LyricPlayerPanel`
   moves the live slide. `/Projection`,
   `LyricProjection`, `StageView` and `PastorView` render `content`;
   video and Escola bíblica screens clear when the session ends
   (`useLiveSessionEnded`). Nothing writes `LyricSync`, `LiveSession` or
   `ProjectionState` any more; `LatencyIndicator`, `useLiveSessionChannel`
   and `sessionCleanup` are gone. Behaviour changes:
   - the projector no longer advances slides on its own timer (it used to,
     every 10 s, until the operator touched a key); the panel's Auto button
     (Space) advances every screen together;
   - the stage gets chords, key, BPM and notes on network screens too, and
     clears on Parar (it used to miss the stop message); its song time counts
     from when the operator put the song up;
   - Bible passages from Cultos get the Bible layout (they lost it before);
   - arrows/clicks on the projector window move the live slide everywhere;
   - the QR code / OBS links no longer carry a `?ch=` no screen read.
   The smoke run clicks through Músicas (Projetar, arrow key, Parar
   Projeção) and checks the projector; `KERYX_SMOKE_SHOTS=<folder>` saves
   screenshots of projector, stage and operator page.
3. Video, media, YouTube. **Done.** One player, `LiveVideo`, follows the
   shared playback (`playbackPlan` in the rules: late joiners seek, small
   drift is left alone, a finished video rests on its last frame). Video
   screens, the tablet overlay, the projector media layer (`LiveMediaView`,
   playlists advanced by the desktop projector) and the operator panels'
   muted previews all use it. Nothing writes `VideoSync`/`VideoControl`;
   network screens no longer write anything but the DeviceView heartbeat.
   **Audio channel (2026-10-07):** `live.audio` holds music or a playback
   track (`audio.show`, `audio.playlist`, `audio.advance`, `audio.clear`;
   `playlist.goTo` jumps within a media or audio list; `transport` takes
   `layer: "audio"`). It is not a main layer: it plays under whatever the
   screens show. Encerrar/Esc left it playing until 2026-10-17; since
   Rodada G3 (the owner's call) Esc stops it too, paused or not, fading out
   on the screens' fade (`live.leaving`), and Desfazer brings it back at
   the second it stopped. The player's Parar (`audio.clear` with the same
   `fade`) stops it on its own; Pausar and Tocar fade over Ao pausar o som
   (`transport` `fade` → `playback.ramp`, `playbackGain`). Only the hidden sound engine
   (`/Som`, `electron/soundEngine.cjs`) plays it, never `/Projection`, so a TV on
   the network showing that page stays silent. Media rows may be `audio`.
   **Tirar o vídeo · o som continua (2026-10-13, as in Holyrics):** the
   player's eye button moves a video file on the projector into the audio
   channel (`media.toAudio`: same second, volume and pause; a list goes
   along, only what can be heard; allowed while locked) and "Mostrar o
   vídeo" moves it back (`audio.toMedia`). YouTube cannot play hidden, so
   it is refused. There is no cut at the switch (2026-10-14): a window's
   `<video>` elements come from one pool by url (`src/lib/mediaPool.js`,
   used by `LiveVideo`), so the media layer's player lets the element go
   and the hidden audio player takes the same one in the same React
   commit, still playing; detached and attached again inside one task, it
   never pauses or reloads. One let go and not taken back is paused at
   once (an aviso or a timer over it; Tela preta and Logo silence nothing)
   and thrown away after a few seconds. The picture fades (Rodada G4, see §3).
   **Level meters:** the console reads the computer's own output (system
   loopback, `meterStore.js`); nothing taps an element. Where sound plays
   (`LiveVideo` with a `meter` layer: the projector's media and audio, the
   video screens) the output only reports the item's duration over
   `keryx:meter` (`useDurationReport`), relayed by the main process to the
   console's player. Nothing is stored. YouTube reports its duration only.
4. The rest of the engine and outputs. **Done** (decided 2026-10-06: engine
   and outputs only; today's operator pages are not rewired, because the
   redesign replaces them).
   - `/Projection` renders every layer: tools on the shared clock,
     communication (`CommunicationProjectionView` live mode: counted from
     `startedAt`, sequences advanced by the desktop projector), media,
     content over the background layer (image, colour or video loop),
     overlays (the renderer's `Overlays`) and the alert on top, black/logo over all.
   - `CommunicationProjection` is a view of the communication layer;
     `BibleMaterialProjection` of the school layer (no `?channel=` needed);
     the alert renderer and the video screen show the live alert.
   - Outputs can be opened by the main process (`keryx:displays:open`,
     `outputs.open`), and each has "Abrir ao iniciar" in Telas e saídas
     (`openAtLaunch` in the assignment). Comunicação is an output too.
   - Network screens: `/Projection`, `/PastorView` and
     `/CommunicationProjection` join the list.
   - **Transmissão** (2026-10-10, the UX research's P2 presets):
     `/StreamView` is a network screen for OBS (Fonte de navegador, 1920 ×
     1080). A transparent page with the slide as a lower third: lyrics,
     Bible text without its verse numbers plus the reference, text slides.
     Media, videos, avisos and tools never reach it, and Tela preta, Logo,
     Limpar and Encerrar clear it (`src/lib/streamCaption.js`, tested). The
     outputs are grouped by what they are for (`GROUPS` in
     `src/lib/console/outputs.js`): Público, Palco, Transmissão, in Saídas,
     Telas na rede (each screen with its own address to copy) and the
     network's screen picker.
   - Still on the old paths at the time, until the redesign replaced their
     pages: the Ferramentas and Comunicação pages (postMessage), the Painel
     do operador's alerts (`AlertMessage`) and BibleSchool
     (`BibleProjectionSync`). All retired in migration phase 8 (2026-10-08);
     the tables stay as user data.

Not in part 1: devices and scenes (`ProjectionDevice.current_output`,
`DeviceView`, `OperatorPanel`) and `BannerProjection` wait for the UI
redesign.

### The console (phase 6, part 2)

Decided 2026-10-07 after the mockup in Claude Design (`docs/design-system.md`
has the link and the tokens). One screen, `/Console`, replaces the operator
pages: the library (Letras, Mídia, Avisos), the slides in hand, Programa and
Prévia, Camadas, Setlist, Bíblia as its own environment, the
command palette (`/`) and Saídas (with *Travar telas*). (The Linha do tempo
strip it also had was removed on 2026-10-12: the church plans the order, not
the times; the top bar's service clock stays.)

- **Verses on screen** follow one set of rules wherever they come from
  (`src/lib/console/bibleVerses.js`, tested; `stageFromVerses` in
  `stage.js`): one verse is its whole chapter, one verse per slide,
  starting there (only a move when that chapter is on air); a range is
  that passage, grouped per slide. The Bíblia environment and the palette
  (a reference prepared in the KERYX environment, Shift+Enter a
  `BiblePassage` + `ServiceItem`) both use it.

- **Programa / Prévia.** A click anywhere prepares a *stage*
  (`src/lib/console/stage.js`: the live-state operation that would put the
  item on air, plus title, slides and a start index). Only "Enviar ao ar"
  (Enter) sends it. The Prévia monitor is the stage applied with `applyOp` to
  a copy of the current look; both monitors are `ScreenRenderer`, the
  projector's own component, scaled by container units.
- **Travar telas** (2026-10-10; it replaced Ensaio, a local copy of the
  document). The live state's `locked` flag (`screens.lock`), checked in
  `applyOp`: while locked every op that would put something new on the
  screens throws a 423; removals, `screen.set`, `idle.set`,
  `session.end` and the outputs' `*.advance` pass (`WHILE_LOCKED`).
  Being in the shared rules, it holds for the console, the outputs and the
  preview server alike; `restoreState` comes back unlocked (still locked
  after a recent crash).
- **Engine additions for it:** `history` (what the main layer showed before
  each change, for "Voltar ao anterior": its first line straight back on air on
  its slide, the others through the Prévia), `session.item` (the ServiceItem on air), the `logo`
  layer, and the style keys `text_align`, `text_position`, `transition`.
- **Camadas** edit the live state directly: Logo = `logo.set`, Sobreposição
  = `overlays.set`, Texto principal = `content.update { style }`, Fundo =
  `background.set/clear`. A theme is a `ProjectionTheme` row; the panel
  shows "Modificado" when the style on air differs from it.
- The **Setlist** is `ServiceItem` rows of the church's active culto, else
  of the shared Setlist (`consoleSetlist.js`); drag reorders by writing `order`. The timeline's real lane is
  the console's own log of when each item went on air (localStorage per
  service); the planned lane is `Service.startTime` plus durations.
- **Saídas** = the main process's output windows (`keryx:displays:list`,
  polled) plus the network screens connected right now (`electron/lan.cjs`). The quick alert is the
  one control that bypasses the Prévia (`alert.show`).
- The layout (module sizes, collapsed, hidden) is saved per profile in
  localStorage (`src/lib/console/layout.js`); "Restaurar layout" resets it.
- **One console, always live (2026-10-07).** The top bar is a menu bar: the
  KERYX mark opens the menu, the tabs **KERYX | Bíblia** switch environment,
  then the search, the **service clock** (from the service's scheduled time;
  `serviceClock` in `src/lib/console/timeline.js`), the clock, the outputs
  status and the Telas group. There are no steps: preparing while live is
  safe because nothing reaches the screens without sending, and *Travar
  telas* freezes them for a rehearsal. **Verificar** (`VerifyView`) is an
  overlay opened from the Saídas popover or the KERYX menu: output windows
  and network screens, every media file of the setlist (a HEAD request to
  the local media server, which answers 404 when a file is gone), fonts, the
  Bible versions installed for offline use and what needs the internet. The
  bar never wraps: container queries drop the clock, then shorten the
  outputs label and the search as the window narrows. The projector output
  opens with the app on first run, and a live send reopens it if closed;
  the idle screen is the church logo, plain black, or a **wallpaper** the
  operator chose (`idle.set {mode, url}`: `idle` stays the mode string,
  `"logo" | "black" | "background"`, and the image is `idleUrl`, so old
  saves and every `idle === "black"` check keep working; in the live state
  so every screen renders the same emptiness). Logo or Preto keep the last
  wallpaper, so Fundo brings it back. With nothing on air the Fundo
  shows the papel de parede (`defaultFundo.js`): the culto's, else the
  church's, each only while its file is here; with none, the idle screen. The
  url goes through the live client like every media URL
  (`keryx-media://` in the document), so network screens load it too.
- **Tela preta and Mostrar logo always act on the real screens**, in every
  view and mode: they are the emergency actions. A failing output is a pill
  in the top bar in every view, never over a monitor.
- **Selection vs. on air (Holyrics, 2026-10-07):** the slide or verse on
  air is green, the selection is gold. ←/→ move the air; ↑/↓ move the
  selection (`selUp`/`selDown` in `keys.js`) without touching the screens;
  Enter or a double click projects it. In the Bible a single verse goes out
  as the **whole chapter**, one verse per slide, starting there (each slide
  carries its own reference, `slide.ref` in the live state), so ←/→ keep
  walking the chapter; a range picked on purpose goes out as that passage.
  The Bible column shows "No ar agora" only (no Prévia).
- **Layer order:** fixed, the program's (`LAYER_ORDER`, top first: logo,
  overlays, content, background) on every screen; nobody reorders it (owner
  2026-10-28, Camadas K1 = A — the `layers.order` op and `live.layerOrder`
  are gone, an old saved order is dropped). Alert, video-channel cover and
  black/logo stay above all.
- **Editor de música** is a view inside the console (`SongEditor.jsx`,
  canvas artboard 16), opened from Biblioteca › Letras (Editar, "+ › Nova
  música") and after a web import. Lyrics split live into slides
  (`slidesFromLyrics`, `withTimings` in `src/lib/songImport.js`, tested);
  a song keeps its saved slides until its lyrics change. On the desktop
  `/Home` redirects to the console. A live send of a song records
  SongHistory (and nothing on the Song itself: a play is not an edit).
- **Bíblia environment, the rest** (phase 6): the centre panel reads
  (Ler), searches (Buscar) or compares (Comparar). Buscar is `searchBible`
  over the installed Bíblia: every word and "quoted phrase", accents and
  case ignored (`src/lib/bibleSearch.js`, tested; the main process
  looks, a book per turn: `electron/bibleSearch.cjs`), whole Bíblia / AT / NT /
  this book, canonical order, the hits marked; ↑/↓ walk the results, Enter
  or a double click projects from that verse (its chapter, as in Ler); the
  top field and the palette ("Buscar … na Bíblia") start a search when the
  text is not a reference. Comparar sets up to four versions side by side
  (text through `getChapter`; a version that cannot load says why in its
  column), each with Enviar and Usar. Notes on one verse and favourites are
  `BibleNote` rows (`useBibleNotes`; the old local favourites move there
  once); a verse with a note is marked in Ler; notes never reach the
  screens. A Bible slide says where its verse numbers are
  (`slide.marks`, else its label, else in sequence: `src/lib/verseMarks.js`):
  "930 anos" stays text on the screen. On the
  desktop `/Bible` redirects to `/Console?env=biblia`.
- **Escola bíblica** is a view inside the console (`SchoolView.jsx`, canvas
  artboard "Escola bíblica"): turmas (`BibleSchoolClass`) with their data
  and students — a click marks today's presence (`attendance` dates) —,
  the lesson materials (`BibleMaterial`, grouped by lesson, edited in place:
  slides, quiz, text, video, image, teacher's notes, colours) and, on the
  right, the console's own Programa and Prévia. Materials go on air like
  any stage (`stageFromMaterial`, `src/lib/console/stage.js`, tested):
  slides and text as `content` slides (a slide's image is drawn above its
  text), the activities (quiz, Verdadeiro ou falso, Complete a frase,
  Memorizar, Discussão; Rodada E4) as slides carrying `activity`, revealed
  on the same slide (`content.reveal`, → / ←; `content.revealed`), video
  and image through the media layer. The teacher's notes travel in
  `content.stage` (a picture's or a video's in `media.notes`; the stage
  screen's notes banner) and show in the
  console's Prévia column; the projector never draws them. Materials join
  the Setlist (ServiceItem type `MATERIAL`; planner "EBD"; "Setlist" in the
  view) and the palette. (The live state's old `school` layer and
  `/BibleMaterialProjection` were removed in phase 8.)
- **Relatórios** is a view inside the console (`ReportsView.jsx`;
  arithmetic in `src/lib/console/reports.js`, tested): by period (30 dias,
  3 meses, 12 meses, tudo), the songs most sent live (SongHistory, written by
  the console's send), plays by song category, cultos per month, the CCLI
  report (songs with a CCLI number played in the period; Copiar as
  tab-separated text, Salvar CSV) and the history with a filter. On the
  desktop `/Analytics` and `/SongHistoryPage` redirect to
  `/Console?reports=1`.
- **Planejador de culto** is a view inside the console
  (`ServicePlanner.jsx`, canvas artboard 17): the culto and its Escala on the
  left, the Setlist on the right with sections (ServiceItem type `SECTION`),
  the total and, only with the church's Previsão do culto on and a start time
  in the culto, the planned times and the end (`plan()` in
  `src/lib/console/setlist.js`, tested), templates that keep `contentId`,
  duplicating the previous culto and the PDF. It writes only the database;
  nothing there touches the screens. Sections never reach `buildStage`, the Próximo line, the
  timeline or the palette (`playableItems`). ANNOUNCEMENT items play as
  `communication.show`. On the desktop `/Services` and `/Services/:id`
  redirect to `/Console?planner=…`.
- **Configurações** is a view inside the console (`settings/SettingsView`,
  canvas artboard 20): Telas e saídas, Telas na rede, Bíblias instaladas,
  Igreja (name, city, logo on the profile), Temas, Letras, Dados e
  atualizações, over the same desktop bridges the old page used. Esc goes
  back to the console and never ends the projection from there. On the
  desktop `/Settings` redirects to `/Console?config=telas`.
- **Setlist without a service:** the first item added (drop, "Adicionar",
  the Bible's "Adicionar à setlist") makes the church's shared Setlist, one
  Service of `service_type: "console"` (`ensureService`; until 2026-10-29 it
  was a draft of the day).
- **"+" beside every search** (`AddMenu`): Letras — "Do computador…" (txt,
  ChordPro, cifra, the JSON export; `songsFromFile` in `src/lib/songImport.js`,
  the text ones in `src/lib/songFormats/text.js`) and
  "Na internet…" (`LyricsSearch`, main process `electron/lyrics.cjs`:
  LRCLIB first (lrclib.net, open API, no key, full lyrics; duplicates folded
  by title and artist), plus the letras.mus.br search index (Vagalume was
  dropped 2026-10-10: its API is down); letras.mus.br lyric pages refuse automated
  reading, so those open in the browser and are pasted — KERYX does not get
  around that block). Mídia — files via `src/lib/mediaImport.js` and
  "Biblioteca de mídia…". Avisos — "Novo aviso…" opens the aviso editor.
  Bíblia — install a version.
- **Biblioteca de mídia** is a view inside the console (`MediaView.jsx`,
  canvas artboard "Biblioteca de mídia"): grid or list, kind tabs and
  categories (pt-BR labels over the stored sermon/worship/… values),
  "Enviar arquivos" (several, with progress), YouTube links, rename (F2),
  recategorise, "Tocar em sequência" (`media.playlist` for pictures and
  videos, the audio channel for audio; PowerPoint is said to be skipped),
  Delete asks once (`deleteSeveral`) and only takes the row out (the file stays in the media
  folder). A Media row whose file is gone is flagged `missing` by
  `useLibrary` from `integrations.Core.FileInfo` (desktop:
  `keryx:media-info`, a stat in the media folder; network screens report
  nothing) and offers "Localizar…"; the console refuses to send it. A
  file's duration is read by the console, once (`usePosterBackfill`).
- **Avisos** (CommunicationVideo) go on air as `communication.show` (one, or
  a playlist with "Tocar todos"). `ScreenRenderer` draws them in full on
  every output: the five kinds (Contagem regressiva, Cronômetro, Chamar
  atenção — new type `attention` —, Anúncio, Imagem + texto), size, font,
  colour or gradient, effect, alignment and position, a background image,
  colour, video or a loop of files (`fileAt` in
  `src/lib/console/notice.js`, the same file at the same second on every
  screen), the church logo in a corner, and — only on outputs of this
  computer (`audio`) — background audio and a Web Audio chime. The last
  ten seconds of a countdown pulse red. `useNoticeAdvance` (projector and
  `/CommunicationProjection`, which now renders with ScreenRenderer too)
  moves a sequence on at the end of each piece. The **Editor de aviso**
  (`NoticeEditor.jsx`) edits all of it with a live 16:9 preview; saving
  touches the library only, "Pôr na prévia do console" prepares it.
- **The player** (`PlayerBar`, logic in `src/lib/console/player.js`) sits
  between the Programa and the Prévia, in a slot that is always reserved
  (hidden when nothing plays, so the monitors never move): what plays with sound (video screens, a video or YouTube on
  the projector, the audio channel; a switch when several play), Anterior
  (previous in a list, else back to the start), −10 s, Tocar/Pausar (Space),
  +10 s, Próximo, Parar, position and seek, mute and a volume slider, the
  L/R meters (live only) and where the sound comes out, with a warning when
  the projector window is closed. In the library, an audio file prepares on
  the audio channel and "Tocar em sequência" queues every audio of the list.
- Keys (`src/lib/console/keys.js`): a mouse click never leaves focus on a
  control (the console blurs it), so after clicking a song Enter sends it and
  the arrows move the slide or verse on air, as in Holyrics. A control
  focused with Tab keeps its own Enter/Space; Ctrl+Enter sends from anywhere
  but a text field. **A double click sends to air** (user decision
  2026-10-07, replacing the earlier no-double-click rule): library rows,
  setlist rows, slides and Bible verses; one click still only prepares, and
  Esc plus "Voltar ao anterior" are the net. Dragging does the same spatially:
  a row dropped on the Prévia prepares, on the Programa sends, on the Setlist
  becomes a ServiceItem (`src/lib/console/dragStage.js`). **Esc takes the
  projection down at once** (closing an open popover first; in a text field
  it only leaves the field), the player's music with it (Rodada G3,
  2026-10-17; it kept playing before). AltGr
  (Ctrl+Alt) is typing. In the Bible environment a letter or digit opens the
  quick jump (`BibleQuickJump`, `src/lib/console/quickRef.js`): "jo 3 16-18"
  fills Livro, Capítulo, Versículo — Space or Tab completes the book; Enter
  selects the verses, Enter again sends. B stays Tela preta there. Output
  windows give the keyboard back to the window that opened them, never
  throttle and never pause covered video (occlusion tracking off), and the
  projector itself handles Esc, B and L if clicked.

Everything the old pages did is in the console (Músicas, Cultos, Mídia,
Comunicação, Configurações, the Bíblia, the Escola bíblica, Relatórios); the
old pages, their shell and their projection paths were removed in phase 8.
`docs/migration-inventory.md` lists every function of the old pages and
where it went (or why it was retired), the bugs not carried over, and the
phases of the migration.

## 3. Outputs and displays

**As it is now (2026-10-08):** only the console is in the Windows taskbar,
as in Holyrics. Every output window (projector, lyrics, video, stage,
pastor, avisos) is created with `skipTaskbar` (`windowOptions`, both paths:
a page's `window.open` and `outputs.open`/"Abrir ao iniciar"), and
`track`/`present` set it again before any change to full screen (on Windows,
changing it on a window already full screen can bring the button back). An
open output has **Trazer para a frente** in the Saídas popover and in
Configurações › Telas e saídas (`showInactive` + `moveTop`, the console
keeps the keyboard). **Closing the console closes KERYX** and every output
(the console's `close` event calls `app.quit()`; the import restart uses
`app.exit()`, which skips it, and the updater's `quitAndInstall` is already
quitting), so the app never keeps running unseen with the network server up.
The smoke checks that every output is off the taskbar and that closing the
console quits with an output open. Measured on Windows 11 during a smoke
(UI Automation on the taskbar, window styles): the app had one taskbar
button while 2–3 of its windows were open — the outputs are off the
taskbar. **Alt+Tab (2026-10-08):** `skipTaskbar` alone does not take a
window out of Alt+Tab, so output windows are also created with
`type: "toolbar"` (WS_EX_TOOLWINDOW; creation-time only, in `windowOptions`).
Measured during a smoke (window styles of the app's windows every 3 s): the
console was the only KERYX window Alt+Tab would list; the outputs had
`tool=True`. The smoke clicks into the projector (real focus) and types
→, B, L, Esc and Ctrl+W there (`outputKeys`); it passed with the projector
full screen on an external monitor (2026-10-09). `focusable: false` is not an option: outputs handle
those keys.

- **Display manager** (main process, Electron `screen` API): lists monitors,
  stores a mapping `display id → output kind` (projector → `/Projection`,
  TV → `/LyricProjection`, stage → `/StageView`, …) in settings, and opens
  each output as a frameless, fullscreen, always-on-top `BrowserWindow` on
  its display at launch and when a monitor is plugged in. Settings gets an
  "Ecrãs" section with a picture of the monitors to drag outputs onto.
  Built (2026-10-16, the design audit's WIN-01/02/16): an output whose
  monitor leaves waits hidden and comes back full screen with it (never a
  frameless window over the console), a monitor change elsewhere leaves an
  output in place alone, and while any output is open a
  `powerSaveBlocker` ("prevent-display-sleep") keeps Windows from turning
  the displays off (`electron/outputs.cjs`, `outputs-manager.cjs`, tested).
- **`window.open` keeps working:** pages open the projector with
  `window.open(...)` (`src/lib/projectionWindow.js`, `Home`, `Services`,
  `BibleSchool`). The main process intercepts these by window name and
  places them on the configured display instead of a popup. `postMessage`
  between opener and output works in Electron, so phase 1 needs no page
  changes here either. The live-state redesign retires it.
- **As built (phase 2):** the main process places windows, it does not open
  them. Pages hold the `window.open` handle and `postMessage` through it
  (`/Projection` receives slides only that way), so a window the main
  process opened itself would be deaf. **Phase 6:** outputs render the live
  state, so the main process opens them too: "Abrir ao iniciar" per output,
  and `keryx:displays:open` (Testar uses it). Settings has
  "Testar" and "Fechar" per output; Ctrl+W closes a fullscreen output; the
  numbers are primary display first. Unit tests cover the placement rules
  (`electron/outputs.test.cjs`), and the smoke run opens a real output
  (`KERYX_SMOKE_FULLSCREEN=1` also tests an explicit assignment).
- **Keyboard and safety:** outputs take the screen keys (`screenKeyOp`, by the
  church's letter and Esc choices); Esc in the console ends what is on air;
  closing the console closes every output.
- **Per-output settings and layouts (2026-10-12).** Each output page has one
  `OutputPref` row (name, icon, Conteúdo, Mostrar, scale, margins, logo,
  theme, page options) shared by its window and the network screens on that
  path. Each screen draws its own **design** (`OutputPref.design`, else a
  factory one: `factory:palco`, `factory:pastor`…):
  a 16:9 canvas of elements in % of the screen — the pure model is
  `src/lib/layouts.js`, drawn by `src/components/screen/LayoutRenderer.jsx`
  on the output, the network screen, the console's previews and
  the editor (`ScreenEditor.jsx`, a page of THE window). Outputs stay the
  fixed list; `ScreenLayout` rows are only the church's templates to start a
  design from.

- **Generated backgrounds (2026-10-12).** The live `background` layer can be
  `{ kind: "generator", value: <id>, gen: { speed, scale, intensity, detail,
  spacing, persistence, contrast, colors } }`: `shared/generators.mjs` says
  what the numbers are (the main process checks them in `background.set`),
  `src/lib/generators.js` holds the names and the presets,
  `generatorShaders.js` the WebGL 1 shaders, and `GeneratorBackground.jsx` draws
  one on a canvas inside the renderer. A
  theme keeps one in `ProjectionTheme.background_generator`.

- **The eye's picture fades (Rodada G4, owner 2026-10-17).** "Tirar o
  vídeo" (`media.toAudio`) and "Mostrar o vídeo" (`audio.toMedia`) carry
  the church's "Ao tirar do ar" fade (`EXIT_OPS`, `live.fade`), and so does
  a single video that ends by itself (the projector's `media.clear`), so
  every output ghosts the screen before over the one now
  (`screenExitMs`). What each window shows during the fade:
  - **the sound engine (`/Som`):** the hidden audio player mounts before the
    screen and takes the `<video>` from the pool in the same commit, so the
    sound never stops; the ghost's `LiveVideo` finds the file held
    (`mediaPool.held`) and fades out a canvas still of the frame it took
    over (object-contain on black; the poster when the frame cannot be
    drawn) — one element, no reload, no echo;
  - **the output windows, TVs and the console's Programa monitor** (no audio
    player): the ghost takes the element and the video fades out playing,
    its volume coming down with it (the Programa's is muted anyway);
  - **Mostrar o vídeo:** the screen it covers fades out over the video,
    which the media player takes back from the audio player in one commit.
  The smoke checks one element still advancing at full volume right after
  the click; how the still looks needs a real window.

## 4. Media on disk

- Files live in `%APPDATA%/KERYX/media/<uuid>.<ext>`, the database stores
  the relative path, and the local server serves them at `/media/…` to every
  window and network screen. Videos play from disk through the normal
  `<video>` tag.
- `MediaUpload` and `BackgroundGallery` stop writing base64 data URLs into
  rows (today a 200 MB video becomes a 270 MB database row).
- **As built (phase 3):** both upload through `UploadFile` into the media
  folder. Rows store `keryx-media://<file>`. Files shipped with the app
  (`resources/`: 19 backgrounds, the church logo) are served under
  `/media/bundled/…` and referenced the same way, so they pass the pages'
  `startsWith("http")` checks. Three Unsplash photos the old lists used no
  longer exist and were dropped. The import (`npm run db:import`) downloads
  files from Base44's CDN into the media folder and points known Unsplash
  URLs at the bundled copies (`scripts/localize-media.cjs`).
- Thumbnails (2026-10-14): a video's still is `Media.thumbnail_url`, a JPEG
  in the media folder like any file (`keryx-media://`). The console takes
  it (`usePosterBackfill` in Console.jsx: one video at a time, those just
  sent and the ones from before, never while something is on air; `src/lib/mediaPosterCapture.js` draws a
  frame of a never-shown `<video>` to a canvas and sends it through
  `UploadFile`), filling the duration when the row has none. "Localizar…"
  (`Media.relocate`, `electron/db/relocate.cjs`: every row that named the lost
  file names the new one) clears it so a new one is taken. It rides in the live item as `poster`
  (`stageFromMedia`), so the Prévia shows the frame instead of a black box;
  the Biblioteca's Imagens and Vídeos show the picture on hover, and the
  media library's grid uses it instead of opening each file.
- `powerpoint` as a media type can't be rendered offline by Electron; v1
  accepts PDF exports and says so in the UI.

## 5. Bible: installed once, then local

Before phase 3 nothing read the `bible_verse` table; every verse came from
`abibliadigital.com.br` with the AI as fallback.

- **Not bundled.** NVI (Biblica), ACF (Sociedade Bíblica Trinitariana do
  Brasil) and AA (Imprensa Bíblica Brasileira) are all copyrighted editions.
  An earlier draft of this plan called ACF/AA public domain; that was wrong.
  KERYX ships no Bible text. Each church downloads a version once (NVI,
  ACF, AA ≈4 MB from `thiagobodruk/biblia`, the source the web app already
  used; ARA, ARC, NAA, NTLH, KJA ≈1.6 MB zips from bolls.life, since
  2026-10-20; the open editions BLIVRE, NBV, BPM and BLT as eBible.org's
  `_vpl.zip`, credited in Configurações › Sobre) or installs it from a
  file in any format `electron/bibleFormats.cjs` reads (USFM, VPL, OSIS,
  Zefania, MySword, JSON; e-Sword, PDF and Word refused). A file the church
  owns can also become an edition of its own (a sigla and name it gives,
  a `BibleEdition` row, this computer only, never synced); it lands in `bible_verse`
  (31k verses, a couple of seconds) and works offline from then on.
  Bíblia › Mais › Bíblias instaladas, and a prompt above the verse search
  while none is installed (`BibleInstaller`, `electron/bible.cjs`).
- **One source of verse text:** `src/lib/bibleText.js` (`getChapter`,
  `getPassage`, `searchVerses`, `searchBible`, `readChapter`). Order: local
  database → bolls.life online (abibliadigital until it went down in October 2026). The console's Bíblia (read, search,
  compare), the planner and the palette all use it. KERYX never asks an AI
  for scripture.
- **Which edition (2026-10-10, owner's decision):** the one the operator
  chose, even when another is installed: installed, it is read here; not
  installed but published online (ARA, ARC, NAA, NTLH, King James, or NVI /
  ACF before installing), from the internet, marked "pela internet"; and a
  chapter that cannot be fetched comes from the first installed edition, a
  toast and the Bíblia's warning line saying so ("ARA sem internet · João 3
  na NVI"). AA exists only as an install, so an installed edition stands in
  for it. `editionPlan` / `readByPlan` in `bibleBooks.js` (tested),
  `readChapter` in `bibleText.js`. Comparar shows each edition as itself
  (no fallback). Verificar says, per edition in use, what happens without
  internet.
- **References and books:** `src/lib/bibleBooks.js` parses "Jo 3:16",
  "1Co 13:4-7", "salmo 23" (accents optional), and holds the version list.
  Its verse-count table was wrong in ~165 chapters (Levítico 23 listed 9
  verses instead of 44); it is now taken from the texts.
- Word search runs locally, ignoring case and accents ("coracao" finds
  "coração"), ~0.4 s over a whole version; an FTS index can make it instant
  if that matters.
- AA marks explanatory phrases with `{…}` (286 verses); the text is stored
  and shown exactly as published.

## 6. Internet-dependent features, kept optional

| Feature | v1 behaviour |
| --- | --- |
| Verse lookup and Bible search | **Local** once a version is installed (section 5); other versions online only. |
| Lyrics import from URL, song search (AI) | Out of v1 (decision 4). |
| YouTube projection | Needs internet by nature; unchanged. |
| Unsplash backgrounds (30 hard-coded URLs) | **Done:** bundled (`resources/backgrounds`, 7 MB). |
| Base44 CDN logo in `Layout.jsx` | **Done:** bundled default (`resources/branding`); the profile logo overrides it. |

## 7. Network screens (tablets, stage monitor, smart TVs)

**As built (phase 5):**

- `electron/lan.cjs` listens on `0.0.0.0:7701` **only when "Telas na rede" is
  on** in Settings (`electron/network.cjs`; Windows asks for firewall
  permission the first time). It is a separate server from the loopback one.
- It serves `index.html` only for `/` and the network screens
  (`NETWORK_SCREENS`: Projeção, Letras, Palco, Vídeo, Avisos, Pastor,
  Transmissão), injecting `window.keryxLan = true` and the check of the browser
  (`oldBrowser.cjs`). Operator pages get a 404.
  Assets and media are served; nothing outside `dist/` and `media/`.
- `/api/db` is read-only and answers only the rows the screens' pages draw
  from (`SCREEN_ENTITIES` in `lan.cjs`: OutputPref, ScreenLayout,
  ProjectionTheme, BackgroundPref, ServiceItem, Media, and the User row by
  `get`; a new one goes there, `lan.test.cjs` checks it against the pages' code), needs an
  `X-Keryx` header (blocks cross-site form posts), and caps the body.
  `/api/events` is Server-Sent Events carrying those rows' changes only;
  `EventSource` reconnects by itself and the page refetches on reconnect (it
  fires `online`).
- A request whose `Host` is a domain of the internet is refused (421,
  `lanHost`): addresses, names with no domain and `.local`/`.lan`/`.home`
  endings only, so a site cannot read this server by DNS rebinding.
- Optional 4–8 digit PIN (one is made the first time the screens are turned on): a form at `/lan/pin`, an HMAC cookie for a year,
  five wrong tries lock that address out for a minute, 30 from all of them in
  10 minutes close the form for 10 (`createCodeBudget`; the phones' codes have
  their own count; the bell says so), changing the PIN signs every screen out.
- In the browser, `src/api/backends/network.js` gives the desktop adapter the
  same bridge shape over HTTP/SSE, so pages are unchanged; `App.jsx` routes a
  network screen to the screen pages and a picker (`NetworkHome`).
- Every screen page renders the live state (`GET /api/live`, then the
  `live` events of `/api/events`), `Projection`, `PastorView` and
  `CommunicationProjection` included; none follows `LyricSync` or
  `postMessage`.
- QR codes and copied screen links use the network address
  (`useLanBaseUrl`); with network screens off they say how to turn them on.
- The smoke run opens plain browser windows against the LAN server and checks
  that projected lyrics reach them, the stage follows slides, operator pages
  are refused and the PIN form appears; 10 node:test cases cover the server.

Original plan, for reference:

- The main process serves the same bundle on `0.0.0.0:7701`, restricted to
  screen routes (`/LyricProjection`, `/StageView`, …). Operator routes are
  only served on `127.0.0.1`, so a phone on the Wi-Fi can't open the control
  panel. The Settings page shows the address and a QR code.
- Screens talk to the main process over WebSocket for change events and
  HTTP for reads. Optional 4-digit PIN, remembered per device.
- Screens reconnect automatically and show the last state while offline
  (the existing `useOfflineCache` and reconnect hooks already behave this
  way).

## 8. Backups, updates, packaging

**As built (phase 4):**

- **Backups** (`electron/backup.cjs`): a consistent copy of `keryx.db` without the
  Bíblias (one file beside the copies, `keryx-biblias-<pc_id>.db`,
  `backupBibles.cjs`) on launch and on close, one file per day
  (`keryx-YYYY-MM-DD-<pc_id>.db`), this computer's newest 14 kept, written under a temporary name
  so a full disk never replaces a good backup. The folder is configurable in
  Settings; an unplugged USB falls back to `%APPDATA%\KERYX\backups` rather
  than skipping. **Which copies go and where** (2026-12-22): this computer's
  last copy made comes first, one dated after today last (`newestFirst`: a
  wrong clock never costs the copy just made; the bell asks for the date).
  With the disk full, this computer's oldest copies give their place one at a
  time, never the newest and only if they make the room; if the chosen folder
  still has none, the day's copy goes to the default one and the bell says so.
  The opening copy and "Fazer backup agora" are written by a worker thread on
  a connection of its own (`prepareBackup`, `system.backupSoon`), so main goes
  on serving the outputs; closing, and a thread that fails, copy on main as
  before. The console opens during the opening copy; what writes by itself
  (the Bíblias' downloads, the sync, the GERAR) starts after it
  (`electron/afterBackup.cjs`). A day's copy goes without the Bíblias only when
  their file holds every edition of that moment, else it is whole. **Media** (2026-10-09): in a folder the church chose (not the
  default one, which is on the same disk) the media folder is mirrored into
  `<folder>/media` (`mirrorMedia`): in the background on launch, with
  "Fazer backup agora" and when the folder changes, never on close (it cannot
  wait). Only new or changed files are copied (size and mtime; copies keep the
  source's times), each under a temporary name first; files deleted in KERYX
  stay in the mirror; a file that would leave less than three copies of the
  database free (512 MB at least) stays out, and the bell says how many. Settings shows the files, size and last copy.
- **Restaurar um backup** (2026-10-09, `archive.stageRestore`): Settings
  lists the folder's daily backups; one is staged like an import (copied to
  `pending-import/`, `quick_check`ed), with a media folder made of today's
  files (hard links, a copy where linking fails) plus what only the backup's
  mirror still has, and with its Bíblias back in (`fillBibles`: from today's
  database, else from the file beside the copies; the dialog names the ones
  neither has); a native dialog asks once more, the app restarts, and
  `applyPendingImport` swaps it in, moving today's data to
  `before-import-<time>/`. **Only what the operator said yes to goes in**
  (2026-12-22, DEZ-037; the same for Importar): their answer writes
  `pending-import/confirmed.json` (`confirmPendingImport`, with the sync's
  choice inside) right before the restart. At launch, only the KERYX that
  holds the single-instance lock looks at the staging: without that file it
  is thrown away (KERYX closed during "Importando…"); with it, the staged
  database is checked once more and swapped, a file another program holds
  tried again for about 3 seconds. A swap that fails puts the old data back
  **and ends there**: the staging goes too, and the box says to do it again.
  One the power cut in the middle goes on at the next launch from the rename
  it stopped at, in the same `before-import-<time>/`.
  After one that worked the bell says where the old data is. A `-wal` beside
  the file restored comes along and is folded in, as is the live one before
  it is set aside; a read-only mark on the backup is taken off its copy.
- **A database that does not open** (`electron/dataRescue.cjs`): Windows asks
  whether to restore the newest backup that opens; the damaged file is kept, and
  a computer that syncs then reads its own objects in the account once more
  (`sync.afterRescue`).
- **Exportar tudo / Importar** (`electron/archive.cjs`): a zip with a
  manifest, the database and `media/` (`zipWrite.cjs`, one writer for the
  three zips: a media file that cannot be read stays out, named in the
  manifest's `left` and in the toast). Import validates the zip (only
  expected names, so a path-traversal entry is refused; the database must pass
  `quick_check` and have KERYX tables), unpacks to `pending-import/`, and the
  next launch swaps it in *before* the database opens (Windows cannot replace
  an open file). Replaced data is moved to `before-import-<time>/`, never
  deleted; a swap that fails halfway puts the old data back.
- **Logs and diagnostics** (`electron/logger.cjs`, `system.cjs`): a daily log
  in `%APPDATA%\KERYX\logs` (7 days) including crashes; "Salvar diagnóstico"
  saves a zip of the recent logs plus system info (versions, displays, output
  assignments, installed Bibles, backup state). Nothing is sent anywhere.
- **Updates** (`electron/updater.cjs`, electron-updater, from
  comunidadegerar/keryx-releases): checks on launch and every 6 hours
  (`electron/updateSchedule.cjs`), again 30 s / 2 / 10 / 30 min after a check
  that failed (a PC that boots before its network does: the log of
  2026-10-10 shows `ERR_NAME_NOT_RESOLVED` on launch and nothing until the
  operator pressed "Verificar") and 15 s after the PC wakes. By
  default it only tells (the bell, and "Atualizar agora" under Configurações
  in the KERYX menu); **Atualizar automaticamente** (Configurações › Dados)
  checks at once on launch and downloads what it finds. Every state change is
  pushed to the console (`keryx:update`), which shows a popup with a progress
  bar (MB, speed, time left): opened by "Atualizar agora", or by itself when
  auto is on and an update turns up in KERYX's first 3 minutes (never after a
  crash, nor once the screens were used).
  Installing (a silent `quitAndInstall`, about 30 s with the outputs closed)
  is the console's call, never the main process's: with nothing on the screens
  since the popup opened and no page unsaved it counts down 10 s (Cancelar stops it), else it waits for
  the operator's click ("Instalar mesmo assim" with something on air). Rules in `src/lib/console/updates.js` (tested).
- **Notifications** (`electron/notifications.cjs`, tested): the console's
  bell, red dot while unread, kept in settings.json (30 at most, one per
  key). Today: an update found, downloaded or failed, "KERYX atualizado para
  a versão X" after one, and backups that went to the default folder or left
  media out. Each may carry an action the console runs (`update`,
  `settings:dados`).
- **Installer:** `npm run dist` → `release/KERYX-Setup-<version>.exe` (NSIS,
  per user, pt-BR, desktop and Start-menu shortcuts, unsigned: Windows shows
  the "Run anyway" prompt once). Uninstalling does not delete
  `%APPDATA%\KERYX`. `npm run dist:dir` builds the unpacked app only.

Original plan, for reference:

- **Backups:** SQLite online backup to `<backup folder>/keryx-YYYY-MM-DD.db`
  on launch and on close, keeping the last 14; the folder is configurable
  (USB stick, network share, OneDrive folder). "Exportar tudo" produces a
  zip of database + media; "Importar" restores it.
- **Updates:** `electron-updater` against GitHub Releases. The app checks on
  launch and shows "Nova versão disponível", never installs on its own.
- **Packaging:** `electron-builder`, NSIS installer, unsigned (single-church
  use; the first run shows the SmartScreen "Run anyway" prompt). Code signing
  is a config change if KERYX is ever offered to other churches.
- **Logs:** `electron-log` to `%APPDATA%/KERYX/logs/`, with "Enviar
  diagnóstico" zipping the last log.

## 8a. Prévia no navegador (dev)

`npm run dev` (and the side-panel preview, `.claude/launch.json` "keryx-ui")
runs the whole console in a plain browser on sample data, for a quick look
at the UI. It is the real store and live engine, not a mock:
`scripts/preview/server.cjs` opens `electron/db/store.cjs` and
`electron/live.cjs` on a throwaway folder (`%TEMP%\keryx-preview`, wiped on
every start, or `keryx-preview-<pid>` when another preview holds it),
seeds `scripts/preview/fixtures.cjs` (invented songs, a culto with
sections, avisos, media on the bundled backgrounds, a turma with a quiz, and
João 3:14-18 as "Texto de exemplo do versículo N" — never real Bible text)
and answers an HTTP API with the shape of the desktop IPC (`/__keryx/db`,
`/__keryx/live`, `/__keryx/events` over SSE, media at `/media/`), mounted
by a Vite plugin in `vite.config.js`. Loopback only (by address and Host
name), writes need the `X-Keryx` header; tested in
`scripts/preview/server.test.cjs`. In the browser,
`src/api/backends/preview.js` is installed as `window.keryxDesktop` (same
shape as `preload.cjs`), so every desktop path runs unchanged; monitors,
Bible downloads, web lyrics, the network server, backups and the audio
meters answer "Disponível no aplicativo do computador" or a harmless
default, and outputs open as browser tabs only from Saídas (a send never
takes the tab). A strip says "PRÉVIA DE DESENVOLVIMENTO". None of it is in
a production build (`import.meta.env.DEV`; a plain browser there still gets
`DesktopOnly`), in the packaged app (scripts/ is not in electron-builder's
files) or in `npm run desktop:dev` (`KERYX_NO_PREVIEW`). The smoke and
`desktop:dev` remain the truth for outputs, audio and displays.

## 8b. Nuvem (futuro)

Recorded so the decision is not lost (2026-10-08; nothing built):

- The web build was retired on purpose: projection apps are desktop apps;
  the hybrid parts exist around them (phone control on the local network,
  optional accounts for sync), not instead of them.
- The local SQLite stays the source of truth (local-first): the church
  projects with no internet.
- Optional cloud features live inside the desktop app, not in a web UI:
  - "Conectar conta" in Configurações, signing in through the system
    browser (OAuth with a loopback or deep-link return);
  - a scheduled copy of the existing backup file to Google Drive (or
    Supabase Storage);
  - later, sync of rows and media to Supabase for a second computer or the
    team's phones, conflict rule "last edit wins" per row by
    `updated_date`.
- `supabase/` (migrations, Edge Functions) is kept, unused, as the starting
  point for that.

### Sincronização entre computadores (owner 2026-10-16; built in PRs 1–6)

> **Since "Google Drive direto" PR 4 (2026-10-27) the shared folder and the
> church's code are gone**: the sync is the church's Google account only
> (items 7–11). Items 3–6 below are kept as the history of the folder mode;
> what they say about the format of lines, the signatures, the outbox, the
> cleanup and the duplicates still holds, through the account's key.

The owner chose **two-way sync through a shared folder** (as Holyrics'
Drive sync): every verified computer edits, and each one writes to and reads
from one folder that Google Drive para computador (or OneDrive, Dropbox)
keeps in sync. No sign-in inside KERYX, no server, nothing to pay, and it
syncs whenever Drive does. Conflict rule: last edit wins per row
(`updated_date`, the computer's id breaking ties). Planned PRs:

1. **Groundwork (done):** what travels is `electron/db/syncScope.cjs` —
   `SYNC_ENTITIES` (the church's content) and `LOCAL_ENTITIES` (Bibles
   installed per computer, OutputPref, the live and retired tables); every
   entity is in exactly one (`npm test`). The profile travels without this
   computer's fields (`LOCAL_USER_FIELDS`: who operates it, `prefs_version`,
   the console density, the Bíblia's version and 2ª versão; `syncRow`). Deleting a synced row leaves a
   tombstone (`_tombstone`: entity, id, deleted_at; `store.tombstones(since)`,
   `pruneTombstones(before)`), cleared when the row exists again. What a
   row carries is checked whole by the "church in a box" test in
   `electron/sync.test.cjs` (every synced entity, every field that may hold
   a file, held to the jsonc; Rodada G7). OutputPref joins `SYNC_ENTITIES`
   at the end of Rodada G10.
2. **Outbox and inbox, store side (done):** each database has a stable
   computer id (`_meta.pc_id`, `store.pcId`). Every create, update and
   delete of a synced entity made through the store's operations is
   recorded in `_outbox` (seq, entity, id, op `upsert|delete`, row, at,
   pc) in the same transaction as the write — `syncRow` shapes the row; a
   delete is at its tombstone's date; `importRows` records nothing.
   `store.outbox(after, limit)` reads it, `pruneOutbox(seq)` forgets what
   the transport wrote. `store.applyRemote(changes)` takes the other
   computers' entries: last edit wins per row against the version here
   (`_version`: at + pc of the edit the row holds, else the row's
   `updated_date` or its tombstone's `deleted_at`), the greater computer
   id winning a tie; upserts go through the `importRows` path (ids and
   timestamps kept), deletes leave a tombstone even when the row was never
   here. **The profile syncs field by field** (one row of independent
   preferences): its outbox entries carry only the church fields the write
   set, each field has its own version (`local.<field>`), a write of only
   this computer's fields (`LOCAL_USER_FIELDS`) records nothing, and
   remote copies never touch them. What is taken emits the usual change
   event (windows refresh); nothing applied from elsewhere is recorded in
   the outbox (no echo), except a row an older KERYX deleted without its place
   (`OWN_DATE_FIELDS`), which goes again at its own versions. Returns `{ applied, skipped, failed }`; a change
   that fails is rolled back alone (a savepoint). What a newer version
   sends that this one cannot store is kept (PR 6).
3. **The folder, main-process side (done; its format changed with the store seam, item 7):** `electron/sync.cjs`
   (`createSyncEngine`, pure Node, tested with three temp stores and one
   folder). The folder chosen holds:

   ```
   <folder>/sync/<pc>/changes-000001.jsonl   this computer's outbox entries,
                                             one JSON line each, appended only;
                                             a new file past 256 KB
   <folder>/sync/<pc>/state.json             what it has read and the media it
                                             uses (for the cleanup, below)
   <folder>/sync/media/<file>                the media its rows name, by uuid name
   ```

   A pass writes the outbox to this computer's folder (lines appended
   whole and fsync'd, then `pruneOutbox` only what is on disk; two
   entries for the same row at the same millisecond become one line — the
   later one, the profile's merged), copying each `keryx-media://<file>`
   the rows name into `sync/media/` (temp name + rename, never over an
   existing file; `bundled/…` never travels; the line says each file's
   size). Then it reads every other computer's folder from its cursor —
   a byte offset per file, in `_meta` `sync.state` with the folder, the
   writer's file number and the media still missing (never synced) — and
   hands the entries to `applyRemote` in batches of 500. What Drive and
   friends do is harmless: a last line without its newline is left for the
   next pass (the cursor never passes it); conflict copies
   (`changes-000003 (1).jsonl`, OneDrive's `-PC`, Dropbox's "conflicted
   copy") and late or out-of-order files are just more files (entries are
   idempotent); a file shorter than its cursor is read again; a complete
   line that is not JSON is skipped once a later line or a pass without
   growth shows it was not still arriving; an entry naming another computer
   than its folder is ignored; a computer's folder deleted stops nothing,
   and this computer's own deleted folder starts at the next file number
   (never reused, so no other cursor points into a new file). Media came
   in before its row when it was there whole; since 2026-12-22 the row goes
   in first and the file comes in its own lane (item 13), retried every
   pass, across restarts. The database keeps `keryx-media://` urls. No folder =
   off; a folder that is not there (Drive not running, a drive not
   mounted) = status `offline`, nothing created, the outbox kept. The main
   process runs a pass every 30 s and 3 s after a local change to a
   synced entity (not after what a pass applied), when a folder is set in
   the electron settings (`"sync": { "folder": "…" }`, off by default;
   `engine.status()` is what the UI will show: state, last pass, sent,
   received, missing media, media collected, the computers seen and when each last wrote).
   **The sync id is the computer's**: `applyPendingImport` (Importar,
   Restaurar um backup) gives the staged database the id of the one it
   replaces, else none (a new one), so a clone never writes another
   computer's folder. Restoring a backup or importing on a computer that
   syncs asks first (PR 6).
   **A file that has not come down yet** (the row arrived first): the
   engine's `missing()` (the names in `sync.state.missing`; none with sync
   off) reaches the windows through `keryx:sync:missing` (asked once by
   preload's `sync.missing()`, pushed by main when the list changes) and
   `keryx.pendingMedia` in the renderer (`src/lib/pendingMedia.js`, tested;
   `usePendingMedia()`; empty on network screens). The Biblioteca and the
   Mídia say "Baixando…" instead of "Arquivo não encontrado" (no Localizar…,
   no broken still; `useMediaFiles` marks `syncing`/`posterSyncing`), the
   background library keeps the tile with "Baixando…" and does not let it
   be chosen, a theme whose background is coming shows "Baixando…" in Temas
   and the library (`ThemeThumb`, `themePending`) and is not applied, the
   Prévia says it over the screen, and the console refuses to send any
   stage — or the theme that would dress it — naming a pending file
   (`send` in useConsole.js, `PENDING_SAY`; a video's still does not
   count) — except a song's playback or clip, coming or gone: the lyrics
   go on air without it and the console says so (`songStage.js`). A file no row here names any more (its row deleted meanwhile)
   leaves the list.
   **The cleanup of `sync/media`** (it would only grow: a video deleted on
   every computer held the Drive's space for ever). After each pass a
   computer writes `<pc>/state.json` (temp + rename, only when it
   changed): `read` (its cursors, by file), `refs` (every `keryx-media`
   name its synced rows use) and `collected`. At most every 10 minutes
   (`collect`) it looks at `sync/media`: a file that no row here and no
   other computer's `refs` names becomes a candidate, with a mark of every
   change file's size at that moment (`sync.state.gc`); it is deleted only
   when it has stayed unused for 7 days and every computer seen (each
   folder in `sync/`, this one included) has read past the mark in every
   file but its own — so each had taken the deletes that freed it. A
   computer with a folder and no `state.json` (an older KERYX, one never
   run) holds every file; a computer that left the church holds them until
   it is taken out ("Tirar", PR 4/5: then it holds nothing back). Only the
   shared copy goes: no computer's media folder is ever touched. Safety
   nets for a row that names a file again: a new outbox line copies its
   files into `sync/media` again when they are not there (`shipMedia`), and
   a computer that still uses a name another announced in `collected` (a
   row edited while it was away) puts it back from its media folder. A file
   merely absent from the shared folder is never copied back blindly (Drive
   may still be bringing it). Deleting there sends the file to the Drive's
   trash (30 days), outside KERYX.
   What only a real run with Drive can confirm: Drive's own temp and
   conflict names, files read while Drive downloads them, a video of
   hundreds of MB copied while the console projects, the cleanup's
   deletes reaching the other computers.
4. **Pairing, "PCs verificados" (done):** whoever has the church's sync
   code syncs; nobody else counts.
   - **The code** (`shared/syncCode.mjs`, tested; shared by main and the
     console, which checks it as it is typed): 8 symbols in two groups,
     `K7QM-2HXP` (the owner chose short over long, 2026-10-16), Crockford's
     base32 (no I, L, O or U), 7 random (35 bits) and a check symbol
     (weighted sum mod 31), so a typo says "alguma letra está errada"
     instead of looking like another church's code. Typing forgives lower
     case, spaces or dots for the dash, O for zero, I or L for one.
   - **The folder's code file**, `sync/keryx-sync.json` `{ v, id, check,
     made, by, removed, mac }` (`electron/syncPairing.cjs`, tested in
     `sync.test.cjs`): `id` is random, made with the code; `check` (an HMAC
     of the id with the key) proves a typed code is this folder's before a
     line is read; `removed` lists the computers taken out ("Tirar", below)
     and counts only under a valid `mac` (an HMAC of the file's fields with
     the key). The code and the key are never in the folder. `createPairing` writes it only
     where there is none (`wx`; two computers making a code at once leave a
     conflict copy, and only the file named `keryx-sync.json` counts);
     `joinPairing` answers the typed code with the key, or `short`/`check`/…
     (a typo), `nocode` (the folder has none yet), `busy` (its file is still
     arriving) or `wrong` (a valid code, another folder's).
   - **The key** is `scrypt(code, "keryx-sync:" + id)` (N 2^16, r 8: about
     half a second and 64 MB a try, paid once when the code is made or
     typed; the code is short, so each guess from a line someone copied out
     of the folder has to be slow: 2^35 tries is centuries of one core). Each computer keeps it (PR 5: the code itself,
     encrypted with the system's own protection, Electron `safeStorage`, so
     "Mostrar o código" works when a third computer joins months later).
   - **What is signed: each line.** A line is the entry's JSON with `"sig"`
     last: an HMAC-SHA256 (16 bytes, base64url) of the line's own bytes
     before it, with a key derived from the code's key. A line is checked
     alone, so everything §3 made harmless (files still arriving, conflict
     copies, a file read again) stays harmless. A line that does not verify
     (a computer that never had the code, the old code, an edited line) is
     counted for its computer and never applied; the reader moves past it.
     `engine.status().computers[]` adds `verified` (the last line read from
     it verified; null = nothing read yet) and `rejected`, kept per computer
     in `sync.state` (`peers`), and `status.rejected` counts a pass's.
   - **States**: `unpaired` (a folder, no code here: nothing read or
     written), `mismatch` (the folder's code file is another code's: the
     code changed; nothing read or written, the outbox waits), `removed`
     (this computer is on the code file's `removed` list: the same, with
     who took it out), `offline` also while the code file is arriving
     half-written. A missing code file
     is written back by any computer with the code. A new code (joining
     again, or the code changed) resets the cursors: every file is read again
     under the new key.
   - **Taking a computer out** (owner's pick: both): **"Tirar"** in the list
     of computers adds it to the code file's `removed` list
     (`updateRemoved`): it stops (`removed`, its changes wait) and the
     others skip its folder, until the code is typed on it again (joining
     takes it off the list). It pauses an honest computer; with one shared
     key a computer that wanted to could sign as another, so **"Trocar o
     código"** is the real cut: a new id and code over the old file;
     computers that should stay type the new code, the one left out keeps
     the old key, sees `mismatch`, and its lines no longer verify anywhere.
     A computer retired on purpose just leaves the sync (Sair da
     sincronização); a dead one stays quiet in the list — "Tirar" it, so it
     no longer holds the cleanup of `sync/media` back.
   - **The cleanup counts only computers with the code**: each
     `state.json` is signed like a line; a computer whose files never
     verified (no code, an old one) or that was taken out does not hold a
     file back, and one with the code but no `state.json` yet still does.
5. **Configurações › Sincronização and the first join (done; the owner's
   picks of 2026-10-16 on the decision page):**
   - **Main side** (`electron/syncControl.cjs`, tested in
     `syncControl.test.cjs` with temp stores, one folder and the picker,
     the protection and the bell faked; reached through `keryx:sync`):
     choose the folder (native picker; a new folder forgets the old one's
     code), create / type / show / change the code, pause, sync now, open
     the folder, Tirar / Deixar voltar, leave. settings.json keeps `"sync":
     { folder, paused, pairing: { id, key, code, joinedAt } }`, the key and
     the code sealed with Electron `safeStorage` (Windows' DPAPI;
     "Mostrar o código" was the owner's pick); a key that will not open
     here (settings brought from another account) asks for the code again
     (`keyLost`). Each computer writes a signed `sync/<pc>/computer.json`
     (its Windows name, KERYX version and the names of the Bible editions
     installed on it, again when any changes and twice a day; Bíblia e
     músicas says which ones are missing here, Rodada G7), so the list says "NOTEBOOK-PASTOR · escreveu há 3 min ·
     0.2.20". The bell: when the code changed, when the folder is gone for
     10 minutes, and once after a join when songs look repeated.
   - **The first join merges** (`store.snapshot()`, tested): creating or
     typing a code (and changing it) puts everything this computer holds
     into the outbox at the versions it is at, so the others' newer copies
     still win and nothing is replaced; every delete goes at its
     tombstone's date; the profile sends only the church fields this
     computer set (a version of its own, or a value other than the factory
     one), so a fresh install never sends its defaults over the church's
     logo. Media all go (the owner's pick: no question first).
   - **The section** (`settings/SyncSection.jsx`, machine scope, between
     Console and Backup): three steps (`syncStep` in
     `src/lib/console/syncView.js`, tested, with the status in pt-BR):
     the folder; the code (make it where the folder has none — shown big
     once, with Copiar —, or type it, checked as it is typed by
     `shared/syncCode.mjs`; also after `mismatch`, `removed` or
     `keyLost`); then Sincronizar (pause), Pasta, Estado with "Sincronizar
     agora", Desde que abriu, Mídias, Computadores (Tirar… / Deixar
     voltar), Código da igreja (Mostrar, Copiar, Trocar o código…), Músicas
     repetidas and Sair. Every question goes through `useConfirm`. One
     poll for the window (`src/hooks/useSyncStatus.js`, every 4 s while
     someone listens). The browser preview has no main process: the section
     shows its first step with the button off and says why.
   - **The top bar's cloud** (owner's pick B): beside Ver, only on a
     computer that syncs, its dot green (in step), amber (something waits)
     or grey (paused); a click opens the section.
   - **Músicas repetidas** (`shared/syncDuplicates.mjs`, tested; shared so
     the main process can ring the bell): the same title and lyrics once
     case, accents, punctuation, chords and spacing are set aside. The
     section lists them; **Juntar em uma** keeps the newest copy, points
     every setlist item, template item, history row and pedido at it and
     deletes the others (`mergePlan`, after `useConfirm`). The copy that
     stays takes first what only the others had (`patch`, 2026-12-22,
     DEZ-039): the lyrics with their chords, slides and marks as one block,
     the playback with its Início, Fim and modes as another — both from the
     same copy when it has marks, which belong to its file and its lines
     (marks with no file take the playback another copy has) —,
     the empty single fields, the old play counters added up; what two copies have
     differently and only one keeps (`lost`) is said in the question
     (`mergeText`). **Manter as duas**
     keeps them on every computer (`User.song_duplicates_kept`, a church
     field of pairs "a|b"). On a computer that syncs the Biblioteca says
     "parece repetida" in the row, and its menu has "Ver as repetidas…".
6. **Hardening (done):**
   - **No outbox while this computer does not sync** (`store.setRecording`,
     set by `syncControl` at launch: a folder and a code, paused
     included): before, every change was recorded forever on a computer
     that never synced. Joining sends everything anyway (the snapshot);
     choosing another folder or leaving forgets what waited. Versions are
     kept either way.
   - **Restoring a backup or importing on a computer that syncs** asks
     (`syncQuestion` in `system.cjs`, the owner's picks): **"Voltar todos a
     dd/mm"** (chosen by default; for an import, "Usar em todos os
     computadores") — after the restart the restored database goes out as
     edits made now (`store.snapshot({ bump: true })` through
     `syncControl.afterImport("all")`), so its rows win on every computer
     while what was made after stays (since 2026-12-22, DEZ-053, here too:
     `store.adoptFrom` brings it from `before-import-<time>/keryx.db`, sent
     or not, each column at the version it had there (item 12), and
     `stateAfterRestore` keeps this computer's numbers on Drive, which the
     older database did not know, so its own later objects were removed as
     unfinished; an own object that is whole is never removed now); or
     **"Só este computador"** — it goes back and leaves the sync
     (`afterImport("leave")`). The answer goes in the swap's
     `confirmed.json` and is carried out only when the swap really happened:
     settings.json `syncAfterImport` holds it, with the folder the old data
     went to and whether it was a backup or an import, from the swap until
     it is carried out, before the sync's first pass (`start({ answer })`
     in `syncControl.cjs`, tested). When the disk refuses it (the whole
     church goes into the outbox) KERYX opens all the same: it is tried again
     every minute, at Sincronizar agora and at the next start, and no pass
     runs before it, or the others' newer rows would go over the restored
     ones. Without sync nothing changes.
   - **The same PDF converted once** (`pagesWait` in `presentation.js`,
     tested; `usePagesBackfill`): the computer a PDF was sent on makes its
     pages at once (`madeHere` in `mediaImport.js`); every other one waits
     5 minutes from the row's date for those pages to arrive with the row,
     and makes them itself only if they do not (old rows go at once; pages
     whose pictures are gone here, `pagesGone`, wait from when they were
     missed).
   - **Computers on different versions** (`_parked` in `store.cjs`,
     tested): a change of an entity this version does not know, and the
     fields of a row its table lacks, are kept as they came (the newest of
     each field, item 12) and filled in when a version that knows them opens
     the database (`replayParked`); and a remote row is written over what is here, so a
     sender on an older version, which does not know a column, never
     erases it (a sender that knows a column always sends it, empty or
     not). Without this, an older computer would lose a newer one's values
     and its next edit would erase them everywhere. While something is
     parked and another connected computer runs a newer version, the
     status says `newer` ({ version, mine, kept }) and the bell once per
     version (`sync-newer`; DEZ-419, 2026-12-22) — not for a new field
     that comes empty, which every row edited there carries. A media file
     named only by what is parked comes down too (`store.parkedRows`):
     after the update nothing would ask for it.
   What only the real thing can confirm (docs/checklist-pc-igreja.md, item
   8): two PCs on Google Drive para computador, the first join of the
   church PC copying every media file into Drive while it projects, a code
   typed on the second PC, edits in about 30 s, Tirar, leaving, and a
   restore for everyone.
7. **The storage seam (2026-10-26, "Google Drive direto" PR 1 of 4):** the
   owner chose to replace the shared folder with Google Drive spoken to
   directly (as Holyrics: one church Google account on every computer, the
   files in Drive's hidden `appDataFolder`, scope `drive.appdata`). Drive's
   objects are immutable revisions, its names are not unique, it has no
   append and no rename, and its listing lags a write; so the engine and the
   pairing no longer touch `fs` for what they share: they speak to one
   interface, `electron/syncStore/` (`index.cjs` describes it: `list`,
   `read`, `putNew`, `putWhole`, `putIfAbsent` — first made wins,
   `firstWins` in `rules.cjs` —, `remove`, `upload`/`download` that may
   resume). Two adapters: **`folder`** (`folder.cjs`), the shared folder in
   the layout of §3 above, so computers on 0.2.21 and earlier keep syncing
   with the new ones through it until the folder mode goes (PR 4); and
   **`fakeDrive`** (`fakeDrive.cjs`), in memory, holding the tests to
   Drive's rules (no append, duplicate names, a listing that lags by N
   calls or hides a name, failures and cut transfers on demand). The Drive
   adapter itself, the Google sign-in and the new section are PRs 2 and 3
   (`docs/google-drive-setup.md` is the owner's part).
   - **The format**, in the store's names: `changes/<pc>/<seq>.jsonl` —
     one new object per burst of edits (a batch of up to 500 entries), the
     same signed lines as before plus a last line
     `{"keryx":"end","lines":n}` that says the object is all there (a
     reader checks the count); `<seq>` is kept in `sync.state` before
     the object is written (`out.n`), never used twice, and past every
     number of this computer the store lists (a database brought back from
     a backup); once the write returns it is confirmed (`out.whole`, as
     ranges) and only then is the outbox pruned. A number kept and never
     confirmed (KERYX closed mid-write, Drive locked the file) is removed
     at the next pass and its entries go again, unless it is there whole:
     then it is confirmed and stays.
     **A burst is one object**: the outbox waits until its first entry has
     waited 20 s (`writeWaitMs`), or a batch is full, or the pass is asked
     to flush (Sincronizar agora, a join, leaving: `pass({ flush: true })`);
     a pass comes by itself when the wait is over. `state/<pc>.json` and `computers/<pc>.json`
     replaced whole; `keryx-sync.json`; `media/<file>`. The folder adapter
     maps them to `sync/<pc>/changes-NNNNNN.jsonl`, `state.json`,
     `computer.json`, `sync/keryx-sync.json` and `sync/media/`, so an
     older KERYX reads a new computer's objects as change files (the end
     line is no entry, which it skips) and a new computer reads an older
     one's.
   - **How a reader knows what is new**: no byte offsets for whole
     objects. Per computer, `sync.state.seen[pc].done` holds the `<seq>`
     of every object read to its end line, as ranges (`[[1, 40]]`), and
     `seen[pc].dup` the ids of objects read when two shared a name (each
     copy is read once: a conflict copy, an upload made twice). An object
     without its end line yet — one Drive para computador is still
     bringing down, or an older KERYX's change file, which only grows — is
     read as far as its last whole line and remembered by its id with how
     far (`part[id].at`), and read again when it grows. **Listing costs
     no stat per object** (`list(prefix, { quick: true })`: the folder
     returns names only): a reader asks `stat(id)` only for an object it
     has not read to its end, one per computer for "escreveu há", and a
     media file's size only when it fetches it. A database an
     older KERYX left is taken as it was (its byte cursors become `part`,
     its file number `out.n`), so nothing is read twice after the update.
   - **The cleanup** keeps its rules; what changed is what "read past the
     mark" means: the mark is what the marking computer has read
     (`done` ranges and `part` sizes) plus its own objects, and a state
     object (`v: 2`, `read: { seen, part }`) covers it when its ranges
     hold the mark's and its `part` reached the mark's sizes. A state an
     older KERYX wrote (byte cursors by file) keeps its `refs` and holds
     every file, and an older KERYX cannot read a new one's `read` either,
     so in a mixed church no shared media is collected until every
     computer is on the new version (nothing is lost, the folder only
     waits). The mark no longer counts what a computer taken out wrote after
     it was taken out (nobody reads it, so it held the cleanup back for
     good).
   - Tests: `electron/sync.test.cjs` runs every case on `fakeDrive` (and
     duplicate names, a lagging listing, failures, cut transfers), plus
     the folder adapter with an older KERYX's growing file, a mixed church
     and a database from 0.2.21; `syncControl.test.cjs` still runs on a
     real temp folder.
8. **Google Drive spoken to directly (2026-10-26, "Google Drive direto"
   PR 2 of 4; no UI yet, PR 3 makes Configurações' page after a mockup):**
   - **The sign-in** (`electron/googleAuth.cjs`, the client in
     `electron/googleConfig.cjs`): Google's installed-app flow, an
     authorization code with PKCE (S256), the answer coming back to a
     listener on `127.0.0.1` at a free port that takes ONE request (its
     `state` must match, else nothing is exchanged) and closes, or gives up
     after 5 minutes; the page opens in the system's browser
     (`shell.openExternal`), never a KERYX window. Scopes `drive.appdata`
     (only the app's hidden folder), `openid` and `email` (which account).
     The refresh token is sealed with Windows' protection (`sealWith`;
     refused when only the plain fallback exists) in settings.json under
     `"google"`; the access token stays in memory, refreshed a minute
     before it ends, one refresh at a time. A refresh Google answers with
     `invalid_grant` forgets the token and leaves `{ email, refused }`:
     the engine's state "auth" ("Entre de novo com a conta da igreja") and
     the bell, with no call to Google until someone enters again. Sair
     forgets it here first, then revokes it at Google. **Google's token
     endpoint requires the client secret even for a desktop client**
     (checked 26/10 with a fake code: "client_secret is missing"); Google
     treats it as public for installed apps and it ships in the installer,
     but it is never in git (owner 26/10): the build PC's shell has
     `KERYX_GOOGLE_CLIENT_SECRET`, electron-builder's `beforePack` writes it
     into the gitignored `electron/googleSecret.json` that
     `googleConfig.cjs` reads, `afterPack` removes it
     (`scripts/google-secret.cjs`), and a build without the variable stops
     (`KERYX_BUILD_WITHOUT_GOOGLE=1` for a test build). A dev run takes the
     variable directly. A copy without it says so before the browser opens.
   - **The adapter** (`electron/syncStore/drive.cjs`): REST over `fetch`
     (Electron's `net.fetch` in main, the system's proxy; no `googleapis`
     package), every file in `appDataFolder` with the engine's name as its
     Drive name and `props` as appProperties. One full listing (paged) when
     it first lists, then **`changes.list`** from the page token kept in
     memory, at most once every 2 s, so a pass costs one call to know
     what is new (a token Drive no longer takes starts over with a full
     listing; a restart lists once). `putNew` is a multipart create,
     `putWhole` updates the oldest file of the name and removes the others,
     `putIfAbsent` is `firstWins`. Media goes up with the **resumable**
     protocol in 8 MB chunks, each given the time its size takes at 16 KB/s (a cut asks Drive what it has and goes on,
     while the session lives: in this run, and for a file of more than one
     chunk in the next ones too — settings.json `syncUploads`, the address
     sealed, six days at most, only Drive's own host, gone with the account;
     an expired one starts over) and
     comes down by `Range` into the engine's `.partial`, tied by an `.id`
     file to the Drive file it came from. 429, 5xx and Drive's rate-limit
     403s are tried again (Retry-After, else 1, 2, 4… s, at most 32, five
     tries); a 401 refreshes the token once; no answer is "offline" (the
     same state as the folder's, "O Google Drive não respondeu."), a full
     account "quota" in words. `about()` gives the account and its space.
   - **Compaction** (in the engine's `collect`, every 10 min): every 14
     days, this computer's own objects confirmed whole and older than 14
     days, that every computer that counts has read (its v2 state covers
     each of their numbers; one with no state, or an older KERYX's, holds
     them), become one object `changes/<pc>/<lo>-<hi>.jsonl`: the last line
     per row by its date (a delete stays a delete), every `User` line, as
     they were signed, ending in `{"keryx":"end","lines":n,"range":[lo,hi]}`.
     It is read back before the objects it replaces go; one cut short is
     finished by the next. A run stops before a confirmed number the
     listing does not show and before an earlier compacted object.
     Readers take a range as read when all its numbers are, else read it
     once and add them all; marks count it whole. The folder adapter
     writes it as `changes-<lo>-<hi>.jsonl` (an older KERYX would read it
     as a copy of `lo`, harmless; it never compacts while one counts).
   - **Wiring** (`syncControl.cjs`): `sync.store = "drive"` in
     settings.json chooses Drive (the folder stays the default until PR
     4); the ops `googleSignIn`, `googleStatus` (account, refused, the
     space used and total), `googleSignOut` and `useDrive { on }` over
     `keryx:sync`. Moving a computer that syncs to Drive sends everything
     it has (`store.snapshot`, as joining does). Signed out, the changes
     wait (the outbox keeps recording). (PR 2 also carried the church's
     code onto Drive; the key PR, item 9, took it off.)
   - Tests: `googleAuth.test.cjs` (a fake token endpoint and a fake
     browser on the real listener), `syncStore/drive.test.cjs` against a
     fake Drive server (`electron/fixtures/fakeDriveServer.cjs`: multipart,
     resumable with a cut, Range downloads, 429/5xx, the changes feed paged,
     duplicates, and two engines syncing through it), compaction in
     `sync.test.cjs` on `fakeDrive` and the folder, and the whole move in
     `syncControl.test.cjs`. Only the owner signs in with the real account
     (the steps are in the PR and in `docs/google-drive-setup.md`).
9. **No church code on Drive: the account is the key (2026-10-27, the
   owner's item 4, a small security PR before PR 3's page):**
   - **The key lives in the hidden folder.** On Drive, `keryx-sync.json`
     is `{ v: 2, id, check, made, by, removed, key, mac }`: `key` is 32
     random bytes (base64url), made by the first computer that enters with
     the account (`joinDrive` in `syncPairing.cjs`: `putIfAbsent`, the
     first made wins, so two first computers end on one key; the loser's
     next pass sees "mismatch" and takes the winner's). Every other
     computer that enters reads it: nothing typed. `check` (an HMAC of the
     id with the key) proves the key whole. The lines, state and computer
     objects keep their signatures with it: they catch a damaged or half
     object, not someone with the account's password — **the Google
     account is the access control**, as in Holyrics.
   - **Kept here**: settings.json `sync.drive = { email, id, key,
     joinedAt, accountNew }`, the key sealed with `sealWith` (DPAPI) like
     the folder's. It is that account's: another account entered is
     another join. **The folder keeps the church's code exactly as
     before** (`sync.pairing`, its file never carries a key, a damaged one
     is never written over) until PR 4 removes it. A computer that moves
     from the folder to Drive keeps its folder pairing and gets the
     account's key beside it — the two never share a key (the Drive key is
     never derived from the code), and going back to the folder needs no
     code typed. Moving sends everything here (`store.snapshot`), so
     nothing written under the folder's key is lost on Drive. A Drive
     `keryx-sync.json` without a key (PR 2's code file, never released) is
     written over by the first computer that enters.
   - **Damaged or missing**: a computer that has the key writes the file
     back with the same key and the list it kept (missing: `putIfAbsent`;
     damaged — not JSON, or a key that does not make its check: replaced
     whole; a read that failed is only "offline", never a rewrite). A new
     computer that finds it damaged and nobody to heal it makes a new key;
     the others take it on their next pass (syncControl joins again on
     "mismatch" by itself, and sends everything again).
   - **Desconectar** (Dispositivos conectados; the ops `remove`/`restore`
     over the same `removed` list, which keeps the key in the file): the
     computer stops ("Este computador foi desconectado da sincronização.
     Entre com a conta da igreja nele para voltar.") until someone enters
     with the account on it again (`googleSignIn` takes it off the list;
     the owner's G3 = A). Its passes never readmit it. A sign-in takes off
     only the entries made at or before it (`readmitPending = { at }`;
     owner 2026-10-27): a readmit Drive failed is retried by the passes,
     and a Desconectar made after the sign-in stays.
   - **Ops for PR 3** (`keryx:sync`): `googleSignIn` (the browser, then
     Drive, the account's key — joined, or made: `joined: { created, sent
     }` — off the Desconectar list, everything sent; a join Drive fails
     leaves the sign-in standing, `joinError`, and the passes join later),
     `googleCancel` (the pending `googleSignIn` rejects with code
     "canceled", which the IPC answer carries), `googleReopen` (the same
     Google page again), `useDrive { on }` (the same join, no readmit; a
     no-op when already joined), `remove`/`restore { pc }`. `create`,
     `join`, `rotate` and `showCode` answer "Na conta Google não há código
     da igreja" on Drive. The status adds `accountNew` (this computer
     started the church's sync in an account with no KERYX, and no other
     computer has shown up yet). A computer on Drive and entered whose key
     will not open here, or that never joined (offline), joins by itself
     on a pass (at most once a minute after a failure).
   - **Threats, now and with the code**: someone with the church's Google
     password (or a browser session signed in to it) can enter on any PC
     and read and write everything, exactly as the code allowed whoever
     knew it; the code added nothing once the account is shared, and the
     account has Google's own protections (2-step, alerts). Someone with
     one church PC (its Windows session) can use KERYX there, as before,
     and now also read the key from settings.json through DPAPI — it
     signs, it does not open the account (a stolen key without a Google
     token reaches nothing; with the folder, a key plus the folder's copy
     was enough). Desconectar is not a revocation: the desconectado PC
     keeps its Google token, so whoever sits at it can enter again; to cut
     a lost or stolen PC, remove KERYX's access in the Google account
     (Segurança › Apps e serviços de terceiros: every PC then enters again) or change
     the password. Before, "Trocar o código" cut it; there is no key
     rotation on Drive (any PC with the token would read the new key).
     On the network nothing changes: Drive is reached over HTTPS with the
     account's token; the sign-in listener takes one request on
     127.0.0.1 with the PKCE state; the LAN screens and the controle
     remoto never see the key.
   - Tests: `sync.test.cjs` on `fakeDrive` (the first computer makes the
     key, a second and a third join; two first computers at once with a
     lagging listing end on one; damaged — healed with the same key by a
     member, replaced only when nobody has it, a failed read never
     rewrites; Desconectar keeps the key and stops the computer until it
     enters again; the folder's file never carries a key),
     `syncControl.test.cjs` against the fake Drive server (folder → Drive
     with the code kept, a second and third computer entering with no
     code, Desconectar and back, signed out, back to the folder; a key
     that will not open joins again by itself; Cancelar and Abrir de
     novo), `googleAuth.test.cjs` (Abrir de novo opens the same page,
     Cancelar ends the sign-in).
10. **Configurações › Sincronização around the account (2026-10-27, PR 3,
    the owner's mockup "Sincronização · conta Google", G1–G5 = A):** the
    page (`settings/SyncSection.jsx`, words in `src/lib/console/syncView.js`)
    and the top bar's cloud (`SyncPop.jsx`): Entrar com Google, Termine a
    entrada no navegador, the account (Andamento, Espaço da conta,
    Dispositivos conectados with Desconectar…), its problems on top, and
    the migration banner for a computer that synced by the folder. The
    status adds `waiting` (the outbox and the files still to go up) and
    `arriving` (the file coming down) and `googleStatus().quota.mine` (the hidden folder's bytes).
11. **The folder mode goes (2026-10-27, PR 4; the plan's "migração sem
    volta", merged only after the owner's test on two real PCs):**
    - Gone: the `folder` adapter (`syncStore/folder.cjs`), the church's
      code (`shared/syncCode.mjs`, `createPairing`/`joinPairing`, the
      scrypt key, the v 1 code file), the engine's `getFolder`,
      `inspectFolder`/`inspectStore` and its reading of an older KERYX's
      byte cursors (a folder's state is another store's: it starts over),
      the ops `choose`, `open`, `inspect`, `create`, `join`,
      `rotate`, `showCode` and `useDrive`, the folder picker in
      main.cjs, and the page's folder rows (`SyncFolderSteps.jsx`).
    - The engine signs with the account's key only; its key file is always
      v 2 (`pairingFile` takes the key); a v 1 file found in the account
      (PR 2's code file, never released) is written over like a damaged
      one.
    - **A computer that synced by the folder** (settings `sync.folder`
      and `pairing` from 0.2.21): it does not sync and records nothing
      in its outbox (`store: null`, engine "off"); the status keeps
      `folder` for the banner (G4: "Até entrar, este computador não
      sincroniza com os outros"); the bell tells once (`googleNoticed`);
      the cloud is red, "Entre com a conta". Entering merges everything it
      has (`store.snapshot`) and forgets `folder` and `pairing`.
      Nothing in the folder is read, written or deleted: the banner says
      it can be deleted once every computer has entered. A change the
      folder had not yet carried to the others when this version arrived
      reaches them through the entry's snapshot (rows; a delete still in
      that computer's outbox does not — the same as any join).
    - Tests: `sync.test.cjs` and `syncControl.test.cjs` run every case on
      the fake Drive (server); the folder's own cases and the code's are
      gone, and a folder computer's migration has its test.

12. **Dates and columns apart (audit of 2026-12-22; `electron/db/fieldVersions.cjs`,
    `store.cjs`, tested):**
    - **A write is dated after what it replaces** (`dateAfter`): now, or a
      millisecond past the version here. The computers' clocks disagree; an
      edit or a delete made on the one behind, over what it had just received,
      was dropped by all the others as old. The log says once per computer
      when a clock runs more than 5 minutes ahead.
    - **Last edit still wins per row, but a column is not always as new as its
      row.** `_version` keeps the row's version and, where they differ, a
      column's (`<id>.<column>`), and the line carries the same beside the
      whole row: `versions: { row: [at, pc], fields: { <column>: [at, pc] } }`
      (absent = everything at the line's date). A receiver takes column by
      column, the newer of each (`mergeRow`), so the order of arrival does not
      matter. Three cases:
      1. **What KERYX fills by itself** (`OWN_DATE_FIELDS` in syncScope.cjs:
         the still, the codec, the length, a PDF's pages, the GERAR's state and
         file, and a pedido's Atendido). A write of only these is no edit: the
         row keeps its date (`updated_date` too), only those columns move.
         Before, the whole row went with a new date and undid a rename or a
         cut made elsewhere moments before. They go with their file
         (`READ_FROM`): the row shows the newest read from the file it has,
         whoever knew it. What its other files gave is kept in `_read` and rides
         in its lines (`versions.read` = `{ <file>: { <column>: [value, at, pc] } }`),
         for a later edit made on an older copy brings the old file back, and its
         still with it, on every computer and in whatever order the lines arrive;
         the engine then owes or waits for that still's file (`noteBrought`).
         A swap made here says these columns of the new file. A deleted row
         keeps its own there too, until its tombstone is pruned.
         A Setlist item's `order` has its own date too, with no file behind it
         (DEZ-052): a song added or dragged above numbers every row below it
         again, which brought back an item taken out elsewhere and undid who
         sings it.
         So is the list it is in (`serviceId`, a message's too): only the join
         of two shared Setlists writes it to a row that exists.
         A culto that comes from the GERAR has the GERAR's columns that way too
         (title, date, startTime, location, `gerar`, `gerar_change`), and no other
         culto does (`ownDates`). It is one row per event, `gerar-<event id>`,
         made by its first use (`fromGerar`) at the event's own date, with those
         columns at the reading's and the empty ones at nobody's (`[at, ""]`):
         each apart from the row's, so an edit of another column leaves it there.
         Deleted (a 0.2.40), it keeps all its columns in `_read`: whole again in
         the same `applyRemote` while it is active or has a setlist here, else
         on its next use: the row just after the delete, the empty columns still
         at the event's date, so a plan not heard of yet wins over them.
         A computer linked to the GERAR writes those six columns, and only them,
         when the GERAR says otherwise than the row (gerarAgenda.cjs: every 15
         minutes, a near culto every 5); the others get it by the sync.
      2. **What the sender does not mention** (an older KERYX): the row moves
         on, that column stays at the version it had, and an earlier change
         that arrives later still fills it. What this version does not know is
         parked even when the row here is newer.
      3. **A column that has just arrived with an update** is at no version
         (`["", ""]`): nobody here emptied it, so any value wins over it.
    - **An older KERYX over a newer database** (the old installer run again, a
      newer computer's backup): a column it does not know is never sent, and a
      remote change updates only the columns it knows, so the newer ones stay
      whole, at the version they had: what changed in them meanwhile is parked
      and filled in by the next update. Versions up to 0.2.38 do send them, a JSON column as text: it is
      read as what it holds (`healed`). **Accepted limit:** the empty value such
      a version sends after a remote change cannot be told from a clearing.
    - **An older receiver (up to 0.2.38)** ignores `versions` and takes a line
      as before: the whole row at the line's date.
    - A row's play counters are not written any more: what went on air is
      SongHistory's.
13. **The text first, the files in their own lanes (audit of 2026-12-22,
    DEZ-050 and DEZ-051):** before, the outbox waited for every file its rows
    named, a row that came in waited for its file, and one pass runs at a
    time: a video the account had no room for (or a slow one) stopped every
    text in both directions.
    - **Out**: the line says the size of each file, and what is not in
      `media/` yet waits in `sync.state.uploads` (`[{ name, size }]`), saved
      before the outbox is pruned. **In**: a file that is not here is noted in
      `missing` and the windows are told (`onFiles`) before the row is applied,
      so it says "Baixando…". What the screens draw without asking (the
      profile's pictures, the church's fonts, up to 8 MB) still travels before
      its row; a papel de parede or a Tela ociosa still coming keeps the one
      before on the screens until its file is here, while that one can be
      drawn (`fundoWaits` in defaultFundo.js; else it gives way to the
      church's, as a file that is gone does; useConsole.js for the Tela
      ociosa).
    - **Two lanes** beside the passes (`sendFiles`, `bringFiles`), one file at
      a time each, the smallest first, started after every pass: a file that
      fails waits for the next pass and never holds another; one no row names
      any more is given up, and owed again when a row that comes in names it
      and it is on this disk and not in `media/` (another computer's later
      edit, made before it saw the file swapped here: nobody else may have
      it). A pass that comes while a video is on its way
      runs; a file both want is downloaded once. `pass({ files: false })` answers when the text is done (the
      buttons); without it, when the files are too (the tests).
    - **A write Drive refuses never stops the reading**: `writeOut`,
      `writeComputer` and `publish` keep the first error for the end of the
      pass (state "error", the outbox kept). A full account ("quota") stops
      only the lane that sends, asked again after 10 minutes or by Sincronizar
      agora; the status says `full` and `unsentMedia`, the bell once
      (`sync-full`), and the cloud stays amber until a file as big as the
      one refused goes up (a small one that still fits says nothing of it).
    - **This computer's disk** (DEZ-437): a file is begun only when its bytes
      fit with 1 GB to spare (`DISK_RESERVE`, `freeSpaceOf`; what a cut left
      counts), `download`'s `room()` asks again every 64 MB, and one that does
      not fit gives back what it had (a full disk is "ENOSPC", never a cut to
      go on from). The smaller ones still come, it is asked again every pass,
      the status says `noRoom` ({ files, need, free, lacks }) and the bell once
      (`sync-disk`).

## 9. Project layout after the change

```
electron/
  main/        app lifecycle, windows, display manager, settings, updater
  db/          schema, migrations, query compiler for the adapter's filters
  server/      HTTP + WebSocket (loopback full app, LAN screens), /media
  media/       library import, thumbnails
  preload.cjs  exposes window.keryxDesktop (db, projection, settings, media)
src/           the React app, as today; src/api/client.js gets a
               transport layer (ipc | network) under the same surface
resources/     bundled Bibles, default backgrounds
supabase/      kept for the future cloud sync; not used by the desktop app
```

Build: the renderer keeps the plain Vite setup; the main and preload files are
unbundled CommonJS (`.cjs`), which needs no extra build tool until they grow
dependencies that must be bundled. `BrowserRouter` keeps working
because windows load from `http://127.0.0.1:7700/…`, not `file://`.

## 10. Phases

Each phase ends with the app runnable end to end. Effort is focused
development time, not calendar time.

| # | Phase | Result | Effort |
| --- | --- | --- | --- |
| 0 | Scaffold | **Done.** Electron shell opens the current UI from a loopback server; 13 dead dependencies removed (Stripe, Leaflet, three, Quill, lodash, moment, …) | 1–2 days |
| 1 | Local data | **Done.** SQLite store with Base44 query semantics (20 tests), adapter over IPC, change events, local operator profile, uploads to `media/`, import script from Base44. No Supabase requests in the desktop build. | 4–5 days |
| 2 | Outputs | **Done** (opening at launch came with phase 6, section 3). Display placement of the windows pages open, hot-plug re-placement, "Telas e saídas" settings, identify, test/close | 2–3 days |
| 3 | Media + Bible | **Done** (thumbnails skipped, Bibles installed rather than bundled; sections 4–5). Media library on disk, offline verse lookup and search, bundled backgrounds and logo | 2–3 days |
| 4 | Ship it | **Built.** Backups, export/import, updater (off until a release repo exists), unsigned NSIS installer, logs and diagnostics. Not yet done: install on the booth PC and run a service with it | 2 days |
| 5 | Network screens | **Built.** LAN server (off until enabled), screen routes only, read-only API, PIN, QR code in Settings, auto-reconnect, StageView fed from the live state | 2–3 days |
| 6 | Redesign | Live-state projection engine (section 2; engine and outputs built), one control module, then the UI/UX work | separate plan |

Phases 1 and 2 are the risk; after them, nothing depends on the internet.

## 11. Decisions

Settled on 2026-10-06:

1. **Windows only** for v1.
2. **Language and Bible:** Brazilian Portuguese throughout (UI copy was
   standardized to pt-BR the same day); Bible versions NVI/ACF/AA, installed
   by the church rather than bundled because all three are copyrighted
   (section 5).
3. **Outputs:** HDMI displays, tablets and Wi-Fi screens are all in v1, so the
   network-screens phase (section 7, phase 5) is **in** v1, not deferrable.
4. **AI features: out of v1.** Most AI calls fetch Bible text, which the
   bundled Bible replaces. What remains (topical Bible search, finding lyrics
   online) comes back later as one optional online-lyrics button using the
   church's own Anthropic key. Note `SongSearch` and `UrlLyricsImporter` are
   not reachable from any page today.
5. **Supabase project:** kept as is. It is the source for the phase 1 data
   import and the base for future sync (idle free-tier projects pause
   themselves; check the plan if it is a paid one).

## Risks

- **The adapter's filter semantics** must match exactly what pages expect;
  a mismatch shows up as "empty list" bugs. Mitigation: a test suite for the
  query compiler, the first tests in the project.
- **Electron and `postMessage` across windows** behave slightly differently
  from a browser (origin checks, timing of `PROJECTION_READY`). The
  `projectionWindow.js` fallbacks already tolerate this; phase 2 verifies
  with two displays.
- **Church PC capability:** older PCs and 4K projectors. Output windows
  render in Chromium; keep animations GPU-friendly and test on the actual
  booth machine in phase 4, not after.
- **Data loss on one PC** is the price of offline-first; backups in phase 4
  are not optional.
