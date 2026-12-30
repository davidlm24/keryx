# KERYX — working notes

Church worship projection app (lyrics, Bible, media, multi-screen live
projection). Vite + React 18 + Tailwind + shadcn/ui, packaged as an
offline-first Electron desktop app with a local SQLite store. Desktop only:
the web build on Supabase was retired (2026-10-08, like Holyrics or
ProPresenter, the app is the program on the church computer); `supabase/` is
kept, unused, for a possible cloud backup (the sync between the church's
computers is the church's Google account, no server of ours:
`electron/sync.cjs`). Plan:
`docs/desktop-architecture.md`. Read `README.md` first — it covers the
stack, how to run it, the backend wiring, the data model and the known gaps.

## Ground rules

- **What must stay true is in `docs/invariants.md`**, by area: read the section
  of the area you change; a new rule of that kind goes there, not here.
- **UI language is Brazilian Portuguese (pt-BR).** All user-facing strings,
  labels and toasts are pt-BR (tela, salvar, arquivo, excluir, celular,
  cronômetro, usuário) — the church is Brazilian; do not use pt-PT forms
  (ecrã, guardar, ficheiro, eliminar, telemóvel). Do not introduce English UI
  copy. Code identifiers and comments are English. **The one exception is
  "Autoplay"** (owner 2026-10-21, Rodada O3): the label of the Setlist's
  switch is that English word, by the owner's explicit choice — the same
  switch in Planejar o culto too, and Configurações › Culto names it so
  (owner 2026-12-08, round 2, J2b = A: one switch, one name); its tooltip,
  toasts and every other mention stay pt-BR ("Avançar sozinho"; the
  aria-label is "Autoplay: avançar sozinho", the visible word first). Don't
  add another English word on the strength of it.
- **Copy rules (owner 2026-10-13/14).** One word per concept, everywhere:
  **Papel de parede** (o que as telas mostram sem nada no ar, depois do Esc
  e entre os itens — do culto do dia, com o da igreja como "Qualquer outro
  culto"; replaced "Fundo do culto", "Fundo padrão" and "Fundo de hoje",
  Rodada B 2026-10-14) / Tema (tudo o que vai ao ar com o item: texto e
  fundo) / Tema do culto (o tema que o culto usa) — there is no "Visual do
  culto" any more; "Fundo" alone stays the LAYER's name (Camadas › Fundo);
  "Tema sem nome" only where a name is required (menus, tooltips, a select),
  never as a caption; "O mesmo das músicas" (herdar) e "Estilo de fábrica" (sem
  tema); Excluir = apaga (sempre via `useConfirm`/ConfirmDialog, a
  detached page's window included), Tirar =
  sai do lugar, Remover só em "Remover saída"; Travar/Destravar; Tela =
  monitor físico e telas na rede, Saída = janela/página (aberta/fechada;
  rede = conectada/desconectada); Pôr na prévia / Enviar ao ar; Fixar no
  console; Exemplo (nunca "amostra"); posições Alto/Meio/Baixo e
  Esq./Centro/Dir.; "Do computador…" (never "Enviar arquivos"); "Link do
  YouTube…"; Aviso rápido; Atalhos (one place: Ajuda); "Autoplay" (the
  Setlist's switch, the one English word, Rodada O3: see above); "Temas e
  fundos" (the section's one name, "Fundos" the library alone); "Instalar e
  reiniciar"; Ver › "Editar painéis" (o arranjo do console, owner 2026-11-09:
  "painéis", never "disposição" — the panels saved with a name are "Painéis
  salvos", Restaurar painéis; "layout" é
  das telas); "Sincronizar" is only the cloud, the page of a song's times is
  "Marcar os tempos" (owner 2026-11-10, again 2026-12-22, mark 27 = A — the
  marks of that day are the December audit's mockup, numbered 2 to 37);
  "Estrofe", never "Verso", for a stanza (the editor's chip and every importer;
  a saved [Verso n] stays as it is; owner 2026-12-22, mark 29 = A); "Escala" is
  who serves in a culto (mark 19), "Equipe" the phones' side ("Equipe de louvor"
  stays Configurações › Culto's list). Heading hierarchy: the page title is the Panel's header; a
  listhead is a smaller sub-title (its "· hint" never in caps, console.css)
  that NEVER repeats the page title, only where a section has 2+ groups;
  hints must not restate the row's own options.
  **One name, one icon, one key per action in every menu** (owner
  2026-10-20, Rodada M1, "todas as trocas"): the actions that appear in 2+
  menus are `MENU_LABELS` in `src/lib/console/menuLabels.js` (label, icon,
  the key's name) and each menu builds them with `menuItem(id, extras)` —
  the bar (menuBar.js, so the Menu button too), the (+) menus, the row menus
  of Biblioteca, Setlist, Slides, No ar, Bíblia, Mídia and Escola, the
  Prévia's and the Programa's; only a one-off label is written by hand.
  `menuLabels.test.mjs` fails on a shared action spelled its own way and on
  a table entry no menu builds. The rules it holds: "…" ends a label only
  when the command asks for more before it acts (a file, a link, a
  confirmation); one that opens a page has none (Nova música, Novo aviso,
  Planejar o culto). The audit of 2026-12-08 (phase E) took the
  "…" off the ones that only open a page or a panel — Editar (Camadas),
  Camadas, Bíblias instaladas, Qualquer outro culto, Editar tema, Editar a
  tela, Configurações › Temas e fundos — and `menuLabels.test.mjs` refuses
  them back; "Ajustes das saídas…" (the Multiview's) is "Telas e saídas", the
  place's one name. Every "Excluir…" is the `trash`, every "Tirar…" the `x`
  (Camadas' overlays included), "Remover saída" the trash too; the ⋯ glyph
  only opens a menu ("Editar no planejador" is the `edit` pencil); "Pôr na
  prévia" everywhere (never "Selecionar"); a song's row says "Editar letra",
  for "Editar" is its video's (owner 2026-12-22, mark 28 = A). A menu shows a key only where it
  works and always from `keyHint` (keys.js: send = Enter, end = Esc, delete =
  Delete and rename = F2 where a list handles them — the Mídia and the Escola
  today —, the letter keys by the church's choice), never typed by hand
  (`kbd: "F2"` fails the test). "Enviar ao ar" shows Enter in every row menu;
  "Encerrar…" shows Esc (which ends at once, the menu item asks first).
  **What each screen command takes off and leaves is `src/lib/console/airActions.js`**
  (vistoria de UX 2026-12-07, Onda 1; tested against `applyOp`): Tela preta
  and Logo only cover the screens (the item and the sound go on under them),
  Limpar texto takes the lyrics, the timer and the aviso (Fundo, media and
  sound stay), the player's Parar takes the video or audio and its sound
  (the lyrics stay), Encerrar takes text, media, avisos and the player's
  music (Fundo, logo no canto, overlays, Aviso rápido and a fundo musical
  stay). The pill's tooltips (`airTip`), the Programa menu (`airDoes`), the
  player's Parar, Encerrar's question (`END_GOES`, `END_STAYS`), the shortcut
  list and the Primeiros passos read their words there: never type them by
  hand. "Adicionar à setlist" is on every Biblioteca row that can go there
  (songs, and since this round videos, pictures and audios: the menu item and
  the hover +, through `addStageToSetlist`), and every way in says the same
  toast (`addedSay`). **One slot for every door** (vistoria 2026-12-07, Fase
  B, owner's pick A): a new item enters right after the Setlist item in the
  Prévia, else at the end (`addSlot` and the toast `addedAt` in setlistAdd.js, tested; the hook's
  `afterId`, `insertRow` in useSetlistWrites.js) — the Biblioteca's + and
  menu, the search, the Mídia, Pedidos, the Escola, the Bíblia and the
  Setlist's own (+) alike; a drop keeps its own place; the controle remoto
  adds at the end (`end`: its operator does not see the console's Prévia).
  The toast says where and into which list: "X na setlist, depois de Y.",
  "X no fim da setlist.", "X em “Culto de domingo”, depois de Y.". The Mídia
  opened from Planejar o culto adds to that culto, not to the console's list.
  "Planejar o culto" lives in the bar's Culto, the Setlist's button and the
  service clock's Pronto para o culto — not in the Setlist's (+); "Atalhos" only in Ajuda (not Ver).
  **Every new feature reviews the menu bar** (owner 2026-11-09, "conexões do
  app mobile por exemplo"): a feature with a command the operator may look
  for (open, connect, import, choose) gets its item in `buildMenus`
  (menuBar.js), in the menu its meaning belongs to — Culto (the culto and
  its team: Pedidos da equipe, Chat da equipe), Música (songs, Importar
  músicas…, Importar uma pasta…, Abrir pacote do KERYX…, and the group
  **Bíblia**: Tema da Bíblia…, Escolher as Bíblias…, Bíblias instaladas),
  Mídia, Ferramentas (avisos, timers, Escola, Relatórios, and the group
  **Conexões**: KERYX no celular, Sincronizar agora / Entrar com Google,
  Sincronização), Ajuda (learning, checking, support, updates — never a
  connection or a setting) —, through `menuItem` when the action is in 2+
  menus; a group inside a menu is a `head` (a minor head in the Menu
  button's popover). The PR says which menu got the feature, or why none.
- **`src/components/ui/` is generated shadcn/ui.** It is excluded from lint and
  from editor type checking. Don't hand-edit it; add components with the
  shadcn CLI (`components.json` is configured) or wrap them instead.
- **List rows are inset rounded cards** (UI rule, owner 2026-10-14): every
  `kx-row`/`kx-layer` in the console (Biblioteca, Setlist, the tabs panel,
  Camadas, Configurações' menu, the views) sits `--space-1` in from its
  column with `--radius-control`, 2 px apart, like the verses — the hover
  and the states never run edge to edge. One rule, the Row component in
  `docs/design-system/components/bundle.css`; don't override it per list. Edge to edge only where the owner asks (the Slides
  column and No ar, to gain room). docs/design-system.md has it too.
- **Windows contrast themes** (forced colours; design audit C-05,
  2026-10-16): the states and controls that are backgrounds or shadows get
  system-colour cues in ONE `@media (forced-colors: active)` block at the
  end of `bundle.css` and of `console.css` — on air = `Highlight` filling
  the row (still its background), Prévia = a dashed `LinkText` ring, next =
  a dotted ring, chosen/pressed/open = a solid `Highlight` ring, switches,
  fields and buttons with `ButtonText`/`FieldText` borders — and nothing in
  the normal look changes. What the congregation sees never takes the
  theme: `forced-color-adjust: none` on every output document
  (`html.ks-output-doc`, set by App.jsx), the renderer roots (screen.css)
  and the console's monitors and stills (`.kx-mon-screen`, `.cfg-prev`). A
  new state or control drawn as a background gets its line there;
  `src/lib/forcedColors.test.mjs` checks the blocks (system colours only).
- **One padding rule for panels** (owner 2026-10-16, Rodada F4): a panel's
  header text sits 12 px (`--space-3`) from its edge and its last button
  12 px from the right one (symmetric, owner 2026-10-16 after the Bíblia
  review; the first row under a header — cells, a list — starts 4 px
  below it); a header's controls (buttons, selects, Seg) are 24 px tall
  (`--control-sm`) and **8 px apart, as in the windows' bar** (`.win-bar`;
  owner 2026-10-16, in both environments); a band under a header (the
  Biblioteca's search row, the Bíblia's Recentes/Favoritos/Anotações) is
  36 px (`--band`), its controls 28, 4 px in and 4 px apart (font sizes,
  layers, heights, the fold's motion and the chrome over a screen are
  tokens since Rodada DS2: docs/design-system.md › Tokens, guarded by
  `src/lib/tokens.test.mjs`); anything with a box
  of its own — list cards, verse cards, the cells of Livros/Capítulos/
  Versículos, the Temas tiles, the search field, tabs, the No ar agora
  monitor — sits 4 px
  (`--space-1`) in from the column, with its text at 12 px; listheads and
  sub-titles ("Selecionado", a Temas heading inside Camadas) at 12 px;
  Capítulos, Livros and Versículos are as tall as their cells (Rodada P,
  P4-3; the heights they report → the Bíblia's `fitDock` `locked`,
  `bibleLocks`): **the 66 books are always whole, never scrolled** (owner
  2026-10-29, mockup R6, B1–B4 = A) — Antigo and Novo Testamento under
  their headings, the cell stepping down from the operator's P/M/G through
  compact, tiny and micro (the abbreviation alone, the name in its
  tooltip) until they fit the room the default column leaves
  (`bibleBooksRoom`), the group's colour bar inset inside the box;
  Capítulos and Versículos go up to 40 % of the column and past that **page**:
  the last cell of every page but the last is "›", the first from the
  second "‹" (the last page ends on the last number), the page following
  the chapter chosen, the verse selected (↑/↓) or on air (←/→), whichever
  moved last (`src/lib/console/bibleFit.js`, tested: `booksFit`,
  `numGrid`, `pagesOf`, `pageCells`); when Livros leaves too little,
  Versículos keeps up to half of the rest and Capítulos gives way; with all
  three locked down a column the last takes the rest; every panel header is 36 px, 32 in
  Compacta (owner 2026-10-21, Rodada O5: the tokens `panel-head` and
  `panel-head-compact`; `panelHead` in layout.js and dock.js `PANEL_HEAD`
  keep the locked heights in step), one line — a header never wraps into a
  taller block. No text a panel does not need (owner 2026-10-16, the Bíblia
  review): no hints in headers, no "installed here" lines, counts inside
  the lists they count (the Bíblia's dropdowns), never on their button.
  Don't give one panel its own inset. **Configurações' groups** (Rodada H1,
  owner 2026-10-19; every section but Igreja and Sobre is regrouped with
  `CfgGroup`): the order inside a page is identity first, then what changes
  most, then the rare; a page's first area is a plain heading
  (`fold={false}`: Telas, Conexão, Temas padrão, Passagens, Planejamento,
  Painéis, Andamento, Backup) and only the areas after it fold, the rare
  ones starting closed (Transições, Som e YouTube, Arquivo de ajustes, Importação
  de letras, Equipe de louvor, Atalhos, O que vai e o que fica, Código da
  igreja, Dados); what is chosen goes in the group's `summary` — a plain
  one-line string the section computes from its own values (`somSummary`,
  `src/lib/console/cfgSummaries.js`; `outputsSummary` in outputs.js; tested), shown only while
  closed — never in a header hint; a title never repeats the page's (Backup,
  Dados and Atualizações are accepted), is 13 px `fg-1` at 600 in sentence
  case, not gold, and a static group has no chevron slot (Rodada O10 = C,
  owner 2026-10-21); **the first static group right under a panel's title
  shows no title of its own** (Planejar o culto's Dados under Culto, the song
  editor's, the Editor de temas' Nome e padrão, the first area of a
  Configurações section): one rule in console.css by structure, the title
  kept for screen readers and the search; every new `CfgGroup k` goes in
  settingsSearch.js.
- **Every panel folds** (owner 2026-10-16, Rodada F4): a chevron right of
  the header's + (`FoldBtn` in kx.jsx; "Dobrar"/"Abrir"), on every module
  but the Programa, the Prévia, the player and the Bíblia's panels
  (owner 2026-10-16: they need none; `noFold` in dock.js `MODULES`, a
  fold saved before is ignored). The state is `layout.folded` (`{ [moduleId]: true }`, per
  computer, both environments; `normalizeFolded` migrates the old
  `onairMin`). `fitDock`'s `folded` (dock.js, tested) locks a folded module
  alone in a split: down a column to its header (`head`, the density's),
  across a row to a 28 px strip (`FOLD_STRIP`; `FoldStrip`, its name
  standing, a click opens it); the fold wins over Camadas'/Temas' measured
  heights. A split keeps one open child: the last open one's chevron is
  inert ("Um painel da coluna fica sempre aberto"), and when only measured
  heights stay open the last of them takes the rest. As a tab beside
  others, or while editing the arrangement, nothing folds. The body stays
  mounted, hidden. Don't confuse it with the dock frames' `collapsed`
  (joined as tabs) or No ar's `fold`/`gone` (no lyrics on air).
  **A new console starts with Camadas folded** (owner 2026-12-08, audit F2 =
  A: only the Fundo is ever used, owner 2026-10-28): `DEFAULT_LAYOUT.folded`
  is `{ camadas: true }`, a console saved before keeps what it had (a save
  with no `folded` reads as all open), and Padrão / Restaurar posições go
  back to it (`restoreEnv`). While folded its header says what is there —
  "Camadas · Fundo do culto · logo no canto · 1 sobreposição"
  (`layersSummary` in src/lib/console/layersSummary.js, tested: the Fundo
  first, then only what is ON, plus "texto oculto", "oculto" and "travado",
  which must not hide with the list) — as the Panel's `count`, only while
  folded: an open panel's header is still its name and its buttons. The
  smoke opens it first (`openCamadas` in smoke.cjs).
  **Grupos que abrem e fecham** (owner 2026-10-19, Rodada H0; the owner's
  "Nem tudo precisa colapsar"): the areas of Configurações and the editors
  are `CfgGroup` (settings/parts.jsx: `{ id, k, title, summary, actions,
  defaultOpen, fold }`), an h3 header whose button carries the chevron and
  the title, a one-line `summary` of what is chosen while closed (pure,
  tested, like `transitionsSummary` in transitions.js), the `actions` on
  the right; a page's first area is `fold={false}` (the same heading, no
  chevron, never folds), the rare ones start closed (`defaultOpen={false}`;
  Transições is the pilot). The body stays mounted and inert when closed,
  so the search still finds its rows: a jump into a closed group opens it
  at once (`CfgFlash` carries `{ flash, pending }`; SettingsView's find
  loop skips rows inside `.cfg-group:not(.is-open)`). What the operator
  opened or closed is this computer's — localStorage `keryx.cfg.groups`,
  only the deviations from each default (`src/lib/console/cfgGroups.js`,
  tested; `useCfgGroup`, one store per window, a detached /Janela follows
  through `storage`) — never `layout` (the editors have none, Restaurar
  painéis must not reset it). H1, H2 and HF3 build on it: its API is the
  contract. **The other pages of THE window** (Rodada H4) use `CfgGroup`
  too (Editor de música, Planejar o culto, Aviso, Escola bíblica; ids
  `song.*`, `planner.*`, `notice.*`, `school.turma`; summaries in
  `src/lib/console/pageGroups.js`): its CSS is the Group component of
  bundle.css (`kx-group`, beside the old `cfg-group` names), scoped `.kx`,
  not `.cfg`, so any column can hold one.
- **Fields are defined in `base44/entities/*.jsonc`.** Adding or changing a
  field: edit the jsonc, run `npm run db:schema` (regenerates
  `electron/db/schema.json`; the local store adds new columns on next launch).
  `npm test` fails if schema.json and the jsonc drift apart. A new entity
  also goes in `SYNC_ENTITIES` or `LOCAL_ENTITIES`
  (`electron/db/syncScope.cjs`, sync between the church's computers,
  desktop-architecture.md §8b), and a User field that belongs to one
  computer in `LOCAL_USER_FIELDS`; `npm test` checks the entity. Only
  writes through the store's operations reach the sync outbox (`_outbox`;
  `importRows` and `applyRemote` record nothing, so remote changes never
  echo back; the exceptions, for a delete made by an older KERYX: a row edited
  after it that lost its own-date columns goes once more, as it is here, and a
  culto of the GERAR in use here is whole again, `applyOne` and `applyRemote`
  in db/store.cjs).
- **Sincronização entre computadores** (owner 2026-10-16; "Google Drive
  direto" 2026-10-26/27, PRs 1–4; docs/desktop-architecture.md §8b): the
  church's Google account, entered inside KERYX on every computer, as in
  Holyrics; no server of ours, last edit wins (per row, a column with a date
  of its own apart: `electron/db/fieldVersions.cjs`). **There is no shared
  folder and no church code any more** (PR 4, 2026-10-27): don't bring
  either back. The engine is `electron/sync.cjs`; **what it shares goes
  through the store seam `electron/syncStore/`** (`index.cjs` is the
  interface — list, read, putNew, putWhole, putIfAbsent, remove,
  upload/download —, built for Drive's rules: objects never appended or
  renamed, names not unique, a listing that lags). Adapters: `drive` (the
  account's hidden `appDataFolder`) and `fakeDrive` (in memory, the
  tests' Drive; never `fs` in a sync test). A burst of edits (20 s,
  `writeWaitMs`; `pass({ flush: true })` for Sincronizar agora) becomes ONE
  new object, `changes/<pc>/<seq>.jsonl`, ending in
  `{"keryx":"end","lines":n}` (the count is checked); a number is pruned
  from the outbox only once confirmed whole (`out.whole`), and one never
  confirmed is removed and sent again, unless it is there whole (then it is
  confirmed, never removed); listings never stat what was read
  (`list(…, { quick })`, `stat(id)`); readers keep the `<seq>`s read to their end
  as ranges (`sync.state.seen`), copies of one name by id, and only an
  object without its end line by bytes (`part`: cut short). `state/<pc>.json`
  and `computers/<pc>.json` are replaced whole. **The sign-in**
  `electron/googleAuth.cjs` (code + PKCE S256, a one-request listener on
  127.0.0.1, the system's browser, never a KERYX window; scopes
  `drive.appdata openid email`; the refresh token sealed in settings.json
  `"google"`, the access token in memory; `invalid_grant` = `{ email,
  refused }`, the engine's state "auth" and the bell, no retry loop; Sair
  revokes), the client in `electron/googleConfig.cjs` (Google requires the
  client secret even for a desktop client; it is **never in git**: the
  builder's shell has `KERYX_GOOGLE_CLIENT_SECRET`, electron-builder's
  beforePack writes the gitignored `electron/googleSecret.json` and afterPack
  removes it, `scripts/google-secret.cjs`; no variable = the build stops,
  `KERYX_BUILD_WITHOUT_GOOGLE=1` for a test build); the adapter
  `electron/syncStore/drive.cjs` (REST over fetch, `appDataFolder` only, one
  full listing then `changes.list`, multipart create, resumable media in
  8 MB chunks, Range downloads, backoff with Retry-After; tested against
  `electron/fixtures/fakeDriveServer.cjs`). **Compaction** (`compact` in
  sync.cjs, in `collect`): every 14 days a computer's own confirmed objects
  older than 14 days that every computer that counts has read (v2 state)
  become `changes/<pc>/<lo>-<hi>.jsonl` (last line per row, every User line,
  the end line with `range`; read back before the originals go); readers
  take a range as read when all its numbers are (`parseChanges` → `{ seq,
  hi, range }`: use `hi` where the highest number matters). Sessions never
  sign in to Google (`docs/google-drive-setup.md`, the owner's steps).
  **The account is the key** (owner 2026-10-27, item 4; §8b item 9): 32
  random bytes in the account's `keryx-sync.json` (v 2: `key` beside
  `id`/`check`/`removed`/`mac`), made by the first computer that enters
  (`joinDrive` in syncPairing.cjs, `putIfAbsent`, first made wins) and read
  by the rest; every line is signed with it (damage, not a password).
  `googleSignIn` does it all: Drive, join or make the key (`joined: {
  created, sent }`, status `accountNew`), off the Desconectar list,
  `store.snapshot`; `googleCancel`/`googleReopen` for the waiting browser
  (the IPC error carries `code` "canceled"). Kept as `sync.drive = { email,
  id, key, joinedAt, accountNew }`, sealed with safeStorage. A computer
  with the key writes a missing or damaged file back with the same key; a
  key that changed there, or one that will not open here, is joined again
  by itself on a pass; only a sign-in readmits a desconectado one (G3 = A),
  and only from a Desconectar made before it (a readmit Drive failed is
  retried by the passes; one made after the sign-in stays).
  The threat note (Desconectar is not a revocation: remove KERYX's access in
  the Google account) is in §8b. Configurações › Sincronização's main side
  `electron/syncControl.cjs` (`keryx:sync`: status, now, setPaused,
  remove/restore, google*, leave), the section `settings/SyncSection.jsx`
  (pt-BR status in `src/lib/console/syncView.js`, one poll in
  `useSyncStatus`). **The page** (PR 3, owner's mockup "Sincronização ·
  conta Google", 2026-10-26, G1–G5 = A): `googlePage` picks one of Entrar
  com Google (no account), "Termine a entrada no navegador" (Cancelar,
  Abrir de novo; Google's 5 minutes), the account (Conta, Andamento with
  Sincronizar agora, **Espaço da conta always on screen**, G2, from
  `googleStatus().quota` with `mine` = the hidden folder's bytes;
  **Dispositivos conectados** with Desconectar… — G3: that computer stops
  until someone enters on it again, the `removed` list —, a computer not
  seen for `HOLD_DAYS` marked "segura a limpeza de arquivos antigos", O que
  vai e o que fica, Músicas repetidas, Sair da conta…), board 4's problems
  on top (`pageProblems`: Entre de novo, desconectado, an account with no
  KERYX data yet — Trocar de conta / É esta mesmo, kept per e-mail in
  localStorage `keryx.sync.accountOk` —, the space above 90 %), and **a
  computer that synced by the folder on 0.2.21** (settings `sync.folder`):
  it does not sync (`store: null`, its outbox records nothing) and shows
  only the banner (G4: its path, 3 steps, "Até entrar, este computador não
  sincroniza com os outros"), the cloud red, the bell once (`googleNoticed`);
  entering merges what it has and forgets `folder` and its old
  `pairing`; nothing in the folder is read, written or deleted. Entering is
  `signInWithGoogle` (`src/hooks/useGoogleSync.js`), the same from the page
  and the cloud; G1: a computer with songs merges at once and one toast
  (`joinNote`) says how many came and went. **The cloud beside Ver is always
  there** (G5, `SyncCloud` in TopBar.jsx): its dot green em dia, amber
  esperando or sem internet, red precisa de você, grey without an account
  (`cloudView`); a click drops `SyncPop.jsx` (open "sync"; the state and
  its age, Conta, Internet, Esperando = `status().waiting`, the outbox and
  the files still to go up,
  Chegando = `status().arriving` with a bar, Computadores; Sincronizar
  agora, or Tentar agora / Entrar com Google, and Ver tudo). The browser
  preview fakes every state (`src/api/backends/previewSync.js`,
  localStorage `keryx.preview.sync`); never a real sign-in. Joining merges
  (`store.snapshot`), never replaces; likely duplicate songs are
  `shared/syncDuplicates.mjs` (Juntar em uma / Manter as duas,
  `User.song_duplicates_kept`; "parece repetida" in the Biblioteca).
  Restoring or importing on a computer that syncs asks ("Voltar todos", by
  default, or "Só este computador", which leaves). The outbox records only
  while syncing; what a newer version sends is parked (`_parked`) and a
  remote row never erases a column its sender does not know. Tests use temp
  stores and the fake Drive (the fake Drive server for the Drive adapter's
  and syncControl's); only the owner's real account confirms the rest
  (docs/checklist-pc-igreja.md, item 8).
  **What travels** (Rodada G7): every `SYNC_ENTITIES` row and every
  `keryx-media://` file any of its fields names. The whole-church test in
  `electron/sync.test.cjs` (`churchInABox`: a row of every synced entity,
  every file field filled, three stores) and its drift check hold the jsonc
  to it: a new field that may hold a file is filled there or listed in
  `NOT_A_FILE`, and a file field of a computer's own entity in `STAYS_HERE`.
  **`OutputPref` stays on each computer** (`ON_EACH_COMPUTER` in
  syncScope.cjs) until the end of Rodada G10, which replaces its content
  fields first; whatever it keeps per computer (placement) stays local.
  **Bible text never travels**: each computer's `computer.json` lists its
  installed editions (`bibles`, names only), and Bíblia e músicas says
  "Falta a NVI aqui" with Instalar aqui (`biblesMissingHere`); an edition
  of the church's own asks for its file instead (`own`). The section's
  "O que vai e o que fica" is `GOOGLE_GOES`/`GOOGLE_STAYS` in syncView.js:
  change it with the scope.
- **Data access goes through `keryx.entities.*` inside TanStack Query.**
  `src/api/client.js` is a facade with one surface over the desktop backend
  (`backends/desktop.js`: IPC to `electron/db/store.cjs`), also used by
  network screens over HTTP (`backends/network.js`). A plain browser gets an
  inert backend and `DesktopOnly` — except under `npm run dev`, where the
  preview bridge (`backends/preview.js`) stands in for the desktop one
  (`keryx.isPreview`). Pages never talk to SQLite or IPC
  directly. Query semantics follow Base44 and are pinned by
  `electron/db/store.test.cjs`; change them there first.
- **What is on screen is the live state** (`shared/live-state.mjs`, held by
  `electron/live.cjs`). The console changes it only through
  `useLiveOps` in useConsole.js (`keryx.live.call`; its stages,
  `src/lib/console/stage.js`; `src/lib/projection.js` is only what the output
  pages call); outputs read it with `useLiveState()`. A new kind of content is a new op in
  `shared/live-state.mjs` with a test there, not a new sync table or
  postMessage type (both are gone). **One sound at a time, and the fades**
  (owner 2026-10-16, Rodada F2; Configurações › Telas e saídas ›
  Transições: User `media_transition`/`_ms`, `clear_transition`/`_ms`,
  `screen_transition`, `pause_fade_ms`, `enter_transition*`): an op that starts an item with sound (`video.show`,
  `audio.show`, `audio.playlist`, `media.show`, `media.playlist`; a video,
  audio or YouTube not at volume 0, `heard`) stops the other sound layers
  (`hush`), cut or fading out — the stopped item rides in `live.leaving`
  (`{ layer, item, at, until }`, dropped by the next change) — unless its
  `transition` says `mix` (Tocar junto; no transition = the same, for
  senders that say nothing). The console adds `transition` and the exit
  `fade` in `liveOp` (`withTransitions`, `src/lib/console/transitions.js`,
  tested; every output window's screen keys too, `useScreenKeys` → `screenKeyOp` in `src/lib/screenKeys.js`, tested: ← → PageUp/PageDown, B, L, C, Esc as on the console, no Space, no click-to-advance, desktop only); the live state never reads
  prefs. Never hush in `media.toAudio`/`audio.toMedia` or `content.show`;
  a list counts by the item it starts with, advances never hush (Anterior /
  Próximo, `playlist.goTo`, take `transition` and fade only the track they
  stop), the Fundo's video is muted. An aviso with music of its own pauses the
  player's, which goes on when it leaves, unless Tocar junto (noticeMusic.js, the
  console's; owner 2026-12-22, mark 24 = A). **Esc stops the player's music**
  (owner 2026-10-17, Rodada G3 — reverses 2026-10-07, when the audio
  channel survived Esc; no switch keeps it) — **except a fundo musical**
  (owner 2026-12-01, after a Saturday when every Esc that took a verse off
  took the music under the sermon too): a video's or an audio's right click
  › "Tocar como fundo musical" (MENU_LABELS `fundoMusical`, the Biblioteca
  and the Mídia; `stageAsBed` in stage.js, never a YouTube link) plays it
  in the audio channel, sound only, marked `bed` (`audioItem`); `clear`
  (Esc, Encerrar, a song's Fim) leaves a `bed` playing, Parar or any new
  sound stops it as always, Desfazer never puts it back (it never
  stopped: `undoEndOps`), it never passes by the Prévia (no direct send does),
  the player wears "fundo musical" and Esc's toast says it plays on. A
  plain sound still stops on Esc. `clear` and Parar
  (`audio.clear`, `media.clear`, `video.clear`, all in `EXIT_OPS`) take
  the music off, paused or not, and what can be heard leaves on the same
  `fade` as the screens (`leave`, `live.leaving`; Ao tirar do ar). The
  safety net is Desfazer (8 s toast, Ctrl+Z): `undoEndOps(before, endedAt, …)`
  puts the music, and a video or a YouTube link, back at the second Esc
  stopped it (`endedAt` = Esc's updatedAt), paused if it was, `mix`, fading
  in (`position`/`paused`/`fadeIn`; a same-url `leaving` entry is dropped so
  the pool hands the element back). **Pausing fades** (Ao pausar o som:
  Corte · 0,2 s · 0,4 s, default 0,2): `transport` pause/play take `fade`
  and keep `playback.ramp = { at, ms, from, to }` (its own anchor: seek
  rewrites `at`); `playbackGain` is the curve every window computes on
  the live clock, `playbackPlan` multiplies it into the volume and holds a
  pause until its ramp to 0 ends; a ramp starts from the level the sound
  is at (a quick Pausar-Tocar never clicks); volume and a playing seek keep
  it, a restart, a new item and the eye drop it. `LiveVideo` steps the
  volume through `fadeOut` and the ramp and syncs at the end. Esc
  (`clear`), Limpar (`text.clear`: the timer, the aviso and the text in ONE
  change, so the ghost is what the audience saw — three clears in a row
  drew the song hidden under an aviso fading out) and the single-layer
  clears, and Tela preta/Logo (`screen.set`, while the switch is on) take a `fade`
  (ms) kept as `live.fade = { ms, at }` (`at` = that change's updatedAt),
  so every output, network screens included, draws the same fade: the
  renderer keeps the screen drawn before as a ghost going transparent over
  the one now (`useExitGhost`, `screenExitMs`/`videoExitMs` in
  `src/lib/exitFade.js`, tested; `.ks-ghost`), its video still playing as
  its volume comes down (`LiveVideo fadeOut`, the element handed over by
  the pool); the sound engine plays `leaving` audio out the same way. Outputs
  ignore reduced motion (the audience sees them), the Programa monitor
  honours it, still previews cut. **What enters or replaces fades too**
  (owner 2026-10-17, Rodada G5; Ao entrar ou trocar: User
  `enter_transition` cut|fade, `enter_transition_ms` 300/500/1000 —
  Suave 0,5 s by default — and `enter_transition_kinds` { kind: cut|fade },
  Por tipo de conteúdo, folded): `content.show`, `media.show`/`.playlist`,
  `video.show`, `tool.show`, `communication.show` and the outputs'
  `media.advance` (LiveMediaView) and `communication.advance`
  (useNoticeAdvance) keep their `fade` as `live.fade`; `screenExitMs`
  ghosts when the main layer OR its item changes (`content.startedAt`,
  `media.shownAt`, `tool`/`communication.startedAt`), the longer of the
  change's fade and a hushed sound's `leaving`, and `videoExitMs` the
  same for the video channel. `withTransitions` maps the op to a kind of
  `src/lib/contentKinds.js` (THE list of content kinds, tested; the
  per-output rule's `RULE_KINDS` is there too):
  `content.show` by `kind`, `media.*` image/gif → image and video/youtube →
  video, a list by its first item, `video.show`/`audio.toMedia` (Mostrar o
  vídeo) → video, `tool.show` → tool (Corte unless chosen: the count does
  not wait), `communication.*` → notice; the sender's `fade` wins, the
  Prévia never gets one. Soft is wrong, so never: moving the slide
  (`content.goTo/next/prev/reveal/update`: the theme's transition, PDF
  pages included), a YouTube player leaving (cold in the ghost: it cuts),
  a picture of a list longer than a quarter of its time (`enterFade`),
  Tela preta/Logo (their own switch). Changes that reach a window within
  150 ms are one for its ghost (`ghostTrack`, `GHOST_BURST_MS`): the Fundo
  then the text of one send fade together from the screen before. The
  Avisos screen's `noticeView` carries `rev`/`updatedAt`/`fade`. The
  slide-to-slide transition stays the theme's, but for a song in Karaokê, which
  has its own movement (owner 2026-12-26, below); into a **blank slide** (a part
  with no lyrics) the last words fade out in the theme's own time, a theme on
  Corte cuts (owner 2026-12-26: `wordsOut` in slideText.js, tested;
  `useWordsOut` in ScreenRenderer's `Content` and the Transmissão), never the
  exit ghost. **Foco aleatório and Revelar por linha also play on the way out**
  (owner 2026-12-26: "o texto que sai por último … sai do nada"): a song's words
  with no words after them — a blank slide, back before the first mark, the Fim,
  Esc, Encerrar, Limpar texto — leave letter by letter, or line by line, inside
  the exit's own time (the theme's on a blank slide, Ao tirar do ar's
  otherwise; Corte there cuts). Words into words, a picture or a timer in their
  place, Tela preta, Logo and the Transmissão's band keep the plain fade
  (`leavesIn`, `nothingAfter` in slideText.js, tested; no setting: the theme's
  Transição, and its "Ver de novo" shows it); the Palco cuts, as at every slide, and the Pastor's Monitor da
  projeção fades as the projection does. Every output renders the
  live state; outputs can be
  opened by the main process (`keryx:displays:open`, "Abrir ao iniciar").
  Avisos (CommunicationVideo) are the `communication` layer, drawn in full
  by `ScreenRenderer` (look, background, logo, chime; arithmetic in
  `src/lib/console/notice.js`); outputs move a "Tocar todos" sequence on
  with `useNoticeAdvance`. **An aviso with no picture or colour of its own
  is drawn on black**, never on the Fundo or the papel de parede (owner
  2026-11-09, `noticeHasGround`). Escola bíblica materials go on air as ordinary
  stages (`stageFromMaterial`; teacher notes ride in `content.stage` —
  each question's in `stage.slide_notes` (`materialStage`) —, a video's or a
  picture's in the media item's `notes`, never on the projector; slides
  saved while on air change on the screens at once, `materialSave.js`, a video
  or a picture only when sent again). Each
  student of a turma (`BibleSchoolClass.students[]`) has an `id`: write
  through `writeTurma`, by it, never by position. **Activities** (owner 2026-10-16, Rodada E4): a slide may
  carry `activity` (`ACTIVITY_KINDS` in `shared/live-state.mjs`: choice —
  a quiz question, its 2–8 options as cards —, truefalse, blanks —
  Complete a frase, word positions —, memorize, discussion — a timer),
  built by `materialSlides` in school.js (types in `MATERIAL_TYPES`, picked
  in the material's editor as one band of chips with the chosen one's line
  under them — owner 2026-12-08, round 2, J4 = A: nine cards held ~216 px
  over the Título;
  quiz/truefalse keep `quiz_questions`, the verse types `slides`) and drawn
  by `ActivityView.jsx` (theme font/colour; the right card green with ✓);
  how far each slide was revealed is `content.revealed`, walked by
  `content.reveal` on the SAME slide (refused locked, like goTo, and with a
  media, a clip, a timer or an aviso over the question, → and ← too) — and →/←
  (`content.next`/`.prev`, so keys, outputs and the controle remoto) step
  through it before changing slide; the word logic is `src/lib/activity.js`
  (tested), the Palco shows the answer (`stageLines`). The Escola has the
  Revelar button and the material's question list; there is no "Resposta"
  slide any more. Slides keep their pictures by text when edited
  (`slidesFromEdit`), never by position. What a song or
  passage puts on screen is `src/lib/console/content.js`; the default theme
  dresses one with no look of its own when it is sent (`stamp` in
  useConsole.js, `withThemeDefaults` in themes.js), never what is on air.
  **A song has no theme of its own** (owner 2026-11-09, mockup
  "Identificar, Mídia e tema da música", board 3 — reverses the per-song
  and per-part themes of 2026-10-12 and S1/S2 of 2026-10-30): `songContent`
  reads none of `Song.theme_id`, `part_themes`, `style_mode`, its font,
  colours or background, and always `inherit`s the theme in use (else the
  standard one) whole, moved only by the song's size step (songSize.js).
  Those fields stay stored (user data, synced, carried by the .keryx
  package), unread; `songTheme.js` only names the parts now. The song
  editor's group is "Tamanho na tela" alone; Temas has no "Salvar/Tirar
  tema para a música"; a theme's Excluir… counts no songs. Don't bring a
  song theme back. A slide may still carry `slide.style` in the live
  state (the renderer lays it over the content's), it just never comes
  from a song.
  **The main Projeção has no theme of its own** (owner 2026-10-14, "Frente
  5 = A"): it always follows the console, so Telas e saídas has no Tema
  row for it and `normalizePref`/`prefState` never read `theme_id` of
  `/Projection` (`ownsTheme`, tested; an old value stays in the row,
  unread). Letras, Vídeo and Avisos keep an optional own theme ("O
  mesmo da Projeção" is their default).
  **The Fundo layer is the screen's background** (2026-10-12): an item's
  own background (the song's, its theme's, the default theme's) rides in
  `args.fundo` and goes to the Fundo layer when it is sent —
  `background.set` before `content.show`, `fundoOps` in
  `src/lib/console/backgroundSpec.js`, used by `send` and the Prévia — so
  it stays after Esc; only a part theme's picture stays in `slide.style`.
  A picture's dim, blur, fit and position are its own settings
  (BackgroundPref, edited in the library; `backgroundLook`): they fill the
  Fundo when it goes on air and the Fundo on air follows when they change
  (`useConsole`); Camadas › Fundo has no options at all (2026-10-14). The
  Prévia and other still previews draw the text without its transition
  (`Content still`) and are built with a time fixed per stage, never the
  ticking clock (it replayed the transition every second).
  Camadas' padlock on the Fundo is the live state's (`layers.lock`,
  `lockedLayers`; refuses `background.set`/`.clear` from anyone, and the
  renderer leaves a song's own picture out). **The layer order is the
  program's, fixed** (owner 2026-10-28, Camadas K1 = A, as in ProPresenter
  and Holyrics; on 27/10 a Fundo dragged above Texto principal hid a video
  that played on, sound only): `LAYER_ORDER` in shared/live-state.mjs —
  Logo no canto, Sobreposições, Texto principal, Fundo — stacks every
  screen; there is no `layers.order` op or `live.layerOrder` any more (an
  old saved order is dropped by `restoreState`), and Camadas has no grips,
  no drag and no Subir/Descer. **Only the Fundo has a padlock** (K2 = A):
  the others only greyed a form on one computer. Don't bring reordering or
  per-computer padlocks back.
  A background is one spec
  everywhere, `{ kind: image|video|generator|color, value, gen?, dim?, blur?, fit? }`
  (`bgSpec` reads `Song.background`/`ProjectionTheme.background` and the
  old `background_image`/`background_generator`; `bgFields` writes both).
  **Every background or theme picker opens the library**
  (`library/BackgroundLibrary.jsx`: Temas · Imagens · Vídeos · Gerados ·
  Cor; awaited with `useLibraryPicker()`, the chip `library/BgChip.jsx`;
  a chip given `noneLabel` also has a × beside Trocar… that takes the
  background off, the library's "Sem fundo" at hand — owner 2026-11-10);
  don't add a gallery of thumbnails to a form.
  **Nothing enters the Mídia twice without a question** (owner 2026-11-07,
  `src/lib/mediaRepeats.js`, tested): a picked file with the same kind, title
  and size as a Mídia row or one of its versions (a version kept with no name:
  its size alone, unless the file's name says another key; `pickRepeats` in mediaImport.js: the Mídia's Do
  computador… and the Biblioteca's +), or a YouTube link whose video id is
  already there — in any form of the link, or downloaded (`source_url`):
  `youtubeRow`, also what `mediaFromYouTube` reuses (`force` makes a copy) —
  asks "Já está na Mídia": Pular (Enter, Esc) or Adicionar mesmo assim; the
  new ones of a pick go in either way, the toast says how many stayed out.
  Compared only with `useLibrary().media` (no backgrounds, no fonts).
  **Files dragged from Windows only enter the Mídia** (owner 2026-12-19,
  mockup "Mídia · soltar arquivos e versões", D1 = A): `FileDrop.jsx`, mounted
  once in the console and in a detached /Janela, hears the window's
  dragover/drop for a drag that carries `Files` (the console's own drags carry
  their own types), draws a veil over the whole window ("Solte para adicionar
  à Mídia", `.drop-veil`) and on the drop runs the door of "Do computador…"
  (`pickRepeats` → `importMediaFiles` → `importSummary`): never a Setlist
  item, never the Prévia. What is not media stays out by name (`dropPlan`,
  `othersSay` in `src/lib/console/fileDrop.js`, tested); with a question or a
  menu on top it takes nothing. A place on screen that takes files itself
  answers first (`useDropTarget`, the last opened wins): the Mídia page, into
  its category chip, and the background library, as fundos (pictures and
  videos only). A new place that takes files registers the same way.
  **Versões de um playback** (owner 2026-12-19, mockup "Mídia · soltar
  arquivos e versões", V1–V4 = A; rules in `src/lib/console/mediaTakes.js`,
  tested): ONE Media row may hold several files of the same playback — its
  keys, with or without backing vocals — as `Media.takes` (`[{ id, key, vocal:
  "" | back | noback, file_url, duration, title }]`) with `Media.take_id` the default;
  **`Media.file_url` is always the default take's file**, so whatever reads
  one file per row keeps working, and a row with no takes is as it always
  was. In the code they are "takes" (`versions` already means several LYRICS
  on one file: `stage.versions`, chooseSongVersion); on screen, Versões. The
  owner's rules: every take shares the row's one lyric, marks, Início and
  Fim (the same recording in another key keeps its time; another arrangement
  is another Media row); the default plays everywhere but in a Setlist item
  that picked another (`ServiceItem.take_id`, "" = the default; a media item
  or a song whose playback has takes: `useBuildStage` → `stageFromMedia`'s
  `takeId` / `songForTake`); and the Palco shows the take's key and its
  chords in it — `songsForPlayback` gives a song on such a row the default's
  file and `playKey`, and `stageFromSong` passes the content through
  `contentInKey` (the key, the chords block and the chorded twins transposed
  by `semitonesBetween`; a song with no key only shows the take's; the live
  state and the outputs know nothing of it). A song is its row's lyric on ANY
  of its files (`filesOfMedia`: `syncedSongsForMedia`, `songsUsing`, the
  Fim's lookup, readiness, the .keryx package's `behind`), each take's file
  is checked on disk (`useMediaFiles` marks `missing`/`syncing` per take, so
  a Mídia item on a version not here is refused like any missing file, while a
  song goes on air with its lyrics alone, songStage.js) and travels with the
  row (the sync finds files inside lists; `churchInABox` fills one). The
  screens write the row only through `addTake`, `setTake`, `setDefaultTake` and
  `removeTake`, which keep `file_url` in step and turn a row with one file
  left back into a plain row; what changes other rows too is ONE edit of the
  store, all or nothing (`src/lib/console/takeWrites.js`, tested: Tirar,
  Separar and Juntar by `Media.saveTimeline`, Localizar… by `Media.relocate`).
  **On screen** (V1–V4 = A; `MediaTakes.jsx`: `TakesList`, `useTakeActions`,
  `JoinTakesDialog`): the group **Versões** in the Mídia's side panel and in
  Editar vídeo (`mediaedit.versoes`, between Corte and Letra) is one row a
  take — the default's radio, Tom (a select), Com back | Sem back, Ouvir and
  a ⋯ menu (Localizar…, Separar versão, Tirar da mídia… via useConfirm) — and
  "Adicionar versão…" (`uploadFile`, the key and the vocals read from the
  file's name by `guessTake`; the row's own file takes its name's key, else
  its lyric's); a row with one file shows only that button; only a video or
  an audio file of the computer (`canHaveTakes`). Every change is written at
  once on the row read fresh. In Editar vídeo what changes WHICH file is the
  row's (a new default, the default located or taken out) is refused with
  unsaved changes and then reopens the page on that file; a lyric on any of
  the row's files already uses it (never "não salvo" on open). Lists say
  "n versões" (the Biblioteca's and the Mídia's rows, the tile, the side
  panel's Tipo; the takes in the tooltip, `takesTip`; the phone's row in its
  `sub`). **The Setlist item** (`itemTakes`): a tag with the take's words
  only when it is not the default (`TakeTag`, "A · sem back"), its right
  click › **Versão** (a submenu, the default first as "Padrão · G · com
  back") and "Versão" in Planejar o culto's details; an item on air keeps
  what it started with (the next send takes the change); copies and templates
  keep `take_id`, Trocar música… goes back to the default. **Juntar como
  versões…** (the Mídia with 2+ files of one kind marked: the side panel and
  the selection's right click): the dialog lists every file with its Tom and
  back, one radio a row for the principal (the row with a lyric at first) and
  an orange line for a lyric that will be left with no playback (`joinRows`,
  `joinTakes`, `joinSongs`); joining writes the main row, repoints what named
  the others (Setlist items, modelos, pedidos) to it with the take of their
  file, deletes the other rows (never a file) and clears the playback of the
  lyrics it warned about. **Separar versão** is the way back (`splitTake`: a
  Media row of its own with the same cut, "<nome> · A · sem back", the file's
  Setlist items that picked it following; a song's go back to the default).
  A song whose file leaves a row (Tirar, Separar) is repointed to
  the row's file, so the row keeps its one lyric; Localizar… changes the lost
  file in every row that names it.
  **The background library is separate from the Mídia** (2026-10-13): files
  sent there are Media rows of category "background" (`isBackgroundMedia`),
  left out of `useLibrary().media` (Biblioteca, media library, editors) and
  listed by `useBackgrounds()` (plus Mídia pictures that already have a
  BackgroundPref); "Trazer da Mídia…" copies a Mídia row in. **Every
  background can leave the library** (owner 2026-10-16, the factory photos
  too): its right click goes by its origin (`backgroundActions`, `origin`
  keryx/own/media in `backgroundList`, tested) — a factory photo is
  excluded **for good** (`BackgroundPref.hidden`; its file is the app's,
  never deleted; owner 2026-10-23: there is no Excluídos chip and no
  Restaurar — the picture comes back only as a file brought from the
  computer, so "Excluir…" asks with `danger`); a file sent or brought in is
  deleted (its Media row, and its BackgroundPref unless another copy is a
  background); a Mídia picture is "Tirar dos fundos" (its BackgroundPref
  goes, the Mídia keeps it). While a theme, a culto, an aviso, a screen's drawing or the screens
  still show the file, the BackgroundPref of either is only hidden, for its
  dim and blur (`backgroundUse.js`; the December audit's DEZ-380, still for
  the owner to confirm), and "Trazer da Mídia…" brings it back.
  A hidden row (an old Oculto too) is never
  listed and offers nothing (`backgroundActions` → []). **The
  categories are the church's** (owner 2026-10-16), **edited inside the
  library** (its "Categorias…" chip, `library/FundoCategories.jsx`;
  Configurações › Temas e fundos › Categorias de fundos only opens the
  library there, `pick({ manage: true, view: "categories" })`); a
  background's category is picked from that list (a select in its panel,
  never a free name), and a file sent with a category chip on lands in it:
  `User.background_categories` names and
  orders them, even empty (null = `CATEGORY_SUGGESTIONS`); a background's
  own category is still `BackgroundPref.category`, so a rename or a delete
  rewrites those rows (a factory photo gets its first one) and a delete
  sends them to "Outros", which is never renamed or deleted (helpers in
  backgroundPrefs.js, tested). Both sync. **A default
  theme per kind** (`themeForKind`, `THEME_KINDS`): Música (the theme in
  use, else the theme marked padrão), Bíblia, Texto and Timer (`User.bible_theme_id`, `text_theme_id`,
  `timer_theme_id`; "" = Música's, "none" = factory), chosen in Temas ›
  Temas padrão; a timer takes its theme's font, colour and background
  (`withThemeDefaults` on `tool.show`, `fundoOps`), text items and Escola
  materials `inherit` like songs.
  Deleting from a right-click menu ("Excluir…": songs, media, avisos,
  themes) always asks first through `useConfirm()` (`ConfirmDialog.jsx`;
  Esc answers no, before anything else). **A question that cannot be
  taken back opens on Cancelar** (audit C-10, `focusesCancel` in
  `src/lib/console/confirm.js`, tested): Excluir and Descartar by their
  verb, any other action with `danger: true` (Trocar o código, Juntar,
  Substituir, Voltar ao padrão, Tirar da turma), so Enter — the
  operator's send reflex — answers no; the action is Tab or a click. The
  others (Tirar da setlist, Remover saída, Sair…) open on the action.
  Encerrar (`EndDialog`) keeps its action focused: it has Desfazer.
  **Buttons in Windows order** (audit C-74): the action, then Cancelar on
  the right — ConfirmDialog, PromptDialog, Encerrar, the background
  library and the native close guard (`closeGuard.cjs`, safe answer the
  default and Esc), as the import/restore questions already were. The Prévia's width is the
  operator's (`layout.prevPct`, the splitter beside it; the Programa gives
  way, `--prev` in console.css); the Próximo sits beside it.
  **Temas** (owner's reviews 2026-10-14, as Holyrics' theme column): a
  dock module of its own, `temas`, right under Camadas (`TEMAS_H`; a save
  from before it gets it there, `below` in dock.js `MODULES`), with up to 9
  pinned themes as small screens (`ThemeStrip.jsx`, `consoleThemes` in
  themes.js; `ProjectionTheme.pinned`, toggled by "Fixar no console" in the
  strip's menu, the library's Temas tab and Configurações › Temas; none
  pinned = the default + most recent). With the module in the tray the
  themes ride at the end of Camadas (card or drawer), never out of reach. **The Temas panel is its themes and one "+"** (owner 2026-12-08, audit F1 =
  A — it drew its 9 slots always, eight dashed "+" beside one theme; owner
  2026-10-14, `TEMAS_SLOTS` in ThemeStrip.jsx, still the most it shows):
  `themeSlots` (themes.js, tested) = the themes `consoleThemes` picks and
  ONE empty slot, a dashed + that makes a new theme, until the nine are
  taken; 3 a row (2 with "Miniaturas grandes"), only the thumbnails — a
  name under one only when the theme has a name and "Mostrar nomes" is on
  (`layout.temasThumb`/`temasNames`, per computer); the panel is as tall
  as what it holds (`Measure` → `locked.temas`), like Camadas. Its header has
  the library (`palette` icon, as Temas everywhere; the library's right click pins a theme here)
  and the **+ menu** (`menuRef`): Novo tema, Configurações › Temas e fundos, Usar neste culto, Seguir o culto, Tornar padrão, Visualização.
  Nothing else in the body: no "tema do culto" line, no buttons.
  **Camadas edits no look**: the layers come first, each with a pencil on
  hover; **the settings under the list stay folded until a pencil opens
  them** (owner 2026-10-14; a click on the row only selects it) — **Logo
  no canto** (K4 = A, 2026-10-28; named so beside the full-screen Logo, the
  L key): only its Canto and "Logo da igreja…" — its size, free width,
  opacity and margin live in Configurações › Igreja alone (`User.logo_size`,
  `logo_width`, `logo_opacity`, `logo_margin`; `seedOps` in
  electron/liveSeed.cjs) —, Sobreposição (its text field), Texto principal (the item's Título and "Editar tema", the theme
  that dresses it in the Editor de temas: the Bíblia's or the Texto's own,
  else the one in use, `themeOnAir`); the Fundo's pencil (and the row's right
  click) opens a menu, never the library blind: its title names whose
  background the screen shows now — the culto's papel de parede (the
  Setlist's with no culto active), the igreja's or the item's own (`fundoNow` in defaultFundo.js, tested; it
  still reads the pre-rename titles) — and its items are "Trocar o papel
  de parede…" (`pickServiceFundo`: **the one live door**, Rodada B
  2026-10-14 — the Programa's header button is gone; in the medium/narrow
  tiers the Camadas drawer of the Programa's pill keeps the pencil reachable)
  and "Qualquer outro culto" (Configurações › Culto; no "…": it opens a
  page); the Fundo layer
  still has no options (the row keeps its eye and padlock). The text look is edited only in the Editor de
  temas; when the text on air looks otherwise (a song's own look) Texto
  principal says so and offers Restaurar (`applyThemeOnAir`) and Salvar
  como novo (an unnamed theme). Camadas' header **+** is a menu with TWO items only
  (owner 2026-10-14, "Frente 2 = A"): Sobreposição de texto and Logo no
  canto. Principle: *Camadas put or take elements over the projection
  that are not in the themes; the Editor de telas is the permanent design
  of one type of screen.* Relógio, Cronômetro, Timer, avisos and the
  Aviso rápido are not layers' business: they stay in the tabs panel
  (Relógio, Timers, Avisos) and the Setlist's + — don't put
  them back in Camadas' +. **Sobreposição de texto always makes a NEW
  overlay** (owner 2026-10-14, "adicionar camadas a mais"), up to 5
  (`OVERLAY_LIMIT` in `src/lib/console/overlays.js`, tested; the menu item
  disables at the limit). **Prepared, then put on air** (owner 2026-10-28,
  K3 = A, as ProPresenter's Props): a new one is born OFF the air with no
  text (`newOverlay`: `enabled: false`, `content: ""`), its field is a
  draft the screens never see being typed — Enter puts it on air (or
  updates it), leaving the field saves it; one with no text never goes on
  air. Each overlay is its own row named by its text ("Sobreposição ·
  sem texto", muted, while empty), with eye, pencil (Texto; Altura Alto |
  Baixo and Lado Esq. | Centro | Dir., six places, `overlayPlace`/`placeAt`)
  and Excluir… via `useConfirm`; with 2+ the rows join under a thin
  "Sobreposições · n" heading (`.kx-ovhead`), the newest on top (the top
  row is the END of `live.overlays`: the renderer draws the list in
  order); nothing drags. Esc and Limpar
  leave overlays alone (their own controls, like the Logo). The tools
  of the tabs panel are prepared in the Prévia (`stageFromTool`), the aviso
  goes to the screens at once (`alert.show`); a text is asked with
  `askText` (PromptDialog.jsx; Esc closes it first). The Setlist's **+** is a menu
  too: Buscar… (the palette), Seção…, Aviso (Novo aviso, then the
  church's avisos; owner 2026-11-09, A2 = A — it replaced Texto…) and
  Timer… (a ServiceItem under the item in the Prévia, else at the end;
  Planejar o culto is the button beside it, not an item: Rodada M1); the
  Biblioteca's Letras + also takes "Uma pasta inteira…" (webkitdirectory);
  **song files are read by content, never extension** (`songsFromFile` in
  songImport.js: JSON, ChordPro, cifra, text and OpenLyrics/OpenLP —
  `src/lib/songFormats/openlyrics.js`, parts as [Estrofe 1]/[Refrão]/[Ponte]
  in `verseOrder`, chords inline; Holyrics' JSON export —
  `songFormats/holyrics.js`, one paragraph one slide, the "Título:/Artista:"
  header paragraph out, "[Refrão] (2 Vezes)" a label; a binary `.pro` is ProPresenter 7 and is
  refused with the reason), a song already in the library (`songKey`) is
  left out and the toast says so (`splitRepeated`, `importSummary`); the
  files picked open **Importar músicas** (`ImportSongsDialog.jsx`, owner's
  marks 2026-10-20: each song ✓ / ⚠ parece repetida with "Importar mesmo
  assim" / ✗ with the reason, "Pular as repetidas" on, Importar n músicas
  writes 100 per `bulkCreate` and closes on the toast; `importPlan` in
  songImport.js, tested; `useImportSongs()` is the console's door), and the
  owner's rule (2026-10-20): KERYX ships no lyrics, and no parser of another
  program ships without a real export file in `songFormats/fixtures/`
  (2026-10-21: only Holyrics; EasyWorship and ProPresenter are not planned);
  the search row is Buscar · ☆ · the folder button (Enter prepares the first row
  and a second Enter sends it, ↓ enters the list: listWalk.js, owner 2026-12-22,
  mark 14 = A); **the Biblioteca in
  folders** (Rodada R, owner 2026-10-29, R4a = B / R4b = B;
  `src/lib/console/libraryFolders.js`, tested): the folder button (and the
  eye's "Agrupar em pastas") groups the tab on screen, each tab its own mode
  (`layout.libGroup`, per computer) — Letras one folder per `Song.artist`
  (trimmed, grouped without case, the most common spelling, pt-BR order,
  "Sem artista" last), the media tabs one per church category of the Mídia
  (`mediaCategoriesInUse`), Avisos none (no button); folders come only from
  data the rows already have (no field, no sync change; folders the operator
  makes are future work). A folder is a light header (chevron, folder,
  name, "n músicas"), never marked; each opens or closes on its own
  (`layout.libFoldersOpen`; closed at first, the only one open). A search
  shows the flat list (the button pressed but dim); ☆ filters inside the
  folders; the multi-selection's order is the rows on screen (closed
  folders out). **The Biblioteca's header
  holds the doors** (owner's pick, Rodada H, H1): its title, "Abrir a
  Mídia" (the Mídia page, every tab), the (+) that adds
  (owner 2026-10-28, I2 = A: Library.jsx draws its menu into the header's
  slot, a portal), the chooser of what shows (the eye) and the fold
  chevron, 24 px, 8 px apart. **Every panel header keeps one order and one
  meaning per glyph** (owner 2026-10-28, mockup "Ícones dos painéis", I1–I4
  = A): its own actions, then the (+) — only ever "add" —, the eye — only
  ever "show or hide", the tab chooser, a layer, the player's video; never
  "Pôr na prévia" — and the fold; no (+) holds the lines-per-slide
  chips any more ("Ao importar letras" lives in Configurações › Bíblia e
  músicas; Rodada G1). **Hover buttons are glyphs only** (owner, Rodada
  G1): the word stays inside the button as screen-reader text (`.kx-act-l`,
  which the smoke clicks by), the tooltip says it. **One glyph per kind of
  thing** (owner 2026-10-19): `media` = the Mídia (the library page),
  `film` = a video, `youtube` = a YouTube link, `presentation` = a
  PDF/presentation, `volume` = an audio file (`music` = a song only),
  `synced` = a song synced to its media, `clock` = a timer or the live
  clock, `palette` = Temas, `grid` = the Multiview only, `prev` = the
  Prévia (Lucide's scan, a viewfinder; owner 2026-10-28, P1/P2 = A: every
  "Pôr na prévia", the Prévia's badge — the glyph alone on a narrow one —,
  its dock tab and the Slides column's tab, the Pedidos' button), `planner`
  = Planejar o culto (clipboard-list, I4 = A; the two packed into one path
  each in icons.js, for the outputs' budget); a Media row's
  glyph is `mediaIcon` (libraryRows.js, tested) wherever it is listed.
  **Icons are Lucide** (Rodada HI, owner 2026-10-19): nodes of the
  `lucide` package mapped to our names in `src/lib/icons.js` (stroke
  `STROKE` 1.5 there; black, logo and synced are our own nodes); a new
  icon is one import and one map entry, never an inline SVG, and
  `icons.test.mjs` fails on a name the code uses that is not mapped. **A row with hover buttons is one line** (Rodada G1, owner
  2026-10-19): in Confortável too, its title ends in "…" (the whole title
  is its tooltip) — the Biblioteca, the Setlist, the palette, the Mídia and
  the planner, its item rows too (one rule, `.kx-row:has(> .kx-row-acts)`
  and `.pl-item` in console.css).
  A song's row has no glyph (media and avisos keep theirs); under its
  title the artist, the key and the length as the Biblioteca header chooser's
  "Nas letras" checks say (Mostrar o artista / o tom / a duração:
  `layout.libShowArtist` off, `libShowKey`/`libShowLength` on, per
  computer); the artist is always in the tooltip; com tempos, parece repetida
  and baixando are small badges at the row's end that the hover buttons
  replace (`songRow` in `src/lib/console/libraryRows.js`, tested); **a row
wearing "No ar" or "Prévia" drops the "Com tempos" badge** (`tagged`; owner
2026-12-19: in a narrow column the badge and the tag together wrapped the
line under the title, so the row grew on air and shrank under the pointer;
the warnings stay). **Menus
  from a button stay inside the window** (the (+) menus, the tabs' (+), the
  Bíblia's lists): `placeBox` (contextMenu.js, tested) + `usePlaced`
  (Menu.jsx) put them under the button, turned to its other edge or above
  it where the window ends, scrolled with a max-height when nothing fits;
  `.addmenu-pop` is `position: fixed`, so no panel clips it. **Camadas is as tall as what it holds**
  (its list, plus the settings a pencil opened; `Measure` in kx.jsx) and
  the No ar strip as tall as the slide on air with the most lines (the
  song's editor decides them; `onAirHeight`): heights the console passes
  to `fitDock` as `locked` (dock.js, tested) — exact (the strip's up to
  its cap, below), only for a module alone down a column. They keep the console's 6 px gap: a gap a locked
  module would own is a `.dock-gap` without a handle (Dock.jsx), and a
  neighbour's splitter still resizes the neighbour, the locked one moving
  whole (owner 2026-10-14). **The No ar strip is pinned** (`MODULES.onair.pinned`):
  always its band at the bottom (either span counts) — never dragged, no Mover para…,
  nothing dropped in or beside it; × and Ver send it to the tray and it
  comes back there (`returnModule`); a save with it elsewhere gets it back
  across the bottom (`normalizeDock`). **The +** of a
  module is an icon at its header's right (Setlist, Temas, Camadas), never
  a button in its body.
  **A click makes it the theme in use**: it dresses the text on air
  (`applyThemeOnAir` in `themeActions.js`: text look + Fundo, padlock
  respected) AND everything sent afterwards (Música in `themeForKind`,
  via stamp; `c.themeId`, the "· em uso" of the Temas heading), until
  someone changes it (its toast has Desfazer with text on air; the mouse's
  click waits 250 ms for a double one). **It is kept on this computer** (localStorage
  `keryx.themeInUse`, `useConsole`): lost on a reopen, the next song went
  out over the Fundo do culto with the factory look (the bug of the review
  2026-10-14, pinned in themes.test.mjs). Choosing a culto with a theme of
  its own (`Service.theme_id`), or changing its theme, makes that one the
  theme in use; a culto with none leaves it (`themeInUseSeed`). When KERYX
  opens, the last click wins: the culto it opens on does not replace a
  theme in use on this computer. The menu's "Usar neste culto" ("Usar
  na Setlist" on the shared Setlist) writes `Service.theme_id`;
  "Seguir o culto" ("Seguir a Setlist") goes back to it. With nothing on air a click puts an
  example in the Prévia instead
  (`themeSampleStage`, `stage.theme`: sending it only applies the theme's
  background, never the example text, and the item prepared before comes
  back), a double click
  (or the menu's Editar, or Configurações › Temas) edits it in the Editor
  de temas e telas (a page of THE window, `openEditor({ theme })`;
  the one-off ThemeStudio overlay from 2026-10-13 was folded into it —
  don't bring a second theme editor back),
  (a song has no theme of its own since 2026-11-09). A Bible passage takes **the Bíblia's own theme**
  (`User.bible_theme_id`: "" = whatever the songs get now — the theme in
  use, else the default; the same for Texto and Timer — "none" = factory;
  `themeForKind` in themes.js, used by `stamp`), chosen in the Bíblia's Tema
  button or Configurações › Bíblia e músicas. **The item's title over the
  slide is the theme's** (Rodada B 2026-10-14, `ProjectionTheme.show_item_title`,
  the Editor de temas' "Título do item"; prefs v3 copied the church's value
  into every theme): it is stamped as `style.title` at send
  (`withThemeDefaults`), so
  Camadas › Texto principal › Título still chooses per item on air; with no
  stamp (factory look, a theme from an old backup) the renderer falls back
  to the legacy `User.show_item_title`, which has no UI any more.
  **Papel de parede** (owner's decisions 2026-10-12/14, "Papel de parede ×
  Tema"): with nothing on air the screen shows the culto's background
  (`Service.background`), else the church's (`User.default_background`; the
  old `standby_background` still counts; `User.weekday_backgrounds` is no
  longer read) — `defaultFundo` in `src/lib/console/defaultFundo.js`. It is
  configured in Configurações › Culto: the "Fora do ar" block holds the
  fallback row **"Qualquer outro culto"** (`User.default_background`, which
  warns while the culto on screen has a papel de parede of its own —
  `defaultFundoFrom`) and a "Sem papel de parede" row that only points to
  the Tela ociosa; each template's row in Modelos de
  culto keeps its own (`ServiceTemplate.background`), so choosing the day's
  culto switches it. Live, the ONE door is Camadas › Fundo's pencil
  (`pickServiceFundo`); Camadas' Fundo menu names what is on screen
  (`fundoNow`). **Aparência is gone** (Rodada B, F3 = A): `resolveSection`
  sends `?config=aparencia` to Culto and `fundos` to **Temas e fundos**,
  which holds the library button; "Esconder o título do YouTube" lives in
  Telas e saídas. **A service keeps a background and one
  theme** (owner's review 2026-10-14, as in Holyrics: the Visual do culto,
  its window `LookDialog` and the per-kind service themes are gone — don't
  bring them back; `src/lib/console/serviceLook.js`): `Service.background`
  (its papel de parede) and `Service.theme_id` (optional, from the library;
  `serviceTheme` reads the old `kind_themes.lyrics` when it is empty).
  `kind_themes` stays in the table (user data) and nothing writes or reads
  its other kinds. Planejar o culto edits both (`BgChip`,
  `library/ThemeChip.jsx`), and so does a template's row in Configurações ›
  Culto (`ServiceTemplate.background`/`theme_id`): "Salvar como modelo"
  saves them, applying one fills what the service has not chosen
  (`lookForService`). Themes may be unnamed (`ProjectionTheme.name` is
  optional, `themeName`): no made-up date, no caption under the thumb.
  **A theme is saved with a background from the library** (owner
  2026-10-14, `themeHasBackground`; a colour counts, Cor is a library
  tab): the Editor de temas keeps Salvar tema off until the Fundo is
  chosen (no "Sem fundo no tema"; Ctrl+S opens the library), an old theme
  opened there included; Camadas' "Salvar como novo" takes the Fundo on
  air, else the theme in use's (`newThemeBackground`), else asks the
  library and saves nothing when it is closed. Themes saved before
  without one still work as they did (the text only, the Fundo on air
  stays) and wear a mark (`NoBgMark`: a dot in Temas, "sem fundo" in the
  library and Configurações › Temas) with "Escolher fundo…" in their
  menus. Temas' + also has "Configurações › Temas e fundos".
  `pickServiceFundo` (Console.jsx; Camadas › Fundo's pencil): the library
  picks today's papel de parede, saved as `Service.background` (the shared
  Setlist is made if need be), and the screens follow at once.
  The console keeps it
  in the live state (`background.default`, `defaultBackground`) and `clear`
  (Esc, from anyone) puts it on the Fundo unless the padlock holds it;
  Desfazer puts back the Fundo there was. It also goes on the Fundo when it
  changes with nothing on air (KERYX opens, a service is chosen; not when
  only the console's page reloads, `padraoAtOpen`), under
  Tela preta too — KERYX reopens with the screens black — but never past
  Travar telas or the padlock (`fundoGoesOnNow` in defaultFundo.js).
  **The Tela ociosa is the whole app's** (owner 2026-10-19, mockup approved):
  what every screen shows with nothing on air and no papel de parede. It is
  edited as a screen of the Editor de telas, first in its list above the
  Saídas (`IDLE_SCREEN` "tela-ociosa" in `editor/ScreensMenu.jsx`,
  `IdleEditor.jsx`), and has a card in Temas e fundos (a group of its own since Rodada H1; Culto ›
  Fora do ar only points to it). The settings: Logo da
  igreja or Preto (`idle_mode`, also in the Saídas popover); with the logo,
  Fundo Cor, Degradê (two colours, Do centro / De cima para baixo /
  Diagonal; it starts as the old blue, so nothing changes until edited) or
  **Da biblioteca** (Rodada Q6, owner 2026-10-23, S3 = B; reverses the
  19/10 "no image"): a picture or a clip picked in the background library
  (`useLibraryPicker`, image and video only), `media = { kind, value, name }`
  with `dim` 0–0.7 (Escurecer, so the logo stands out), the logo and the
  phrase over it; the clip loops muted as the Fundo's video does (an output,
  the Programa monitor and the editor's canvas; `VideoStill` in the other
  stills; a plain element, never the media pool); the editor says when the
  file is still syncing or its codec may freeze; the file is kept while
  another fundo is chosen (`idleMedia` draws it only with "media"; an old
  look reads `media: null`, `dim: 0`, and draws as before). Logo Sem/P/M/G and Frase
  Nenhuma / Nome da igreja / Outra. They save at once on
  `User.idle_look` (synced); the console puts them on the screens as the
  live state's `idleLook` (op `idle.look`, works locked; null = the old
  look exactly), writing the church's name in (`liveIdleLook`), so a
  detached editor, a rename or another computer reach every output. The
  rules and the CSS are `shared/idleLook.mjs` (tested); `Idle` in
  ScreenRenderer draws it. In the library, Gerados shows the
  background big. A right click on a Temas card offers Aplicar, Editar,
  Duplicar, Tornar padrão, Usar na Bíblia, Usar neste culto. **Duplicar**
  (owner 2026-11-17; MENU_LABELS `duplicar`: the Temas panel, Configurações ›
  Temas and the library's Temas tab) saves a copy at once, "<nome> (cópia)"
  (an unnamed theme stays unnamed), never the padrão, fixed only when the
  original was (`themeCopy` in themes.js, tested; `duplicateTheme` in
  themeActions.js, its toast's Editar opens the copy).

- **The app is the operator console, `/Console`** (`src/pages/Console.jsx`,
  `src/components/console/`); `/` and any unknown path go there. It is built
  on the design system in `docs/design-system/` (tokens and `kx-` classes,
  imported as `@ds/…`; read `docs/design-system.md` before touching its
  look: `tokens.json` is the one source of the tokens, `bundle.css` the
  components as they ship, `console.css` only the console's layout and its
  app-specific compositions, and no stylesheet types a colour, a px font
  size or a z-index by hand — `src/lib/tokens.test.mjs`; the three kinds of
  surface are `docs/design-system/surfaces.md`). **Glass on what floats**
  (owner 2026-11-09, G1 = A, G2 = A): the pills and the Prévia's badge,
  every `kx-pop`, the palette and the toast are `glass-bg` (bg-0 at 76 %;
  rounds 2 and 3 the same day) over `glass-blur` (36 px, saturate, the backdrop
  darkened to 50 %), the greys inside them light tints (`--bg-2/3/4`
  redefined there: `glass-hover`/`-selected`/`-pressed`), a menu with a
  submenu keeps its glass on `::before` (else the submenu cannot blur), and THE window's scrim blurs `blur-backdrop` (4 px)
  under its dim — one guarded block in bundle.css and one in console.css
  (`forced-colors: none` and `prefers-reduced-transparency:
  no-preference`, inside `@supports (backdrop-filter)`), solid otherwise;
  never a panel, a list, the window's body or an output
  (`src/lib/glass.test.mjs`); a new floater joins the block. One screen, always live (no steps; Verificar is an overlay from the
  Saídas popover; Configurações, `settings/SettingsView`, is a window over
  whatever is on screen, its own `cfg` state, `?config=`; **whose a section's settings are is a tag beside its title** (`.cfg-scope`:
  "da igreja" / "deste computador", `SCOPE_LABEL` and `SCOPE_TIP` in
  settings.js; I4 = A — it was a line of its own under the title; a page
  that mixes both has none: each group of Telas e saídas but the first wears it,
  `GROUP_SCOPE`, and each of Bíblia e músicas, owner 2026-12-27,
  and Console's rows say it, owner 2026-12-22, mark 10 = A); its sections are
  `src/lib/console/settings.js`, old ids resolve through `resolveSection`;
  its search indexes every row in `settingsSearch.js` — a new `FormRow k`,
  `CfgKey k` or `CfgGroup k` goes in the index, or `npm test` fails). **Sobre** is the last section
  (owner 2026-10-14, `SobreSection.jsx`; also the KERYX menu's "Sobre o
  KERYX", `openSettings("sobre")`): version (the `info` call of Backup;
  "Prévia de desenvolvimento" without the desktop), Ver novidades (the
  console's popover, not a second one), the church's name, Electron and
  Chromium, the Geist license (read from `/fonts/Geist-OFL.txt`) and the
  notice that the Bibles are installed by each church. Updating stays in
  Backup e atualizações.
  **The top bar's left side** (owner 2026-10-15, Rodada D4 + "O topo", pick
  B): the logo, then **the menu bar** (no divider). **CONSOLE | BÍBLIA is a
  segmented pill in the CENTRE, right BEFORE the search** (Rodada R
  2026-10-29, owner's mark R1 = C; moved after the search and renamed
  from KERYX the same day, owner's call; moved before it, to its left,
  2026-11-02, owner's call; `.envtabs` in `.tb-c`: bold caps, no
  icons, the active segment filled `fg-1` — places, not commands; still a
  tablist). The menu bar: Culto, Música,
  Mídia, Ferramentas, Ajuda (`MenuBar.jsx`; the model is
  `src/lib/console/menuBar.js`, tested). **There is no Telas menu** (owner
  2026-10-16, Rodada E0): Tela preta, Logo and Limpar are the Programa's
  pill, Saídas the logo's menu, Verificar tudo Ajuda's, Travar telas and Telas e
  saídas the Saídas popover — don't put it back. Its open menu is the console's
  `open` (`"mb:<id>"`): Esc and the scrim close it, pointing at another
  menu switches, ← / → walk them. Every item is something the console
  already does (Música's group "Letra no tempo": Marcar os
  tempos opens the song in the Prévia or on air on its timeline; Letra
  automática says what it follows and Iniciar/Pausar/Retomar a
  letra automática (or por tempo), or why it cannot — "A música no ar não
  avança sozinha" / "Nenhuma música no ar" (owner 2026-11-10); Mídia › Do computador… / Link do YouTube… open the Mídia on
  that step; Mídia › Fundos opens the backgrounds library at once; Culto ›
  Pedidos/Chat da equipe open Pedidos e chat on that tab, where the operator is
  (`openTeam`, `teamHost`, owner 2026-12-26, below), a gold `dot` while something new
  waits; Ferramentas › Conexões' sync item follows `cloudView`'s `act`;
  Música › Bíblia › Tema da Bíblia… is `chooseBibleTheme` in
  themeActions.js, the same as the Bíblia's line). **Ver stays beside the bell, a button with its name**, joined to Editar
  painéis (owner 2026-12-22, mark 9 = A: Ferramentas › Avisos with that panel in the tray says "veja em Ver › Ferramentas";
  the glyph `panels`, Lucide layout-panel-left, is Editar painéis'; the eye is only for showing or
  hiding: the choosers of what to show, a layer, the player's video). **Ajuda is the bar's last menu** (owner 2026-10-20,
  Rodada M0; Alt+A): Primeiros passos (a dialog, `firstSteps.js`, tested:
  seven steps, each with the button that opens what it names, keys per Teclas
  de uma letra), Atalhos, Novidades · Verificar tudo, Salvar diagnóstico…,
  Relatar um problema…, Abrir a pasta de dados (the `system` bridge's `diagnostics`/`openDataDir`,
  as in Backup e atualizações; off in the browser preview) · Atualizar agora
  while an update is due, else Verificar atualização, and Sobre o KERYX.
  **Relatar um problema…** (Rodada N3; also Configurações › Dados ›
  Suporte): `ReportDialog.jsx` asks what happened, what they were doing
  and how to reach them (optional); **it goes over the internet, no e-mail**
  (owner 2026-10-20, "Relatos sem e-mail"): main (`system` op `report`)
  writes the report and its diagnostic zip (`relato.txt` inside) to the
  queue `<data>/relatos` (`electron/reportQueue.cjs`, tested; never the
  store or the sync) and posts it, multipart, to the Supabase Edge Function
  `supabase/functions/relato` (`REPORT_URL`, deployed with verify_jwt off:
  no key ships; it writes `problem_reports` and the private bucket
  `relatos`, no policies — the owner reads them in the dashboard, and with
  the secrets `RESEND_API_KEY`/`REPORT_NOTIFY_TO` it e-mails the owner each
  new one; past 30 reports in 24 h, everyone's, only the text is kept, with no
  zip and no e-mail, and past 300 they wait in the app's queue). The answer is `reportOutcome` (support.mjs, tested): sent
  (Relato enviado + its code `R-XXXX`, `reportCode`, the same in the
  function), queued (offline or a 5xx: Guardado para enviar depois; the
  queue tries at launch, every 10 min and on resume, by the report's own
  id so the function never makes two, and drops it after 30 days, logged)
  or refused (400/413, 429 past 10 a day from one computer: kept, never retried). **The e-mail is the
  reserve** (`reportMail`: the zip to Downloads, the mailto to
  `SUPPORT_EMAIL`, the report out of the queue; the page never opens a
  mailto), from the dialog or Configurações › Dados › "Relatos na fila"
  (only while one waits); without an e-mail program the dialog shows the
  address and the text with Copiar. The browser preview fakes the answer
  ("#fila" in the text = queued, "#recusa" = refused). The windows' own errors (onerror, unhandledrejection,
  console.error) reach the daily log as `[renderer:<page>]` over `keryx:log`
  (`src/lib/rendererLog.js` → `electron/rendererLog.cjs`, 20 a minute per
  window, 2 kB each; never from a network screen).
  **The logo's menu is the app's** (owner 2026-10-19, Rodada M0 "app"):
  Configurações, Saídas, Sobre o KERYX and Atualizar agora when due; never a
  page of the content (those are the bar's). **Under 1240 px the
  bar folds away and a ☰ Menu button takes its place** (`.tb-menubtn`, same
  container query in console.css: one source for the width): `open === "menus"`,
  ONE popover (`MenusPop`) with the bar's menus stacked and all open, a
  submenu inline under its parent, the culto's services capped at 5 + "Todos
  os cultos…"; it is `flattenMenus(buildMenus(ctx))` (menuBar.js, tested: no
  item of the bar can be lost), so a new top-level action goes in the bar's
  model and reaches both the bar and the Menu button by construction, not as
  another icon in the top bar; with the bar folded Alt/F10/Alt+letter open
  that popover. **The right side is compact**
  (owner 2026-10-16, Rodada E1): the service clock "◷ 19:00 · 9h46"
  (`serviceClock` with `compact`, timeline.js, tested; the whole sentence
  is its tooltip and `label`; a running service keeps "Culto 0:42:10";
  **a click opens Pronto para o culto**, owner 2026-11-30, quadro 2 = C:
  `ReadyPop.jsx`, rows from `readiness` in src/lib/console/readiness.js,
  tested — the screens, the culto and its Setlist, the files the Setlist
  needs, a Bíblia installed —, each pendência with the button that fixes
  it, Planejar o culto and Verificar tudo at the foot; an orange dot on the
  clock while something needs fixing; it opens by itself once, from 30 min
  before the culto's time, only with something to fix, `opensByItself`),
  the clock, the Saídas status "2 telas" (`outputHealth`'s
  `status.compact`, outputs.js, tested; the full label in its tooltip),
  **the balloon of Pedidos e chat** (`TeamBalloon`, owner 2026-12-26, over
  the 19/10 rule that this bar gains no icon), the cloud,
  Ver and the bell; the search is at most 320 px. **The search itself, the
  palette (`/`)** (owner 2026-11-09, mockup "Console · busca (/)": P1 = B,
  no preview pane; P2–P5 = A): matching and ranking are
  `src/lib/console/paletteSearch.js` (tested; no case, no accents, a title
  that starts with the words first), the kinds are chips with their counts
  (Tudo · Músicas · Bíblia · Mídia · Avisos · Escola · Setlist · Comandos;
  Tab / Shift+Tab walk them, Backspace on an empty field goes back to Tudo,
  each group in Tudo cut with "Ver mais n", a kind up to 30); before typing,
  Recentes (`live.history`) and Próximos na setlist; a reference typed in the
  console, a chapter alone too ("sl 23"), goes to the Prévia, with "Abrir Salmos
  23 na Bíblia" under it, and Ctrl+B goes to the Bíblia and back (owner
  2026-12-22, mark 15 = A); a word that is not a
  reference shows its first 3 verses of the Bíblia inline ("Ver os N na
  Bíblia" opens its Buscar; in the Bíblia "Buscar … na Bíblia" stays first —
  the smoke presses Enter on it); **Comandos** are `commandRows`: the screen
  actions, every runnable item of the menu bar's model and Configurações'
  sections (a new menu item is found by construction). Enter puts the row in
  the Prévia (the chosen row says what its Enter does), **Ctrl+Enter sends it
  on air**, Shift+Enter adds it to the Setlist (songs, references, media,
  Escola materials; never an aviso), a double click sends; a combobox over a
  listbox (`aria-activedescendant`, `useDialogFocus`), every button inside
  out of Tab. **The screen actions
  (Tela preta, Logo, Limpar, Encerrar) are not in the top bar any more**:
  they live in the Programa's pill (owner's pick B).
  Everything else
  is a page of **THE window** (Rodada C, owner's choice "uma janela, com
  Voltar", 2026-10-14; the `win` stack in Console.jsx fed by
  `src/lib/console/nav.js`, tested; `?song=`, `?planner=`, `?media=`,
  `?notice=`, `?school=`, `?reports=`, `?config=` open their page):
  Configurações, the song editor (`SongEditor.jsx`), the planner
  (`ServicePlanner.jsx`), the media library (`MediaView.jsx`), the aviso
  editor (`NoticeEditor.jsx`), the Escola bíblica (`SchoolView.jsx`; it
  projects through the console's Prévia/Programa and every live key works
  there), Relatórios (`ReportsView.jsx`) and the theme/screen editors.
  **Planejar o culto is in tabs, as in a browser** (owner 2026-10-21,
  Rodada O, O9 = A): one culto per tab in the window's bar, the (+) a new
  tab that chooses (Novo culto, Duplicar the last culto, Abrir um culto),
  the open tabs kept on this computer (localStorage
  `keryx.console.planner.tabs` = `{ ids, active }`, `src/lib/console/plannerTabs.js`,
  tested; a deleted culto's tab closes). **The tabs never change what the
  consoles show**: the active culto's tab has a green dot ("ativo em todos
  os computadores"), and a tab's right click is "Ativar o culto", or, on the
  active one, "Encerrar o culto…" and "Voltar à Setlist" (the church's
  pointer, below; a detached planner writes it like any window — the old
  relay `service.use`/`console.service` is gone).
  `openPlanner(id)` opens or brings forward that culto's tab; the tab in
  front rides in the entry's props, so Destacar opens on it. Culto › Novo
  culto opens the new culto in a tab and leaves the console's culto as it
  was (owner 2026-10-22: "its ok"). The console's planner and a detached
  one share the list: each saves only its own changes and takes the
  other's (`adoptTabs`: its cultos, this window's tab in front). Closing a
  tab never deletes the culto. Modelos and Exportar PDF are the Culto panel's
  header. **Its items** (owner 2026-11-17): a new item comes in closed (a
  click opens its details); an open item folds as its drag starts and moves
  as a row; the Adicionar list's rows drag into a slot of the setlist
  (`pickDrag`, never a stage: the Prévia and Programa ignore it), a click
  still adds; **Salvar** on the bar (and Ctrl+S) ends the field
  being edited — its blur saves it, as everything here saves as it changes —
  and says "Culto salvo."; it never closes the page (owner 2026-11-17). It is
  the small outline button beside "Tudo é salvo ao mudar", and no hour is
  invented: the items' hours and the end show, here, in the PDF and in the
  console's and the phone's Setlist, only with Previsão do culto on and a start time (`plan`'s
  `forecast`; owner 2026-12-22, mark 19 = A).
  **One floating window over the live console**, the Configurações frame
  on every page (`WinBar` in kx.jsx: the ← Voltar chip from level 2 at the
  bar's left, before the title — no border, the arrow and the words, a
  tint on hover (owner 2026-10-22, "Bibliotecas" B1 = C) —, the title, the window's actions, the (x) "Fechar · Esc"; there is
  no "← Console" BackBtn any more). **The window is one surface**
  (owner 2026-10-21, Rodada O7 = A): `bg-1` under the bar and the page, the
  bar parted only by its `line-soft` rule, a faint ring and a deep
  `shadow-window`; the page's panels sit 6 px under the rule, as from the
  sides (owner 2026-10-22: flush they looked cramped), one grey step up
  (`.win-body .kx-panel`: `bg-2`, fields `bg-3`, pressed `bg-4`). A
  segment never breaks a label (`.kx-seg > button` nowrap): in a narrow
  panel header it drops whole under the title (`is-head-wrap`).
  **Lean bars**: the bar holds the title and what acts on the whole window
  (Desfazer/Refazer, Cancelar, Salvar, Destacar, ×); what acts on the
  content goes in the page — Configurações' search at the top of its nav,
  the Editor da tela's Mostrar com in the canvas header, the Editor de
  temas' theme select and Excluir… in the form's header, the Mídia's search
  and list buttons in its chips row, the song editor's ☆ and its
  **Música ▾** menu (Imprimir…, Exportar vídeo com a letra…, Excluir música…) on its "Dados,
  notas e tamanho" heading (**the song editor is one page**, no tabs since
  0.2.37: **Letra** — ONE
  fold over the lyrics, "Dados, notas e tamanho" (`song.info`; owner
  2026-12-08, I3 = A: three stacked folds, a row of buttons and a fixed
  paragraph left 170 px of lyrics on a notebook), its summary from
  `songInfoSummary` (pageGroups.js, tested), holding Dados da música, Notas
  para os músicos, Cifra separada and Tamanho na tela as plain headings, open
  on a new song and closed on one that exists; then the parts' chips (one
  click each), the chords of the song's key with **Mais** (Dividir aqui,
  Duplicar estrofe, Importar cifra…) and the **"?"** that holds the syntax
  (`LYRICS_HELP`: never a fixed paragraph, as in Editar vídeo); the Slides
  beside; the media, the marks, the cut, the advance and Por tempo's
  seconds are the timeline's (`SyncView.jsx`), behind the bar's
  **Marcar os tempos**; "Trocar a letra pela cifra?" asks before an
  import replaces lyrics), Relatórios' Período and search
  at the top of the page, Marcar os tempos' Velocidade in the media's header
  (Planejar o culto's bar is the tabs' own). **The library windows**
  (owner 2026-10-22, "Bibliotecas" B3; the background library and the
  Mídia, the same variant): flat on the window (no card), the galleries as
  tabs in the bar beside the title (`WinTabs`, kx.jsx; `WinBar tabs`), what
  adds on the bar's right (Do computador…, Link do YouTube…, Trazer da
  Mídia…), a chips row of the church's categories (`FilterChips`,
  library/FilterChips.jsx: the chips, "Categorias…", then the page's search
  and list buttons), the grid or the list, and the side panel always on
  screen behind a `line-soft` rule (the Mídia's `MediaDetail`: the file
  chosen, its category and actions; several marked = how many and the group
  actions; none = "Escolha um arquivo para ver aqui"). **The Mídia's
  categories are the church's** (B4 = A, `src/lib/console/mediaCategories.js`,
  tested): `User.media_categories` names and orders them (null = Pregação,
  Louvor, Avisos, Testemunho, Outros), `Media.category` holds the name — an
  old row's key (sermon, worship, announcement, testimony, other) reads as
  its name (`mediaCategoryOf`) and is rewritten only when the file moves;
  "background" and "font" (and the old keys) are never a category's name;
  edited in "Categorias…" (`CategoriesEditor` in library/FundoCategories.jsx,
  one editor for both libraries); a rename moves the files, a delete sends
  them to "Outros", never renamed or deleted; files sent with a chip on land
  in it. **The Mídia's side panel has Informações** (owner 2026-11-09, board 2):
  Nome, Categoria, Descrição (`Media.description`, which the Mídia's search
  reads) and, for a file downloaded from YouTube, the Link de origem
  (`source_url`) with Abrir no YouTube and **Desvincular do YouTube** (the
  file stays, the link and the YouTube marks go; the toast has Desfazer);
  each field saves on blur or Enter, only what changed (`mediaInfoPatch`,
  `cleanSourceUrl` in src/lib/console/mediaInfo.js, tested: never an empty
  name or a link that is not http(s)). F2 and a double click still rename
  in the list. **Editar vídeo** (owner 2026-12-07, mockup "Editar vídeo · uma
  janela só", E1–E4 = A; it replaced the day's two menu items, "Cortar início e
  fim" and "Marcar os tempos com uma letra…" — don't bring either back):
  ONE window for a video or an audio of the Mídia, the page `mediaedit`
  (`MediaEditor.jsx`; `?mediaedit=<id>&song=<id>`, Editor size, it detaches).
  **Editar** opens it — the right click of the Biblioteca (and the row's
  hover pencil), of the Mídia (and the side panel's main button, with the
  one-line `editSummary` under it), of a Setlist item, and "Editar o vídeo"
  in Planejar o culto; a picture or a PDF still goes to the Mídia
  (`editsInWindow`, `src/lib/console/mediaEdit.js`, tested). It is Marcar os
  tempos' page hosted (`SyncView` `host`): the timeline on the left, and on
  the right three `CfgGroup`s (`mediaedit.*`) — **Informações** (Nome,
  Categoria, Descrição, the Link de origem of a downloaded file), **Corte**
  (Início, Fim, fade: `Media.start_at`, `Media.end_at`, s stored as text, and
  `Media.end_fade`, "" = 3, 0 = Corte; Achar o som, Ouvir o início / o fim)
  — **lean** (vistoria de UX 2026-12-07, V3 = A; `hostCut` in SyncView.jsx):
  each row is the time, "Início aqui" / "Fim aqui" (the time playing now)
  and Ouvir; one line says "O som começa a descer em 3:42 e sai do ar em
  3:45" (the Fim is where the fade STARTS) beside the Fade; − / + and Achar
  o som wait under "Ajuste fino" (`CfgDisc`); the timeline's instructions are
  the "?" beside the controls, never a fixed paragraph —
  and **Letra** — none ("Sem letra: o vídeo toca como está", Marcar os tempos
  com uma letra… → `SongPickDialog.jsx`), or a song of the Biblioteca whose
  slides are marked right there (the strip under the play controls: Buscar
  marcas ▾ and Gravar, below; the Intro row on top of the list), its name a menu (the other songs that use the file, Trocar a
  letra…, Tirar a letra deste vídeo, Abrir no Editor de música — refused
  with unsaved changes) and, for a video, "No ar: Só o som
  | Vídeo e letra" (`Song.playback_mode`, "sound" or "video"). **One Salvar**
  (the bar, Ctrl+S; E2), one edit of the store over the rows read just before
  (`mediaChanges` in mediaEdit.js, `Media.saveTimeline`): the file's
  information and cut on the Media row
  (`cutPatch`), the lyric — the file as that song's `audio_url`, its
  marks (`marksPatch` in `src/lib/console/songMarks.js`, tested: both
  `line_starts` and `slides[].start`, the parts inserted and a split of
  one-slide lyrics into the lyrics; written only when the marks changed,
  on the song read fresh, asking first when it was saved elsewhere
  meanwhile) and **the same cut** (E3: a video has ONE Início and Fim; the
  song follows the file's, so its Fim takes the lyrics off too; a file with
  no cut that gets a lyric which had its own takes the song's, `cutFor`);
  the console's `songSaved` refreshes the Prévia and the air. Linking,
  swapping or taking a lyric off is part of the draft: nothing is written
  before Salvar; a song taken off only loses the file (its marks stay). A
  YouTube link gets only Informações and "Baixar para a Mídia". The Editor
  de música's **Marcar os tempos** opens this window on the song's file; with
  unsaved changes, no file or a YouTube link, the same page inside the editor, whose Salvar
  writes the song and the file at once (one rule for both, `syncProps`); a song with media and no lyrics
  gets the Início and Fim rows there. Rules and words of the cut in
  `src/lib/console/mediaEnd.js` (tested). **The live state knows nothing
  new** (the outputs' bundle stays as it was): the Início rides the show op
  as `position` + `fadeIn` (`rowStart` in stageFromMedia/stageAsBed, as a
  song's `startArgs`), and the Fim is console only: `useMediaEnds`
  (Console.jsx, never /Janela) watches every 150 ms each layer playing a
  file with an end (`layerEnds`: the media layer, the video channel, the
  audio channel, a fundo musical included) and when it CROSSES the point
  (seen before it, then past it, playing; once per item and end) sends `endOps`: a
  single file `media.clear`/`video.clear` with `fade` and `ended`, the audio
  channel `audio.ended` then `audio.clear` with `soundFade`, a list its
  `*.advance` — so the Setlist automática goes on; the toast says it ended
  at its mark. A song's own Fim on the same url wins (`content.ends`). The
  player's bar counts from the Início and ends at the Fim (`startLookup` —
  by the item's Media id, an id that is no row's (an Escola material) by its
  file, and an item with no id, a song's playback, by the file and the song's
  title: it starts where the SONG says, never at the file's own Início —,
  `endLengthOf` beside the song's
  `startFrom`/`endLength`, PlayerBar.jsx). Not covered: a list (Tocar
  todos) starts each item at 0. The other songs that use the file take
  the new cut at Salvar (`sharedCutChanges`). **Inside a window's panel a section has no fill of
  its own** (owner 2026-12-08, mockup "Auditoria de layout 08/12", I1 = A;
  audit L14): the window already raises its panel one step, and a card in it
  was a third (a box in a box in the window — the Relatórios, whose
  `.rp-card` is now only its heading and the space around it). A section is
  parted by its heading and by space; fields, segs and tracks keep their
  fill, for they are controls. A new page follows it: no card inside a
  `.win-body .kx-panel`. **A window's side menu is
  always `WinNav`** (kx.jsx; owner 2026-10-22, "Bibliotecas" B2 = A,
  "standard for all windows"): docked on the window's surface, never a
  card or a Panel, a `line-soft` rule on its right, 240 px down to 180 as
  the window narrows (`kx-win-nav` in bundle.css), fixed (no splitter),
  its `head` slot for a search (Configurações'); in a `.win-body` it
  reaches the window's edges and keeps one gutter before the content (no
  `kx-gap` beside it). Configurações' sections and the Editor da tela's /
  Tela ociosa's Telas use it; a list that edits (the Escola's Turmas) is
  not a menu. Voltar is never in a side menu. The Window component of bundle.css
  (`kx-win`, beside the old `.win-dialog`; the `.win-scrim` and the
  `.win-body` layout stay in console.css), two sizes (Padrão, and `.is-editor` for the editors; the
  frame animates between them). **The window stretches by its 4 edges and 4 corners** (owner
  2026-10-15, Rodada D3; `WinEdges` in `src/components/console/winLayout.jsx`,
  `dragRect`/`clampWin` in `src/lib/console/winLayout.js`, tested): min
  760 × 480, never past the console, one size per kind kept on this computer
  (localStorage `keryx.console.win`); a double click on the bar's empty area
  restores the default. **Inside a page, content columns (the song editor's
  Letra beside its Slides) are resized by splitters as in the console** (never a side
  menu; a `kx-gap` stands beside one) (`useWinCol`,
  size per page per computer; double click restores), and the spacing is the
  Editor da tela's: 6 px between panels, side by side or stacked — `.win-body`
  has no flex gap, the splitter IS the gap; don't add a gap beside one. **Opening from inside navigates in the
  same window**: `nav.js` push ("← Temas", "← Telas e saídas", "← Editor
  da tela"; `openEditor`'s `from` carries the label), Esc / the Voltar
  chip / the scrim pop ONE level (the first closes), the (x) closes the
  whole stack, and every exit goes through the page's `escRef`
  (modes "esc" | "back" | "all" | "detach"; the (x), and what a toast
  opens, ask every page, the top one first, and stop at the
  first that stays: `createLeaving` in nav.js, tested, `leaveWin` in
  Console.jsx — never `setWin` over a page; Configurações asked by a detached
  window opens a level above, `configFromOutside`), so the one unsaved guard asks —
  **"Mudanças não salvas" via `useConfirm`** (owner's pick, Rodada C;
  Esc answers "continuar"), never the old two-step toast — **with three
  answers** (vistoria de UX 2026-12-07, Fase C, owner's marks C1 = A, C2 =
  A; `unsavedQuestion` in src/lib/console/confirm.js, tested): Salvar (the
  page's own save, then on where it was going: close, back or detach; a
  save that cannot happen — a song with no title — keeps the page open and
  says why), Descartar, and Continuar editando, which is the one focused
  (Enter never throws work away nor leaves). ConfirmDialog's `save` adds the
  first button and answers "save"; every editor's guard reads it (song,
  aviso, material, Editar vídeo, Marcar os tempos — Salvar there too —, the
  theme and the screen editors). Pages under
  the top stay mounted and hidden (Voltar finds them as they were); a
  page's own keys (Ctrl+S, Mídia's Enter/Delete) sleep while covered
  (prop `active`) and defer to `.scrim:not(.win-scrim)`. Pickers that
  answer (the background library, ConfirmDialog, menus) stay ON TOP,
  never in the stack. **Focus** (design audit C-12): the console behind
  the window is `inert`, Tab stays in the window or dialog on top
  (`useDialogFocus`, rules in `src/lib/console/focusTrap.js`, tested), the
  page shown takes the focus (`useWinPageFocus`: from the keyboard its first
  control, with the mouse the bar's title, which holds no keys), and closing
  gives it back to the opener only after a keyboard open. While the window is open the Programa monitor and
  the Multiview draw one still frame (`still` on CenterPanel — the air
  itself never pauses). The pages are one switch, `winPage` in
  `WinPages.jsx`, for both hosts below; a new page goes there.
  **"Destacar em janela" on every page** (owner 2026-10-16, Rodada F5;
  for whoever works watching another monitor): the WinBar's ⧉ (the host
  gives `onDetach` through `WinCtx`) moves the page on top to a window of
  its own, **`/Janela?page=<page>&…`** (`src/pages/Janela.jsx`, window
  `keryx-janela-<page>`, one per kind of page; a tab in the preview;
  desktop only, NEVER in NETWORK_SCREENS; `/Editor` is its old name and
  lands there too). It first goes through the page's own guard (`escRef`
  mode "detach": "Mudanças não salvas"; "Continuar editando" keeps it), then the
  console pops that level and opens the window (`detachSpec` in nav.js,
  tested, built after the guard, whose Salvar may have made the row: the
  params `stackFromParams` reads back; Marcar os tempos takes the
  Editor de música below with it, `?song=<id>&sync=1`). The detached
  window is THE window's frame filling it (`.win-dialog.is-detached`):
  its own stack with Voltar, ConfirmDialog, PromptDialog, menus, the
  background library and a toast, Esc routed to the top page's `escRef`
  (the first level closes the window); a page with unsaved changes holds
  it (`useUnloadGuard` in kx.jsx → closeGuard on the desktop). It reads
  the store and the live state like any window and gets a **light `c`**
  (`useJanelaConsole`: `useStamp`, `useToast`, `useLiveOps` from
  useConsole.js) — **never mount `useConsole` there** (its letra
  automática ticker and the Fundo's follow-ups run once, in the console).
  **What goes to the Prévia or on air goes to the console**
  (`src/lib/janelaRelay.js`, tested: a closed list, `JANELA_MESSAGES`,
  checked on arrival by `checkMessage`; main relays `keryx:janela` page →
  console and console → pages, as `keryx:remote`; a BroadcastChannel in
  the preview): `prev.set`, `stage.send`, `prev.send`/`prev.step` (the
  detached Escola's Enter and ↑/↓), `song.saved` (→ `songSaved`),
  `material.saved`,
  `setlist.material` (→ `addMaterial`), `console.open` (Novidades,
  Configurações › Console — the arrangement is the console's, so detached
  that section says "Abrir no console"); the console answers with
  `console.prev` (its Prévia, which the detached Escola shows) and
  `console.refused` (why a send did not go, to the window that asked, `by`). The
  console runs them through its own `setPrev`/`sendStage`, so the Prévia,
  the history and the log stay its own. Tela preta and Logo work in every
  detached page; in the Escola every live key does.
  **"Destacar em janela" on the dock's panels** (owner 2026-11-09, mockup
  "Painéis em janela", D1–D5 = A): the Biblioteca, the Setlist,
  Ferramentas, Camadas, Temas and the Slides (`DETACHABLE` in
  `src/lib/console/detach.js`, tested — never the Programa, the Prévia, No
  ar, the Player or the Bíblia's) can each live in a window of
  their own, `/Janela?page=panel&module=<id>` (window
  `keryx-janela-panel-<id>`; `janelaKind` → `panel-<id>` and `janelaSpec`
  in windowState.cjs: bounds and a 300 px minimum per panel; main brings an
  open one forward instead of a second), hosted by `PanelPage.jsx` (the
  WinBar with the module's name, then the panel as in the console, its
  title left to the bar). **The door is only in Ver › Editar painéis**
  (owner 2026-11-09, after the first build had a ⧉ on every header): the ⧉
  `external` in the panel's edit header, right before its × (Dock.jsx
  `editOf` → `edit.detach`, kx.jsx `DockEditHead`; on a panel already in
  a window it is the `undo` "Voltar ao console"), and Mover para… › "Para
  uma janela própria" / "Voltar ao console"; never on a header outside the
  edit. It is `layout.detached` (per computer, every width tier;
  `restoreEnv`/Restaurar drop it): **the module stays in its place in the
  dock** and fitDock's `away` takes it out of the frame like the No ar
  strip's `gone` (never the tray: the Setlist is `required`, and
  `returnModule` brings a module back to its default place); editing shows
  it there, "· em janela"; Ver keeps its row checked with the ⧉ (whatever
  sends it to the tray closes the window: Ver, ×, the Bandeja, Mover para…, a
  saved arrangement; `trayed`). The console opens a window
  for each detached panel when one is detached and when KERYX opens (the
  desktop only — `keryxDesktop.janela`, which the preview bridge lacks: in
  the preview they come back at launch) and `panel.close`s it when it comes
  back (a page open in it with changes not saved asks first, and one that
  stays keeps the panel there: `panel.keep`); the window closing brings it back (`panel.closed`: main sends it on
  the child's close — never while the console itself is closing, so they
  reopen next time; the page's × and, in the preview, its `pagehide` too).
  The window reads the store, the live state and the console's layout
  (`useSharedLayout`, `storage`) and writes its few layout keys through
  `layout.patch` (`LAYOUT_PATCH_KEYS`, `layoutPatched` in layout.js); the
  list's writes are `useSetlistWrites`, Setlist items as stages
  `useBuildStage`, the Setlist's title and (+) `setlistMenus.jsx` — one
  copy for both hosts. What goes on air goes to the console (`stage.send`,
  with `keepPrev` for the Setlist's footer), the Autoplay's countdown comes
  back as `console.autoplay` (`autoplay.cancel`), the Ferramentas panel's dots are
  `useSeenTabs` (the toasts stay `usePedidos`'s). **A detached Setlist has
  Pedidos e chat in its own window** (owner 2026-12-26; `useTeamWindow.js`,
  the same `SetlistColumn` and `TeamPane`): the console's balloon, Ver and
  the Culto menu bring that window forward and open it there (`team.open`;
  a page over the panel leaves through its guard first, `leaveOver`), only its
  × closes it; `team.reading` says which tab is being read there, and in a
  Ferramentas in a window of its own (no notice in the console then). The theme in use clicked in a
  detached Temas or Camadas is `keryx.themeInUse`, which the console follows
  (`storage`, useConsole); `console.panels` tells a detached Camadas whether
  to show the themes (Temas in the tray) and a detached Slides its No ar ·
  Prévia tabs; `console.last` / `last.move` carry the Slides' "parou aqui".
  Its live keys work as the Escola's; Esc clears a menu or a selection and,
  with nothing to clear, ends the air through the console (`air.end`, D4 =
  A: `console.ended` gives that window its own Desfazer, Ctrl+Z there →
  `air.undo`); it never closes the window. The Bíblia is the
  console's second environment (`BibleEnv.jsx`: Ler, Comparar, the Buscar field,
  notes). Where the modules go is the operator's: **each environment is a
  dock** (owner 2026-10-13, the "Disposição do console" prototype, model
  Livre) — never place a column by hand in `Console.jsx` or `BibleEnv.jsx`.
  The Bíblia's dock (`layout.bibleDock`, `env: "biblia"`; modules Livros, Capítulos, Versículos, Texto, No ar — the text and
  No ar never leave; the old "Versão e busca" module is gone, 2026-10-14:
  the install + and the cells' menu (Células
  pequenas/médias/grandes — `layout.bibleGrid`, per computer; "Tema da
  Bíblia…" left it on 2026-12-07: it is on the line above No ar and in the
  menu bar) are Livros' header. **Every book cell shows both names** (Rodada R, owner 2026-10-29,
  R2a = A): the abbreviation on top (600, 13 px) and the whole name under
  it (meta, `fg-3`, one line, "…"), left-aligned by the group's colour bar;
  Células pequenas/médias/grandes are densities of that cell, the largest the
  books may take (they step down to fit, mockup R6; the names go when they
  do not fit). **There is no Abrev | Nomes any
  more** (header, view menu and Configurações › Bíblia e músicas, whose
  group is now "Importação de letras"): `User.bible_book_names` stays
  stored and nothing reads it. **The (+) lists only what is missing here** (Rodada P, P3;
  `installableEditions`), then "Instalar uma edição própria…" (the
  `OwnBibleDialog` of Configurações, the BKJ 1611's door) and "Bíblias
  instaladas…". **The version band on top of Livros** (Rodada R, owner
  2026-10-29, R2b = C; reverses that part of Q5): a 36 px band under
  Livros' header (`.bver-band`, controls 28 px), the version, the 2ª versão
  ("+ 2ª versão" / "2ª: X") and, only with a 2ª, Lado a lado | Empilhadas
  as two icon segments (`cols`, `rows`) on the right; it stays while the
  books scroll, and Livros' locked height counts it (`VBAND_H`). **With
  Livros in the tray the same controls go back to the line above the No ar
  screen** (`bibleVersionsHome` in dock.js, tested: Livros in the dock =
  "books", else "air"; `.bbar.has-versions`), so the version is never out
  of reach. **One line ABOVE the No ar screen, always on screen** (Rodada Q, Q5 = owner 2026-10-23, S2 = A; reverses P2-1's bar under it; `.bbar`): Tema as an icon button (`palette`, "Tema da Bíblia…"), Ref. (`bible_show_reference`) and versículos por slide 1/2/3/Auto — church preferences stamped at send (`withLookDefaults`), as Lado a lado | Empilhadas is; the version and the 2ª versão are each computer's, never synced (`LOCAL_USER_FIELDS`; owner 2026-12-22, mark 26 = B). The line NEVER wraps: it fits the column's 300 px minimum as it is, and only while it holds the version controls (`has-versions`) container queries on the column (`bbar-c`) shrink it in two steps (under 440 px Auto→A, the 2ª only its sigla, selects 56 px; under 350 px 46 px and the gaps tighten). No size there (owner 2026-10-22:
  the screens' size is the Bíblia theme's; `bible_text_size` is gone).
  **The bar's and the version band's changes reach what is on air at once** (owner 2026-10-22, as
  in Holyrics: the Bíblia has no Prévia, the screen under the line is No
  ar), when a passage is on air and the screens are not locked: Tema
  through `applyThemeOnAir(c, theme, { inUse: false })` (text look + Fundo,
  padlock respected, never the songs' theme in use); Ref. and Lado a lado |
  Empilhadas on its style (`airStyle`); 1/2/3/Auto, the version and the 2ª
  versão read its chapter again and rebuild it (`stageRebuiltOnAir` in
  stage.js; `airPassage`, `slideWithVerse`, `verseNear` in
  bibleVerses.js, tested), re-stamped by `c.stamp`, in ONE
  `content.update` (which takes `ref` now) that keeps the verse on air on
  screen. A whole chapter, or a range the Bíblia sent (its ref keeps
  `nums`), is rebuilt; a passage of the Setlist keeps its slides. Locked,
  it says so, and the next send carries the change: `chapterOnAir` also
  compares `ref.how`, `style.ref_line` and `style.pair` (its `look`,
  `lookDefaults(…).bible`), so it sends again instead of a `content.goTo` — as a verse of the chapter on
  air does while something covers it (`passageSeen`).
  **1/2/3/Auto group the chapter too** (`chapterOf(…, how)`): the verse
  chosen starts its slide, the verses before it grouped on their own, and
  that slide is the one shown; the Selecionado list shows the slides that
  go out. **The version list** (P3 = A): each
  option the sigla and the full name in `<optgroup>`s — Instaladas, Ler
  pela internet, Da igreja (`versionGroups` in bibleEditions.js, tested;
  later one group per language) — while the closed box shows only the
  sigla (`.bver-v` over a select whose text is transparent: it stays the
  control); the edition only as an amber dot on the select when it is
  from the internet, missing or the preview's samples (`bver-dot`, the
  words in its tooltip). **A second edition on screen** (P2-2 = C,
  `User.bible_version_2`, `bible_pair` side | stack): BibleEnv reads the
  same chapter in it (`readChapter`; one that cannot be read is left out,
  amber dot, never the first edition twice) and each slide carries it as
  `slide.pair = { text, version }` (`groupVerses`/`chapterOf` in
  bibleVerses.js join it by verse number, "auto" filling half as much;
  `ref.version2` makes `chapterOnAir` send again rather than move);
  `style.pair` is the live state's choice, and ScreenRenderer draws two
  blocks (`.ks-pair`), each with its sigla, the reference line without
  the version. The Bíblia, the palette and the controle remoto send it
  (`referenceVerses` in Console.jsx reads the 2ª versão too). **"O mesmo das
  músicas"** is the theme in use (`themeForKind(…, c.themeId)`), as stamp
  sends it (note 11). **The reading text's size** (P5 = A) is A− / A / A+
  in the text panel's header and Ctrl + the wheel over the text, five
  steps P M G GG GGG (`layout.bibleRead`, per computer;
  `src/lib/console/bibleRead.js`, tested); it never changes the screens.
  **The reading has no max width** (Rodada R, R3, owner 2026-10-29): the
  verse cards fill the Texto panel and wrap as it narrows.
  The Bíblia has **no search field
  of its own** (owner 2026-10-16; since the vistoria of 2026-12-07, V4 = A,
  a discreet line on top of Livros, "Digite a referência: jo 3 16",
  `.bref-line`, says where to type and opens the same quick jump —
  `BibleQuickJump`, no new search; Livros' locked height counts it, `REF_H`): the console's search (the palette, `/`)
  opens a reference there and searches a word (`request.search` → the
  text panel's Buscar mode, which the Ler | Comparar control shows as a third choice, Busca, while it is open — vistoria 2026-12-07, Fase D; Ler goes back). The text panel's header is the
  chapter, two icons (Selecionar todos, Limpar seleção) and Ler | Comparar;
  under it Recentes, Favoritos and Anotações are dropdowns on the left,
  their counts inside the list. **Back to what the passage covered** (vistoria de UX
  2026-12-07, Fase A, owner's mark F1 = A): while a passage is on air over
  something else, a line under the No ar screen says "Antes: Hino de exemplo
  · 2/6" with Voltar, which puts that item back on air where it stopped, in
  one click, without leaving the Bíblia (`backFromBible`/`backLabel` in
  src/lib/console/bibleBack.js, tested: the `live.history` entry the passage,
  or the run of passages, took the place of; nothing covered, or an Esc in
  between, = no line; sent through `historyStage` in restore.js, off
  while the screens are locked). Voltar ao anterior's list stays in the
  Programa's pill. **The Bíblia in steps** (owner 2026-12-08, mockup
  "Auditoria de layout 08/12", H1 = A; audit L1): a default column too short
  for the three grids (under 660 px: `bibleStepped`, `BIBLE_STEPS_H` in
  dock.js, tested — a window of 720 or 600 px; one of 768 px of content
  keeps the three, but a maximized window on a 1366 × 768 SCREEN has about
  720 with the taskbar and goes in steps)
  shows ONE grid in Livros' panel: the 66 books, then every chapter of the
  book, then every verse (`STEP_SIZE` in bibleFit.js, 24 px cells; only
  Salmos and its 119 scroll, never pages). A click walks forward; the line
  on top (`.bsteps`: "Livros › Salmos › 23 · 6 versículos") walks back; a
  book or chapter that changes any other way (a typed reference, Recentes,
  a search result) shows its verses; it opens on the books each time the
  column turns short. Capítulos and Versículos keep their place in the dock
  and take no room (fitDock's `merged`), nothing is locked, and while editing
  the arrangement the three panels are there. Only the default column: any
  other arrangement is the operator's. (Before it, the "Digite a referência"
  line pushed the last rows of books out of a 960 × 600 window.)
  **Enviar ao ar sits right under the No ar screen** (H2 = A; `.bsend`): 40
  px, the whole row, with the reference in it ("Enviar ao ar · João 3:16-18"),
  "+ Setlist" (its name is still Adicionar à setlist) and the star beside it;
  then the Antes line, then Selecionado, as tall as the slides it lists (no
  big empty state: one hint line), then the Anotação. The column has no
  footer any more. **No ar has no header** (owner
  2026-10-16): its screen on top and the Programa's pill with icons only
  (the state's dot, Tela preta, Logo, Limpar, Encerrar). **Pedidos e chat opens
  under the Texto**, never under No ar (owner 2026-12-26; `SetlistColumn` round
  the `reading` panel, never a fourth column): with no Setlist in sight its
  cards do not drag, + adds, and Pôr na prévia answers "X na prévia do
  Console." (`awaySay`). It starts as its three columns
  (`fromBibleArrangement`); BibleEnv builds the modules, Console.jsx keeps
  the dock. `src/lib/console/arrange.js` now only reads the old
  `order`/`stacks` saves. The culto's: a tree of splits and tab groups,
  `src/lib/console/dock.js` (tested), drawn by `Dock.jsx`, saved as
  `layout.dock` (per computer; null = the one the old columns make,
  `fromArrangement`, so an old save keeps its look). Every module is built
  apart from where it goes (`modulePanels` in Console.jsx: Biblioteca,
  Slides, Programa, `PreviaPanel`, Ferramentas, Setlist, Camadas,
  No ar, `PlayerSlot`). Ver › Editar painéis: drag a module by its name to a
  side of another (splits) or its middle (tabs), a click on the name opens
  "Mover para…", × puts it in the tray (the edit banner). **The handle is
  the panel's own header** (owner 2026-10-29, Rodada R, R5; no gold bar
  above each group any more — it cost 34 px a group that `fitDock` did not
  know, squeezed the locked heights and hid the real layout): the dock hands
  each module's outermost panel `DockEditCtx` (kx.jsx; `DockEditHead`: the
  grip before the name, the name a button — dragged it moves, clicked it is
  Mover para… —, the header's own actions dimmed and inert, the × where the
  fold sits, the header tinted gold); TabsPanel reads it too. A panel with no
  header (the Programa, the Prévia, the Bíblia's No ar: `bare`/`noHead`)
  gets a 28 px one for the edit only (R5a = B); no such panel has a locked
  height, so it takes its room from its own body. The Player docked under
  the Programa is a chip on the Programa's header. A group of tabs keeps its
  strip: its grip drags the whole group, each tab is a chip that drags alone
  (a click still shows it) with its ×. No ar (pinned): no grip, only ×. The
  bodies stay veiled while editing (R5b = B). **The drag** (`useDockDrag`,
  pointer events, never HTML5 DnD) draws on `<body>` and never re-renders the
  console per move: a card held where it was grabbed and the drop region,
  both moved by `transform` in requestAnimationFrame — a side's region is
  the gold half the new panel would take, the middle a ring on the target's
  header, the tray lights (`dropBox`); the source panels fade. On the drop
  the dock changes in `flushSync` and every group slides from its old box to
  its new one (FLIP over `[data-dock-mods]`, keyed by `data-dock-active`,
  `--dur-fold`/`--ease-fold`; one that comes from the tray fades in; reduced
  motion cuts; `useDockEase` is untouched). Esc mid-drag cancels only the
  drag. **The banner is one tighter line where it fits** (wraps only when
  it must; A4 = A, 2026-11-14: 32 px, 24 px controls — it stays in the
  flow, a mode, never a floating card): "Como organizar" (a button that
  opens the whole hint; no hint line of its own), the Bandeja
  inline, Tamanhos, **Divisão as a menu** (Exato: the one-click splits and
  Digitar… under one `dock-preset-btn`), No
  ar Colunas | Janela, Travar, the Painéis button (its menu: Salvar,
  Salvar como…, Excluir…), Restaurar, Concluir — **the way out never
  wraps** (owner 2026-12-08, round 2, J3 = A; at 1240 Concluir fell alone to
  a second line): what does not fit wraps inside `.arr-body`, Restaurar and
  Concluir stay at the right end of the first line (`.arr-out`), and under
  the wide tier Tamanhos, No ar and Travar wait in one "Opções ▾" menu;
  while editing, the Prévia's badge hides (its edit header says the name).
  While editing,
  every splitter shows its side's size in % of the split and a click on
  that badge lets one type it (`Split` label/onPercent in kx.jsx, Dock.jsx). The banner's **Tamanhos: Livre | Por %** (owner 2026-10-15, Rodada D; per environment, per dock): Por % keeps `mode: "pct"` and `ref` (the box the sizes were made for) on the dock, `fitDock` scales the fixed sizes by the box on screen over `ref` so the proportions survive another window size (minimums and locked heights still win), and splitters snap to 5 % (`rebaseDock`, `setDockMode`, `snapPct` in dock.js, tested). **Exato** (owner 2026-10-22, Rodada P4-2 = A) keeps `mode: "exact"` and `ref` and every split's `weights` (one per child, summing 100): the open children share the room by them, so 33 · 33 · 34 is exactly that at any window size (no 5 % snap, no flexible child; the last open one only takes the rounding); minimums, locked heights, folds and the Programa's 16:9 still win (`allocateWeights` in `fitNode`), and the `sizes` follow the weights as drawn in `ref` (`syncExact` in `normalizeDock`), so a structural edit or leaving Exato keeps what is on screen (`setDockMode` takes the frame on screen). A splitter there trades weight between the open children on its two sides only, in whole % (`resizeExact`; typed on its badge: as typed; double click: the two share evenly, `evenExact`); the banner's one-click 50 · 50, 33 · 33 · 34 and 25 · 50 · 25 (`presetsForSplit`) and "Digitar…" (`parseWeights`) act on the split whose splitter was touched last while editing, else the outer one (`setSplitWeights`; `Split onPick`). **Travar fora da edição** (owner 2026-10-22, Rodada P4-1 = A): one switch per environment, in the banner (`DockLockSwitch`) and in Ver; on, outside the edit, every gap is a plain `dock-gap` (no drag, arrows or double click). It is `lock: true` on the dock beside `mode`/`ref` (`dockLocked`, `setDockLock`), so it rides `normalizeDock`; a named arrangement or another tier's dock coming in takes the switch as it is (`withLockOf`; `switchTier`'s `fresh` gives a tier never arranged the console's own, locked), Padrão and Restaurar posições keep it, and it never makes an arrangement "· alterada". The Programa, the
  Prévia and the Setlist never go to the tray; the player rides under the
  Programa until it is placed (× sends it home). The tray is this
  computer's (owner 2026-10-13): Ver's and Configurações › Console's module
  switches move a module in or out of it (`uiLayout`/`setUiLayout` in
  Console.jsx); **Ver lists the panels of the environment on screen**
  (vistoria 2026-12-07): in the Bíblia, Livros, Capítulos and Versículos
  (`BIBLE_MODULES` in layout.js, `bibleUiLayout` over the Bíblia's
  dock; Texto and No ar never leave), its head "Ver · Bíblia", and the last
  rows under the head "Organizar"; **a module comes back where it was** (owner 2026-11-17: the
  Slides came back over the Prévia): going to the tray it leaves `was[id]`
  on the dock (the modules of the sibling node it sat beside, the side, its
  size, or the tabs it sat with; `placeOf`), and `returnModule` puts it
  beside the smallest node holding them now (`commonPath`, `moveModules`
  `kind: "node"`), a flexible child flexible again (`flexBack`); without a
  note it goes to its default place, beside the whole sibling node, never
  one module inside it. `was` rides `normalizeDock` for modules still in the
  tray and never makes an arrangement "· alterada"; the church's old `console_hidden_modules` only seeds a
  console whose arrangement was never changed (after a restore every
  module comes back, `trayFromChurch`), and nothing writes it any more.
  Until the operator changes it, the culto's dock follows the width
  (`fromArrangement` with `tier`), and Padrão does too: wide, the four
  columns; **under it the Setlist has the column at the right, as in the
  wide console** (owner 2026-12-08, mockup "Auditoria de layout 08/12", G1 =
  A; `smallArrangement` in dock.js, tested — it was a box beside a small
  Prévia, 5 rows at 1240 × 800 and 3 on a notebook) — medium: Slides |
  Programa over (Prévia | Biblioteca) | Setlist, the Slides with the whole
  height and the Biblioteca (reached by the search during a service) beside
  the Prévia; narrow: Biblioteca over Slides | Programa over a Prévia of its
  size | Setlist. The centre is as wide as its screens can use; what is left
  widens the Slides at medium (never a width an old layout gave them) and the
  Setlist at narrow. Camadas (a drawer), Temas, Ferramentas and No ar are in
  the tray there, as before. **One culto arrangement per width tier** (owner 2026-10-14, the
  small-screen review): `layout.dock`/`dockPreset` are the tier's on
  screen (`dockTier`); when the tier changes `switchTier` (layout.js,
  tested) keeps them in `tierDocks` and brings the new tier's back (none =
  that tier's own), so a dock arranged on the church's big monitor never
  squeezes a notebook. A save from before had one dock: it is the wide
  tier's. The Bíblia's dock stays one. Splits have one
  flexible child and fixed pixel sizes (`allocate`); what cannot fit side
  by side joins as tabs, a pair at a time, the Programa last (`fitDock`).
  The Programa alone in a split never takes more than its 16:9 and the
  player (`programaNatural`, design audit C-51): the rest goes to its
  neighbour (the Prévia's band), never a locked or folded one; the
  dock's sizes stay the operator's. The band starts as tall as the
  Prévia's screen (no +84 for the header and button it lost). In the
  medium and narrow tiers (No ar in the tray, so the Programa's height
  is steady) the Slides start wider by what the Programa's 16:9 cannot
  use at that height (`fromArrangement`; the Prévia keeps its width, the
  Setlist beside it gives the room); the wide tier keeps its columns, which
  would otherwise move each time the No ar strip comes and goes.
  A new module is an entry in
  dock.js `MODULES` and in `modulePanels` (and, if it may leave for a
  window of its own, in detach.js `DETACHABLE` and `PanelPage.jsx`). **Painéis salvos**
  (`src/lib/console/dockPresets.js`, tested): the edit banner saves the dock
  as it is ("Salvar como…", "Salvar" over the one in use, "Excluir…" via
  useConfirm), Ver › Painéis salvos switches (Padrão = the console's own, never
  in the list; "· alterada" when the dock differs from it), each
  environment its own (names unique within one; `presetsFor`); kept with
  the layout per computer (`dockPresets`; in use: `dockPreset`,
  `bibleDockPreset`). Padrão and the banner's Restaurar posições restore
  only the environment on screen (`restoreEnv`); "Restaurar painéis"
  keeps the list; the toast of each has Desfazer (`replaceLayout`). **Four columns** are the
  default dock (the console audit,
  owner 2026-10-13, which replaced the two-band centre of #136/#138):
  Biblioteca and Slides are whole columns; the **centre** (`live`) is the
  Programa on top (CenterPanel: the monitor or the Multiview, and the
  player **always visible** — **idle it is a 28 px strip**, its icon and the
  meters, **no placeholder words** (owner 2026-12-08, G3 = A; it held 64 px
  of dimmed buttons, "0:00" and "--:--"): its two rows open when a media
  starts, and the band under the Programa gives the 36 px (`fitDock`'s
  `playerIdle`, `PLAYER_IDLE_SLOT`, `idlePlayerIn` in dock.js, tested; the
  dock eases it) — only when the Programa is not squeezed, so **its screen is
  the same size idle and playing**; a squeezed one keeps the 36 px empty
  under the strip (`.mons.is-idle-slot` sets `--live-k`). With a media it is
  **in two rows** (Rodada F1, owner 2026-10-16): the
  first is what plays (the file icon, the title — a small floor, **cap
  `min(28cqw, 260px)`** (Rodada N1, owner 2026-10-20: the bar keeps at least
  half the row), the whole title its tooltip — and "n/m" in a list; **no
  kind word**, the icon says it), the
  elapsed time, the progress bar and the remaining time; the second is the
  controls: ⏮ −10 ⏯ +10 ⏭, the eye, Parar, the layer switch (2+ layers), the
  letra automática, then the volume and the meters. **Where the sound goes
  is not on the row** (Rodada N1, owner's pick A): it is the mute's tooltip
  ("Mudo · o som sai: Projetor"); only the projector window closed shows,
  as an amber status chip "Projetor fechado" (`.pl-closed`, `role=status`,
  not a button) plus an amber dot on the speaker;
  64 px, `.pslot` and dock.js `PLAYER_SLOT` 72; narrowing folds row 2 (the
  volume %, −10/+10, the chip labels down to icons, a narrower volume,
  then the meters; Tocar, the eye, Parar and the mute always
  stay). **Hovering the progress bar shows the moment** (Rodada N1, as on
  YouTube): a light band up to the pointer and a tip with the time, the
  slide of the letra automática there (`slideNameAt`, from `followTicks`)
  and, for a video of the computer, a 160 × 90 frame of the file
  (`useFramePreview`: one detached muted `<video>` per file, made on the
  first hover, one seek in flight, an LRU of 40 bitmaps — **never the
  pool's element**, which plays on air; helpers `src/lib/console/seekPreview.js`,
  tested); a YouTube link shows its cover, fixed (`media.poster`, else
  YouTube's hqdefault: `tipPicture`; owner's mark n2_youtube = capa), an
  audio file the time and the slide only. Nothing
  seeks until a press. **The progress bar drags** (`Seek` in PlayerBar.jsx, pointer
  capture, a 16 px hit area, a time tip over the thumb): while the hand
  holds it only the console moves, and the screens get **one seek, on
  release** (`seekAt` in player.js, tested), so the letra automática never
  walks the slides in between; Tab gives it the focus and ←/→ step 5 s
  (`SEEK_KEY_SECONDS`; keys.js leaves a focused `[role=slider]` its arrows,
  tested) — a mouse press never focuses it; the live clock (no media) has
  no seek) and below it one row that
  **ends at the centre's edge**: the Prévia (44 % of the centre at first),
  then the **tabs panel**
  (`TabsPanel.jsx`) — **on a big monitor the centre stacks** (owner
  2026-12-08, mockup "Auditoria de layout 08/12" round 2, J6 = B; the
  operator sees the air on the projector, and a 1010 × 568 Programa took a
  third of a 1920 screen): from `STACK_W` (1780 px of the console's grid,
  dock.js, tested) the default is the Programa over a Prévia of the same
  size, as wide as two 16:9 screens and the player fit the height (704 ×
  396 on a maximized 1920 × 1080), the Programa a fixed height so the No ar
  strip takes its room from the Prévia, and Ferramentas (`abas`) a column of
  its own beside the centre with the rest of the width; only the default
  (`fromArrangement`'s `stack`): a dock the operator arranged keeps its
  shape, Padrão and Restaurar bring this one; under the Biblioteca, the Slides and the centre the **No ar**
  strip, the Setlist's column running to the bottom beside it (owner
  2026-10-14, `layout.onairSpan` "columns", the default; "window" puts it
  under every column, edge to edge — Editar painéis › No ar, dock.js
  `withBand`/`moveBand`/`bandOf`; a structure with no Setlist column
  falls back to the window band); the strip is at least `ONAIR_H` (108 px)
  and as tall as its slides' lines (`onAirHeight`; the cards at 13 px,
  each line one line), or, past where the panels over it still fit apart,
  as tall as that leaves, scrolling (`capped`);
  medium and narrow start with it in the tray); the **right column** (`rightW`) is **Camadas, Temas and the
  Setlist, full height** (Camadas as tall as its list, Temas `TEMAS_H`: the
  Setlist gets the rest of the column). **The Notas tab** is the setlist item's notes
  (only when it has some) over the operator's free field, nothing else. **The Programa and the Prévia have no card** (owner 2026-10-14,
  `Panel bare`, `kx-panel-bare`). **The Programa has no header** (owner
  2026-10-16, Rodada E1): its screen's top lines up with the panels beside
  it, and its caption and controls are **one pill inside the screen,
  bottom-right** (`ProgramaPill` in CenterPanel.jsx, the Pill component
  `kx-pill` of bundle.css beside the old `.prog-pill`, Monitor
  children so it rides the Multiview too): **the state as a word** in its
  colour (owner 2026-11-30, mockup "Console ao vivo", quadro 4 = B; it was
  a dot; `pillState` in caption.js, tested): No ar (green, only while some
  screen shows the item), Nenhuma tela / No ar / Projetor fechado / YouTube
  recusou / Não abriu (orange: none open or showing it, a screen leaving it out, an output failing),
  Travado (blue), Tela preta / Logo (the covered look, the item under it as
  the title), Texto oculto (the same look while Camadas' eye hides the text;
  `textHidden`, on the phones too; owner 2026-12-22, mark 7 = A), Nada no ar (grey) — the Barra do ar was weighed and not
  built —, the title (fg-1, **no "Programa"
  word**, owner 2026-10-14) **only when the player does not name the item**
  (owner's pick A, Rodada F1, `airInPlayer` in caption.js, tested: a video
  or audio playing in the player — the video channel, the projector's
  media, a sound with nothing on the screens — has no title in the pill;
  lyrics, Bíblia, text, a picture, a presentation, a tool, an aviso, Tela
  preta and Logo keep it), the slide "2/6", "2 telas"
  (`health.onAir.short`) — **no "no ar há"** (Rodada F1) — then Voltar ao
  anterior (its popover opens above the pill; its first line goes back on air at
  once, on its slide, the others to the Prévia: `airBack`, owner 2026-12-22, mark
  17 = A; a song comes back with its playback at that slide's second, from
  "parou aqui" and Esteve no ar too: songBack.js, mark 25 = A), the Camadas
  drawer (only while Camadas is in the tray; 0.2.37 took both buttons off, they are back
  by owner 2026-12-22, mark 8 = A), Multiview and the screen actions Tela
  preta, Logo, Limpar (owner's pick B) — **the three say their name beside
  the glyph** on a Programa of 580 px or more (owner 2026-12-08, G2 = A: the
  panic buttons were glyphs alone; `ScreenActions words`, `.pp-wbtn` /
  `.pp-w`, the Programa's pill only — the Bíblia's No ar keeps the glyphs;
  up to 700 px the item's title gives its room first; the pill stays INSIDE
  the screen: the bar under it was weighed and refused on 2026-11-30) —,
  then a separator and **Encerrar
  apart, in `--danger-fg`** (`pp-end`, icon only; Rodada DS1 — "Travado"
  is 12 px; the Programa's menu ends with it after a separator). As the screen narrows
  (container queries on the screen, `prog-screen`) it **folds once**: at
  560 px only "2 telas" goes (730 under "Texto oculto"); at 480 every `.pp-full` button (Voltar,
  Camadas, the screen actions) goes into a "…" that opens the Programa's
  menu (the same as its right click, Camadas included) — the "…" never
  beside the buttons it holds; over the Multiview it is always folded.
  dock.js gives the Programa `minH` 172:
  the header it lost pays for the player's second row;
  the Prévia is its screen, its caption a badge inside the top-left corner
  (`kx-mon-badge`: "Prévia · nome · 2/6", only "Prévia · 2/6" while its screen
  draws a title (owner 2026-12-22, mark 6 = A), blue "Prévia · travado" while
  locked), and **an Enviar ao ar pill inside the screen, bottom-right, in
  the Programa pill's style** (owner 2026-10-20, Rodada N5; `PreviaPill`,
  `.prog-pill.prev-pill`: a gold dot (selecionado) and the button, "Usar o tema" for a
  theme's example, aria-disabled with the reason in its tooltip while
  `sendBlock` refuses — locked, a PDF preparing, a file coming or missing;
  only its glyph on a narrow Prévia, `prev-screen`; the "não vai mostrar"
  lines stack above it in `.prev-foot`), plus Enter, a double click or its
  right-click menu (the Bíblia, the Escola bíblica and the Mídia keep
  their own buttons). The smoke reads the Programa's pill as
  `.prog-pill:not(.prev-pill)`. Camadas in the tray is a drawer opened from the
  Programa's pill (or its "…"). The old `order`/`stacks`/widths are only read to build the first
  dock (culto order lib, slides, live, side; stack side = camadas, roteiro). **The tabs panel and the Biblioteca have
  their chooser in the panel's header**, at the level of the title like every
  module's + (Rodada E1, `TabsPlus` in TabsPanel.jsx, `data-tabs-plus`;
  its glyph is the eye, the sign of Ver — "Mostrar na Biblioteca…" /
  "Mostrar neste painel…", owner's pick, Rodada H: a + adds content;
  the tabs panel got a thin header of its own, **"Ferramentas"** since
  2026-12-26 (owner, the seven requests; it was "Painel": the module's name
  everywhere, its tab Ferramentas now "Relógio", the ids `abas` and
  `ferramentas` unchanged; the bar's menu Ferramentas stays); the tab rows
  carry only tabs) (the Biblioteca's also offers Áudios and
  Apresentações, off at first: shown, they take their files out of Vídeos
  and Imagens — `libMediaKinds` in panelTabs.js, tested) that lists every tab with a check mark
  (`TabsMenu` in Popovers.jsx, as Ver lists the modules): checked = shown,
  in the list's order, at least one always, "Restaurar abas padrão" at the
  bottom (the Biblioteca's has "Nas letras" — Mostrar o artista, o tom, a
  duração — above it); saved per computer as `layout.tabs` (`src/lib/console/panelTabs.js`,
  tested; "Restaurar painéis" resets it). **A new tab checked by default
  appears once on a computer whose list was saved before it existed** (owner
  2026-10-24: after the update the Chat stayed hidden): `layout.tabs.seen`
  keeps, per row, every tab that computer has met (`normalizeTabs`; a save
  without it counts the tabs from before Pedidos and Chat), so a tab the
  operator hides afterwards stays hidden. **Pedidos and Chat left the defaults**
  (owner 2026-12-26: they open under the Setlist): once per computer
  (`layout.tabs.teamMoved`) they leave the saved list, except where
  Ferramentas lives in a window of its own (they leave as it comes back to
  the console, `attachModule`); checked again in the eye, they
  stay, and no message ever changes the tabs. The panel's tabs reuse what
  exists, no projection logic of their own: **Notas** (the
  `ServiceItem.notes` of the item in the Prévia / on air, and the Escola
  bíblica teacher notes — these sit under the Prévia's screen when the
  Notas tab is not on screen — and the operator's own free notes,
  `Service.operator_notes`, saved a moment after typing stops and on
  leaving the field; never in the PDF, never on a screen; with no service
  the first one makes the shared Setlist), **Avisos**, **Timers** (`QuickTools.jsx`; these three the
  defaults), **Pedidos** and **Chat** (off at first: the
  Equipe's song requests and the chat with it, below), **Relógio**
  (id `ferramentas`: Relógio, Cronômetro, Timer) and **Esteve no ar** (the "Voltar ao
  anterior" history); the Biblioteca's header "+" stays "add content".
  **Avisos live in the Ferramentas panel** (owner 2026-11-09, mockup "Avisos · um
  lugar só", A1–A5 = A): Ferramentas › Avisos (`AvisosTab.jsx`; id `avisos`,
  the old `aviso` tab renamed by panelTabs.js `RENAMED`) is the Aviso
  rápido on top and the church's avisos under it (Novo aviso, Tocar todos,
  Editar, multi-select, drag to the Prévia, Programa or Setlist); the
  Biblioteca is songs and media only (no Avisos tab) and there is no Texto
  livre — a text for the screens is an aviso, made in the editor of avisos
  (old TEXT items and a `tool.show` freetext in the history still draw).
  Tocar todos leaves out the avisos with no duration and says which; while it is
  on the pill reads "Avisos ‹ 2/4 ›" (owner 2026-12-22, mark 18 = A; noticeList.js).
  The menu's Ferramentas › Avisos focuses that tab (in the tray: the toast);
  Ferramentas › Aviso rápido… is the same box (`QuickAlert`, 200
  characters) in a popover (`qa-pop`), and while one is on air the
  Programa's pill has an amber "Aviso rápido ×" (`pp-alert`, A5 = A) that
  takes it off (Esc and Limpar leave it; over the Logo it shows, owner
  2026-12-27; under Tela preta its toast says it waits, `alertCovered`;
  with no screen of the church showing it the button reads "Aviso rápido · nenhuma
  tela", `alertNowhere`). What is written in that panel's
  fields and not sent outlives its tab (`useDraft`, this window's memory). Novo
  aviso started from the Setlist's + or the planner opens the editor with
  `addTo` ("setlist" or `{ serviceId }`): once saved the aviso becomes an
  item there (`addNoticeTo` in WinPages.jsx, `noticeItem` in setlist.js;
  a detached Setlist relays `setlist.notice`). **One gutter
  everywhere**: `.console` overrides `--gutter` to 6px and the rows and
  stacks use `gap: 0` — the splitter IS the gap, as in `.main` (two cards
  stacked without one keep the gutter as a margin); don't add a second gap
  beside a splitter. The old
  Próximo/Depois lines, the Setlist side card and the Biblioteca's compact
  Setlist tab are gone. **"Editar este slide…"** (owner 2026-11-12, mockup
  "Editar o slide e só o som com marcas", E1–E5): a song's slide in the
  Slides column or No ar, by its right click (MENU_LABELS `editarSlide`) or
  F2, opens `SlideEditPop.jsx` beside it — that slide's own lines with the
  chords (`slideToEdit` in src/lib/console/slideEdit.js, tested), Ctrl+Enter
  saves, Esc cancels first; `editSlide` puts the lines back in the lyrics,
  rebuilds the slides as the song editor does (`timedSlides`,
  `slidesToSave`, shared with it) and keeps every other slide's marks on
  their lines (`editMarks` in lyricSync.js; the edited slide's lines keep
  theirs by their words, its own time on its first line; a part's name typed in
  the box is that slide's alone, the stanzas after it keep theirs, `keepNames`: owner 2026-12-26);
  the console's `songSaved`
  refreshes the Prévia and the song on air (locked: it says so). Refused
  with "Abrir no editor": an empty box, a part with no lyrics, saved slides
  that differ from the lyrics. Songs only. **The Slides column is the item in hand, the No ar
  module is what is on air** (owner 2026-10-14, as Holyrics' slide column
  and bottom strip): Slides shows the Prévia's slides whenever it holds an
  item, even a single slide (`handIsPrev` in SlidesPanel.jsx; a theme's
  example is not an item), else what is on air, else **the item Esc took
  off** (owner 2026-10-23, Rodada Q7, S4 = A: Esc takes it off the screens,
  not out of the operator's hands): `c.last` (useConsole, from the state
  just before Esc — `lastFromEnd`, `lastStays`, `columnSource` in
  `src/lib/console/lastOnAir.js`, tested; sessionStorage like the Prévia),
  only when slides were on air (a video or a picture alone does not count),
  Limpar texto (C) the same when it took slides off; no band (owner
  2026-10-27: the "Saiu do ar" band is gone), no green row, the slide it
  stopped on in the grey `--next-ring` with "parou aqui" (`is-stopped`); a
  click prepares a slide (the Prévia stays empty until then), a double
  click sends it, the footer's Marcar anterior and Marcar próximo (owner 2026-12-27) move the "parou aqui"; it goes when
  anything new is on air (`airKey`: Desfazer included) or the Prévia
  holds an item; No ar (`OnAirPanel.jsx`,
  dock id `onair`, in Ver's module switches) always shows the item on air
  and never follows a click elsewhere — one row of cards while it is low
  (scrolling sideways, the card on air kept in view), a list in a column.
  **No ar exists only while lyrics are on air** (owner 2026-10-14):
  text slides on the projector (a song, a passage, free text, an Escola
  material, a presentation's pages; `lyricsOnAir` in dock.js, tested) not covered by Tela preta,
  the Logo, a timer, an aviso, a picture or a video. Otherwise — and
  after Esc — it folds away: `fitDock(…, { gone: goneModules(c.cur) })`
  gives a child made only of folding modules (`MODULES.onair.fold`) size
  0 and no gutter, and the rest takes its room; its place in the dock,
  the tray and the named arrangements are untouched, so it comes back
  where it was. It folds wherever it is placed alone (not as a tab beside
  another module), never while editing the arrangement, and eases in and
  out in 180 ms, like every fold and locked height (`useDockEase` in
  Dock.jsx: each changed cell eases from its drawn px to the new one,
  `dockMotion`/`easesBetween` in dock.js, tested; nothing eases the first
  second after the dock appears, while editing, or with reduced motion;
  never a CSS `flex-basis` transition, which collapsed a neighbour turning
  fixed to 0 px). **Dragging a splitter never eases** (owner 2026-10-29,
  lag on Temas' column): `Split` (kx.jsx) puts `data-resizing` on `<html>`
  while the hand holds it, `useDockEase` cancels and skips then, so a
  measured module (Temas) follows the hand frame by frame, with no
  scrollbar (console.css); `onSize` runs once per frame and `saveLayout`
  writes localStorage after 150 ms of quiet (`flushLayout` on pagehide). The Bíblia's
  No ar is another module (`air`) and never folds away (its header's
  chevron still folds it, Rodada F4). In both a click prepares that slide, a double click
  sends it; ↑/↓ walk the Slides column, ←/→ move what is on air. **Lists
  follow what is on air** (0.2.19): the Slides column, No ar, the Setlist and
  the Bíblia's verses (list and grid) keep the card on air and its
  neighbours in view, so they move at the next-to-last card
  (`useKeepInView` + `src/lib/console/keepInView.js`, tested) — don't go back
  to `scrollIntoView` there. **Slides
  and verses are rows** (owner 2026-10-14, the small-screen review; they
  were cards): in a list (the Slides column, No ar in a column, Ler,
  Buscar) each is a row with a 1 px separator and no card, so a short
  screen shows more. **One colour per state, everywhere** (Rodada P, owner
  2026-10-22, P1 = B; replaces DS1's gold-on-air and red elsewhere):
  **green = ao vivo** (`air`/`live` tokens: rows, cells, slides, the
  Programa's dot and frames), **gold = selecionado** (the Prévia: `prev`
  tokens, the brand's gold as a state — the livelier `#d9a84e` since 12/11,
  P2 = B, `--brand` and `--prev` always the same hex), **grey = próximo**
  (`--next-ring`); **a CARD, row, cell or segment picked in a gallery or
  dialog selects in WHITE** (`--fg-1` ring or fill: the library and Temas
  tiles, the looks, the preset dots, ColorPop cells, sv-type/sv-word,
  pkg-radio, fd-row, ob-steps, the phone's `.is-sel`; owner 2026-11-12,
  P1 = A — gold stays only on buttons, the Prévia and the slide lists;
  the editors' working selection boxes, `.le-hit.is-sel`, stay gold:
  tools, not cards),
  **red only alerts and Encerrar** (`danger`, `air-fill` for the red
  buttons), green "OK/connected/done" is `ok` (never the on-air tokens) — **and only
  on what works now** (owner 2026-12-08, round 2, J5 = A: `ok` has the air's
  hex, so a licence chip or "Atendido" read as NO AR): a connection, an
  output open, the meters, the sync in dia keep it; a pedido atendido, a
  licence, a step or a mark done, a progress bar are neutral (`stateColors.test.mjs`);
  marked (several) and Travado stay blue. **Gold has two jobs only**
  (owner 2026-11-30, mockup "Console ao vivo", quadro 5 = C): selecionado
  and "algo novo" (the balloon's number, the dots of the Pedidos and Chat tabs and of the menu items); the
  operator's chat bubble, the "anotado por você" card and quem canta are
  neutral with a `line-strong` ring, and **a warning is orange**
  (`warn` #f08a24, `warn-fg` #ff9f4d; it was an amber beside the gold) —
  the audience's Aviso rápido keeps its amber. **Six of them are written on the
  thing's own line, not only in a toast** (owner 2026-12-22, mark 33 = A: "Não existe mais
  no KERYX" in the Setlist, "Vai ao ar sem o playback" on the Prévia, "Arquivo
  não encontrado" in the Fundos, the slides with no time in the song editor, the
  questions with no text in the Escola, TREINO in a detached window's bar). **Tela preta or the Logo
  over the air** (quadro 3 = B): the on-air row of the Slides, No ar and
  the Setlist turns to the covered look (grey stripes, a `line-strong`
  ring, never green nor Travado's blue), the Setlist row says "coberto ·
  Tela preta" under its title, the header keeps its tag; the text hidden in
  Camadas wears the same look with "Texto oculto" (`coverNow`; owner
  2026-12-27), in Saídas and the Multiview too. The No ar · Prévia
  tabs of the Slides column stay (quadro 1 = A). **No left bars anywhere**: the
  state is a light wash plus a 1px ring of its colour (`--live-ring`,
  `--prev-ring`) — the green wash 16 %, the gold one 34 % so they differ
  in lightness too (`stateColors.test.mjs` holds ≥ 1.4:1 and the
  protan/deutan ΔE); on air and selected at once: the gold wash, the green
  ring and the number on a green chip; labels and numbers on a wash pass AA
  (`fg-2` on the green one, `fg-1` on the gold one; a washed row's second line
  `fg-2`); a done row dims only
  its glyph; a note is a mark in the corner. **The state is also a word**
  (vistoria de UX 2026-12-07, V1 = A: on the rows it was colour only): a
  small tag at the row's end, "No ar" in green or "Prévia" in gold
  (`StateTag` in kx.jsx, `.kx-state` in bundle.css; dark letters, `--on-brand`:
  owner 2026-12-22, mark 5 = A; on air wins when a row
  is both; grey under a covered air; the hover actions take its place), on
  every `Row` and on the Slides column's slides — never on the No ar strip
  or the Bíblia's verses, whose panel is the state. The rings are inset
  box-shadows (a contrast theme drops them; its block draws the states),
  and the keyboard's ring over a gold wash is `fg-1`, gold elsewhere. **Switches** (`kx-switch` in bundle.css, beside the old
  `.sw2`; role=switch, every one: SwitchRow, the
  Saídas rows, the Setlist's Autoplay, Abrir ao iniciar) are 32 × 20 —
  `kx-switch-sm`, 24 × 14, in a panel header (the Autoplay) —, on = an
  `fg-1` track with a `bg-0` knob (never a state's colour). **Sliders**
  (`.ap-range`, `.le-range`: Escurecer, the generators, the editors, the
  logo's width) are the player's volume: a white dot (`fg-1`) on a thin
  track (owner 2026-11-17; they were the browser's thumb in gold). The No ar strip
  (low, across the window) keeps its cards. The classes stay
  `.kx-slide`/`.kx-verse` with `is-prev`/`is-air`/`has-note` (the smoke
  reads them); No ar's are `.onair-card`, so `.kx-slide` is only the Slides
  column. **With the No ar module off screen** (the medium and narrow
  tiers, or the tray), while lyrics are on air and another item is in the
  Prévia, the Slides column has two tabs, No ar · Prévia (`airTabs` in
  SlidesPanel.jsx): the tab only changes what the column shows, the keys
  do as always. The strip's header chevron folds it to its header, like
  every panel (`layout.folded.onair`; its count adds the slide's part).
  **Densidade Automática** is the default (`shownDensity`, layout.js):
  Compacta when the console's grid is under `AUTO_COMPACT_H` (820 px; a
  notebook), with 28 px panel headers (`panelHead`, which the locked
  heights follow); a chosen density wins. Setlist sections are ServiceItems of type `SECTION`: headers that
  take no time and never go on air — use `playableItems`/`plan` from
  `src/lib/console/setlist.js`. A click prepares a *stage* in the Prévia;
  Enter, a **double click** or the Prévia's menu "Enviar ao ar" sends it
  (user decision 2026-10-07; dragging a library row onto the Prévia prepares, onto the
  Programa sends, onto the Setlist adds a ServiceItem). **Dragging in a
  list** (the Setlist, the planner, the Editor's elements; Rodada
  E2, owner 2026-10-16) is `useSortable` + `dragGhost.js`: a card of the
  row's size (icon, title, time) follows the pointer — the browser gets a
  transparent drag image, the card lives on `<body>` — a gold slot lights
  where it lands (the dragged row itself, or `.kx-sort-slot` for a drop
  from elsewhere), the rows around glide 180 ms (`measureRows`/`slotAt`/
  `slotTop` in `dropOrder.js`, tested: rows differ in height), and the
  drop settles the card into the slot before the list takes its new order
  (the hook's `keys`; what the drag carried is read at the drop, `carry`).
  Reduced motion: the same states, no animation. Keep `data-sort-row`,
  `data-sort-tail` and `is-sorting`: the smoke drives them with synthetic
  DragEvents. **Marked rows drag together** (Rodada O2, owner 2026-10-21):
  in the Setlist and Planejar o culto a marked row grabbed with others marked
  takes them all (`useSortable`'s `group`; `moveManyTo`, `groupRoom` in
  dropOrder.js, tested): they stay in place dimmed (`data-sort-held`), the
  slot is as tall as the group, the card counts them (`.drag-card-n`), one
  renumber; a section is never marked, so never in a group. From the
  Biblioteca the drag carries every marked stage (`setDragStage` takes a
  list, `getDragStages`): the Setlist adds them in order at the drop
  (`addStageToSetlist`, one renumber, one toast, `addedSay`), the Prévia
  and the Programa take only the first, into the Prévia, saying "Só o
  primeiro vai para a prévia". There is no
  Ensaio: rehearsing is **"Travar telas"** (Saídas), the live state's
  `locked` flag, enforced in `applyOp` (status 423) so every sender
  obeys: while locked nothing new goes on air, anything can come off (Tela
  preta, Logo, Limpar, Esc, the outputs' `*.advance`). **O modo treino**
  (owner 2026-11-30, mockup "Ensaiar, checklist, monitores…", quadro 1 = C)
  is the console practising for real: Culto › Treinar o culto gives THIS
  window a copy of the air (`keryx.live.train(withBatch(applyOp))` in
  src/api/liveClient.js, tested: the ops run on the copy with the same
  rules and never reach main; `current()` and the subscribers see it,
  `real()` what main holds; `untrain()` drops it), so Enviar, Esc,
  Desfazer, B, L, C, the Setlist and the Autoplay all work while the
  outputs, the sound engine and the phones keep the real air. The console
  says so in an orange banner in the flow ("TREINO · as telas da
  igreja e os celulares não recebem nada", the sentence of mark 8, Sair do treino) and the Programa's pill
  word "Treino" (`pillState` `training`). In training no output opens on a
  send and nothing counts (no SongHistory nor the culto's item
  times); the phones read the real air (`useRemote` `live` = `real()`) and
  every command that changes something is refused with
  `messages.training` (`remoteRunner` exec). Only in memory: a reload ends
  it and asks "Voltar ao treino?"; nothing practised stays on any screen.
  Detached windows show the real air and change nothing on it meanwhile
  (`keryx.live.hold`). **Simular numa janela ▾** (owner 2026-12-16, "uma janela só":
  the old `/Janela?page=simulacao` page, with its own header and output
  select, is gone — don't bring a second layout back): a menu of the
  outputs in the Saídas popover, Configurações › Telas e saídas and the
  TREINO banner (`SimulateMenu.jsx`); choosing one starts the training and
  opens THAT output's own page with `?treino=1` (`openSimulation(path)`
  in Console.jsx, one window per output), drawn as an output "Sempre numa
  janela" is — framed, 16:9, over the console, silent (`dressTraining` /
  `trainingWindowOptions` in outputs-manager.cjs) — but never the output:
  `outputKeyForUrl` ignores it (`trainingKeyForUrl`), so it has no
  placement, health or Abrir ao iniciar. Its live client reads the
  console's practice copy over the janela relay, never main's
  (`src/api/trainingLive.js`, loaded on demand; `isTrainingWindow` in
  trainingWindow.js; `simulation.ready` → `simulation.state` with
  `trainingRaw()` and the console's clock), and what the page itself
  changes (its screen keys, a video's end) comes back as `simulation.op`,
  run on the copy only while training. Sair do treino closes them all.
  The top bar's
  service clock counts from the service's scheduled time (`serviceClock`
  in `src/lib/console/timeline.js`; never a default hour). Keys follow Holyrics: ←/→ move what is on air — with an aviso, a
  timer, a picture or a video over the slides they stop and say why (an output
  and a phone alike, the output in silence; `coveredStep`; owner 2026-12-22, mark
  32 = A), a double click on a slide still moves it —, ↑/↓ move the
  selection (gold), Enter or a double click projects it; one Bible verse
  goes out as its whole chapter so the arrows keep walking it. **One
  Setlist for the whole church** (owner 2026-10-29, mockup "Setlist
  compartilhada", U1–U5 = A; after two computers each opened their own
  culto and nobody saw the other's list): no computer chooses its culto
  any more. Every console shows the church's active culto
  (`User.active_service_id`, synced; `useActiveService` in
  src/components/console/useActiveService.js), else **the shared Setlist**:
  one Service row of `service_type: "console"` (title "Setlist"), made the
  first time anything needs a list (`ensureService`: an item, the
  Autoplay, the notes, a pedido) — the daily draft "Setlist de dd/mm" is
  gone. Rules in `src/lib/console/consoleSetlist.js` (tested:
  `visibleService`, `cultosOf` — every list of cultos leaves the shared
  row out: the Culto menu, Planejar o culto, Relatórios —, `mergePlan`:
  two shared rows made before a sync are joined into the oldest by every
  console, the items, messages and notes moved and the emptied row kept, for
  what still arrives in it (`joinSetlists.js`), `copyItems`). Activating a culto
  on any computer (the Setlist's title menu, the Culto menu, a planner
  tab) switches every console, with Desfazer in the toast here and a toast
  where it came from elsewhere
  (`useActiveServiceNews`); nothing leaves the air. **The Setlist's title
  is that menu** (U2 = A, `.setlist-head`): "Setlist" or the culto's name
  with a green dot and "· ativo", then the cultos not done, "Encerrar o
  culto…" (U4 = A: Feito, everyone back to the Setlist; asks first) or, on
  the shared Setlist, "Guardar no culto…" (U3 = A: its items copied after a
  culto's own, or into a Novo culto; the Setlist stays), and Planejar o
  culto. The service clock says "Sem culto" on the shared Setlist; its PDF
  is dated today. Screens and the console's monitors render with
  `src/components/screen/ScreenRenderer.jsx` — one component, sized in
  container units — so a preview is the output; the Programa monitor plays
  videos muted (`motion`). The player's eye ("Tirar o vídeo · o som
  continua", as in Holyrics; while the video plays as sound only it is
  pressed and red, `is-sound`, Rodada F1) moves a video off the projector into the
  audio channel at the same second (`media.toAudio`; "Mostrar o vídeo" is
  `audio.toMedia`; `videoSwap` in `src/lib/console/player.js`, no
  YouTube) in the same `<video>`, without a gap: `LiveVideo` takes its
  element from the window's pool by url (`src/lib/mediaPool.js`, tested),
  so the player that unmounts hands it to the one that mounts in the same
  commit — don't give `LiveVideo` a `<video>` of its own again. **What is sent
  over a playing video takes the screens and the video goes on as sound**, a clip
  of the video channel too (`videoLeaves` in videoSound.js; an item with a sound of
  its own stops it, as always; a YouTube link, a
  muted or a paused clip only leaves; Desfazer brings the picture back; owner
  2026-12-22, mark 31 = A). **The
  picture fades** (owner 2026-10-17, Rodada G4, "o mesmo de Ao tirar do
  ar": no setting of its own): `media.toAudio`/`audio.toMedia` are in
  `EXIT_OPS` and carry `fade` as `live.fade`, so the video dissolves to
  what is under it while the sound goes on, and "Mostrar o vídeo" dissolves
  it back; a single video that ends by itself is cleared with the same fade
  (`LiveMediaView`; YouTube cuts). In the sound engine the hidden
  audio player mounts first and takes the element, so the ghost's
  `LiveVideo` (`fadeOut`) finds the file held (`mediaPool.held`) and fades
  a canvas still of the frame (the poster if it cannot draw) — never a
  second element (a reload and an echo); a window without an audio player
  (an output, a TV, the Programa monitor) takes the element and fades it as any
  ghost. Keys go through `src/lib/console/keys.js` (with
  a test; `liveAction` and its focus rules live in `liveKeys.js`, which the
  outputs load through screenKeys.js without the console's shortcut lists —
  keys.js re-exports it); **B, L, C, R, 1 to 9, / and ? follow the church's "Teclas de uma letra"**

  (`User.letter_keys`: ligadas / com Shift / desligadas, Configurações ›
  Console; `liveAction(e, letters)`, `shortcutsFor`, `keyHint` for every
  menu or tooltip that names one; Ctrl+F searches in every choice; R goes to the
  next refrão and 1 to 9 to that slide only with a song on air, never in the
  Bíblia nor on an output: `slideKey`, slideJump.js, owner 2026-12-22, mark 16 =
  A); **Esc and
  the double click are the church's choice too** (vistoria 2026-12-07, V5 and
  V6 = A; Configurações › Console › Atalhos, both travel in the backup):
  `User.esc_key` — end (the default: at once, with Desfazer) | ask (the
  button's own question, only with something on air) | off (Esc only closes
  what is open) —, read by the console's key handler (`escMode`), a detached
  panel (it only relays `air.end` on "end") and the outputs' `screenKeyOp`
  (an output cannot ask: only "end" ends there); Encerrar's tooltip
  (`endTip`), the Encerrar… menu items' key and the shortcut list follow.
  `User.double_click` — send (the default) | prepare: every list's double
  click that sends reads `dblSends()` (`src/components/console/dblSend.js`:
  Biblioteca, Setlist, Slides, No ar, the Bíblia, the Mídia, the palette,
  Avisos, Timers, the Escola), and the tooltips drop "2 cliques enviam"
  (`dblWord`); a new list that sends on a double click uses it too; tab
  lists use `onTabsKey` + `tabStop` (kx.jsx, ARIA tabs: roving tabindex,
  ←/→ Home End). **The console's zoom** (Ctrl+= / Ctrl+− / Ctrl+0,
  Configurações › Console › Zoom, 90–150 %, settings.json per computer:
  `electron/consoleZoom.cjs`) runs in the main window's `zoomMode:
  "isolated"`: Chromium's default zoom is per host and every output is on
  the same 127.0.0.1, so never zoom without it — the projector would zoom too; a mouse click must not leave focus on a control (a select
  gives it back on the `change` that ends a mouse pick, never on the
  click, which would close its list: `blurSelectsAfterPick` in
  `src/lib/console/selectPick.js`, tested, in the console and `/Janela`).
  **A focused select is a control, never text** (audit C-03: as text it
  took every live key, and typing a reference switched the Bíblia's
  edition): it keeps ↑/↓, PageUp/PageDown, Space and the letters the
  console does not use, R and the numbers too (its type-ahead); Enter, ←/→, B/L/C, Esc, / and
  the Bíblia's quick jump are the console's, which prevents the select's
  own default where it acts on one. Esc closes the
  topmost thing open (`escapeTarget`: a right-click menu, the background
  library, a popover, a dialog a panel drew itself, then THE window — one level of its stack, routed to
  the top page's close request — then the Camadas drawer) and with nothing
  open ends at once, fading out as Configurações › Telas e saídas ›
  Transições says (Rodada F2) (the player's music too, since Rodada G3,
  2026-10-17; the Fundo stays on screen, and the idle look shows only with
  no Fundo; the same under Tela preta: owner 2026-12-22, mark 21 = A); its toast offers Desfazer, which puts back what was on air
  (Tela preta or the Logo alone too), a video and
  the music at the second they stopped (`undoEndOps` in
  `src/lib/console/restore.js`); Ctrl+Z runs it too (keys.js "undo", out of
  text fields), and a plain toast waits behind it while its time stands
  still under the pointer or the focus (`toastQueue.js`, `Toast.jsx`; C-13).
  Only what took something off the air gives its toast Ctrl+Z (`undo: true`:
  Esc, a send that took a video off, Recebe; toastQueue.test.mjs lists them); every other Desfazer
  is its button alone, and waits behind Esc's.
  **The toast sits just below the top bar, centred over the panels** (owner
  2026-10-23, Rodada Q, T1 = A; `--pop-top`, at its own top in a detached
  page), drops in and leaves fading (T2); an **important** one — a new
  pedido or chat message (`usePedidos`), `say(text, action, { important })`
  — shows in the top bar, over the search while it lasts, only its Ver a button
  (owner 2026-12-22, mark 37 = A, reverses T1 for it; it floats as the others only
  while a window or a question covers the bar: `toastPlace`), 6 s at least, a plain toast never swallows it, and two gold rings
  (2 px) leave its border 3 times, then one thin ring stays (T3/T4; reduced motion
  and forced colours keep only the ring; the rings move 6 px out on every side,
  never a scale, so the top bar never cuts them, owner 2026-12-22, mark 36 = A). **It waits to be seen** (owner
  2026-11-07: the rings ran out while the operator was on the phone): its 6 s
  start, and its rings play, at the first sign of someone at the console after
  it arrived — the window's focus, the page shown again, the mouse or a key —
  the rings again if they had already played out (`waitsToBeSeen`,
  `replaysWave`, `WAVE_MS` in toastQueue.js; `useToast`'s `toastWave`). Only the pedido and the chat message are
  important for now (owner's S11); a disconnected screen has no toast (the
  top bar's alert and the Saídas popover say it). Camadas' eyes on Texto principal and Fundo
  hide the layer and keep it on air (`layers.hide`/`layers.show`,
  `hiddenLayers`, `layerHidden`; hiding works locked): the next send shows
  the text again, choosing a Fundo shows the Fundo again. The Fundo hidden
  takes a song's own picture with it, never an aviso's or a tool's own
  background (theirs, not the Fundo's; ScreenRenderer's Background). The rundown is called
  **"Setlist"** in the UI; its right click (and Planejar) has "Tirar da
  setlist…" / "Tirar a seção…" (`setlistActions.js`: asks with
  `useConfirm`, then renumbers from the store; 0.2.19). **Setlist automática**
  (owner 2026-10-20, Rodada N2): "Autoplay" (Rodada O3; "Avançar sozinho"
  in its tooltip) in the Setlist's FOOTER (Rodada Q, Q1, owner's pick S1 = A:
  the header keeps only "Setlist · n itens · tempo" and its icons; the footer
  `SetlistFooter` in Rundown.jsx holds the switch and two icon-only buttons,
  Item anterior / Próximo item, the words in the tooltip with the item's name
  and as screen-reader text; they send the neighbours of the item on air in
  SETLIST order — `neighbours` in setlist.js, tested, nothing on air = the
  first playable item — as the autoplay sends, `keepPrev`, the Prévia
  untouched, a locked screen refusing with the usual message; the body is a
  column: `.rund-scroll` scrolls, the footer stays) is the culto's switch (`Service.autoplay`,
  synced); with it on, the item on air that ends does what its "Ao terminar" says (`ServiceItem.end_action`:
  next — the default, "" and the old `autoAdvance` too — loop or stop; the
  row's menu and Planejar o culto): the next playable item (sections,
  disabled ones and those whose song or file is gone skipped) goes on air after the pause (`Service.autoplay_gap`,
  else Configurações › Culto's `User.autoplay_gap`, 5 s — set beside the
  footer's switch as a short "5s", owner 2026-11-10: `AutoplayGap` in
  Rundown.jsx, a menu of 0s/3s/5s/10s and "Padrão", `pauseWord`, dimmed
  while Autoplay is off; Planejar o culto keeps its select; **on, it says so**
  (vistoria 2026-12-07, V2 = A): the footer reads "o próximo entra sozinho"
  where the count was (the count in its tooltip) and the Setlist's header
  wears the tag AUTOPLAY, `AutoplayTag`, in view with the list scrolled),
  counted down on its
  row and in a toast with Cancelar. "Ended" is `itemEnded`
  (`src/lib/console/autoplay.js`, tested): a file's end as an output reports
  it (`live.ended`: `media.clear`/`video.clear` with `ended`, a list past its
  last item, `audio.ended` for a single file — never Esc, Limpar or Parar),
  or played to its length; anything else its `duration` while on air (none:
  never, "Sem duração" in the menu). `useSetlistAutoplay` (console only,
  never /Janela) watches every 250 ms and sends as the console's own send
  (`keepPrev`); Esc cancels the countdown first (`escapeTarget` "countdown"),
  and so does any send meanwhile; locked it refuses and says so; under Tela preta
  or the Logo it waits ("Tela preta: o próximo espera") and its pause starts again
  when the cover comes off, and with something the operator put over the item it
  waits for a send (`coverOn`, `putOver`; owner 2026-12-22, mark 20 = A); in the
  browser preview, whose sound is the Projeção tab's, it also stops while that
  tab is closed and there is something to hear.
  Output windows are never background (occlusion
  tracking off in `electron/main.cjs`): don't reintroduce per-element audio
  taps — the level meters read the system loopback in the console, and
  **they never stay off** (owner 2026-11-08, `src/lib/console/meterRetry.js`,
  tested): a capture that fails, never answers (10 s) or ends tries again on
  a backoff (2 s … 60 s), and `devicechange` or the PC waking starts it
  over at once (Windows' default output moving left it live but silent); a
  suspended AudioContext is resumed.
  **Every sound plays in the sound engine** (owner 2026-11-08, "Separate
  sound engine", as ProPresenter; on 07/11 a video sounded once per open
  output): a hidden window on `/Som` (`electron/soundEngine.cjs`, tested:
  never shown, never focusable, no taskbar button, never an output nor a
  network screen; made again if its page dies, 5 times a minute, then once a
  minute with a bell note ("O som do KERYX parou") and the top bar's "O som parou ·
  Reiniciar o som" (owner 2026-12-22, mark 34 = A, as Tentar de novo on a GERAR
  pedido's file and Atualizar on the Púlpito's and the Equipe's pages) until it
  stays up;
  stopped on will-quit and kept out of the close guard's windows) runs
  `src/pages/SoundEngine.jsx`, which plays what `soundPlan`
  (`src/lib/soundPlan.js`, tested) lists from the RAW live state, never an
  output's rule: the media layer's video/YouTube while it is the main layer
  (Tela preta and Logo cover it, never silence it),
  the video channel and the audio channel always (and `leaving`), a song's
  `content.audio`, an aviso's background audio and chime, an activity's
  bell; what leaves fades as the screens draw it (`useExitGhost`), the
  audio player mounted before the media so the eye hands the element over
  (mediaPool). It reports ends as the outputs do. **Every output window is
  muted** (`setAudioMuted(true)` in outputs-manager's `track`, Projeção
  included) and asks for no sound (`muted` on LiveMediaView,
  TabletVideoReceiver and the Vídeo page; `audio={false}` on Avisos). The
  browser preview has no engine: its Projeção tab plays as before
  (`keryx.isPreview`), and only there can "Projetor fechado" happen
  (`soundOut` in Console.jsx). **Saída de som** (owner 2026-11-08, mockup
  S1 = A; Configurações › Telas e saídas › Som e YouTube, first row): the
  device the engine plays on, per computer (settings.json `soundOut` =
  `{ id, label }`, "" = Windows' default; `electron/soundOut.cjs`, IPC
  `keryx:sound` get | set | test, tested); the list is the browser's audio
  outputs (`soundDevices`/`soundOutOptions` in src/lib/console/soundOut.js,
  tested: a device chosen and unplugged stays, disabled, "(desconectado)");
  the engine follows at once (`setSoundSink` in src/lib/soundSink.js: the
  pool's elements, its <audio>s and the chime's AudioContext), and goes back
  to it by itself when it is plugged in again (`soundFollow.js`); Testar som
  rings the bell in the engine. A YouTube link not downloaded plays in
  YouTube's frame and stays on Windows' default: the row says so.
- **The opening window** (owner 2026-10-29, mockup "Tela de abertura do
  KERYX", A1-A · A2-A · A3-C): `electron/splash.cjs` + `splash.html`
  (tested), a 520 × 320 frameless window centred where the console will
  open, made FIRST in `app.whenReady` (settings.json is read before the
  store for its place): the gold K and KERYX on `brand-gradient` (the gold
  glow, tokens.json; the page copies its tokens, the test holds them), the
  version and a step line over a thin bar (`STEPS`: Abrindo os dados…,
  Preparando as telas…, Ligando a rede…, Conferindo a sincronização…,
  Fazendo o backup…, Abrindo o console…). `step()` waits for the paint (two
  frames, 250 ms at most) because main's long steps block. It goes on the
  console's `ready-to-show`, after its `show()`, and before a fatal
  dialog; it gives up 60 s after the step "Abrindo o console…", never on a
  long step before it. Never always on top, never in a smoke
  run, off with `KERYX_NO_SPLASH=1`. No React, no network: Geist from the
  source in dev, the built asset installed (`fontFile`).
  The console's title strip (`.winbar`, the drag strip beside Windows'
  buttons) says "KERYX · v0.2.32", the version dimmed (owner 2026-11-10,
  mockup B), read from package.json as `app.getVersion()` is. **KERYX is in
  beta** (owner 2026-11-17): a BETA badge in the version's colour (an outline, never gold) (`.kx-beta`) beside
  the version in the title strip, Configurações › Sobre (with the line
  "Versão de teste: algumas coisas ainda podem mudar.") and the opening
  window; the word is `RELEASE_STAGE` in `src/lib/appStage.js` ("" when it
  leaves beta), splash.html writes its own.
- **After a crash the screens come back lit** (owner 2026-10-20; a normal
  start still reopens on Tela preta, the Aviso rápido gone): `running.json` (`electron/runMarker.cjs`,
  tested) lives in the data folder while KERYX runs, rewritten every 15 s
  with the outputs open, and goes on `will-quit` and `session-end`. Found at
  start with a sign of life under 20 min old, `createLive({ afterCrash })` →
  `restoreState(…, { afterCrash: true })` keeps `screen`, `locked` and the
  Aviso rápido (playback stays paused), `openAtLaunch(crash.outputs)` reopens what was
  open, the bell says so. A PC that sleeps wakes with what was playing paused
  where it was, and a clock put right moves nothing on air
  (`electron/liveClock.cjs`, tested). **The outputs open first** (owner 2026-11-30, the
  audit's card = Trazer; after a crash and at every start): as soon as the
  live state and every IPC they read are ready (after `registerDataIpc`),
  before the opening backup and the console window — never before the
  store answers, so they never draw factory settings. They are placed by
  the monitor the console will open on (`consoleBounds` → the manager's
  `operatorDisplayId` while the console does not exist yet), so Automático
  never takes it and nothing goes full screen over it. The opening backup
  is copied while the console opens, and the Bíblias' downloads, the sync and
  the GERAR start after it (`electron/afterBackup.cjs`, tested). **After a click prepares or sends, the focus leaves what was
  pressed** (`handoffToLiveKeys` in Console.jsx, `mayHandOffFocus` in
  focusHandoff.js, tested): only after the mouse (never after the keyboard,
  never out of a text field, never on a phone's send), so Enter and the
  arrows are the console's again. The installed app also runs a watchdog
  (`electron/watchdog.cjs`, tested; never in desktop:dev or the smoke) that
  starts KERYX again when main dies, at most 3 times in 5 minutes. **An error
  while drawing stays in its panel** ("Este painel falhou", Tentar de novo;
  `PanelGuard` in kx.jsx); when the whole console fails, its page has Encerrar a
  projeção, Tela preta and Recarregar (ConsoleError.jsx; owner 2026-12-22, mark 2
  = A). **Windows itself asks two questions** (mark 3 = A): "Os dados do KERYX não
  abriram" (Restaurar the last backup that opens, Abrir a pasta de dados, Sair;
  `electron/dataRescue.cjs`) and, past 3 reloads in a minute, "O console parou de
  responder" (Reabrir o console, Fechar o KERYX; `crashPlan.cjs`). An
  import/restore restart (`importOutcome`) is not a crash. The console's
  reload keeps the Prévia (sessionStorage) and opens on the church's
  active culto (`visibleService`, consoleSetlist.js); outputs retry their first live read.
- **Selecting several** (owner 2026-10-21, mockup "Seleção múltipla", marks
  M1–M7): one model for every list, `src/lib/console/multiSelect.js` (tested)
  through `useMultiSelect` (mode "gallery": a click picks one; "air": a plain
  click clears and the list prepares as always, M1 = A), with `SelectManyBtn`
  ("Selecionar vários", never "Selecionar" alone), `RowMark` and `SelBar` from
  kx.jsx and the `is-marked` state ("Selecionar vários" stays in the
  header of the windows — the Mídia, the background library, Planejar o
  culto, the Escola, Temas —; **in the console's Biblioteca and Setlist it
  shows only while on** (owner 2026-10-28, I3 = A, reversing M2 = A
  there): a Ctrl/Shift + click or Ctrl+A turns it on (`useMultiSelect`'s
  `autoPick`), as does the row menu's "Selecionar vários" (`pickFrom`,
  that row marked), and it goes when the selection is cleared; once something is marked the SelBar shows "Selecionar todos" —
  the Bíblia's two check marks, `checks`, Ctrl+A too — beside "Limpar a
  seleção": `onAll`/`total`, Rodada P6; the Mídia's side panel has it too;
  `--sel-bg`/`--sel-ring`, the blue of
  Travado). Ctrl/Shift + click and the mode never prepare or send; Esc clears a
  console list's selection before the air (`selections`,
  selectionStore.js; keys.js ESC_ORDER "selection"), a page of THE window
  through its escRef. The Mídia page is the reference; the Biblioteca, Setlist,
  Planejar o culto, Temas, the background library (opened to manage or to choose: one library, only its footer and a tile's Usar — its menu, the double click — differ: Fechar, or Usar · Cancelar; the marks are for Excluir…, Usar takes the one chosen and names it while marks are on, owner 2026-10-23, S10 = A) and the Escola
  follow (Temas and the Escola in "air" mode: a plain click still edits or
  prepares; the library's marks get ONE question, "Excluir…" with the trash when
  a file sent there goes for good, else "Tirar dos fundos…" (`backgroundRemoval`,
  `backgroundAction` and `backgroundQuestion` in bulkDelete.js, out of the
  outputs' bundle), its Esc through the host's `escRef`); the Temas panel and the
  short settings lists stay single.
  **The KERYX package, `.keryx`** (M6 = A; Rodada O, O1-1 = A, O1-2 = C): one
  file for every kind — songs, themes, avisos, media, Escola materials — with
  what each uses (its themes, the Media rows and files it names, their
  BackgroundPref, the church's fonts by family). The rules are
  `src/lib/keryxPackage.js` (tested: `packageFor`, `openPlan`, `importSteps`,
  `rewriteRow`); the zip is `electron/keryxPackage.cjs` (manifest.json,
  items.json, media/, fonts/; `.partial` then rename; a file over 1 GB stays
  out, named in the manifest's `left`; IPC `keryx:package` export | open |
  fits | take | close; the preview server uses the same module). A package
  comes from another church, so it is untrusted: open checks an entry
  allowlist and caps (count, 1 GB a file, 16 GB in all, by the declared sizes,
  which yauzl holds the bytes to) and reads only the manifest and the rows;
  only the files the operator's choice needs are unpacked, one at a time,
  after `fits` says they fit. **Videos go through the codec rule as
  `uploadFile` does** (O11 = B): a Media row of the package whose
  `video_codec` fields say it may freeze is ✕ in the list and never taken;
  any other video is read before the copy (`read`, a byte range, and
  `readVideoCodec`) and refused there, refusalSummary's words in the toast;
  what used it comes without it. "Exportar…" (the selection bars, the multi-row and
  row menus of the Biblioteca and the Mídia; `exportItems` of `usePackages`,
  `PackageDialogs.jsx`) asks "Com os arquivos" or, for songs, "Só as letras"
  (a JSON of the lyrics and music fields alone, never the playback, marks or
  theme); Biblioteca › + › "Abrir pacote do KERYX…" or a .keryx
  picked in Importar músicas opens the list grouped by kind: ✓ novo, ! parece
  repetido (songs by `songKey`, themes by name, a file by type + title + size,
  a font face by family + weight + style) with "Trazer mesmo assim" / "Trazer
  como cópia", ✕ não abre. "Pular os repetidos" (on) governs only songs,
  avisos and materials (`SKIPPABLE`): a repeated one stays out. A repeated
  theme or file is reused by what comes in, whatever Pular says, and comes as
  a copy only from its own box (O1-2 = C). What only a skipped row used stays
  out too. Ids are always new and nothing
  is overwritten; files go into the media folder through `importMedia` (a new
  name) and every row through the store, so the sync records them. A new
  field that holds a reference to another row goes in `rewriteRow`.
- **Realtime is `keryx.entities.<Name>.subscribe(cb)`.** Returns an
  unsubscribe function — always call it in the effect cleanup. Every write
  reaches every window with the whole row, deletes included.
- **No login.** `auth.me()` is one local operator profile (`entities.User`
  maps to it whatever id is passed). Don't add features that assume
  accounts: the one sign-in is the church's Google account for the sync
  between its computers (`electron/sync.cjs`), never a person's. The profile and the church's preferences are read through
  `src/hooks/useUser.js` (`useUser`, `usePrefs`, `getPrefs`, `updateUser`;
  null = default, `src/lib/prefs/schema.js`): a preference that should ride
  a backup is a User field, never localStorage (that is for this computer:
  window sizes, the arrangement).
- **Bible text goes through `src/lib/bibleText.js`** (`getChapter`,
  `getPassage`, `searchVerses`, `searchBible` — the console's word search,
  query rules in `src/lib/bibleSearch.js`): local database, then
  **bolls.life** (owner 2026-10-20; abibliadigital, the old source, has
  answered 503 since October 2026). Every edition installs
  (`BIBLE_VERSIONS`, `install: true`; `electron/bible.cjs` `SOURCES`:
  NVI, ACF and AA from github.com/thiagobodruk/biblia, ARA, ARC, NAA, NTLH
  and KJA as bolls.life zips, and the **open editions of eBible.org**
  (owner 2026-10-20, the "Bíblias" mockup: BLIVRE porbr2018 CC BY 4.0 BR,
  NBV poronbv CC BY-SA, BPM porbrbsl domínio público, BLT porblt CC BY-SA
  — `nt: true`, só o Novo Testamento, "A BLT tem só o Novo Testamento" on
  an OT book, `missingTestament`) as their `_vpl.zip`, install only
  (eBible has no chapter endpoint); `group` publisher | open, `holder`,
  `chip`, `license` on each) and is read online while it is not, one
  chapter at a time through the main process (`online`: the bolls.life
  code, ACF as ACF11; NVI, AA and the open ones have none — bolls.life
  refuses NVI). An install is whole or nothing (`MIN_VERSES`, the BLT
  `MIN_NT_VERSES`) and replaces the edition
  (`electron/bibleWrite.cjs`: in slices, staged, then swapped book by book;
  the old one stays until the new is whole).
  **Every file is read by `electron/bibleFormats.cjs`** (tested with
  fixtures in `electron/fixtures/bibles/`): USFM (zipped or not, notes and
  cross references out), VPL ("GEN 1:1 …", any code or name), OSIS
  (containers and milestones), Zefania, MySword `.bbl.mybible` (node:sqlite
  on a temp copy), the thiagobodruk and bolls.life JSON; book codes of
  every scheme map to the 66 (`CODES`, deuterocanonicals out); e-Sword
  `.bblx` (enciphered), PDF and Word are refused with what to do
  (`REFUSE`). `cleanVerse` (there now, re-exported by bible.cjs) strips
  the source's markup (NAA's `<sup>` footnote marks go with their
  content). **An edition of the church's own** (Instalar uma edição
  própria…, `settings/OwnBibleDialog.jsx`; `createOwnInstaller` in
  bible.cjs, IPC `keryx:bible:own` read | install | remove): the file is
  read first (format, books, verses, language, Gênesis 1:1 and João 3:16),
  then installed with a name and a sigla the church gives (`siglaProblem`,
  the same in src/lib/bibleEditions.js and bible.cjs: 2–8 letters or digits, none of
  the list's, not `BKJ1611`) only once the church ticks that it may use it
  (`rights`, required); its verses are BibleVerse rows under its sigla and
  its metadata a `BibleEdition` row, both `ON_EACH_COMPUTER`; rows have
  Trocar o arquivo… (the sigla stays) and Excluir… (useConfirm). The list
  of every edition is `editionList(BibleEdition rows)` (bibleEditions.js, kept
  out of bibleBooks.js, which the outputs load; `useBibleEditions`);
  `editionPlan` treats an own edition as installed-only, and
  `biblesMissingHere` says "A BKJ é uma edição da igreja: instale-a com o
  mesmo arquivo" with no Instalar aqui. Configurações › Bíblias instaladas
  is three groups (`bibleGroups` in `src/lib/console/bibleRows.js`: Da
  igreja, Abertas · eBible.org, Com direitos da editora), each row its
  licence chip. **The open editions' credit** (b3 = sobre) is
  `editionCredit` ("Nova Bíblia Viva 2007 · Biblica, Inc. · CC BY-SA 4.0
  · eBible.org"): Configurações › Sobre lists every one installed, and the
  Bíblia's version select says it in its tooltip; the projected reference
  is unchanged. BKJ 1611 left the list: a saved `BKJ1611` reads as KJA
  (`renamedVersion`). **The BKJ comes only from the church's file**
  (2026-12-15: BV Books' text; bolls.life has the KJA, another text, and no
  open source has it): the dialog knows a BKJ file by its abbreviation,
  file or title (`knownOwnEdition` in bibleRows.js, tested; never the KJA
  nor an English King James) and proposes "Bíblia King James Fiel 1611" /
  BKJ, and installing it writes back a `BKJ1611` still stored in
  `User.bible_version`/`_2` as BKJ (`retiredPrefsPatch`). The edition the operator chose is read with
  `readChapter` (`editionPlan` in `bibleBooks.js`): installed, else
  online, and a chapter that cannot be fetched comes from an installed
  edition, said so; with none installed the message says why the internet
  failed. The browser preview reads and installs the same way
  (`scripts/preview/server.cjs` bible-online / bible-install / bible-file /
  bible-own-read / bible-own; the browser's file chooser stands in for the
  desktop's dialog). Never ask an AI for scripture, and don't fetch verses
  anywhere else. References parse with `parseReference` in
  `src/lib/bibleBooks.js`. Verse marks inside a slide's text are read with
  `src/lib/verseMarks.js` (the slide's own `marks`, else its label, else the
  numbers in sequence). Favourites and notes
  are `BibleNote` rows (`useBibleNotes`). Never bundle Bible text: the
  editions are copyrighted; churches install them (`electron/bible.cjs`).
  **Bíblias neste computador** (owner 2026-10-27, "as mais usadas,
  instaladas sozinhas", pick C of three): the first time the console opens
  on a computer never asked with no edition installed it asks which to
  download (`BibleSetupDialog.jsx`; `setupAsks`, `setupRows` in
  `src/lib/console/bibleSetup.js`, tested), the most used ones ticked —
  `DEFAULT_BIBLES` NVI, ARA, ARC, NTLH in `shared/bibleSetup.mjs` (the
  rules, tested) —, the church's own files never listed; "Baixar n
  Bíblias" records the answer and the main process downloads them in the
  background, one at a time, each whole or nothing as Baixar does
  (`electron/bibleSetup.cjs`, tested: settings.json `bibleSetup`, retried
  at launch, every 10 min while any waits, on resume and when the console
  sees the internet back; no internet ends a pass, the source answering
  wrong gives up after `MAX_TRIES` or at once for a file that is not a
  whole Bible; the end rings the bell, the console toasts
  `finishedWords`). KERYX still never takes a publisher's edition by
  itself: the click is the church's, the licence line is on the dialog.
  "Agora não" records the answer; Esc only closes it this time. Reopened
  from Bíblias instaladas › "Escolher as Bíblias…" (installed rows held
  ticked, a `setupLine` says what waits or failed, Tentar de novo); the
  answer gives this computer its version only while none was picked here by
  hand (`versionAfterSetup`, `bible_version_here`). The
  browser preview runs the same rules in the
  page (`src/api/backends/preview.js`); a smoke run never asks (main.cjs
  writes the answer first).
- **Fundos gerados** (2026-10-12): a background the screens compute, never
  a file — `background: { kind: "generator", value: <id>, gen: {...} }` in
  the live state. What the numbers are is `shared/generators.mjs`
  (`normalizeGenerator`, checked by `background.set` in the main process);
  the names, sliders and presets are `src/lib/generators.js` (the
  console's), the shaders (WebGL 1) `src/lib/generatorShaders.js`, which
  `src/components/screen/GeneratorBackground.jsx` loads with `import()`
  the first time a window draws one (the still gradient, `cssFallback` in
  `src/lib/generatorLook.js`, until then): **never import either
  statically on the outputs' path** (`generators.test.mjs` checks the
  screen folder). Drawn inside the renderer's background (moving on an
  output and on the Programa monitor, one still frame elsewhere). A new
  generator is an entry in `GENERATORS`, its body in `BODIES` (it leaves
  `v`), its id in `GENERATOR_IDS`, and a preset. **Sharp, in the screen's
  pixels** (owner 2026-12-16, after the Vidro largo showed its panes in
  steps): the canvas is the box × `devicePixelRatio`, up to 1920 wide
  (`canvasSize` in generatorCanvas.js, loaded with the shaders, tested;
  it was 960 CSS pixels, so a 1080p projector stretched every frame 2×
  and a console at 150 % 1.5×);
  a window whose frames fall under ~22 a second steps down by itself to
  75 %, then 50 % — never under the 960 of before (`tooSlow`, `QUALITY`).
  A hard switch inside a body (a pane, a row, a block, a wall picked by
  `floor()` or a branch) is filtered to the pixel: `kxFw(x)` (fwidth from
  OES_standard_derivatives, 0 without it = the hard edge of before; never
  call fwidth in a body, and only at the top level, out of a branch) and
  `kxCover`; a body on an edge sets `kxOwn` (its share of the pixel) and
  `kxOther` (the value across) and the coda mixes their COLOURS (`kxShade`;
  mixing values drew a third colour of the ramp in the seam), and a helper
  that draws one side lives in `HELPERS[id]`. Away from an edge every pixel
  is what it was: a new body with a hard edge does the same. MSAA does
  nothing here (one triangle); WebGL 2 brought no gain, so it stays WebGL 1.
  The coda dithers half a level (`kxDither`) against banding. **The worship loops**
  (owner's mockup "Fundos em loop", 2026-11-12, three rounds; in the style
  of CMG's SundayScreens, our own looks): twenty more generators (Túnel de
  luz … Grade de luz), each with the owner's numbers and colourways in
  `LOOP_PRESETS`, a ramp and two degradês among them. **Colour** (same
  day): `colors` takes 1 to 5 (a ramp, dark → light; three = the palette
  of before, exactly), and the **degradê pela tela** is `colors2` (1–5)
  with `blend` h | v | d | move — and, since 12/11 (G4 = A), **`blendPos`
  e `blendWidth`** (Posição e Largura; 0.5/0.8 = the smoothstep(0.1, 0.9)
  of before, so old saves and an older KERYX draw the same; Mover keeps
  its own window and hides the sliders) —, present only when it has colours, so a
  generator without one keeps the shape it had (an older KERYX reads the
  first three colours and drops the degradê; a new id it does not know
  is no background there). **Nuvens, Luzes, Partículas de luz and Raios
  de luz were removed for good** (owner, same day: `clouds`, `bokeh`,
  `particles`, `rays` left `GENERATOR_IDS`; a theme, culto or song that
  named one has no background, a saved live state drops it on restore).
  The console edits it in the library's Gerados (owner 2026-11-12, mockup
  "Fundos gerados · revisão 12/11", G1–G5 all A): the moving sample and
  the looks share the top row (the looks as stills, the only part that
  scrolls; presets as round dots, `presetSwatch`; **"Com letra"** on the
  sample overlays a sample slide through the real renderer), and the
  control band runs the whole width below (`GeneratorPanel.jsx`,
  `.lib-gen-ctl`: `lib-gen-row1` = colours beside the wide sliders,
  `lib-gen-row2` = Áudio-reativo and the host's `extra`, the library's
  Escurecer). **Each colour chip** (`.cp-chip`) opens the **ColorPop**
  (`src/components/console/ColorPop.jsx`: hex, the Chromium EyeDropper
  conta-gotas, the look's palette as swatches, Roda de cores… for the
  native wheel — THE colour picker; a raw `input[type=color]` only where
  it has not migrated yet) and moves by its grip (drag, ← → on it) or the
  hover arrows: the order runs dark → light along the pattern and
  normalizeGenerator preserves it. A
  theme keeps one in `background_generator` (`themeBackgroundArgs`).
  **Áudio-reativo** (`gen.audio`): the console measures the PC's output
  with its meters (`useAudioFeed`) and sends the level ~20×/s over its own
  IPC channel (`keryx:audio-level`, relayed to the other windows; never
  the live state, never the network) into `src/lib/audioLevel.js`, which
  the canvas reads each frame (`u_audio`). Screens on the network draw the
  generator still-level.
- **Files shipped with the app** (backgrounds, default logo) are in
  `resources/` and served as `/media/bundled/…`; reference them through
  `src/lib/backgrounds.js`, not by hard-coded URL.
- **Fonts ship with the app, never from the internet.** Geist (the
  console's family and every theme's "Sem serifa", `FONT_MAP.sans`) is a
  woff2 in `src/assets/fonts/` with its `@font-face` in `src/fonts.css`, so
  the console, output windows and network screens break lines alike. Don't
  add a web-font `@import`; a new font needs its file and license (OFL in
  `public/fonts/`). `src/lib/fonts.test.mjs` checks this.
  **The church's fonts** (owner 2026-10-19, Rodada HF1, mockup H3
  `pc_arquivo`): a theme's `font_family` is a KERYX key (`FONT_MAP`: sans =
  Geist, the other seven the device's fonts, "· do aparelho") or the
  **family name of a font the church brought in** — from the PC's installed
  fonts (the "Fontes do computador" dialog, `editor/LocalFontsDialog.jsx`)
  or from a font file (.ttf/.otf/.woff2/.woff). **KERYX lists the PC's
  fonts itself, as Holyrics does** (owner 2026-10-20): the main process
  reads `%WINDIR%\Fonts` and the per-user
  `%LOCALAPPDATA%\Microsoft\Windows\Fonts` (`electron/systemFonts.cjs`,
  tested; IPC `keryx:fonts` list/read, `integrations.Core.SystemFonts` /
  `SystemFontFile`; the preview server serves the same module), only the
  table directory, `name` and OS/2 of each file: a family is the Windows
  family (nameID 1, so "Segoe UI Semibold" is its own entry), a face its
  style (nameID 2), a `.ttc` collection's face is cut out into a font of
  its own when read, a face whose licence forbids embedding (fsType
  restricted) is listed but never copied, and a face is read only by an id
  from the last scan. No page uses Local Font Access: the `local-fonts`
  permission is refused everywhere (main.cjs). Either way the file is **copied into the media library**
  (`UploadFile`, as bytes) as **Media rows of category `font`, one per
  face** (Regular, Bold, Italic, Bold Italic at most; `Media.font = {
  family, weight, style, face, origin }`, `title` = the family), so it syncs
  between the church's computers like any media and `electron/server.cjs`
  serves it to every output window and network screen; every window
  declares them, once their file is here, with one `@font-face` each (`<FontFaces/>` in App.jsx,
  `src/hooks/useFonts.js`, `fontFaceCss`), and `fontStack(family)`
  (`src/lib/fonts.js`, tested — the helpers, the magic-byte `fontKind`, the
  faces' weights) is what every renderer and still draws (a copy not here
  yet draws Geist). KERYX never downloads a font; the dialog's licence line
  says the Windows and bought fonts have their own licence. Font rows are
  out of every media list (`useLibrary().media`, the Mídia, the editors'
  pickers; `isFontMedia`) and listed by `useChurchFonts()` — the picker's
  "Da igreja" group (`editor/FontPicker.jsx`: KERYX / Da igreja / Trazer,
  also `FontSelect` in the aviso and song editors) and Configurações ›
  Temas e fundos › **Fontes da igreja** (Excluir… via useConfirm, refused
  while a theme or an aviso names the family). A font dropped in the Mídia is refused
  (`mediaTypeOf` "font", `FONTS_IN_EDITOR_HINT`); a `.ttc` file picked
  with "Arquivo de fonte…" is refused by the copy (`COLLECTION_HINT`), 20 MB
  is the cap. Verificar
  says per church font whether it is copied, still coming (Baixando…) or
  gone. `useFit` re-measures on `document.fonts` `loadingdone`, so a
  font that arrives late re-fits the line.
  **A theme's size is a number** (owner 2026-10-19, Rodada HF2, mockup H3
  `numero_atalhos`: "tamanho da fonte customizável, não predefinidos"):
  `ProjectionTheme.font_size` is cqw, % of the screen's width, 1 to 12, one
  decimal, stored as a string ("4.8": the column stays text, no migration);
  the old names (xsmall…xxlarge = PP…GGG = 2.4/3/3.8/4.8/5.8/7) read as their
  number forever and are what songs and avisos still choose. One module,
  `src/lib/textSize.js` (tested): `sizeCqw` (number, "4,8", a name, "" →
  4.8), `sizeValue`, `sizePreset`, `sizeLabel` ("G", else "4,5 %"),
  `sameSize` (`isFactoryLook`/`sameLook` compare with it: "4.8" is the
  factory "large"), `lineHeightOf`. The renderer sets `--ks-size:
  <n>cqw` on `.ks-content` and `.ks-text` reads it (no `ks-<size>` class
  any more); `lineLimit` (lyricFit.js) takes a size and `{ em, spacing }`,
  `emPerChar(family, weight)` (`src/lib/console/fontMetrics.js`, a cached
  canvas measure, 0.55 while the font has not loaded) feeding the song
  editor's "fonte menor" badges from the look the song is sent with; the
  screens' hidden probe stays the truth. **The theme's typography** (all ""
  = as before, EXTRA_KEYS so it rides like the box): `font_weight`
  normal|bold (400/700; "" = the CSS 600, 500 in a passage), `font_style`
  italic, `line_height` a number 0.9–2 or the old tight|normal|loose (the
  live state takes either), `letter_spacing` em −0.1…0.5, `text_outline_px`
  0–8 (px of a 1920 screen, drawn behind the letters with `paint-order`,
  so the stroke is twice that wide) + `text_outline_color` (#rrggbb, black
  by default) — independent of `text_effect`, whose hollow `outline` is
  "Vazado" now — and `note`, the Comentário (≤ 500, never on air: the
  theme's tooltip in Temas, `themeNote`). `typography(style)` in
  deviceStyles.js (tested) turns them into the text's inline style. The
  Editor de temas edits them with `NumBox` (kx.jsx: `− [n] + unit`, 24 px,
  ↑/↓ step, Shift ×10, typing commits on Enter or blur, clamped).
  **The text bar** (Rodada P, P8-1 = A, owner 2026-10-22; `editor/TextBar.jsx`):
  one Word-like row fixed over the Editor de temas' form (its groups stay
  below) and over an element's settings in the Editor de telas — the font,
  the size (`NumBox`), N I S, "Aa ▾" (Normal / MAIÚSCULAS / Primeira
  Maiúscula), Esq./Centro/Dir./Justificado, Cor ▾, Contorno ▾ (and
  Espaçamento ▾ for an element); it speaks the theme's keys. Three keys
  came with it, EXTRA_KEYS and `STYLE_CHOICES` like the others:
  `text_decoration` underline, `text_justify` justify (the text justified,
  the box still where `text_align` puts it, so dragging the box never
  loses it; lines that end in a line break, a song's, stay as in Word) and
  `text_case` capitalize; `typography()` draws them (text_case moved there
  from the renderer). **A song's size is relative to its theme** (P8-2 = B,
  `src/lib/console/songSize.js`, tested): the song editor's Tamanho is
  −2 −1 Do tema +1 +2, kept in `Song.font_size` read as steps from G
  (`songStep`: P −2, M −1, G or "" 0, GG +1, GGG +2, PP −2 — old songs read
  lazily, nothing rewritten, and an older KERYX still draws them the same
  over a G theme; `stepValue` writes the preset). The size never makes a
  song "own" any more (`followsTheme` ignores it), and the song keeps the
  whole theme: `withThemeDefaults` fills the theme's extras (box, position,
  spacing, weight…) also under a look of its own and moves
  the theme's size by `inherit.step` (`steppedSize`, along the presets'
  ladder; 0 keeps the theme's value as it is). **Outputs load every
  module they import whole**: `defaultTheme` and `themeBackgroundArgs`
  live in `themeCore.js` (themes.js re-exports them) so themes.js and
  songSize.js stay out of the outputs' path (bundle-budget.cjs); keep it so.
- **`window.keryxDesktop.*` returns a fresh object on every access**
  (contextBridge). In a component, read it once into a ref; using it as an
  effect or callback dependency directly re-runs the effect on every render.
- **Never replace or delete the live database file from the running app**
  (Windows locks it). Importing stages a zip and swaps it in at the next
  launch, before the store opens (`archive.cjs`); a backup is a copy, never the
  file itself.
  Anything that deletes user data moves it aside instead. Tables nothing
  writes any more (ProjectionDevice, ProjectionScene, AlertMessage,
  BibleProjectionSync, BannerTemplate, ChatMessage) are kept: user data.
- **Backups carry their computer** (audit 2026-11-28, FLOW-001, the one P0:
  a new computer pointed at the pen drive wrote its empty database over the
  day's real backup). A backup is `keryx-YYYY-MM-DD-<pc_id>.db`
  (`runBackup({ owner: store.pcId })`, backup.cjs) and prunes only its own
  files; an old unnamed one (`keryx-YYYY-MM-DD.db`) is never pruned. The day's
  copy leaves the Bíblias out, kept once beside it in `keryx-biblias-<pc_id>.db`
  and put back by a restore (backupBibles.cjs; owner 2026-12-22, mark 35d = A). Choosing
  a backup folder never writes into it: when it already holds another
  computer's backups (or old unnamed ones) it asks first — "Restaurar um
  backup…" / "Usar para meus backups" / Cancelar, Cancelar the default.
  "Restaurar de um arquivo…" (Configurações › Dados) takes any `.db`
  through `archive.stageRestore` like the list does, the media copy beside
  it (`<folder>/media`), the day from its name, never a file inside the data
  folder. The panel's count and "último" are this computer's (and the old
  unnamed ones); the restore list says "de outro computador". A failed
  backup is a bell warning until a backup works (`backup-failed`), and the
  fallback note ("Backup salvo na pasta padrão") comes back unread on every
  fallback and goes when the folder is back.
- **The audit's Round 0 rules** (2026-11-28): a held key never repeats B, L,
  C, R, 1 to 9, Esc, Enter or Space — ←/→ repeat one step per 250 ms, ↑/↓ freely
  (`allowsLiveActionRepeat` in liveKeys.js; the console, /Janela and every
  output window). A click that only prepares a Setlist row never scrolls the
  list (it moved another row under the second click of a double click): the
  list follows the air, and with nothing on air the prepared row, never
  within 400 ms of a press in it (`mayKeepInViewAfterPointer`). The Bíblia's
  quick jump starts from a Tab-focused tab, button or cell too (L and C there
  start Lucas and Colossenses, never the Logo or Limpar), never over a menu,
  a question or a dialog; a select keeps C-03. A picture on the projector
  fills the screen, contained, with no caption (LiveMediaView; the legacy
  `show_item_title` shrank it to 85 % and titled it). Only a progress segment
  fills green (`.kl-seg > .kl-fill`: the page root is `.kl-fill` too, and the
  unscoped rule painted the whole Palco and Pastor). A Setlist item is built
  from the library's decorated rows (`useBuildStage` with `songs`/`media`),
  so a Mídia file that is gone is refused there as in the Biblioteca (a song
  is never refused for its playback), and so is an aviso whose picture or clip is
  gone (noticeFiles.js; owner 2026-12-22, mark 35b = A). An output whose renderer restarted 3
  times in a minute, or whose page throws while drawing (screenGuard.js), is
  "Falhou" (`outputs.markFailed`, state "failed": the card's Reabrir opens a
  new window). A YouTube player that never starts is
  refused after 15 s by ONE window, `watchStart` (the sound engine; the
  Projeção in the browser preview): every window has its own iframe, and a
  slow one never takes the video off the others; a stall after it started is
  never refused. The phone's "Telas travadas" banner unlocks where it is
  (held), and its Travado chip opens Telas. The editors' Excluir… (song,
  aviso, material, a theme's everywhere) is `deleteSeveral`, the Biblioteca's
  question (`deleteRows` in src/lib/console/deleteRows.js): it says
  which Setlists and modelos de culto use the row and takes those items out,
  always with the row's own id. Planejar o culto searches without accents, says when the list
  is cut at 30, has Trocar música… (row menu and details: the item keeps its
  slot, singer, notes and Ao terminar; every way the adder closes forgets the
  pending swap) and Nova música (the song, once saved, enters that culto); a
  template or a copy asks before appending to a setlist that has items.
  **Adicionar rápido** (owner 2026-11-30, the audit's card = Trazer;
  `quickAddKind` in src/lib/console/plannerAdd.js, tested): one field over
  the setlist reads a song's own title first (so "Salmo 91" the song is a
  song; two with that title open the search), then a YouTube link (the Mídia's checked dialog, prefilled, the row
  then put in that culto), a pasted lyric (Nova música with it as the draft,
  never a text item), a reference, a duration (a timer) and else searches
  the songs. **A new item lands after the item opened** (`insertionIndex`),
  then after the one just added, so adds in a row keep their order; nothing
  open = the end; the adder says "depois de …". **One place to add**
  (owner 2026-12-08, mockup "Auditoria de layout 08/12" round 2, J2 = A;
  audit L17: the quick field on top and a bar of nine buttons under the
  list, two rows on a notebook): the button beside the field adds what was
  typed, and empty it is "Adicionar ▾" (`.pl-add-btn`), the menu of the
  nine kinds; the kind's form opens right under the field, flat over the
  list (no bar under the list any more; the smoke clicks Adicionar › Seção).
  A menu opened from a button by the keyboard opens under the button
  (`menuRequest`, ContextMenu.jsx). The
  Mídia's row menu and side panel have "Adicionar à setlist". Closing
  Novidades by Esc or the scrim counts as seen.
- **Mensagem ao palco** (owner 2026-11-30, the audit's card = Trazer): the
  live state's `stage` (`stage.set { text ≤ 80, minutes? 1–120, flash? }`,
  `stage.clear`; both in WHILE_LOCKED: not the audience's; Esc and Limpar
  leave it; a restart drops it). Only the Palco, the Pastor and the Púlpito phone draw it
  (LayoutRenderer's `stage`, StageView/PastorView pass it; PulpitView on top): a light strip
  under the top band that the lyrics make room for, as the Aviso rápido's
  `alertDock` — any design, the church's saved ones included —, the
  countdown and then "+0:12" in red (`stageCue` in shared/live-state.mjs,
  tested), pulsing its first 3 s. Sent from Ferramentas › Avisos › Para o palco,
  Ferramentas › Mensagem ao palco… and the phone's Mais › Palco (remote
  actions `stageCue`/`stageClear`, cap `stage`, T; never the Equipe). It
  rides the live state the network screens read, so a Palco TV on the
  network shows it too. **The Palco's "Aguardando projeção"** shows only
  with the screen empty (`when: "blank"`, "Com a tela vazia"; `idle` is now
  called "Sem letra nem timer"); with a picture, an aviso or Tela preta on
  air the big clock has what is on air under it (`air_title`); a saved Palco
  design gets it on read (`upgradeDesign`).
- **Network screens** (`electron/lan.cjs`) see only the pages in
  `NETWORK_SCREENS` and read only the entities of `SCREEN_ENTITIES` (a page
  that needs another adds it there). Turned on for the first time they come with
  a PIN (owner 2026-12-22, mark 35c = A). A page added there must
  work from the database and the live state alone, on a browser of 2023 on
  (Chrome 111, Safari 16.4): an older one is "Conectada · navegador antigo" in the
  console, and says so on its own screen, in place of the page, when it cannot draw
  it — neither for the Transmissão in OBS (`electron/oldBrowser.cjs`; owner
  2026-12-22, mark 12 = A). They load their pages
  from the built `dist/`, never from Vite, even under `desktop:dev`: a
  phone showing an old /Remote means a stale `dist/` (the 23/10 Equipe
  test), not a bug. `desktop:dev` now rebuilds it when a file under `src/`
  or `shared/` is newer than `dist/index.html` (`scripts/dist-stale.cjs`,
  tested; `KERYX_SKIP_BUILD=1` only warns); a hand-run `vite` or a
  Vite-only preview does not, so `npm run build` first.
  The one thing on the
  network that changes what is on air is the **controle remoto**
  (`/Remote`, a phone): off by default, behind its own code (never
  optional, separate from the screens' PIN), it posts commands from a
  closed list (`REMOTE_ACTIONS`, `remoteCommand`) that main relays to the
  console (`keryx:remote`), which runs them as its own keys would — never
  a direct write to the store or the live state from the network, but for one
  exception (owner 2026-12-22, mark 4 = A): with the console down, main runs the
  Controle's Encerrar, Tela preta, Logo, Limpar, Tirar o aviso and Travar itself
  and refuses the rest at once (`electron/remoteRelay.cjs`). **Its
  protocol is `shared/remoteProtocol.json`** (version 2, Rodada G6; the
  server, the console's runner and the phone all code against it, and
  `shared/remoteProtocol.test.mjs` checks it against `REMOTE_ACTIONS` and
  `WHILE_LOCKED`): `POST /api/remote { v: 2, action, args }` (no `v` = a
  version 1 page, which keeps working), at most 4 kB; each action's `args`
  schema (enum, int[min,max], bool, id, str[max] trimmed; unknown keys
  dropped), its `kind` — R reads (no log, no lock check), S puts on air
  (423 while locked; = `!WHILE_LOCKED.has(op)` for its `ops`), T takes
  off (works locked) —, its pt-BR `label`, its `cap` (state's `caps`
  gate the phone's sections) and its `result`; the refusal `codes`
  (locked, nothing, not_found, missing, syncing, blocked, busy, rate) and
  the pt-BR `messages`; timeouts 3 s (8 s for `limits.slowActions`: bible*, setlist.add; 504 = outcome
  unknown, never retried). The live state reaches the phone over SSE,
  what only the console knows through `state` (built per request; the v1
  names stay, the smoke reads `items` and `serviceId`) and `library`.
  Additive only: never rename or retype a field; a changed `app` reloads
  the page; an unknown action is 400 and the phone says "Atualize o
  KERYX no computador". A new action is an entry in the JSON first.
  **The Equipe** (Rodada Q, PR1; S6 = A, S8 = A): a third code beside the
  screens' PIN and the controle remoto's (`network.team` in the electron
  settings, the same shape as `network.remote`, off by default, never equal
  to the remote's). Both codes sign in on the same page and the code decides
  the role (its own cookie `keryx_team`; signing in with one clears the
  other's). **KERYX no celular** (owner 2026-10-27, marks: that name, "A ·
  uma tela", main switch + one per code): **Configurações › Conexões** has
  ONE group for both (`PhonesBlock.jsx`, `rede.celular`; `phonesSummary`;
  owner 2026-12-08, mockup "Auditoria de layout 08/12", I4 = A: it was a
  group of Telas na rede, where nobody looking for "conectar o celular" went
  — Telas na rede is the screens alone now, and Ferramentas › Conexões ›
  KERYX no celular opens Conexões):
  the switch "Celulares" (`network.phones.enabled`, `setPhones`; never set =
  on, so the doors decide as before; shown on only while a door is open; on
  with none open opens both; off signs every phone out and keeps each
  door's code, key and switch; opening a door turns it on), one address and
  QR, then the Controle's and the Equipe's cards side by side, each with its
  switch, code (Mostrar / Trocar) and Conectados. A door is open only under
  the main switch (`doorOn` in lan.cjs). The phone's sign-in
  (`codePage`, no script) shows Controle | Equipe — only the open doors,
  nothing chosen at first unless `?role=` or the `keryx_side` cookie (the
  side entered by last: a preference, never a permission) — then "Código do
  controle" / "Código da equipe"; the form posts `role` and the server
  checks the code against THAT side alone (the other's code there is a
  wrong code and counts toward the same lockout); no `role` = either code,
  as before. `team` runs only the actions marked `team: true` (with
  `teamArgs`, the only values it may give, and `teamNeeds`, the args it
  must also give: `library` only as the songs or, Rodada Q S15, the Mídia's
  videos and audios — `tab: media` with `kind` video | audio, never without
  a kind, never images, PDFs, avisos or the Escola) — `state` (the reduced `teamState`),
  `library`, `bibleFind`, `songText`, `requests`, `chat.send`,
  `request.send` — checked by `remoteCommand(body, role)` in lan.cjs (403
  `forbidden`) and again by the runner (`remoteRoleAllows`); the Controle
  never runs the `requests` cap and gets `plan` (`setlist.add`: a song,
  media or material through `addStageToSetlist(…, { silent })`, a passage
  only with its verses through `addPassage`). The chat and song requests
  are `ServiceMessage` rows of the culto (synced; `sender`, not `from`;
  never the legacy ChatMessage; `side` team | operator — "" = team, rows of
  before —, S12/S14), made quietly (the console's toast comes from the rows), a link only YouTube's rebuilt from its id
  (`youtubeLink`), the same message within 30 s returning the row made, 3
  in a row then one every 2 s per address (`gate.message`); an Equipe
  phone's event stream hears ServiceMessage changes too. In the preview a
  cookie `keryx_role=team` makes the /Remote tab the Equipe's.
  **The console's Pedidos and Chat tabs** (PR2; the owner's mockups, S6 = A,
  S8 = A, S12 = B, S14 = A; `PedidosTab.jsx`, `ChatTab.jsx`, pure rules in
  `src/lib/console/pedidos.js`, tested): the culto's rows
  (`useServiceMessages`) oldest first, the newest at the bottom, each tab
  its own kind (`pedidosOf`, `chatOf`). **The Chat** is a conversation
  both ways: the operator's bubbles on the right, neutral with a ring
  (owner 2026-11-30, quadro 5 = C: gold only for selecionado and "algo
  novo"; they were gold), the
  Equipe's on the left, "who · hh:mm" over each (`chatHead`), the composer
  fixed at the bottom (Enter sends). **What the operator writes goes through
  the store, never a network action**: Console.jsx's `writeMessage`
  (`ensureService`, then `ServiceMessage.create`) with the fields of
  `operatorChat` (`side: "operator"`, sender "Operador"); the phones
  read it with their next `requests`. A pedido is a
  card "<singer> canta <song>" with its note, every text drawn as plain
  text (it came from a phone). **Novo pedido is the (+) of the pane's
  header** (owner 2026-12-26; of 2026-11-10 it stays beside the eye of
  Ferramentas, only while Pedidos is checked there): it opens Pedidos with
  the form in its place; another tab closes it — Quem canta, O louvor
  typed or picked (`pickRows`, `PICK_TABS`: Letras · Vídeos · Áudios),
  **Link do YouTube** (optional, as the phone's sheet: kept only as the URL
  rebuilt from its id, `youtubeLink` in youtubeLinks.js; another link is an
  error; with only a link the louvor is YouTube's title, `youtubeTitle`,
  else "Vídeo do YouTube"), Observação, "Anotar pedido" · Cancelar,
  `operatorPedido`; the card says
  "Anotado por você". Beside it, **"Quem canta…"** on a Setlist row's right
  click (one row or every row marked; "Tirar quem canta" clears it;
  Rundown.jsx, `ServiceItem.requested_by`) sets who sings an item already in
  the Setlist; the tag on the row and the Equipe's Setlist say it.
  **O louvor is a song, a video or an audio** (owner 2026-10-24, S15 = A,
  "um campo só, com abas Letras · Vídeos · Áudios", on the phone's pedido
  sheet and in the console's Novo pedido); images, PDFs, fonts and backgrounds never count
  (`pedidoMediaKind`). The row keeps `ServiceMessage.mediaId` beside
  `songId` (never both; the runner drops one the Mídia does not have as a
  video or an audio, keeping the typed name). Its card wears the file's glyph
  (`mediaIcon`; a song the `music` one), a "vídeo" / "áudio" tag
  (`pedidoMediaTag`) and "arquivo não encontrado" / "baixando…"
  (`pedidoMediaWarn`); Pôr na prévia is `stageFromMedia` and Setlist the
  Biblioteca's own add (`addStageToSetlist(…, { extra })`, who sings
  kept). Its card says "Anotado por você"
  with an "operador" badge and a ring (`pedidoBy`; neutral since 2026-11-30), the same actions,
  and the Equipe sees it as "Anotado pelo operador". **A card is two lines**
  (owner 2026-10-28, C1 = A; a video wears its still or YouTube cover at
  the left, as tall as the two lines, never taller: `pedidoThumb`, owner
  2026-11-10): the glyph, "X canta Y", its badges and the
  hour; then who noted it and the note, cut with "…" (whole in the
  tooltip), beside the actions as glyphs (`prev`, +, ✓, the trash; the
  names in their tooltips); in a column under 340 px the hour is only in the
  tooltip and "fora da biblioteca" puts the words on a third line
  (`@container ped`). A card's actions are
  always on screen: Pôr na prévia and Setlist when the song is the console's
  (`mediaOfPedido` first, then `songOfPedido`: its songId, else the title folded) — **the Setlist item
  keeps who sings** (S13 = A, `pedidoItem`: `ServiceItem.requested_by`
  and the note as its `notes`; the Setlist and the planner rows wear a
  neutral tag (gold until 2026-11-30, quadro 5 = C) with the `user` glyph, `SingerTag` in kx.jsx, **always whole**
  (owner 2026-10-28: it never compacts; the title gives way with its "…"); Planejar o culto edits it as "Quem canta" (the tag's tooltip too);
  the culto's PDF prints "· pedido de <nome>" after the title; the Equipe's
  Setlist shows it, `teamState` items' `singer`) —, else "não está na
  biblioteca" and
  Procurar a letra… (LyricsSearch opens with the song, `initial`);
  Atendido (`status` done, the card dims, the toast has Desfazer);
  Excluir… via useConfirm. A YouTube link shows its cover with Pôr na
  prévia and Adicionar à Mídia (`mediaFromYouTube`): nothing enters the
  Mídia by itself. Once the Mídia has that video (saved, or downloaded:
  its `source_url`) the card IS that row (`mediaOfPedido` by the video's
  id, the downloaded copy first; owner 2026-11-10), so it plays the file,
  and a refused link says so (`linkNote`); the refusal's toast offers
  Baixar para a Mídia for any link, saving it first (`useYouTubeRefused`). The toast is `usePedidos` (Console.jsx only, never
  /Janela): a row sent within 2 min (`FRESH_MS`) whose id this window has
  not said (sessionStorage, so a reload never repeats one) says "Pedido de
  <nome>: <louvor>" / "<nome>: <the message>" with Ver (it opens
  the pane on that row's tab; none for a message of a GERAR culto that is not
  near: nowhere to open it), never for what the operator wrote nor while
  that tab is open on screen; nothing goes to the bell. **Pedidos e chat live under the
  Setlist** (owner 2026-12-26, "Pode construir", mockup page 3; it took the
  place of `showTab`, "veja em Ver", the gold dot on Ver and the bell's
  notes): the balloon beside the cloud (`TeamBalloon` in TopBar.jsx: the
  `chat` glyph, the number not seen, the notice's ring of 2 px), the notice's
  Ver and Culto › Pedidos/Chat da equipe open `TeamPane.jsx` in the lower
  part of the Setlist's own area. `SetlistColumn.jsx` wraps the Setlist's
  panel with a splitter and the pane: **never fitDock's business**, so the
  arrangement does not move and nothing is covered; it is always rendered, so
  the Setlist never mounts again. `teamPane.js` (tested) decides: `teamFit`
  below, or beside a low and wide Setlist, or in its place where a dock the
  operator made leaves under ~296 px; `foldForTeam` folds Camadas, then Temas,
  when the area is short (they stay folded; never a fold that would leave the
  pane over the list all the same, nor one that joins the Setlist to other
  panels' tabs), and `openTeamLayout` brings the Setlist forward in the dock as
  it is AFTER the folds; `layout.teamH`/`teamW`, this
  computer's, a double click restores. It opens by a click only, never by a
  message, and never takes the keyboard; editing the arrangement hides it;
  folding or detaching the Setlist closes it. **Where it opens** (`teamHost`):
  the Setlist's own window while it has one, under the Texto in the Bíblia,
  else under the Setlist; Ctrl+B keeps it open, its tab and what was being
  typed, and the balloon never leaves the Bíblia. **Esc knows nothing of it**: in
  its field it leaves the field, anywhere else it ends the projection. The
  chat's field while empty gives ← → PageUp PageDown back to what is on air
  (`emptyFieldStep`), and its Enter never sends the Prévia. A card dragged
  into a slot of the Setlist keeps who sings and the note. **Seen** = the
  pane, or Ferramentas, with that tab in front and no window over it; in the
  Setlist's window also only while that window has the focus or the pointer (a
  covered one reads as visible). Each tab's dot (`dot` on a TabRow tab, `.kx-tc-dot`
  after the name, the brand's gold) is a row of the Equipe newer than the
  last one seen with that tab open (localStorage
  `keryx.console.pedidos.seen` / `keryx.console.chat.seen`).
  `remoteCommand` (lan.cjs) checks every command against it; a phone
  signed in only with the remote's code (the screens have a PIN it does
  not have) reads only `/api/live`, `/media`, `User` `get` and its own
  event stream (User, live and `hb` frames; `/api/screens` is 401); taps
  past a burst of 10 / 8 a second, or 4 waiting per phone (8 in all), get
  429/503 (`createRemoteGate`); `setlist.autoplay { on }` (T) is the Setlist's
  "Avançar sozinho" and `state.autoplay` its value (Rodada N2); every stream gets an `hb` every 10 s
  (`connection.lastEventAt()` in network.js) and is dropped after 10 s with
  over 256 kB unread, or at 16 MB; reads are never logged. Under `npm run dev` the `/Remote` tab
  works too: `scripts/preview/server.cjs` checks its commands the same
  way and hands them to the console tab that listened last
  (`remote.onCommand` in preview.js). **The console's side** (Rodada G6
  PR2b) is `createRemoteRunner` in `src/lib/console/remoteRunner.js`
  (pure, tested; one handler per action, `remoteProtocol.test` checks the
  list), mounted by `useRemote` (`src/components/console/useRemote.js`,
  one line in Console.jsx): it reads the console's lists through a ref and
  what is on air from `keryx.live.real()` (never the training's copy), refuses in the order 423 →
  404 → 409 with the contract's codes, runs writes one at a time in each of
  three lines (`LINE_OF`: the air, the Setlist, the messages; Tela
  preta, Logo, Limpar, Tirar, Encerrar, Tirar o aviso and Travar never
  wait: `EMERGENCY`) and says on the console what the phone did ("Celular:
  …"; only a send, the Setlist, an aviso rápido and Travar). Its pure
  parts are `src/lib/console/remote.js` (`remoteState` v2, `libraryPage`,
  `refFromArgs`, the kinds) and a reference typed by hand reads through
  `referenceFrom` (quickRef.js: "jo 3 16" and "Jo 3:16" alike, a chapter
  alone too — the palette uses it as well). A remote send is
  `send(stage, { keepPrev: true, why })` (useConsole): the operator's
  Prévia stays unless it is that item, and the refusal comes back with
  its code (`sendBlock`, src/lib/console/sendBlock.js). **The phone's
  page** (Rodada G6 PR3, the owner's picks of 17/10) is `src/pages/RemoteView.jsx` +
  `src/components/network/remote/` (styles `remote.css`; what it shows is
  `src/lib/network/remoteView.js`, tested): **the sections are a tab bar at
  the bottom, the same for the Controle and the Equipe** (owner 2026-11-08,
  mockup "KERYX no celular · mais simples", N1 = A — reverses the ☰ of the
  07/11 vistoria; `TabBar` in remote/parts.jsx, a rail in landscape), each
  section kept mounted once seen and hidden while another shows (`.rm-sect`:
  the Biblioteca's search and the Bíblia's marks survive a tab switch), a section only when `state.caps` has its cap
  (a v1 console: `isV1`), only the control pressed busy, S actions off
  while locked or stale (25 s without a frame), T always on; new items are
  picked, then sent from **one send bar, the dock's first row** (owner
  2026-11-08, "mais simples" N3 = A: the Biblioteca, the Bíblia and the
  Setlist put it in the dock's slot — `SendSlot`/`SendBar` in remote/parts.jsx,
  a portal —, the "no ar" line giving way while it is there, × undoing the
  pick); Encerrar and Destravar are held. **What is on air is controlled
  from the page you are on** (N7 = A): the Biblioteca shows the song on air
  (`kind` lyrics) as a row and its slides right there (`AirSlides.jsx`, a tap
  = `goto`, opened by itself after this phone sends a song); the Bíblia's
  chapter on air marks its verse on air and the next (`bibleOnAir`, from the
  slides' "v. 14" labels; a tap = `goto`; marking verses is for a chapter not
  on air); the dock's arrows name the verses (`arrowLabels`); **No ar is the
  Presenter**: the slide on air big on a stage, the next under it, big
  Anterior | Próximo (the dock's arrows give way, `.rm.is-presenter`),
  "Slides" for every card, then the Setlist strip. **The Controle's five tabs** (the redesign, owner
  2026-10-28, mockup "Celular · redesign", M1–M6 = A; it replaced Rodada
  Q's Ao vivo and No ar bar): **Biblioteca** (where the phone opens and
  stays after a send — `MediaTab.jsx`, the search then the chips),
  **No ar** (the old Apresentar, N1; `PresentTab.jsx`: every slide of the item on air as a
  big card, `presentRows`, the one on air kept in view, green (grey,
  "… nas telas", while something covers it: `coverOf`), the next
  with the grey ring, a tap = `goto`; the letra automática, a timer on air
  and the **Setlist strip**, Item anterior | Próximo item in SETLIST order
  as the console's Setlist footer (vistoria 2026-11-07, P1 = A;
  `setlistStrip`, `state.prevItemId` — additive; an older console's Voltar
  stands in); with no slides on air (a video, an audio: P2 = A) the
  Setlist fills the page around the item on air, a tap picks and the
  strip's gold side sends; with nothing on air, the strip and Abrir a
  Biblioteca), Bíblia, Setlist, Mais — never a chat tab (that is
  the Equipe's). **Tela preta, Logo, Limpar and Travar telas are the
  header's Telas button** (N2 = A; `.rm-telas`, a bottom sheet,
  `TelasSheet.jsx`, lazy; two taps from any section). **Mais keeps only the
  rare** (N6 = A): Enviar (Aviso, Timer — the slides are No ar's), Na tela
  (the layers), Este celular (its name when paired, Travar toques, Manter a
  tela ligada, Entrar como Equipe…), Sobre (the version, Atualizar,
  Adicionar à tela inicial). Every target is at least 44 px (48 where the
  thumb works) and text at least 12 px (remote.css). **The controls
  are the dock at the bottom of every section while something is on air**
  (`ControlDock.jsx`, vistoria 2026-11-07, D1/D2 = A; no fold, no sheet of
  controls): lyrics or a passage — what is on air (`nowBarInfo`, a tap
  opens Apresentar) · "Player ▸" when a sound plays too · Encerrar, then
  Anterior | Próximo across the whole width; a video or an audio — ⏯ · the
  title and its progress · "Letra ▸" · Encerrar, then **the player's rows in
  the dock, no sheet** (N5 = A): ⏮ ↺10 ⏯ 10↻ ⏭ with their words, and the
  eye, the volume and mute (`dockModes`: Player by itself
  when only something plays, the operator's pick kept while it means
  something). After this phone's Encerrar the dock stays for its Desfazer.
  **Glass on what floats** (N10 = A): the header, the dock, the tab bar and
  the sheets are translucent with a blur; in portrait the dock and the tab
  bar float over the lists, which pad by their heights (`--rm-tabs`,
  `--rm-dock`, `useBottomBars` in parts.jsx); lists and text stay solid; a
  device that reduces transparency or a browser without backdrop-filter
  gets the solid ground; landscape keeps its rail in the flow.
  **The phone shows no toast for what went well** (vistoria 2026-11-07:
  "Próximo slide." covered the controls): only refusals, "Projeção
  encerrada" and the hold hint, right above the dock (`Toast docked`,
  `.rm-dockwrap`); "+ Setlist" says "Na setlist" on its own button. The
  console says only what a phone put on air or in the Setlist, an aviso
  rápido and Travar ("Celular: enviou …"); every other handler of
  remoteRunner.js is `quiet`. **The Setlist drags** (S1 = A): each row's
  grip (pointer events; ↑/↓ on a focused grip) runs `setlist.move { itemId,
  to }` (T, cap `plan`, the index the row ends at; `moveToIndex` in
  dropOrder.js, tested; the console renumbers as the Setlist panel does,
  `moveItem` in useRemote.js), the order held on the phone until the next
  `state`; its header's + (S2 = A) opens "Adicionar à setlist" (Músicas ·
  Vídeos · Áudios over `library`, `setlist.add`; Passagem da Bíblia… opens
  the Bíblia, whose + Setlist adds the verses marked).
  **Encerrar has four states** (`endState`, tested): off with nothing on
  air, a red outline on air (held 1,5 s; a short tap says "Segure para
  encerrar tudo."), the fill while held, and for 8 s after this phone ended
  it is "Desfazer 8" counting down (the toast no longer carries it). **The
  Bíblia** reads the chapter verse by verse (`bibleFind` with `whole`: the
  chapter's `verses`, each ≤ `limits.verseText`, ≤ `limits.chapterText` in
  all; `verseRows`, `chapterArgs`) — a tap marks one, another makes the
  range (gold, selecionado) — with **its bar on top**, under the header
  (N4 = A: "Mateus 5 ▾" — book and chapter in one —, Versão ▾ and the lupa;
  the empty page starts on Escrever a referência), each opening "Escolher a passagem"
  (the reference typed, or books → chapters, eight cells across, Livro |
  Capítulo a `.rm-seg.is-sheet` segment); an older
  console sends no `verses` and the phone falls back to the prose and the
  number grid. The Biblioteca keeps its search and chips still and scrolls
  only the list (`rm-main is-split`: `rm-fix`, `rm-scroll` — the paging
  sentinel's `root` —, `rm-foot`). **+ Setlist** beside Enviar ao ar in the
  Biblioteca (`addToSetlistArgs`: never an aviso) and the Bíblia
  (`biblePlanArgs`: only with verses) runs `setlist.add`, shown only with
  the `plan` cap; it is T, so a row can be picked for it while locked. Only
  the dock is in the page's first load: every tab, the Biblioteca included,
  is a lazy chunk (the outputs' budget: with the Biblioteca in it, CI
  measured /Remote at 400.0 kB). The smoke opens on "Biblioteca", reads
  the sections from the tab bar (`.rm-tabs .rm-tab`), then presses Tela
  preta in the Telas sheet (`.rm-telas`, `.rm-screen`). **The Equipe's page** (Rodada Q PR4, the owner's mockup, S8 = A)
  is the same `/Remote` signed in with the Equipe's code: `state.role`
  "team" draws `remote/EquipeView.jsx` (a lazy chunk) instead (`roleOf`;
  the role last seen kept in localStorage `keryx.remote.role`, so a reload
  draws the right page at once; a phone that never had an answer waits
  1.5 s for one, then draws the Controle). **Three tabs** (`TEAM_TABS`,
  `tabsFor(state, "team")`; owner 2026-11-08, N8 = A): **Chat**, Biblioteca
  (the old Músicas), Setlist — no Bíblia; on top a strip with no
  buttons, "No ar · título · 3/9 · só leitura" (`teamStrip`; Atualizar only while
  the computer does not answer), never the
  dock. **The Chat is one conversation with the pedidos inside** (N8; was
  the Pedidos | Chat switch of S12): `threadRows` merges the two kinds by
  time, each pedido a card with its state, "♪ Pedir" (`.rm-pedir`) beside the
  message field opens the pedido sheet, a pedido sent from the Biblioteca or
  the Setlist brings the phone to the Chat; one gold dot on the Chat tab
  (`hasUnseen` of both kinds against `keryx.remote.seen`). The console
  keeps its Pedidos and Chat tabs apart. Each kind is still the culto's `requests` page of its kind
  (asked at once, every 15 s, the chat every 5 s while it is open —
  `requestsEvery` — and after a send; `messageRows`: this phone's own on
  the right as "Você", the operator's on the left in gold as "Operador", a
  pedido's "Pedido de X" / "Você pediu" / "Anotado pelo operador" and its
  "✓ Atendido"), with the composer (`chatArgs`: a YouTube link alone goes as "Vídeo do
  YouTube"); the "Pedido de louvor" sheet (Quem canta, O louvor typed or "Escolher da
  biblioteca" — Letras · Vídeos · Áudios, S15 = A, `PICK_CHIPS`, a video or
  an audio sent as `mediaId` —, the link, Observação; `pedidoArgs`, the
  contract's limits; each pedido wears its glyph, `pedidoGlyph` from the
  `requests` row's `media`);
  the sender's name is asked once and kept (`keryx.remote.name`, ≤ 40).
  **A message reaches the phone at once** (owner 2026-10-30): the Equipe's
  page reads Pedidos and Chat again when the event stream brings a
  ServiceMessage change (`useRequests`); the 5/15 s poll is the fallback.
  **A phone can be paired by QR** (owner 2026-11-08, mockup "KERYX no
  celular · parear por QR", M1–M5 = A; as in Holyrics, no PWA and no APK —
  a real PWA needs HTTPS on the LAN): each door card lists its **Aparelhos**
  (green dot while connected now, "visto há 2 dias", ⋯ / right click
  Renomear and Desconectar… via useConfirm), "Pelo código · n" for the phones
  that typed it, and **Conectar um aparelho…** (`PairDialog.jsx`: a QR of
  `<address>/lan/pair?t=<ticket>`, one phone, 5 minutes, waiting / conectado
  / expirou). The rules are `electron/phoneDevices.cjs` (tested): tickets in
  memory only; a device `{ id, role, name, hash, createdAt, lastSeen, agent }`
  in settings.json `network.devices` (this computer's, never synced), only the
  sha256 of its key kept, the key in the cookie `keryx_dev=<id>.<key>`
  (400 days, HttpOnly, Lax); lastSeen saved at most every 10 min; 180 days
  unseen leaves by itself (M2), 30 at most. **GET /lan/pair never spends the
  ticket** (WhatsApp and the camera open links by themselves): only the page's
  Conectar (POST, the phone's name, M4) does. **The invite link** (owner
  2026-11-08, N9 = A): the dialog's "Enviar pelo WhatsApp" (wa.me, the
  system's browser) and "Copiar link" make a new ticket each, valid **24 h**
  for one phone (`ticket(role, { invite: true })`, `pairStart({ invite })`),
  kept only as its hash in settings.json `network.invites` (20 at most) so
  it outlives a restart; the message names the side, the church Wi-Fi and
  until when (`inviteText` in src/lib/console/phoneDevices.js, tested). `whoOf` in lan.cjs: a code
  cookie first (Entrar como Equipe… keeps the pairing underneath), then the
  paired phone, only while its door is open — the same role, the same limits.
  **Trocar o código keeps the paired phones** (M1; only who typed it leaves);
  Desconectar todos removes them too; the main switch or a door off keeps
  them. Network ops `pairStart`/`pairStatus`/`pairCancel`/`renameDevice`/
  `removeDevice`; `info().devices` (never a hash). A paired phone's `state`
  carries `device: { name }` (M5), shown in Mais. Typing the code stays (M3).
  The browser preview fakes it with localStorage `keryx.preview.phones` = "1"
  (`src/api/backends/previewPhones.js`).
  **The Púlpito** (owner 2026-11-30, mockup "Ensaiar, checklist, monitores,
  Púlpito e Bíblia", quadro 4 = C): the preacher's phone, with NO code of its
  own — the Controle card's Conectar um aparelho… asks Controle | Púlpito
  (`PairDialog.jsx`), and the QR pairs a device of role `pulpit`
  (`phoneDevices.cjs` ROLES), listed in the Controle's Aparelhos as
  "Púlpito · …" (`doorOf` in src/lib/console/phoneDevices.js) and gone with
  its Desconectar todos. It lives under the Controle's door (`roleOn` in
  lan.cjs: the Controle off = the Púlpito out). Its role runs only the
  actions the contract marks `pulpit: true` — `state` (`pulpitState`: role
  and `pulpitCaps`, nothing of the Setlist, library or Bíblia) and `next` /
  `prev`, the slides of the item on air — checked by `roleAllows` in lan.cjs
  and again by the runner (`remoteRoleAllows`; main hands the console the role as lan.cjs found it, `relayRole` — never narrowed to team | control, or the Púlpito drew the Controle's page); every other action is 403.
  Its page (`remote/PulpitView.jsx`, a lazy chunk; `roleOf` "pulpit") draws
  from the live state: the slide on air big, its place, "Próximo: …", the
  stage message on top (`stageCue`), Tela preta / Logo / Texto oculto said, Anterior |
  Próximo at the thumb (a Bluetooth clicker's ←/→ PageUp/PageDown too),
  Manter a tela ligada (`pulpitView` in remoteView.js, tested). In the
  preview a cookie `keryx_role=pulpit` makes the /Remote tab the Púlpito's. An address that changes (another IP)
  means scanning again: the card says to reserve the PC's IP in the router.
  **Each side has a way to the other** (C = A, `SWAP_TO` in remoteView.js):
  Controle › Mais "Entrar como Equipe…", the Equipe's strip "Controle…",
  both the sign-in page on that side, which asks for that side's code (a
  phone paired by QR as that side goes straight back).
  **KERYX no celular warns when the firewall blocks** (F = A,
  `electron/firewall.cjs`, tested: the active networks' categories against
  this program's inbound rules, read with PowerShell, the path in the
  environment; network ops `firewall`/`allowFirewall`): an amber line under
  the QR with "Liberar no firewall…" (one elevated PowerShell step
  that makes the KERYX rule, then removes this program's Block rules: private,
  public and domain, only on that click; Windows asks for the password) and
  the manual steps (30/10: the Wi-Fi was Private and KERYX was allowed only
  on Public).
  Músicas is Letras · Vídeos · Áudios (owner 2026-10-28, M6; `PICK_CHIPS`,
  the Mídia's videos and audios with their still and length — `library`
  with `kind`, which the team may already list); a song opens its
  `songText` (`lyricParts`: Cifra when it has chords, A+), a video or an
  audio its still, kind and length (`MediaView`), both with "Pedir este
  louvor" (a file's pedido carries its `mediaId`).
  The Setlist
  is read only (`teamSetlistRows`: no ar, próximo, who sings a pedido's
  item); a song item opens its
  lyrics through `songId`, which `teamState` items carry. Every text from a
  phone is drawn as plain text; no S or T projection action is wired for
  the team role (lan.cjs answers 403 anyway, and its message is the toast).
  `remoteCall` sends `v: 2` once and never again (504
  or a lost link = "Não sei se foi"). "Manter a tela ligada" loops
  `public/nosleep.mp4` (made by `scripts/nosleep-mp4.mjs`). Each screen says which
  page it shows when it connects (`/api/events?screen=`); the console lists
  the screens connected right now from that (`useOutputs`). **A screen has
  an id of its own and the console chooses its page** (owner 2026-11-15,
  mockup "Palco com vídeo e telas na rede", R1–R3 = A): its page keeps
  random letters in localStorage `keryx.screenId` and sends `&id=` with the
  stream (`screenId` in src/api/backends/network.js; a private tab sends
  none and is known by address and page, as before). `electron/screenDevices.cjs`
  (tested) keeps `{ name, page, lastSeen }` per id in settings.json
  `network.screens` (this computer's, never synced, 30 at most, 180 days).
  The console's row of such a screen is keyed by the id (`netId`, so a new
  page keeps the row), named by the operator ("TV do palco") or "Tela na
  rede · <ip>" (`netName`), and has **"Mostra ▾"** (`NetShow` in
  Popovers.jsx: Saídas and Configurações › Telas na rede, with Renomear…
  there): network ops `screenShow { id, path }` / `screenRename`, which
  `lan.navigate` turns into a named SSE frame `event: nav` `{ path }` to that
  screen alone (never a phone; only `NETWORK_SCREENS` or "/"); the page
  reloads on it. The page chosen is kept: a screen connecting on another
  page is sent back at once (R3: a TV turned on again), unless the page was
  picked on the device from its start page (NetworkHome loads `<page>?pick=1`
  in full, and the stream says `&picked=1`), which becomes the one kept.
  Nothing on the network can send a screen anywhere: only the console's IPC.
  Only `desktop:dev` with a real device confirms it (the preview has no
  network screens). Links and QR
  codes meant for other devices come from the network info's `urls`
  (Configurações › Telas na rede), never `window.location.origin` (that is
  127.0.0.1 on desktop). `keryx.isNetworkScreen` is true in such a browser.
- **The GERAR on this computer** (owner 2026-11-18, mockup "KERYX · GERAR
  na mesa", D1–D7 = A; the contract is the GERAR's C7, davidlm24/Gerar-planner
  PR #356; the brief is the GERAR's `docs/agent-tasks/keryx-lado-do-keryx.md`):
  the church's GERAR (cultos, escalas) sends its pedidos and chat to the
  Ferramentas panel. This computer is a DEVICE of the GERAR, never a person: an
  administrator there makes a one-time code (it names the computer), typed in
  Configurações › **Conexões** (a section of its own, D1 = A;
  `settings/ConexoesSection.jsx`; since 2026-12-08, I4 = A, KERYX no celular
  is its first group and the GERAR the second, each folding with its
  summary), traded at the GERAR's Edge
  Function `keryx-link` for a session; `electron/gerarLink.cjs` (tested
  against a fake GERAR) keeps only the refresh token, sealed (`sealWith`, as
  the Google token; no system protection = refused), the access token in
  memory, and touches `touch_keryx_device` every 5 min (offline: a backoff).
  **Only outgoing requests, nothing listens.** "Precisa de você" =
  `invalid_grant` on the refresh OR 42501 from `touch_keryx_device` (an
  administrator disconnected it there: the refresh may still work): kept in
  settings.json `gerar.needs`, the bell once, a red dot on Ferramentas ›
  Conexões › GERAR (`dotKind: "danger"`, D4 = A), and NOTHING retried until a
  new code (no loop, across restarts too). Desconectar… only forgets here (the
  device cannot revoke itself). "Receber os pedidos" is on when connecting
  (D5 = A). The GERAR's URL and public key are written in
  `electron/gerarConfig.cjs` (copied from the GERAR's .env, owner 2026-11-18;
  `KERYX_GERAR_URL`/`KERYX_GERAR_ANON_KEY` override them for a test GERAR):
  `sb_publishable_…` or the anon JWT before it, both accepted; anything else,
  a secret key above all, leaves the GERAR off and fails a test
  (`publicKeyKind`). The words are `src/lib/console/gerarView.js`
  (tested); the preview fakes the states (`previewGerar.js`, localStorage
  `keryx.preview.gerar`). **What the GERAR sends** (wave 2,
  `electron/gerarInbox.cjs`, tested against a fake GERAR): while connected
  and Receber is on, a catch-up (and every 60 s) then the GERAR's Realtime
  (`@supabase/supabase-js` in main ONLY, as transport: `accessToken` is
  gerarLink's token, never its auth). A request is LOCKED first (an insert in
  `keryx_request_links` with this device's id; 23505 = another computer took
  it, not tried again), handed to the console (`keryx:gerar:import` →
  `useGerarImport`, console only: the culto on screen, `ensureService`), then
  the link gets the row's id and a "new" request becomes "in_review"
  (40001: read the version, once more); with the console closed the request stays
  locked; a lock without its row is finished on the next catch-up. The rows
  are ServiceMessage with `source: "gerar"`, `external_id` (the GERAR id: the
  store makes every id, so a row is found by it), `gerar_event`,
  `gerar_category`, `gerar_status` (`src/lib/console/gerarImport.js`, tested;
  the GERAR cuts nothing, neither does the import: 120/180/2000 chars; only a
  YouTube link is a link, any other stays text). The chat has no lock: a
  message two computers both brought shows once (`oneGerarCopy` in
  `messagesInOrder`) and Excluir takes its copy too; the chat's cursor is
  `gerar.msgCursor`. A GERAR change of a request this computer has updates
  its state (`gerarStatusPatch`: completed = atendido; never undoes the
  operator's atendido). The cards (D2/D3/D6 = A, PedidosTab/ChatTab): the
  "GERAR" badge, the GERAR's culto on line 2, cancelled/declined there
  dimmed with only Excluir, a request that is not music "Fulano pede: …"
  with its category's glyph (mic, lightbulb, radio…) and no Prévia, Setlist
  or Procurar a letra. **The way back** (wave 3, `electron/gerarOutbox.cjs`,
  tested; the entries are `src/lib/console/gerarBack.js`, tested): on a
  request from the GERAR, Atendido = `completed` there, Desfazer =
  `in_review`, Excluir… = `cancelled` with "Excluído na mesa" (never for one
  already closed there); the operator's chat message goes ALSO to the GERAR's
  culto on the Chat's strip (owner 2026-12-22, below; none = the phones
  only), its row keeps `gerar_event` and,
  once sent, the GERAR's id as `external_id` ("enviada ao GERAR" under the
  bubble, "não foi ao GERAR" when refused, else "esperando para ir ao GERAR"; idempotent by its client id).
  The console pushes through `pushToGerar` (useGerar.js, the `keryx:gerar`
  op `push`); the queue lives in settings.json `gerar.outbox` (a new code
  keeps it, Desconectar drops it), goes in order when the connection is on
  (status: the version read just before, 40001 once more; unreachable,
  429, 401 or 40001 again = later; 42501 = precisa de você, unless a reply's
  culto was deleted there (`cultoGone`); any other refusal drops that entry,
  logged), and Andamento counts it. **The attached files** (wave 4,
  `electron/gerarFiles.cjs`, tested): every request this computer brought
  is queued in settings.json `gerar.files`; its `attachments` (owner_type
  live_request, the private bucket service-attachments, read as the device
  through its RLS at `/storage/v1/object/authenticated/…`) that the Mídia
  takes (video, audio, picture, PDF; `gerarMediaType`) come down one at a
  time to `<data>/gerar-anexos`, are copied in by `importMedia` (1 GB at
  most) and handed to the console, which makes the Media row (`gerarMediaRow`:
  the file's name, "Do GERAR · pedido de X · culto" in the description; a
  video's codec read as on every import, so a HEVC one wears its mark) and
  ties the first video or audio to the pedido (`mediaId`). The card says
  "baixando…" / "Arquivo não veio" with Tentar de novo (`ServiceMessage.gerar_file`); a download
  cut short starts again at the next pass, and an attachment already brought
  never comes twice.
  **The Chat talks to ONE culto of the GERAR** (owner 2026-12-22, mockup
  "Mesa e KERYX", quadro 5; `electron/gerarCultos.cjs` reads them,
  `src/lib/console/gerarCulto.js` chooses, both tested; `useGerarChat`): a 44
  px strip says which (today's, else the next near), "Trocar" only with
  another one near, kept by main until that culto is over. Only its messages
  show; one of another culto names it in the toast, whose Ver changes the
  strip, and lights a dot on Trocar. None near = the field off; not connected
  = read only with "Ligar ao GERAR…"; no internet = the text stays and the
  button waits. While the modo Equipe exists, phones that wrote today keep
  the field on, with a line saying where the message goes. The preview:
  `keryx.preview.gerar.cultos` = dois | um | nenhum.
  **The KERYX library in the GERAR** (contract C8, owner 2026-11-18; the
  GERAR's `docs/agent-tasks/codex-keryx-biblioteca.md`; `electron/gerarLibrary.cjs`,
  tested): a TEXT index of the Mídia's videos, audios and YouTube links (id,
  title, kind, duration, category — never a file, file name, description,
  path, still, background, font or picture; `libraryItem`), published by the
  computer connected with Receber on (one writer) when it starts receiving
  and 30 s after the Mídia stops changing (`store.onChange`), in pages of 500
  (`upsert_keryx_library`) then the whole list of ids that stay
  (`prune_keryx_library`); an index the same as the last one is not sent
  (`gerar.library.sig`). The category Louvor goes, and any file with
  a synced lyric; since 2026-12-22 (the GERAR's claude-1490) each item takes
  its cover (private bucket `keryx-covers`), a link's YouTube id and the names
  of its synced lyrics, never their text (rules in docs/invariants.md). A GERAR without C8
  yet (PGRST202) is said once and retried in five minutes, so installing C8
  does not require a Mídia change. The
  GERAR reads it only by RPC, only for whoever may request in that culto. A
  request picked from it carries `keryx_media_id`: `gerarRequestRow` makes it
  the pedido's `mediaId` (kept only if this computer has that video or audio),
  so the card plays the file. The inbox asks the requests' columns as `*`, so
  a GERAR before and after C8 both answer. Andamento says "Biblioteca no
  GERAR: n itens · publicada há …" (`gerarLibraryLine`).
- **YouTube links** (owner 2026-10-27, mockup "YouTube · checar o link e
  baixar para a Mídia", Y1–Y5): "Este vídeo não está disponível" on the
  projector is the VIDEO refusing embeds (its owner, or gone), never the
  Referer: an IFrame API page on http://127.0.0.1 plays. **Link do YouTube…**
  is `YouTubeDialog.jsx` (asked through PromptDialog, `ask.kind`
  "youtube"/"youtube-terms"): it checks the link with YouTube's oEmbed (main,
  `electron/youtube.cjs` `check`: 200 ok, 401/403 blocked, 400/404 missing;
  `Media.youtube_state`) and offers Adicionar o link and/or **Baixar para a
  Mídia**. A refusal on air (the player's `onError`, `LiveVideo onRefused`;
  the iframe stays hidden until it plays, so YouTube's error page never
  reaches a screen) takes the item off with `media.clear`/`video.clear`/
  `media.advance` `{ refused: code, url }` → `live.refused` (Y4 = A; a file
  that will not play too, since 2026-12-22: `src/lib/videoErrors.js`,
  `useFileRefused`); the
  console says why with Baixar para a Mídia (`useYouTubeRefused`, a plain
  toast), the pill turns amber (`refusedNow`), the row and its Setlist items
  say "não toca pelo YouTube". **The download** is yt-dlp + ffmpeg **shipped in
  the installer** (Y2 = B: `scripts/youtube-tools.cjs` pins both by SHA-256
  into the gitignored `vendor/youtube`, `npm run youtube:tools`; the
  build's `scripts/before-pack.cjs` fetches them or stops, unless
  `KERYX_BUILD_WITHOUT_YOUTUBE=1`; packed as `resources/youtube`), H.264 +
  AAC up to 1080p (Y3 = A), run from a copy in `<data>/youtube` that updates
  itself (`-U`) weekly and on Configurações › Telas e saídas › Som e YouTube ›
  Atualizar agora, with KERYX itself in Node mode (`ELECTRON_RUN_AS_NODE`) as
  the JavaScript runtime yt-dlp needs. Main copies the file in (`importMedia`)
  and makes THE SAME Media row the file (Y1 = A; `source_url` keeps the link),
  so the Setlist plays the file. Progress reaches every window
  (`keryx:youtube`, `useYouTubeJobs`). Downloading goes against YouTube's
  Terms of Service unless the owner allows it: the church ticks once that it
  only downloads what it may use (Y5 = A, `User.youtube_download_ok`).
  ffmpeg is GPL v3, shipped as its own program with its licence (SOURCE.txt).
- **Media URLs:** the store keeps `keryx-media://<file>`; pages get
  `http://127.0.0.1:7700/media/<file>` from the adapter. Never write the http
  form into the database by other means, and keep checks like
  `startsWith("http")` working. **A picture's small copy is
  `Media.thumbnail_url` too** (owner 2026-10-23: the galleries decoded
  each photo whole for a 160 px tile): a WebP of at most 480 px made by the
  same backfill (`needsPoster` in mediaPoster.js: this computer's pictures,
  not a GIF or an SVG), drawn by every gallery tile through `tileUrl` (the
  Mídia, the background library, the Biblioteca's peek); the factory
  photos ship theirs in `resources/backgrounds/thumbs/` (`backgroundThumbUrl`,
  `backgrounds.test.mjs` checks each); on air and in the Prévia a picture is
  always its file. A video's still is `Media.thumbnail_url`
  (taken by the console — at a few places in the clip, the brightest kept,
  `posterTimes`/`frameBrightness`; a black one from before is looked at once per
  file and replaced only by a frame that is not dark, `renewDarkStill`,
  `keryx.stillsChecked` — `usePosterBackfill` + `mediaPosterCapture.js`,
  sent through `UploadFile`); it rides in the live item as `poster` for the
  Prévia and shows on hover in the Biblioteca. **A video Fundo plays only on
  the outputs and the Programa monitor** (Rodada O, item 11; like a generator,
  `!preview || motion`): the Prévia and the Temas thumbnails draw
  `VideoStill`; **the background library plays** (Rodada Q, Q3): the side sample
  plays the chosen clip (muted, loop) and a clip's tile plays under the pointer
  or focus after 200 ms — one tile at a time (`useHoverPlay`), never a tile
  still syncing, never with reduced motion, never the media pool — the rest
  draw `VideoStill`; the Imagens/Vídeos chips and marks bar stay on screen and
  only the grid scrolls (`.lib-main.is-fixed`, `.lib-scroll`, as the Mídia's) (the row's still by file, `src/lib/videoFiles.js`, filled by
  the console and /Janela; else the paused first frame) — one file decoded
  15 times kept the loops still. A video's codec is read from its bytes
  (`src/lib/videoCodec.js`, tested: the MP4/MOV `stsd`, bit depth and chroma
  from hvcC/avcC/av1C/vpcC) on import and by `useCodecBackfill` (HTTP Range)
  into `Media.video_codec`/`video_bit_depth`/`video_chroma`. **A video that
  may freeze is refused, never converted** (owner's O11 = B, 2026-10-21:
  `codecProblem` = HEVC, H.264 above 8 bits or not 4:2:0, and what the
  player never opens: AVI, WMV, FLV, MPEG, ProRes…; a codec the reader
  does not name passes) by `uploadFile` (mediaImport.js), **the one door
  for a file the operator picks** — the Mídia, the backgrounds, the song and
  aviso editors, an Escola material, a screen's design, Localizar…, the logo;
  `uploadFile.test.mjs` fails on any other `Core.UploadFile` call but the
  stills KERYX draws and a font — with `codecRefusal`'s words (HandBrake,
  "Fast 1080p30"; several at once are one sentence, `refusalSummary`, first
  in the toast); Localizar… clears what was read from the old file and every
  row that named it (an aviso, a theme, a culto) names the new one
  (`Media.relocate`, electron/db/relocate.cjs); a row already in the
  library keeps its file and wears `CodecMark` ("HEVC · pode não tocar",
  amber, `.codec-mark`) in the Fundos' tiles, the Mídia and the Biblioteca,
  and the background library will not pick it for anything new. All the
  words are videoCodec.js's.
- **Apresentações are PDF only** (owner 2026-10-16, Rodada F3, "Só PDF"):
  when a PDF reaches the Mídia the console renders its pages with pdf.js
  (`pdfjs-dist`, a devDependency bundled by Vite; its worker and data files
  are served at `/pdfjs/` by `pdfjsAssets` in vite.config.js — never a CDN),
  ~1920 px wide, uploads each through `UploadFile` and saves
  `Media.pages` (`[{ url, w, h }]`, page 1 = `thumbnail_url`):
  `src/lib/pdfPagesCapture.js`, run by `usePagesBackfill` (old rows too; the
  rows say "Preparando páginas 7/12", `PagesMeta`, with a thin bar along
  the row's whole bottom edge, `PagesBar`). **Stills, codecs and pages wait
  while something is on air** and 5 s after (`useAirHold`,
  src/lib/console/backfill.js), but for a PDF just added, in the
  Prévia or in the Setlist (`wantPages`). While a file is still being
  copied its row is already listed, "Copiando o arquivo…" (`copyingNow` in
  mediaImport.js, `copyingRows` in libraryRows.js, tested), and the real
  row takes its place (Rodada H, HB). Only the console makes the pages: a
  detached Mídia gets their progress from it (`pages.progress`, and
  Tentar de novo goes back as `pages.retry`, janelaRelay.js) and the
  phone in its rows' `progress` (remote.js `pagesField`). Putting a PDF
  that cannot go yet in the Prévia makes no toast: the Prévia says it. On air a PDF is a
  content of kind **"presentation"** (`stageFromMedia` →
  `presentationStage`, `src/lib/presentation.js`, tested): one slide per
  page (`{ image_url, label: "Página n" }`, `ref.mediaId`), so ←/→,
  PageUp/PageDown (a clicker), the Slides column, No ar (thumbnails),
  Desfazer, the controle remoto and the network screens walk it like a song.
  ScreenRenderer draws the page `contain` on black — no theme, title, Fundo
  or corner logo; the Palco shows the page and the next one; Letras and
  Transmissão leave it out; O que esta tela recebe has "Apresentações (PDF)".
  PowerPoint is never
  converted: choosing one says `PPTX_HINT` (Salvar como › PDF), old rows stay
  listed as "Salve como PDF" and cannot go on air (`stage.blocked`). PDFs
  are out of "Tocar todos" (`playsInSequence`) and enter a Setlist with no duration
  (owner 2026-12-22, mark 35a = A). The media layer no longer
  draws a PDF (no iframe, no "Baixar apresentação").

## Commands

```bash
npm run desktop:dev    # the desktop app on the Vite dev server (hot reload, F12 devtools)
npm test               # store query semantics, live state, console helpers, schema drift
npm run lint           # gates on errors only; the warnings are advisory
npm run build
npm run desktop:smoke  # build + run the app on a temp data dir + in-app checks
KERYX_SMOKE=1 npm run desktop:dev   # same checks + the renderer adapter end to end
npm run dist           # Windows installer in release/ (unsigned: owner 2026-12-22, mark 30 = A)
npm run db:schema      # after editing base44/entities/*.jsonc
npm run ds:tokens      # after editing docs/design-system/tokens.json (writes tokens.css; --format tidies the json)
npm run youtube:tools  # yt-dlp + ffmpeg (pinned) into vendor/youtube, for Baixar para a Mídia under desktop:dev and the preview
npm run db:import      # one-off Base44 -> local import; needs the user's token
npm run dev            # dev only: the console in a plain browser on sample data (the side-panel preview)
```

Smoke runs use a free port and a temp data folder, so they never collide with a KERYX that is open. In Git Bash set `KERYX_START_PATH=Console?config=telas` (no leading slash; `/Console` is rewritten to a Windows path), and `KERYX_SCREENSHOT=file.png` with `KERYX_SCREENSHOT_TEXT="some heading"` to capture a page; `KERYX_CONSOLE_SHOT=file.png` saves the console check's screenshots.

The smoke's audio-meter check (`metersFollowVolume`) hears every sound of the computer, and the focus checks (`focusKept`, `autoFocusKept`, `outputKeys.focus`, and `splitterKeys` when its arrow never arrived) need KERYX to be the program in front. When someone uses the PC during a run they do not fail: another program in front (no KERYX window focused) or another program playing (meters up, no KERYX window audible) marks them inconclusive, listed in `console.inconclusive`, and the run can still pass. An output holding the focus, or a KERYX window still audible after the mute, fails. The console page itself is told it has focus (CDP focus emulation), so fields that save on blur work regardless.

Outputs (projector, stage, ...) render the live state, so either the console (`window.open`) or the main process (`outputs.open`, `keryx:displays:open`, "Abrir ao iniciar") can open them; `electron/outputs*.cjs` places and tracks them. **Automático spreads the public outputs** (owner 2026-11-08, after a third monitor stayed dark; `autoScreens` in outputs.cjs, tested): Projeção, Letras, Vídeo and Avisos (`autoScreen` in `OUTPUTS`) left on Automático take the free monitors — every one but the console's (`operatorDisplayId`) and those an open output names — left to right in the list's order; an output already full screen on a free monitor keeps it (the manager's `heldOn`), so opening or closing another never moves what the church sees, and a monitor named for one output sends an auto output there to the next free one (setAssignment re-places every open output). No monitor left = a window (or waiting, WIN-02); Palco and Pastor on Automático are windows. A monitor's size is shown in pixels with the Windows scale beside it (`pixelSize` in placement.js: "2880×1620 · 200 %"); everything stored stays in Electron's DIPs. **An output full screen on a monitor other than the console's stays
always on top** (0.2.19, as Holyrics; `staysOnTop` in `electron/outputs.cjs`,
tested): nothing can cover the projector; never as a window or on the
console's own monitor. **An output whose monitor leaves waits hidden**
(audit WIN-02, 2026-10-16; a cable, the projector off, Win+P): never a
window on the console's monitor (made full screen it has no frame, no
taskbar button and no pointer, and it covered the console and its
banner). `resolvePlacement` gives `{ mode: "hidden", missing: true }` for
a chosen monitor that is off, and for "auto" when the window was on a
monitor (`waiting`: the manager knows what it did to the window); opened
with only the console's monitor, "auto" is still a window the operator
can see, and "Em janela" never hides. The window stays open (what is on
air keeps playing; `list()` says open + missing, so the top bar's alert
says it is reconnecting and Abrir ao iniciar keeps working; Saídas does not bring
it forward), is made hidden when it opens that way (`windowOptions`
`show: false`), and returns full screen when the monitor does: moved
while hidden, shown, then full screen. A monitor change that leaves an
output full screen where it is (`inPlace`) does not re-present it (it
flashed the projector, WIN-16), and the pointer hides only while an
output is full screen (or waiting). **While any output is open the
displays stay awake** (WIN-01): one `powerSaveBlocker`
`prevent-display-sleep`, started with the first output and stopped
after the last (`keepAwake` in outputs-manager.cjs, injected in tests;
`keepsAwake()` for the smoke) — Chromium holds a wake lock only while a
video plays, so a verse through a sermon went black. **The Saídas popover is one switch per local row** (2026-10-13): ligado = the window exists, the name of an open output brings it forward, states are plain text (`rowStatus` in `src/lib/console/outputs.js`, tested), and each row of the four renderer outputs says what it receives, "Recebe: Tudo ▾" (owner 2026-10-27, S1 = A; Palco, Pastor and Transmissão have none) and the top bar's alert stays the active one; network rows keep Esquecer. **Recebe and Destino share one line with no words** (owner 2026-11-08, mockup P1 = A): the eye and what it receives, the monitor and where it opens — Automático says what it chose, "Automático · Tela 3" / "Automático · janela" (`placementWord` with the row's placement). Its header has **Fechar todas…** while a local output is open (owner 2026-11-10; `openLocalKeys`/`closeAllQuestion` in outputs.js, tested): one `useConfirm` question that opens on Cancelar (`danger`: what is on air leaves those screens), then each closes as its own switch would; network screens are never closed from here. **The state is said once** (owner 2026-12-08, mockup "Auditoria de layout 08/12" round 2, J1 = A; audit L10: the switch, "Fechada" and a "Janela" line said it three times, 20 lines for 6 outputs): a local output closed with nothing to tell is ONE line — its switch, name and Destino as a quiet chip that fills on hover or focus, no Recebe (`rowCompact`); an open one has its name with what it shows beside it and where it is ("Tela 2") where "Aberta" was (`rowStatusText`, `rowShowsMeta`); a group whose rows are all short folds to one line, "Palco · 2 fechadas", that opens with a click until the popover closes (`groupFolds`, never the Público); a drop, a failure, a reconnection or the lock keep the full row (outputs.js, tested). The popover has **no Tela ociosa** (Temas e fundos has it) and its footer is Verificar tudo · **Identificar telas** · Telas e saídas: ONE identify for all (owner 2026-11-09; the popover, Verificar and Configurações › Telas call the same): for 3 s every connected monitor shows a dark veil with "Tela N" and, in gold, the outputs full screen on it by the console's names ("Projeção · Letras"), "Console" on the operator's own, "livre" in grey on one with nothing; an output open in a window gets "Janela" and its name over its own box (`identifyPlan`/`identifyHtml` in outputs.cjs, tested; `identify(names)` in outputs-manager.cjs, IPC `keryx:displays:identify` with the console's names; `identify-outputs` is the same, kept as an alias). **Remover saída** (Telas e saídas; also "Adicionar saída" there and in the popover) hides an output from the popover, the tabs and Verificar and never opens it at launch: the flag is `removed` on the electron settings `"outputs"` entry (per computer, carried by Exportar/Importar ajustes), the OutputPref row stays, so re-adding restores everything; `/Projection` is not removable (the Prévia mirrors it and send auto-opens it), and a network screen showing a removed page keeps working and keeps its row. Each renderer output (Projeção, Letras, Vídeo, Avisos) has its own settings, one `OutputPref` row per page path shared by the window and network screens showing that page: pages draw through `OutputScreen` (`src/lib/outputPrefs.js`, tested); no row means the output exactly as before. **Telas e saídas is a thumbnail grid** (owner 2026-10-13, no more vertical tabs — old `telas/<tab>` links just resolve to the section): one card per output showing a real still of what that screen draws now (`OutputPreview`, settings/OutputPreview.jsx — the card, the Editor and Telas na rede share it; connected network screens get the same still there); **the card is lean** (Rodada H2, owner 2026-10-19): the thumbnail, then icon · name · state dot · Abrir/Fechar on one line, then the status ("Tela cheia na Tela 2 · abre ao iniciar · com ajustes"; Remover no clique direito), and clicking the thumb opens the Editor on that screen — where the screen opens (the monitor select) and Abrir ao iniciar live in the Editor's **Destino** block (`useDisplays`, settings/useDisplays.js, one hook for the card and the block), every other setting in the other four. **The page is groups** (Rodada H1, owner 2026-10-19): Telas (static at the top — telas 1, 2 and whatever else is connected never fold — with Identificar telas; **the map is the grid**, owner 2026-12-08, mockup "Auditoria de layout 08/12", I2 = A: each monitor is a heading ("Tela 2 · 1920×1080") over the CARDS of the outputs on it — open full screen there or chosen for it —, the rest under "Sem tela fixa"; a card dragged to another monitor, or its right click › Abrir na Tela N / Automático / Sempre numa janela, changes where it opens; each card has its "abre ao iniciar" toggle (a button, not a switch); the last change has Desfazer — `OutputsMap` in TelasSection.jsx over `monitorMap`, `changeWords`, `undoPatch` in src/lib/console/monitorMap.js, tested. Until then the page listed every output twice: chips in a monitor map (2026-11-30, quadro 3 = B) over a "Saídas" group with the same cards; there is no Saídas group any more (`CfgKey k="Saídas"` is the list). The cards sit in a `repeat(auto-fill, minmax(200px, 1fr))` grid, 3–4 across; the footnote is the group's last line), Transições, Som e YouTube and Arquivo de ajustes (the last three closed, each with its summary); the Tela ociosa is no longer here — it is a group of Temas e fundos. **O que esta tela recebe** (Rodada H2 / G10, owner 2026-10-19; replaced Conteúdo and Mostrar) is ONE content rule per output, the same list on every output, `OutputPref.content_rule` = `{ kinds, top: { alert, logo }, empty: wall | black | logo }`: the kinds are `RULE_KINDS` of `src/lib/contentKinds.js` (Letras, Bíblia, Texto livre · Imagens, Vídeos do computador, YouTube, Apresentações (PDF) · Relógio e timer, Avisos — the same layers as Transições, finer where an operator thinks in files), "Por cima de tudo" is the Aviso rápido and the Logo no canto (the Camadas layer; it replaces `show_logo`), "Sem item da lista" (Comportamento) is what the screen shows with nothing from its list on air (the papel de parede as always, the Tela preta or the Logo). `ruleOf(pref, page)` reads the saved rule, else migrates lazily — nothing is written — the page's own rule (`PAGE_RULES`: what `lyricView`/`videoView`/`noticeView` drew; views.js now only documents them) with the old `content`, `hidden_kinds` and `show_logo` applied, so no row or an old row draws the same screens as before (a table of tests in outputPrefs.test.mjs; the old fields stay in the table, user data, read only there). `applyRule` filters the live state through it (`prefState`, the outputs, the Prévia, the Multiview): a layer whose kind is not in the list goes, the output shows what is under it or the idle look, a song's playback track keeps playing only where text kinds are received (`track`), overlays follow the text kinds, the console's Tela preta reaches every output but a screen of avisos only and the Logo every one but the screens of videos and avisos (as the old views did). The Vídeo screen plays its clip full screen while its kind (`ruleKindOf`: a video of the computer or YouTube) is in the list, and now also draws a video of the projector's media layer through the renderer; the clip's name over it only with Ajustes › Conteúdo › **Nome do vídeo** (`OutputPref.options.video_title`, off by default, `videoTitleOn`; owner 2026-11-12, V = A). **The Palco and the Pastor** list the parts of their design instead (Cifra, Nome da parte, Relógio e tempo, Notas para músicos, Próximo slide / Próximos itens: today's `stageOptions`/`pastorOptions`; the select that swapped the whole design is gone — an old `content` on their row still works and Ajustes says so, with the way back) and keep only the Aviso rápido of the rule (`top.alert`). The Prévia warns, for every output that normally shows the prepared kind and by its rule will not (`leavesOut`: the one test behind every warning, so a Vídeo screen without lyrics by design never warns), with an amber band "X não vai mostrar Y · fica o papel de parede" (or "fica com Letras", the song kept under it) and its fix "Mostrar Y também" (owner 2026-10-27, P1 = A; `outputsNotShowing`, `stageRuleKind`, `ruleWithKind`); the Multiview's quadrant label carries the rule's short name (`ruleLabel`), the whole line in its tooltip, as a button to the same menu as Saídas' "Recebe" (S2 = A; still no destination controls), and a quadrant whose rule leaves out what is on air says so on its image, "Não recebe Letras · papel de parede" (P3 = A, `leftOutNow`); the Programa's pill counts only the screens that show the item, "em 1 de 2 telas" in amber, its tooltip saying which output leaves what out (P2 = A, `outputsLeavingAir` → `outputHealth`'s `leaving`); a screen that never shows that kind (an Avisos TV under a song) counts nowhere (`pagesOfAir`). These checks are `src/lib/console/airScreens.js` (tested), the console's alone, and read each page's own view (`prefState`), never the layers under it. **What an output receives changes from the console too** (owner 2026-10-27, mockup "Telas e saídas, mais simples", T1–P3 all A): `useOutputRules` (src/components/console/useOutputRules.js) is the one door for Saídas' "Recebe", the Multiview's chip and the Prévia's fix — the four shortcuts (`ruleWithShortcut`: Por cima de tudo and Sem item da lista stay) and "Personalizar no Editor", saved at once, the toast saying what it took off the air now (`ruleDrops`) with Desfazer and Ctrl+Z (S3 = A). A new kind of content gets its entry in `RULE_KINDS` (and a row in Transições if it has one). **The Aviso rápido is one bar on every screen, in each screen's look** (Rodada E3, owner 2026-10-16): `alert.show` is drawn by `AlertBar` (`src/components/screen/AlertBar.jsx`, `.ks-alert` in screen.css) — inside ScreenRenderer, over a design (LayoutRenderer's `alert`, never inside its Projeção element; docked beside a Faixa at its edge, `alertDock` — the Palco's bar above its Próximo), over the video channel's clip on every screen that draws it (`AlertLayer`, a fixed box); the old framer-motion pill (AlertOverlayRenderer) is gone, don't bring a second look back. **Its look is ONE for the church** (owner 2026-11-09, mockup "Avisos · um lugar só", A4 = A): Estilo (Faixa/Pílula), Cores, Tamanho (P/M/G) and Entrada (Deslizar/Aparecer/Nenhuma) are `User.alert_look` (Configurações › Telas e saídas › **Avisos**, with Som do aviso; `alertLookOf` in shared/live-state.mjs checks it), stamped by the console on every `alert.show` as `alert.look` (`useLiveOps`; before it is set, the Projeção's old `alert_*` keys: `churchAlertLook`), so the network pages draw it too; a change re-shows an aviso on air. **Each output keeps only Posição (Alto/Baixo)** in the Editor's Ajustes › Aviso rápido, `alert_position` of `OutputPref.options`, read by `alertOptions(pref, page, church)` (tested; the other `alert_*` keys stay stored, unread; no key = `ALERT_DEFAULTS`, the amber band across the top as the Projeção always drew it — except **the Palco, whose bar starts at the bottom** (owner 2026-10-16, `alertDefaults`: its header with title, Tom, BPM and clock is what the musicians read, and its old pill sat there; its Ajustes can still say Alto) — so every caller passes the page) and carried as `alert.look` by `prefState` (only when not the default, so no row = the same state) or `alertOf` (Palco, the Programa monitor); the entrance respects reduced motion, and a type `"alert"` stays red. Every output keeps the alert (its rule's "Por cima de tudo" can leave it out; sending one names the open screens that do, once: `outputsLeavingAlert`, `alertTeller`); the Palco shows it while a song is on air, the Pastor's page never (`showsAlert`). The Programa monitor draws the raw live state, with the bar in the Projeção's look. **Exportar / Importar ajustes das saídas** (Telas e saídas) is one JSON file with every output's placement and every page's `OutputPref` settings (`src/lib/outputsFile.js`, tested; the theme travels by name): the main process only saves and reads the file (`keryx:displays:export-file` / `import-file`, 1 MB at most); the console checks it, says what will not come out the same on this computer, and applies it through `displays.set` and `OutputPref` (rows updated or created, never deleted). A new setting on `OutputPref` goes in that file too (the Aviso rápido's `alert_*` options ride in `options`, checked both ways by `cleanAlertOptions`; the rule rides as `content_rule`, checked by `normalizeRule`, and a file from before it migrates from its old Conteúdo / Mostrar fields the same way a row does). **Cada tela é dona do seu desenho** (owner 2026-10-13; reverte a decisão
de 2026-10-12 dos layouts avulsos): o desenho mora em **`OutputPref.design`**
({ elements, background } no formato de `normalizeLayout`) — `designOf(pref,
layoutRows)` em `src/lib/outputPrefs.js` (testado) resolve: o design da
tela; senão o antigo `layout_id` (migração preguiçosa, nada é gravado — a
primeira salvada no Editor grava o design e zera o layout_id); senão null =
a página padrão (o renderer puro). **O Palco e o Pastor são um desenho só**
(owner 2026-11-12, mockup "Editor de telas · Palco", E1–E4, A–C; o
StageScreen morreu): sem design próprio ele desenha `factory:palco` vestido
pelas chaves de Ajustes › Conteúdo (`pageDesign`: a parte desligada fica
`hidden`, Cifra desligada tira os acordes da Letra atual; `PALCO_PARTS` liga
cada chave aos ids), e o Editor mostra exatamente isso; `screenDesign(path,
pref, rows)` → `{ layout, own }` (um `layout_id` antigo de
`factory:palco` não conta como próprio), `useScreenDesign` nas páginas. O
desenho de fábrica: a **Faixa** (`band`, de ponta a ponta atrás dos outros,
desenhada só enquanto carrega algo que aparece) no alto com título, parte,
Tom, BPM, tempo e hora **Rótulo ao lado** (`inline`: "TOM G" numa linha,
"…"), as notas, a Letra atual que **Ocupa o lugar vazio** (`grow`,
`grownRect`: só na tela, nunca no canvas; nunca passa de um vizinho
desenhado nem de uma faixa desenhada — owner 2026-11-12: subia sobre a
faixa de cima; cada linha da letra fica numa linha só, como na projeção,
encolhendo até `LINE_MIN` 45 % antes de quebrar: `useBoxFit` `oneLine`) ao lado da Cifra / da próxima
página de um PDF, e a faixa de baixo com o Próximo numa linha (`next.props.show`
both | text | page, `oneLine`) e os pontos. `part` é o nome da parte
("Introdução" na introdução, "n/m" num PDF; `elementLabel` troca os rótulos
num PDF). **O Aviso rápido encosta na faixa** do seu lado (`alertDock`:
acima da faixa de baixo, abaixo da de cima; os elementos vizinhos abrem
espaço com `--ka-h`), a pílula fica no meio. **Os pontos enchem** (owner 2026-11-14, mockup "Pontos do Palco", P1 A · P2 A · P3 B ·
P4 A1): o elemento "Progresso dos slides" (`Progress` em LayoutRenderer.jsx,
`slideProgress` em shared/live-state.mjs, testado) desenha um segmento por slide
enquanto a letra segue um tempo (marcas, Por tempo, a letra automática
andando): os passados cheios, o do ar enchendo com o tempo dele (de uma marca
à seguinte, o último até o Fim; a introdução é o primeiro segmento),
**âmbar e pulsando nos últimos 5 s** (de um slide de 10 s ou mais) e o tempo
que falta à direita. Sem tempo (slide passado à mão, música sem marcas, letra
pausada) nada enche: nada finge saber (P3 = B); o último slide
sem Fim fica cheio e sem número. O Palco de fábrica usa `props.line` (a
linha de ponta a ponta no topo da faixa de baixo, o tempo à direita; a chave
"Linha" do Editor) **sempre, com tempo ou sem** (owner 2026-11-16: sem tempo
são os mesmos segmentos na linha, os passados cheios e o do ar aceso —
nunca pontos ao lado do Próximo, espremidos por um título longo); o Pastor,
a barra dele com o tempo ao lado (sem tempo, os pontos).
**Quantas vezes faltam** (owner 2026-12-26, pedido 5): um slide com `//5x` e
repetições marcadas (`Song.repeat_starts`) diz sob a letra do Palco "5x",
"4x", "3x", "2x", "última vez", de pé e em negrito, também com as Anotações
desligadas, enquanto o vídeo ou o playback leva a letra; sem marca, à mão,
com a letra pausada ou o som parado fica o "5x" de sempre, parado. O
`songContent` põe os tempos no slide (`again`, os sem marca por estimativa:
`src/lib/console/repeatTimes.js`, testado) e cada tela conta sozinha
(`timesLeft` em shared/live-state.mjs); o console diz "Refrão · 3x" no slide
no ar (Slides e No ar). Nunca numa tela pública, na Transmissão nem no vídeo
exportado; o Progresso continua por slide.
**Karaokê** (owner 2026-12-26, pedido 4; da música, nunca do tema:
`Song.karaoke` "" | "1" | "2" | "all" = Slides, 1 linha, 2 linhas, Estrofe):
Projeção, Letras, Vídeo e Avisos desenham a letra numa coluna que sobe 0,6 s a
cada passo, a linha (o par, a estrofe) acesa no lugar, tamanho, fonte, cor e
margem do tema, até 2 linhas apagadas de cada lado a 35 %, só inteiras, que
nunca encolhem as acesas nem passam sobre o título da música; o que acende junto
sempre cabe na tela (uma estrofe longa acesa inteira diminui, `litGroups`). O console manda `content.stage.karaoke` = { n, at,
notes } (`src/lib/console/karaokeStage.js`: os segundos de cada linha, os sem
marca por estimativa, 8 s no máximo) e cada tela acha a linha pela posição do
estado ao vivo cru (`src/lib/karaoke.js`; os dois testados), nunca fora do slide
no ar. A estrofe que repete é escrita vez a vez; com `//5x` sem repetição
marcada, à mão, com a letra pausada ou sem som, acende a estrofe inteira. ♪ ♪ ♪
em Introdução, Instrumental, Solo e Interlúdio com letra ainda por vir; na
Ministração e depois da última letra, só o fundo. A entrada e a saída são dela:
nem a transição do tema (Corte também não), nem `wordsOut`, nem `.ks-leaves`.
Continua por slide: tela com Cifra, Anotações ou Nome da parte, slide com
imagem, letra em degradê, Palco, Pastor, Transmissão, celular (`plain` no
ScreenRenderer) e o vídeo exportado, cuja janela avisa. O desenho
(`components/screen/Karaoke.jsx`) vem sob demanda; até lá, e se não vier, o
slide de sempre.
**O Palco mostra o vídeo** (owner 2026-11-15, mockup "Palco com vídeo e
telas na rede", V1–V3 = A): enquanto um vídeo ou um link do YouTube é o que
a igreja vê (`videoOnAir` em layouts.js: a camada de mídia como a principal,
ou **o canal de vídeo** — um link do YouTube mandado pelo console, um vídeo
mandado às telas de Vídeo; owner 2026-11-16 — enquanto nada cobre o projetor
e ele veio depois do item no ar (uma música mandada com o próprio clipe fica
na letra); imagem e PDF não contam), o `palco_video` (um elemento Projeção
com a regra nova "Com vídeo no ar", `when: "video"`) toca entre as faixas,
mudo e no mesmo segundo, o próprio arquivo ou link (`PalcoVideo` em
LayoutRenderer.jsx: um `LiveVideo` contido na caixa do elemento, nunca o
ScreenRenderer `fill`, que é `position: fixed`), e a letra dá o lugar a ele mesmo com uma música carregada
por baixo: `layoutContext` (com `elements`) lê o que está no ar como o vídeo
(o título dele, "No vídeo" com quanto tocou, o próximo item da Setlist como
o Próximo). Ajustes › Conteúdo › **Vídeo** (`stageOptions.video`, ligado
por padrão; `PALCO_PARTS.video`); sem o elemento (desligado, ou apagado
de um desenho próprio) tudo fica como antes. **Um timer, um cronômetro, o
relógio ou um texto no ar sem letra por baixo fica grande no meio do Palco**, com
"Agora 18:55" embaixo, menos com o Relógio no ar, que já é a hora (`palco_timer`, `palco_now`, a regra `tool_only`, "Com
relógio ou timer, sem letra"; owner 2026-12-22, mark 11 = A). **Um desenho próprio do Palco
salvo antes do vídeo, da linha ou desse timer os ganha ao ser lido** (owner 2026-11-17,
A; `upgradeDesign` em layouts.js, por `normalizePref`, nada gravado): o
`palco_video` de fábrica antes da faixa de baixo (se não há elemento "Com
vídeo no ar"), os pontos ainda no lugar antigo de fábrica viram a linha e o
timer entra se o desenho não tem timer nem projeção; o
design salvo de novo leva `v` (`DESIGN_V`, em `designRow`: o Editor e o
arquivo de ajustes) e fica como está. O Pastor tem a mesma chave
(`pastorOptions.video`): o Monitor da projeção toca o vídeo
(`monitor.props.video` → `motion`), desligado volta à imagem parada. O
Editor de telas tem "Mostrar com › Vídeo" (`sampleVideo`).
Um design salvo do Palco antigo
(ids `f_`, sem Faixa: `fromOldDesign`) fica como está e o Editor diz "Este
desenho é anterior ao Palco novo" com Voltar ao padrão. **O Pastor também**
(owner 2026-11-12, mockup "Telas · fase 2", P = A; o PastorScreen morreu):
`factory:pastor` é uma faixa (igreja, data, Culto há, hora), o que está no
ar e há quanto tempo, o Monitor da projeção 16:9 (seus `props.chords` /
`labels` = a Cifra e o Nome da parte do Pastor) e os Próximos em lista;
`PASTOR_PARTS` liga Relógio e Próximos itens ("Não" esconde, senão é a
contagem); `PAGE_PARTS` (layoutEditor.js) diz ao Editor as partes e os nomes
das chaves de cada tela. **O canvas do Editor desenha um estado de cada
vez** (owner 2026-12-16, mockup "Editor de telas · revisão", E1–E5 = A; antes
o de outros estados ficava apagado, com o conteúdo, por cima): o
`LayoutRenderer ghost` desenha só o que aparece no estado de Mostrar com (o
retângulo editado, sem `grow`), e o resto é um contorno com o nome
(`.le-ghost`, pontilhado quando o olho ou Ajustes o desligam; uma Faixa só
diz o nome sob o ponteiro) — ou nada, com **Outros estados › Esconder**
(`keryx.editor.canvas` { others, snap }, deste computador). O contorno pega o
clique só na borda e no nome, e o clique leva Mostrar com ao estado dele e o
escolhe (`targetSource`/`homeSource` em layoutEditor.js, testado; o estado
**PDF**, `samplePdf`, existe para a Próxima página); a linha da lista também.
A lista tem dois grupos, **Neste estado** e **Em outros estados · n**
(dobrado; `inOtherState`), o chip só onde a regra não é "Com algo no ar"
(`rowChip`) e nomes pelo papel (`elementNames`: Faixa de cima/de baixo, Hora
grande, Próxima página, Vídeo no ar, o Texto fixo pelo próprio texto; o que
ainda repete ganha "2", "3"); o mouse numa linha marca na tela e vice-versa.
As propriedades ficam sob a lista, cada parte rolando sozinha, com um divisor
(`keryx.editor.props`, deste computador). Precisão: setas 0,1 % e Shift 1 %
(`NUDGE`), os campos de 0,1 em 0,1, contados no Enter ou ao sair do campo
(`NumBox`), e o Fundo escolhido na biblioteca de fundos (`BgChip`; owner
2026-12-22, mark 13 = A, os dois), o botão **Ímã** (Alt ainda solta no
arraste), zoom de 100 a 400 % por − / + e Ctrl + roda no ponto do mouse
(`zoomStep`, `zoomWheel`), Espaço + arrastar move a vista, o arraste mostra
X · Y ou L × A em px de 1920 × 1080 e a distância ao vizinho mais perto em
cada eixo (`dragMeasure`), e **Alt + clique** pega o elemento de baixo, e o
seguinte a cada clique (`stackAt`, `nextBelow`). **Os controles de cada
elemento** (E6 = A): a Faixa tem Cor e Transparência (`fill`, `fill_clear`; o
`color` de antes continua sólido) e não oferece Rótulo; a Caixa tem Cor,
Transparência, Cantos (`corners`, "" = M) e Borda (`border`) — `fillLook` em
layouts.js, testado; o Monitor tem as próprias chaves Cifra, Nome da parte,
Anotações e Vídeo tocando (`props.annotations` entrou no tipo), a Letra atual
liga as Anotações, a Imagem escolhe Conter | Preencher (`props.fit`) e o
tamanho do texto diz "% da altura". **Numa tela pequena** (os cards de
Telas e saídas, o Multiview, um tablet estreito: `.kl` abaixo de 520 px) as
fichas `inline` mostram só o valor (M = A). O catálogo
"Layouts das telas", o select de Layout, "Usar em…", "Ver como", `?for=` e
o `?layout=` da rede **morreram**; as linhas ScreenLayout são agora **os
modelos da igreja** (owner 2026-10-22, Rodada P, P8-3): "Salvar como
modelo…" no Editor de telas grava uma (nome único, nunca sobrescreve) e
"Começar de um modelo…" as lista em "Da igreja", abaixo das "De fábrica",
com Excluir… — as linhas antigas do catálogo aparecem ali; nenhuma tela
aponta para um modelo (começar de um copia o desenho). As páginas leem com `useDesign(pref)`
(`src/hooks/useLayout.js`); o arquivo de Exportar/Importar **embute o
design** por saída (arquivo antigo ainda casa o layout por nome). O módulo
puro continua `src/lib/layouts.js` (tipos, elementos, factory; a geometria do
canvas e as palavras das regras do Aparece estão em layoutEditor.js: uma regra
nova é um id em `WHEN_IDS` e uma linha em `WHEN`, `WHEN_STATE` e `WHEN_SOURCE`):
um elemento novo é um entry em `ELEMENT_TYPES` + seu caso em `elementText`
ou no `Body` do renderer; num renderer output o elemento **Projeção**
desenha a vista da saída (`prefState`) e um desenho com *timer* tira a
camada `tool` dela (`layoutHasTimer`; o da regra `tool_only` não conta).
**Os editores são páginas DA janela** (Rodada C, owner 2026-10-14, "uma
janela, com Voltar"): todo `openEditor({ screen|theme, from })`
(`src/lib/editorWindow.js`) cai no host que a janela registra
(`setEditorHost`: a console, ou a `/Janela` de uma página destacada) — com `from` (o título de onde veio) ele empurra um
nível NA janela em cena ("← Temas", "← Telas e saídas"; de dentro do
Editor da tela, "Editar tema" empurra o Editor de temas, nível 3), sem
`from` abre como janela própria; Esc volta um nível, o (x) fecha a
pilha, a janela cresce para o tamanho Editor (`.is-editor`) e a console
desenha a barra (WinBar: título, ⧉ Destacar, ×). Na console cada editor
é uma página (não há mais o alternador Temas | Telas nem o rodapé do
diálogo; o guarda de não salvo pergunta via `useConfirm`, e trocar de
tema/tela também). **"Destacar em janela"** (o ⧉ da barra, como em toda
página da janela — Rodada F5) passa primeiro pelo guarda de não salvo e
abre o editor numa `/Janela` própria (`?page=theme&theme=<id>` ou
`?page=screen&screen=<path>`; `openEditor({ …, detached: true })` vai para
lá também), a mesma página hospedada, com o guarda de fechar do Electron
(closeGuard). O antigo `/Editor` (`Editor.jsx`, `EditorHost`, o rodapé
com o alternador Temas | Telas e o guarda de dois toques) morreu: a rota
`/Editor` cai na `/Janela`. Os dois corpos:
  - uma TELA (`ScreenEditor.jsx`): menu vertical com as telas
    (`EDITOR_SCREENS`), o canvas edita o design DELA com os ajustes reais
    da própria tela vestindo a prévia (prefState + kp-out, ou só a Escala
    no Palco/Pastor), e os ajustes visuais moram na mesma janela
    (`settings/ajustes/OutputAjustes.jsx`; a coluna é `.nv-scroll.cfg`, então
    os blocos têm o estilo das Configurações). **Os Ajustes são quatro
    blocos `CfgGroup`** (Rodada H2, owner 2026-10-19; ids `editor.<bloco>`,
    um arquivo cada em `settings/ajustes/`, o resumo de uma linha de cada
    um em `src/lib/console/ajustesSummaries.js`, testado): **Destino**
    (o primeiro, sempre aberto: Tela — o select Automático / Sempre numa
    janela / Tela N —, Abrir ao iniciar e Na rede, o endereço com Copiar;
    Nome e Ícone dobrados no fim, "Nome e ícone"), **Conteúdo** ("O que
    esta tela recebe": atalhos Tudo / Letra e Bíblia / Vídeos / Avisos, a
    lista e "Por cima de tudo" dobrados em "Escolher por tipo" — aberto
    quando a regra é Personalizado —, "Sem item da lista", Cifra e Nome da
    parte da letra; no Palco e no Pastor, as partes do desenho),
    **Aparência** (Escala, Margens, **Cantos** — Retos · P · M · G, 2, 4 e 8 % da altura, a imagem desta tela arredondada com preto fora, por tela e nunca das outras, só nas quatro saídas públicas: `options.corner_radius`, `cornerOf`/`prefClass` em outputPrefs.js, testado, um `clip-path` porque o renderer é fixed; owner 2026-12-08, mockup "Cantos da projeção", R1 = A, R2 = A —, Tema, **"Por que está assim?"** dobrado
    — de onde vêm agora o tema, o fundo, o tamanho do texto, o que mostra
    sem nada no ar, o que recebe e as margens, lido do mesmo `prefState`
    que a tela desenha (`explainLook` em src/lib/console/lookExplain.js,
    testado; owner 2026-11-30, o cartão da auditoria = Trazer) —, o Aviso
    rápido dobrado com seu
    resumo, a faixa da Transmissão; a linha Tema só onde há o que
    escolher) e **Diagnóstico** (fechado, só leitura: Estado, Na rede,
    Ajustes, Mostrando agora e "Já faz sozinho", a linha que sobrou do
    antigo Comportamento — owner 2026-11-12, A = A; Identificar e Testar
    ficam para a frente G9). A Transmissão não tem Conteúdo. O primeiro
    `input.fg-input` do `.cfg-outprefs` é o Nome (Destino vem primeiro: o
    smoke lê assim; o corpo de uma dobra fica montado, só escondido). O
    raro dentro de um bloco é `CfgDisc` (settings/parts.jsx: uma linha com
    o resumo, `cfg-fold`; owner 2026-10-27, T2–T4 = A). O Editor da tela
    abre nos Ajustes (T1 = A); um clique no canvas vai ao Desenho. Cada
    mudança salva na hora (`useOutputPrefSave`:
    criar-ou-atualizar, as opções num objeto só). **Clicar numa tela já é editar**
    (owner 2026-10-13): sem design, o canvas abre semeado com o desenho
    pronto da página (`seedFor` → `seedLayoutId` em layouts.js, testado:
    `factory:palco`/`pastor`/`projecao`; Letras, Vídeo e Avisos
    começam de `factory:tela`, a Projeção em tela cheia, como as páginas
    delas se desenham — Rodada E3),
    a semente é a base (`saved`), então só mudança real é "não salvo" e
    nada se grava sem "Salvar a tela" — **que fica apagado até algo mudar**
    ("Nada mudou", e o Ctrl+S também; owner 2026-11-12: abrir e salvar
    congelava uma cópia); "Voltar ao padrão…" (cabeçalho, com design
    próprio ou mudanças; a pergunta de cada tela em `resetWords`) zera a
    linha e semeia de novo. O Palco semeia de `pageDesign` e, sem design
    próprio, acompanha as chaves, com mudanças também (`followSwitches`); a peça desligada por uma
    chave diz "Desligado em Ajustes › Conteúdo › …" (`switchReason`). Não há
    mais "Desenhar esta tela"/"Começar do zero". A Transmissão não tem
    canvas, só os ajustes. **Todas as telas são iguais no Editor** (Rodada
    E3, owner 2026-10-16): a de Avisos (avisos em sequência) tem desenho
    e ajustes como as outras; o canvas de uma tela que só mostra avisos
    ganha um aviso de exemplo quando não há aviso no ar (como o still de
    Telas e saídas), e Cifra/Nome da parte só aparecem onde a vista mostra
    letras (não em Vídeo nem Avisos). **Mostrar com** (Rodada G2, owner
    2026-10-19) desenha a tela em quatro estados: Exemplo (letra), Sem nada
    no ar (estado vazio), Timer (um `tool.show` de exemplo, `sampleTimer`,
    recomeça a cada escolha) e No ar (o estado real, senão o exemplo) —
    assim a Hora grande e o "Aguardando projeção" do Palco (`when: "idle"`)
    se veem sólidos; os `when` de fábrica não mudam (saves antigos citam
    `factory:*`). Um elemento fora do desenho tem a causa em
    `elementState` (layouts.js, testado: "off" o olho, "rule" a regra
    Aparece, "empty" nada a mostrar, "shown"), que o `LayoutRenderer`
    põe como classe (`is-off` pontilhado e mais fraco, `is-rule`/`is-empty`
    tracejado); a lista mostra a regra como chip (`whenLabel`, as palavras
    do select Aparece; nenhum para Sempre), esmaece a linha e traceja o
    olho, e o tooltip do canvas e a linha sob ele dizem o porquê e a saída
    (`ghostReason`; os dois em layoutEditor.js). **Rodada P, P8-3 = A** (owner 2026-10-22;
    `src/lib/layoutEditor.js`, testado, fora do caminho das saídas, com as
    dicas do Adicionar, `ELEMENT_HINTS`): a barra de texto fixa no topo da
    coluna enquanto um elemento de texto está marcado (o tamanho num
    `NumBox`, itálico, sublinhado, Aa, justificado, entrelinhas, espaço,
    contorno, além de fonte/negrito/cor/alinhamento; o elemento guarda
    esses campos com os nomes do tema e o `LayoutRenderer` os desenha com
    `typography()`, o sublinhado só no corpo, `is-u`); **marcar vários**
    (Ctrl/Shift + clique na lista ou no canvas, `multiSelect.js`): a barra
    veste todos, Alinhar (pela caixa em volta deles; um só, pela tela) e
    Distribuir (3+), arrastar um move todos, setas e Delete também; a
    **Grade** opcional (2,5/5/10 %, localStorage `keryx.editor.grid`, deste
    computador) toma o lugar do ímã; os modelos da igreja, acima.
  - um TEMA (`ThemeEditor.jsx`): o ÚNICO lugar em que um tema se edita —
    Configurações › Temas é só a lista; Camadas ajusta o ar e captura com
    "Salvar como novo". Salvar muda na hora as telas que têm o tema como
    próprio, e o toast as nomeia (`themeScreens`). `text_align`/`text_position` em `EXTRA_KEYS`
    (o estilo explícito do item vence; aplicar um tema no ar os reseta), e
    a caixa do canvas mapeia por `src/lib/console/themeBox.js` (testado);
    **a caixa dourada abraça o texto desenhado** (owner 2026-11-12, P3 =
    A): o topo e a altura vêm da medida do slide no canvas (um efeito no
    ThemeEditor; só antes da primeira medida vale a caixa do modelo), a
    largura continua a do tema — mudar o tamanho da fonte move a caixa na
    hora. **Arrastando também** (owner 2026-12-20: ela pulava para o terço
    do modelo quando o arraste começava, e a letra saltava ao trocar de
    Alto para Meio): o arraste move a LETRA — `placeText`/`textAnchors` em
    themeBox.js (testados) acham, pela altura medida, a posição e o ajuste
    fino (passos de 0,5 %, encaixe de 1,5 % no lugar da própria posição) que
    desenham o topo da letra onde o ponteiro pede, com as contas do
    screen.css (Alto = área + 2cqw, Meio = centro, Baixo = pé − 1cqw) e o
    limite do clampShift; a horizontal continua as três colunas de
    `rectToTheme`. Nada começa antes de 3 px de movimento (um clique não é
    passo do histórico).
    **O que o canvas mostra e as teclas** (owner 2026-12-20, mockup "Editor
    de temas · arrastar a letra", T1–T4 = A; themeBox.js, testados):
    arrastando, as guias são as linhas onde a letra encaixa — o topo no Alto,
    o centro no Meio, o pé no Baixo e as três colunas —, fracas e
    tracejadas, douradas onde a letra está, com o terço e a coluna dela
    levemente marcados (`snapGuides`, `.le-snap`, `.le-zone`; nunca os
    terços); uma etiqueta no estilo do `le-measure` diz o que o tema guarda
    com as palavras do grupo Posição (`boxReadout`: "Meio · Centro · +3,5 %",
    "Largura 80 %", "Margem 12", "· no limite"), e o tracejado acende
    (`.le-safe.is-limit`) enquanto a letra é empurrada além do que a tela
    deixa (o lugar onde isso aconteceu: qualquer outra mudança apaga). A
    horizontal fica em três colunas (T3 = A: posição livre pediria um campo
    novo e mexeria no desenho de todas as saídas). A caixa recebe o foco
    (um clique ou Tab; `role="group"`): ↑/↓ andam 0,5 % (Shift 2,5 %,
    `stepText`, sem grudar na posição que deixa), ←/→ trocam a coluna
    (`stepColumn`), uma sequência é um passo do Desfazer (`history.mark`),
    Esc tira o foco, dois cliques voltam a Meio, Centro, sem ajuste
    (`PLACE_DEFAULT`; a largura fica). As setas são pegas na captura do
    editor, então nunca chegam às teclas do ar do console.
    **O formulário é em grupos** (Rodada HF3, owner 2026-10-20: `CfgGroup`, ids
    `tema.*`, fold per computer; Nome e padrão fixo, Fundo aberto, Caixa do
    texto, Posição e Transição fechados com resumo de `boxSummary`…`transitionSummary`
    em themes.js), com a barra de texto fixa acima deles. **Tudo do texto mora
    na barra** (Rodada P, P8-1, e o dono em 2026-10-22: "um ambiente só", sem
    grupo repetindo): a fonte (a origem no tooltip), o tamanho e os atalhos
    PP…GGG (`presets`), N I S, Aa, o alinhamento (o único lugar: Posição só
    tem Alto/Meio/Baixo, largura e ajuste fino), Cor ▾ com degradê e
    opacidade (`colorMore`), Contorno ▾, Efeito ▾ (`effects`) e Espaçamento ▾
    (`spacing`); os grupos Fonte e Cor e efeito não existem mais. O smoke lê
    o 1º `.nv-frm input.pl-input` (Nome) e a fonte em `.tb-bar select`.
A ScreenRenderer `fill` is `position: fixed`: inside a canvas or preview
its wrapper needs `contain: layout paint` (`.le-screen`, `.cfg-prev`).
Every screen is landscape: every still of an output (Telas e saídas'
cards, the Editor's canvas) is 16:9, the Pastor's included; only the
real /PastorView page turns with a tablet held upright (its container
query). **The Slides and the Biblioteca have a minimum width**
(`MODULES.slides.minW` 300 and `MODULES.lib.minW` 260 in `dock.js`, tested;
there is no `LIMITS` object any more): squeezed, a 2-line verse wrapped
into 3 and looked split wrong, and the Biblioteca's tabs read "Le…, Ima…";
the splitter clamps there and the narrow tier's Biblioteca-over-Slides
column takes `slidesW` too. 260 holds the default four tabs with room
(the (+) is in the header since Rodada E1); **a tab row that does not fit
breaks into a second line** (`.tabrow` flex-wrap, console.css: Áudios and
Apresentações on) for the Biblioteca and the panel beside the
Prévia alike (one `TabRow`; neither is a measured/`locked` module, so the
extra line only pushes the list down). A slide keeps the
editor's lines (owner 2026-10-14, replacing "never an ellipsis"): each line
stays one line and a line too long for the column ends in "…" (`SlideText`
in SlidesPanel.jsx, `.kx-ln`); the whole text is the card's tooltip and the
Prévia. Verses (prose) still wrap. **Lines per slide** (owner 2026-10-14):
the song editor's Estrofe / 2 / 4 / Outro (1–12, `LinesPicker`; also the
import preference) is `Song.lines_per_slide` (`linesLimit`). **2/4/Outro
rewrite the lyrics as the slides read** (owner 2026-11-10, reversing
2026-10-14's "never rewrites"): `reflowLyrics` (songImport.js, tested) puts
a blank line every N sung lines; while the text is still what the last
pick wrote, another pick starts from the text before it (Outro typed 1 then
12, or 2 then 4, never stacks) and Estrofe gives it back; once edited by
hand the text is the new start; the toast has Desfazer. Saving rebuilds the Prévia and
`content.update`s the song on air (`songSaved` in Console.jsx). On every
screen one line of the lyrics is one line: ScreenRenderer shrinks a song
slide's font so its longest line fits (`useFit`, a hidden probe,
`fitScale` in src/lib/screenFit.js, down to 45 %; only past that it wraps).
**The text always fits the screen** (owner 2026-10-29, mockup "O texto
sempre cabe na tela", F1–F4 = A; after a KJA slide in capitals ran off
the screen): `useFit` also measures the HEIGHT of every text slide —
song, Bíblia, texto, the two editions, the reference — and shrinks it
(`--ks-size` × `--ks-h`, `fitSearch` by halves, floor `HEIGHT_MIN` 0.15)
until the whole column fits the **safe area**: `.ks-content`'s padding
(8cqw each side, 7cqw above and below) inside the output's Margens. Nothing
is cut at the edge any more; the theme's Ajuste fino moves the text only
inside that area (`clampShift`). **The rest of the text too** (owner
2026-11-12, mockup "Telas · fase 2", T = A): an aviso, a free text, an
Escola activity and the song's title in its introduction shrink until they
fit their box's padding (`useContentFit` in src/hooks/useBoxFit.js: the
children's layout boxes, through `display: contents`, against the padding;
`--fit` multiplies `--ks-size` and the cqw sizes of activity.css); the
font asked for is the most, never less unless it does not fit. The height
check is `boxHolds` (screenFit.js): a fifth of the font of slack, since the
glyphs stand past a 1.2 line box (the Palco's size bug of 12/11). screenFit.js stays tiny: it is the
outputs' only fit code (lyricFit.js re-exports it for the editors). The
Editor de temas draws the safe area (`SAFE` in themeBox.js; the box's width
is a % of it, as the renderer reads it). **A theme's "Quando não cabe"**
(`ProjectionTheme.overflow`, Posição group, not a style key): Diminuir a
letra ("") or Dividir em mais slides ("split": a Bíblia or Texto slide
longer than the theme holds is cut, `chunkText`, "v. 7 (1/2)"; never with a
second edition; songs always shrink). How much a slide holds is
`textBudget` (src/lib/console/textBudget.js, tested: the safe area, the
size, capitals measured by `emPerChar(…, upper)`, width, line height, the
2ª versão), through `themeFit` (themes.js) and `c.fitFor(kind, pair)`
(useStamp): the Bíblia's **Auto** groups by it instead of 220 characters
(`fit` on chapterOf/passageOf/stageFromVerses; `ref.limit`/`ref.split`
make `chapterOnAir` send again when the theme changed). **Revisão de
30/10** (owner, mockup "Revisão de 30/10", all A): **a theme has its own
Margem** (`ProjectionTheme.text_margin`, cqw each side, 7/8 of it above
and below, "" = 8; an EXTRA_KEY and a `STYLE_RANGES` key, drawn as
`--ks-mx`/`--ks-my` on `.ks-content` by `marginVars`; `safeArea`,
`marginOf`, `marginFromEdge` in themeBox.js and `textBudget` follow it; the
Editor de temas' Posição has Sem/P/M/G and the dashed area's four corners
drag it; the output's Margens still add on top). **Choosing a transition
plays it** on the Editor de temas' canvas (a song's words leave, the canvas
empty for a moment, then the next slide comes in, `motion` on meanwhile; "Ver
de novo"; owner 2026-12-26, `demoExitMs`). **A song wears the theme in use**
(S1/S2 of 2026-10-30 gave it a theme of its own; the owner removed it on
2026-11-09: see "A song has no theme of its own" above); there is no
console switch for it either (`User.song_themes` stays stored, unread).
Don't bring a switch or a song theme back. **Banners have a border, not a top rule** (owner
2026-10-30, mockup "Barras de alerta e de edição", B1 = B, B2 = A, B3 = A;
the Banner of docs/design-system.md): the edit banner, the state cards
and the Aviso rápido on air wear a 1 px border all round in their state's
colour and its glyph first; the main way out is filled in that colour, the
others ringed with `fg-1` text, and a Seg or switch inside sits in a darker
well. **The state alerts live in the top bar, nothing floats and nothing pushes
the dock down** (owner 2026-12-02, mockup "Alertas das telas · onde
mostrar", A; in the flow every banner moved the whole console, and the
floating cards of 2026-11-14 covered the Setlist's header and the
Programa): Telas travadas, the failing-output alert and O som parou take the outputs
status's place ("2 telas") in the top bar, one pill each (`TopAlert` in
TopBar.jsx, `.tb-alert` in console.css; the words and rules in
`src/lib/console/alerts.js`, tested) — the state's tint and ring, its
glyph and a short title (a click opens Saídas, the old explanation is its
tooltip, its right click the rest: Esquecer, Tela preta, Mostrar logo)
and the filled main action (Destravar / Reabrir / Ver saídas / Reiniciar o
som); the output
first — the worst one, "· e mais 2" (`bannerRank` in outputs.js: this
computer's Projeção, the others here, the network last) —, then the sound, Travadas last. A new one (a new id) pulses its ring 3 times
as the important toast; under 1080 px the title goes, the glyph and the
button stay. The Saídas popover anchors to it (`useAnchor`). Only the edit mode is still a banner in the flow
(below).
**Panel headers are the name and the buttons** (H1): no fixed subtitles
(Camadas, Slides' "—", Temas' "em uso" is its tooltip), the Setlist's count
and time in its footer (`.rund-foot-n`).
**Chords and part names are each screen's choice** (owner 2026-10-14):
`lyricsOptions(page, pref)` in outputPrefs.js (`OutputPref.options.chords`
/ `.labels`; on for the Palco, off for every other output and the Pastor)
rides to the renderer as `content.show` via `prefState`; the old "Refrão"
heading over chorus slides is now `show.labels` with the part's own name.
Saved slides keep their `chorded` twin (before, saving lost the Palco's
chords; `withChordedTwins` fills old saves from the lyrics). The editor
inserts chords at the cursor (Acorde, the Tom's chips from `keyChords`) and
transposes the whole song (Tom − / +). A new kind of element is an entry in
`ELEMENT_TYPES` (with its `group`) plus its case in `elementText` or the
renderer's `Body`. **Marcar os tempos e letra automática** (owner 2026-10-15, Rodada D4): a
song's marks are `Song.slides[].start` (seconds), made in **Marcar os
tempos**, `SyncView.jsx`, never a page of its own: Editar vídeo hosts it
(`MediaEditor`, page `mediaedit`) or the Editor de música itself (unsaved
changes, no file, a YouTube link): the
media big with the slide playing over it, a time line with a draggable
marker per slide, the slides with typed times, − / +, Aqui, ×; recording
marks from the chosen slide on and never wipes the others; no media = a
clock (Ao vivo); its one Salvar writes the song and the file's cut at
once (pure logic `src/lib/console/lyricSync.js`, tested). The same
marks follow three sources on air — `content.follow` in
`shared/live-state.mjs` (tested): the song's **video** (video channel),
its **playback** (now sent to the **audio channel**, `stage.playback` →
`audio.show`; `content.audio` is no longer sent) or the **live clock** the
operator starts with "Iniciar letra automática" in the player. The console
moves the slide (`useConsole`, `followIndex`, `content.goTo` with
`auto`); **the arrows never turn it off**: with a video or playback **the
marks never move** (owner 2026-11-10: "nada modifica a sincronização") —
any other `content.goTo` (a click, ←/→, the phone) seeks the layer playing
`follow.url` to that slide's mark (`seekToSlide` in live-state.mjs, offset
stays 0; Retomar after a move while paused the same), so the player's
ticks stay put and seeking the bar only moves the music; with the live
clock or Por tempo it re-syncs `follow.offset` from the new slide; the player's
chip (`FollowChip`; its words `followLabel`/`followAction` in
`src/lib/console/followWords.js`, kept apart because player.js rides in
every output's chunk and the phone has an output's budget) pauses/resumes
on purpose. **The introduction is only the background** (owner 2026-11-11,
option 1 of 3: not the first slide, not the title): while a follow runs from
slide 1 and the source has not reached its first start, the content carries
`intro: true` (`introAt` in live-state.mjs, tested; set by content.show and
Iniciar, cleared by the follower's goTo at the first mark, any move of the
slide — → shows slide 1 at its mark, ← does nothing —, the media stopping
and a restart; `followIndex` -1 = the introduction, and the follower sends
`content.goTo { index: 0, auto, intro }` when the player seeks back);
`currentSlide` is null then (the screens draw the silent slide, the stream
nothing), `nextSlide` is slide 1, the Palco says "Introdução", Slides and No
ar mark no card on air. The exported video does the same. **The beginning
is a choice** (owner 2026-11-12, mockup "Fim da música com fade", I1–I4):
`content.introMode` — absent = only the background, "title" = the song's
title and artist in the theme's look (ScreenRenderer, `.ks-intro`), "slide"
= no introduction. A song following its media takes `Song.intro_mode`
(Marcar os tempos' Intro row); a song passed by hand the church's
`User.manual_intro` ("" = slide 1, "title", "blank"; Telas e saídas ›
Transições, "Música enviada à mão começa com"; read off the row, not a
pref, and stamped by `withManualIntro` in content.js), shown until the
first → (`introOn` in live-state.mjs). **The song's Fim** (owner
2026-11-12, F1–F9): `Song.end_at` / `end_fade` (s, "" = 3) ride as
`content.ends = { url, at, fade }` (`songEnd` in content.js; the follow's
length is end + fade); the console watches the media playing that url
(`endDue` in songEnd.js, tested; an effect in useConsole, once per
song and Fim, `endKey`, whether the letra automática runs or not) and ends it
when the media **crosses** the mark (seen before it, `endBefore`; so a song
put back at or past the Fim — the Desfazer of that end, a seek past it —
plays on) with `endArgs` (`{ ended, startedAt, soundFade }`): `clear` takes
only the song and what plays its file, fades the sound over the song's fade,
marks `live.ended` (so the Autoplay goes on),
the papel de parede comes in, the toast "A música terminou no fim marcado"
has Desfazer. **Every path keeps `ends`** (owner 2026-11-12, "o termina aqui
não é respeitado"): `songSaved` forwards it in its `content.update` (a Fim
marked, moved or taken off while the song is on air), and `restoreArgs`
carries `ends`/`introMode` (Desfazer, Voltar ao anterior, the item after
Esc). **The player's bar ends at the Fim** (`endLength`: the total, the
remaining time, the seek and the ticks stop at the mark, within the file). The exported video stops at end + fade, fading to black
(`ffmpegArgs` `end`). **The song's Início** (owner 2026-11-28, mockup
"Cortar o começo da música", C1 A · C2 A · C3 A; the Fim's mirror):
`Song.start_at` (s, stored as text, read with `Number()`) is where the
file starts playing on air; the file is never re-encoded and the marks
stay in the FILE's time, never moved. Only a file of the computer.
`songStart` (content.js) clamps it to the first marked slide (by the
marks) and a tenth before the Fim, and songContent sends it as
`content.starts = { url, at }` (the store keeps the raw value; the page
clamps it with `clampStart`, lyricSync.js); unmarked slides before the
first mark count from it (`followStarts` `from`), and an Início under
0,5 s from the first slide has no introduction. `send` shows the song's
video or playback from it with a 150 ms fade in (`startArgs`,
`START_FADE_MS` in songEnd.js, console only); in the live state only
`content.show`/`.update` keep `starts`, `slideProgress`'s introduction
counts from it and `playbackPlan` seeks a fresh element (currentTime 0)
to `playback.position` (never a loop) — the outputs' budget allows no
more. The player's bar counts from it (`startFrom`; `fromOp` keeps ⏮,
−10, the drag and the phone's seek after it; the phone's bar stays in the
file's time); Desfazer, Voltar ao anterior and `songSaved` keep it.
Marcar os tempos' **Início** row (white flag `.sync-mk.is-start`, the
part before it hatched, the page opening there): − / + (Shift 1 s, Alt
0,01 s), Aqui, **Achar o som** (`leadSilence` in waveform.js: the first
run of five 10 ms windows above max(0,001, peak × 0,5 %) in the first
120 s, the Início `LEAD_PRE` 0,15 s before it; off with its reason: a file
over 20 min is never decoded, `readSound` in soundFile.js, and has no wave),
Ouvir o início, ✕. The Corte group's summary says both
times; the exported video leaves the part out (`trimmed`, `-ss` and the
0,15 s `afade` in, lyricVideo.cjs). **Submenus open beside their item**
(owner 2026-11-28, every menu: in a right-click menu one opened inside
and pushed the items down): `.mb-sub` is `position: fixed`, placed by
`usePlaced` `beside` (`placeSub`, contextMenu.js), still a child of its
row; hover intent is `subAim` (menuNav.js: `SUB_OPEN_MS` 200 to open,
`SUB_CLOSE_MS` 300 of tolerance on the way into it, a disabled item never
opens one, a click never toggles it shut, the keys as before); scrolling
the menu closes it. **The fade is a curve** (owner 2026-11-14: the
straight line sounded loud to the end, then cut): every leaving sound — the
Fim, Esc, Limpar, a sound giving way — comes down as `fadeGain` (the cube of
what is left, shared/live-state.mjs; LiveVideo's `left()`, `endGain`, the
export's `afade` `curve=cub`), and the Fim's `soundFade` takes the video
channel and the media layer too when one of them plays the song (it cut or
took Tirar's fade before). **Marcar os tempos' timeline** (T1–T4,
`SyncTimeline.jsx`): an overview of the whole song, a ruler that only moves
the time, a lane that only holds the marks (flags; one moves after a 4 px
drag, a click goes to its time) and the Fim's red flag with its fade band,
over the sound's wave (`waveform.js`, decoded once per file); **the Fim
tuned by ear** (owner 2026-11-12): to 0,01 s (`END_STEP`, `clampEnd`), its −
/ + 0,1 s · Shift 1 s · Alt 0,01 s, its flag focusable with ← → the same
steps and its label with the hundredths, **Ouvir o fim** (the 4 s before
it), the Fade out by 0,1 s and undoable, a 5 s zoom; and **the page's
preview ends at the Fim with its fade** (`endGain` in songEnd.js; once it
crosses the Fim, never while recording); 30 s on
screen, turning its page while it plays, the wheel slides and Ctrl + the
wheel zooms (`timelineView.js`, tested); the Intro row on top of the
slides, the Início, Fim and Fade rows in the Corte group.
The Biblioteca says "com tempos". **Marks are by LINE** (owner
2026-11-10, Line by line = A): `Song.line_starts` keeps one time per sung
line (`sungLines` in songImport.js: no [Label], no chords-only row); a
slide comes in at its first marked line (`startsFromLines` in
lyricSync.js, tested), so Estrofe / 2 / 4 linhas never lose the marks and
lyrics with no blank line can be marked; save writes both `line_starts` and
the derived `slides[].start` (the screens read only the slides); an old
song's slide marks go to each slide's first line (`linesFromStarts`).
**The marks follow their lines through every edit** (owner 2026-11-14: a
line added to one slide moved the others' times): the marks stay on
the song as it was opened (`openMarks`, songDraft.js, tested) and every
change of the lyrics — typing, the chips, Duplicar estrofe, 2/4 linhas,
Desfazer — only records which of its lines each line is now (`followLyrics`,
`remapMarks`), so no other slide's time moves and a line brought back has its own;
**Tirar todas as marcações…** (Marcar os tempos'
row menu, one undo step) clears them, the Fim stays.
**Slide em branco and Depois da letra** (owner 2026-12-26, request 2;
`src/lib/console/blankSlide.js`, tested; it reverses 2026-11-12, when Espaço
after the last slide marked the Fim and the music stopped): a slide with no words takes
the lyrics off the screens, the sound and the background go on. **"Slide em
branco aqui"**, on the strip beside Gravar, puts one ([Instrumental]) at the time
playing now, at any point, recording or not (`blankAt`: the next slide, when
it has no words, takes the time instead; Por tempo, with no clock, "Slide em branco depois do
n"); a row's right click › Slide em branco depois ›
Instrumental · Ministração · Solo · Interlúdio (it was "Inserir depois deste
slide", owner 2026-11-14) puts one with no time. Its row says "em branco", its
flag is hollow and its stretch lightly hatched, the picture "Em branco: o som
continua". **The list's last row is "Depois da letra"** (never "Final"): the
last slide with no words (`afterSlide` in slideDraft.js), with no number and out of the
count; no time = "A letra fica até o som acabar" (`followStarts` never
estimates it), marked = "A letra sai em 3:12"; not in Por tempo. While recording, Espaço
after the last slide marks it and the music goes on; the band says so and,
when a Fim still cuts the sound, asks "Tirar o Fim" or "Manter o Fim" until it is
answered, whatever mark is touched meanwhile (`endCuts`: only the Fim that came with
the page or its file, never one set here, nor a song saved with both). The Fim is the sound's,
only in the Corte group. ↑ ↓ while recording move the gold, never the music. One band of messages at a
time (`bandOf`: the one waiting for an answer first). Off with the reason while dashed marks wait and when
the editor's slides do not read the lyrics line for line (`canInsert`);
Salvar hands `extra.parts` and `marksPatch` writes them into the lyrics
(`insertParts` in songImport.js, tested: between stanzas a block of its
own, inside one it cuts it and the rest names itself again). The editor's
[Instrumental] chip is a part with no lyrics, like [Ministração].
**The slides are changed in the list** (owner 2026-12-26, request 1; `src/lib/console/slideText.js`
and `slideSource.js`, tested; `SlideField.jsx`): a bar over the list, "Slide 8 · Editar · Dividir ·
Juntar · Novo slide · Repete ▾", stays while the list scrolls and acts on the gold slide, the row chosen (the gold wash; the green ring too
at the playhead; in a narrow column its name goes first, then the words of Juntar and Novo slide; "Depois da letra" is never cut: Juntar, off there, gives its word before). Editar (F2, a double click) opens the row as
a field with the slide's rows as the lyrics have them; the media goes on and every key typed is text;
Pronto (Ctrl+Enter, or a press outside), Cancelar (Esc, first of all); an empty line makes two slides
("vira 2 slides"). Dividir: two lines cut at once, more show the line that cuts (pointer, ↑ ↓, Enter);
the second half takes its own first line's time, else none — never the time playing now —, and a slide
with no time shows where it comes in, "≈ 0:31.4". Juntar com o próximo keeps the first's time, the
second's stays on its line, so dividing there gives it back, also while the joined slide waits for its own
(`kept` in slideDraft.js: neither shown nor saved). The open row stays whole in view as it grows
(`openInView`); with one open, F2, Ctrl+Z and Backspace on its buttons undo and lose nothing;
emptied, only listening goes on — Salvar, Gravar and all that changes the slides wait for words, Excluir
or Cancelar (`heldByEmpty` in syncKeys.js; a new control that only plays wears `data-listen`). The right click has them too, with
Duplicar, Novo slide depois and Excluir… (asks; a blank slide just goes, one saved in the lyrics too).
No other slide's time moves; each is one Desfazer; nothing is written before Salvar, which then writes
the page's slides as the whole lyrics, a stanza each (`extra.lyrics`, `lines_per_slide` 0), and when the
lyrics changed elsewhere asks "Salvar a letra e as marcas daqui por cima?". Off with the reason while
recording, while dashed marks wait, and when the slides do not follow the lyrics ("abra no Editor de
música").
**Repete** (owner 2026-12-26, request 5; `slideRepeat.js` and `slideCount.js`, tested; `SlideRepeat.jsx`): the
gold slide is sung N times (Uma vez só · 2x to 6x · Outro…, the bar's last button and the row's right click); no new
slide, its number and its mark stay, the lyrics say `//5x` under it (in place at the end of a one-line slide). A
chip under its words and a ring on the lane (no flag, lower, on a line from the slide's mark) for each time after
the 1st: the chip's ordinal plays from it, a click on its time opens the field with Aqui and × beside it, inside the
chip; a time out of its place is refused with the reason, and a slide moved stops where a marked repetition would be
lost (`placeSlide`, `moveSlides`), its field and Aqui saying which one (`placeWhy`). Closed from the keyboard the field gives
the focus back to its chip, or its row; after the mouse nothing holds it. Espaço marks the slide, then each repetition ("Gravando · slide 8 · vez 2 de 5"; ↓ skips to the
next slide), then the next slide. With some marked the others show "≈", by the same rule as on air
(repeatTimes.js); with none, nothing counts. They count only following a video or playback by its marks (else a
line says so and the chips hide), move with their slide, snap to no cut and are in no count of slides; Distribuir
gives each a share, LRCLIB and "De outra gravação" bring theirs. Divided, here, in "Editar este slide…" or by the song
editor's 2/4 linhas, the count becomes "// estrofe 5x", said in the toast (`turnedWords`).
**Estilo** (owner 2026-12-26, request 4; `slideLines.js`, tested; `KaraokePreview.jsx`): under Avanço,
Slides | Karaokê and, in Karaokê, **Por vez** 1 linha | 2 linhas | Estrofe (`Song.karaoke`; what the screens
draw is **Karaokê** above). Still one row per slide; with 1 or 2 linhas each line, or pair by its first one, has
its small time inside that row ("≈" = the screens' own estimate, `draftContent`; saved, the song takes its file's length), the gold line the field, − +,
Aqui and ×, a time out of its place refused with the reason; on the lane a thin stroke with no flag, none for an
estimate; a click on a line goes to its second, the "≈" too; the strip says "14/15 slides · 34/56 linhas". Espaço marks the slide, its other lines, its repetitions
(whose lines are not marked again), then the next slide ("Gravando · slide 8 · linha 2 de 4"; ↓ skips to it),
never to a cut. In Slides, in Estrofe and Por tempo none of it shows and the times stay kept. One small sentence,
only when needed (`styleNote`). The picture draws the DRAFT with the screens' component (its `clock` prop: the
page's time, never the live state), in the factory look; recording, it waits for the hand (`recordedAt`).
Marcar os tempos shows **one row and one time per slide** (owner
2026-11-11: "se marco por slide, por que posso marcar as outras linhas?";
a slide's time lives on its first line; the inner lines' times are kept,
shown there only in Karaokê with 1 or 2 linhas (Estilo, above), as distances
from it, and go wherever the slide goes: owner 2026-12-26, one draft for the
page, slideDraft.js, tested; saved in `Song.line_starts`, beside
`Song.repeat_starts`, Repete's times, which the Palco counts, and
`Song.karaoke`); **one press per slide**, but in Karaokê one per line (owner 2026-11-11, option 1: "se já está separado por slide, por
que marcar por linhas?"): Espaço marks the gold line and the gold jumps to
the next slide's first line (`nextSlideStart`); a click, ↑ ↓ (`syncKey` in
syncKeys.js), its ✕ or Backspace bring the gold to a line; lyrics that are one slide get "A letra
é um slide só" with 2 linhas / 4 linhas on the page (`chunkGroups`; Salvar
carries `split` and `marksPatch` rewrites the text the same
way) — splitting while listening was weighed and dropped (two keys a line,
errors become wrong splits); **several marks move together** (owner 2026-11-11):
Ctrl/Shift + click on rows or markers, or a row's right click "Selecionar
daqui até o fim" / "Selecionar todos", selects slides (the blue of
selecionar vários; Esc clears it first; **Shift takes the range from the
row clicked last** — a plain click is the anchor, else the gold row —, both
ends in, in place of what was picked, Ctrl + Shift adding it: `pickRange` in
lyricSync.js, tested; owner 2026-12-19); dragging a marker of one of them
or − / + on one moves them all by the same amount, never out of order
(`shiftMarks` in lyricSync.js, tested: stops a tenth before the nearest
mark not moved), a tip saying "+2,4 s · 6 slides", one undo step; Distribuir spreads the slides (`shareOut` in slideRepeat.js),
the lines inside with no time (`spreadStarts`); the
counters count slides; a finer split that leaves slides with no time
says "n/m slides marcados" at the end of the strip under the play controls,
"Os demais entram por estimativa" its tooltip (a per-line mode was weighed
and dropped); its header has
"Vídeo ou playback…" (PlaybackPicker; Salvar
carries the file chosen). **A part with no lyrics** (owner 2026-11-11, "um momento de
ministração", A): `[Ministração]`, `[Instrumental]`, `[Solo]`,
`[Interlúdio]` or `[Introdução]` alone between blank lines is a slide with
no text (`isNoLyrics` in songImport.js, tested; the stanzas after it carry
no label of its; any other name alone still names what follows), marked
like any slide; on air the screens show only the background (no title,
`silent` in ScreenRenderer), the Palco the part's name, on the slide and as
its Próximo, the console's cards and the phone its name and "em branco" (owner
2026-12-26); the editor's [Ministração] chip inserts
it alone. A song never saved with `[Parte]` lines is split by
`slidesFromLyrics` on air (`songSlidesFor`), not `generateSlides`. **A row
opened and closed with // is sung** and shown without the marks ("// suave" and
"linha // 2x" stay notes for the musicians; an import says how many rows became
notes; `sungRow` in chords.js; owner 2026-12-22, mark 23 = A). LRCLIB marks and Procurar letra's "com tempo"
match per line. **"Exportar vídeo com a letra…"** (owner 2026-11-11,
mockup approved; MENU_LABELS `exportarVideo`: the song editor's Música ▾
menu, the Biblioteca's song right click, Música › Letra no tempo):
`ExportVideoDialog.jsx` (`useExportVideo`; theme — the one in use by
default —, Transição Suave | Corte, "O vídeo já tem a letra"; off with
the reason by `exportBlock` in src/lib/console/lyricVideo.js, tested: the
browser preview, no ffmpeg, no playback, a YouTube link, no marks, no
length) builds the song's document as the Prévia does and main
(`electron/lyricVideo.cjs`, its pure `segments`/`fadePlan`/`ffmpegArgs`
tested) asks where to save, opens a hidden offscreen 1920×1080 window on
`/Render` (`RenderPage.jsx`, never an output nor a network screen) that
draws the background then each slide as a still and has main
`capturePage` each, then runs the installer's ffmpeg (the YouTube tools'
folder; SOURCE.txt says so): one looped BMP per segment, xfade 0,4 s or
concat, the playback's sound, H.264 + AAC 1080p30, written beside the name
chosen (`.partial`), which only a whole video takes; progress over
`keryx:lyricVideo`, one at a time, which a reload of the console does not
stop (`useExportWatch`), nor closing its window (owner 2026-12-22, mark 35e = A);
Cancelar, a button of its own, kills it, the temp folder always goes. Only
`desktop:dev` confirms the capture and the encode. **A video or an audio of the Mídia gets its lyric
in Editar vídeo** (owner 2026-12-07; MediaEditor.jsx, above: "Marcar os tempos
com uma letra…" there took the place of the menus' item of that name;
`songPick.js`, tested, still lists the songs using the file first).
**Achar os cortes da letra** (owner 2026-12-16, mockup "Marcas sem IA",
quadro D: D1 = C, D2 = B, M = A — no menu-bar item: it is a step inside
Marcar os tempos, on a video already open there; no AI): for a VIDEO OF THE
COMPUTER that already carries the lyrics, a button in the video panel's
header (never by itself: pressing it says the video has the lyrics, so
snapping is right; a YouTube link, an audio and a page with no slides say
why not, `cutsWhy`) has main read where the picture changes at once —
`electron/videoCuts.cjs` (tested against ffmpeg 9.0.2 output in
`electron/fixtures/videoCuts/`: two synthetic lyric videos, a still and a
moving background, plus the moving one cropped) runs the installer's ffmpeg
(the YouTube tools' folder, as lyricVideo.cjs) with `fps=10,scale=320:-2,
[crop],select='gte(scene,0)',metadata=print:file=-` and keeps the frames
that are the strongest within `MIN_GAP` 0,4 s, above `NOISE_K` × the video's
90th percentile (never under `ABS_MIN`) and at least `PEER_K` of the typical
cut (`pickCuts`); a job is start → poll → cancel over `keryx:videoCuts`
(preload `videoCuts.call`; the preview server runs the same module at
`/__keryx/video-cuts` when `npm run youtube:tools` brought ffmpeg). The page
(`VideoCuts.jsx`: `useVideoCuts`, `CutsButton`, `CutsNotes`, `CropBox`;
rules in `src/lib/console/videoCuts.js`, tested) draws each cut as a light
triangle on the ruler and a dotted line down the lane (SyncTimeline `cuts`,
only between the Início and the Fim), says "18 cortes" in the header, and:
Espaço while recording SNAPS to the nearest cut within `SNAP` 0,5 s, never
onto an earlier slide's mark ("grudou no corte · −0,35 s" over the lane;
Alt + Espaço marks exactly); a marker dragged within 8 px of a cut snaps too
(Alt: exactly). The band after a reading (`cutsBand`): as many cuts as
slides = gold "Usar os cortes"; more = orange, the N strongest in order, the
doubtful (under twice the strongest left out) orange; fewer = orange, the
missing slides by estimate (`cutsPlan`'s `less`: a DP that keeps the slides
as even as the video's usual gap), orange; no cut = says so. **The band of
the text** (D1 = C: the whole picture first, a rectangle only when the count
does not match — "Marcar a faixa do texto…" on the "more" and "none"
bands): a white rectangle over the picture (its content box), body and
corners drag, arrows move it (Alt + arrows its size), "Ler os cortes nesta faixa" reads again only
there; kept while the page is open, nothing stored. Used cuts wait as the
marks of another recording do: the same `aligned` with `door: "cuts"`
(marksAlign.js; `alignBand` says "18 marcas dos cortes do vídeo · 3 para
conferir"), dashed gold, the doubtful ORANGE with "confira", replacing marks
asks first, Salvar waits for **Usar as marcas** or **Desfazer** (back to the
marks before, and the cuts' offer again), touching a mark makes only it
ordinary. A new file forgets the cuts.
**The song's video or playback is a
Mídia row** (owner 2026-11-10): the timeline's "Vídeo ou playback…" opens
`PlaybackPicker.jsx` (Vídeos · Áudios, a search, the Mídia's rows through
`pickRows` of pedidos.js; a YouTube link listed but not chosen: it does
not play hidden) and "Do computador…" at its end, which brings the file
into the Mídia first (`pickRepeats`, `importMediaFiles`; Pular uses the
row already there); `isVideoUrl` knows .webm/.mov/.m4v/.mkv. **Swapping it
keeps the marks** (owner 2026-11-12: mark against the sung version, then
swap in the final playback; the toast offers Ajustar ao novo arquivo). **A song
that follows its marks plays its video as sound only by itself** (owner
2026-11-12, mockup "Editar o slide e só o som com marcas", V1–V4):
`songSoundWhy` in videoSound.js (tested) — `Song.playback_mode` "sound" (the
switch), "video" (the clip on the screens even with marks) or "" (sound
only while `syncedToMarks`: Pelas marcas with a time marked, the ones that came
from the video's cuts too: owner 2026-12-22, mark 22 = B); the timeline's
"No ar: Só o som | Vídeo e letra" shows what it does now and writes
"sound" or "video" once touched. YouTube never plays hidden. **Avançar sozinha** (owner
2026-10-22, Rodada P7 = A/A): the timeline's "Avanço: Não
| Pelas marcas | Por tempo" is `Song.follow_mode` (off | marks | time; ""
= by the marks when there are any, as before; `followModeOf`). **Por
tempo** is the band's mode, no media: `Song.slide_seconds` a slide ("Cada
slide", a NumBox, 8 s by default) and a slide's own `duration` its
exception (the slide picked in a list gets its NumBox; the same value as
the others clears it) — saved only Por tempo: in the other modes `duration`
is the gap between marks (`withTimings`), never read as an exception. On
air it is the `time` source of `content.follow` (`each` seconds; a follow
with no url runs on the live clock, `clockFollow` in player.js): it waits
for the player's "Iniciar letra por tempo" (P7-2 = A), the arrows go on
from the slide chosen, the clock's length is the song's (`timedLength`),
so the Setlist's Autoplay sees it end. **The console fills every slide's
start before it sends** (`withFollowStarts`/`followStarts` in
lyricSync.js, from `songContent`): Por tempo one after the other, and by
the marks a slide with none takes its share of the gap it sits in (from 0
before the first mark, up to the song's length after the last, else at the
marks' pace) — before P7 the follow skipped unmarked slides and Iniciar on
one went back to slide 1. The live state stays tiny (it is in every
output's chunk): it only learned `time` and `each`. **Procurar letra na
internet** (`LyricsSearch.jsx`, `electron/lyrics.cjs`; the browser preview
asks through the preview server too): "título – artista" (en/em dash, or a
hyphen between spaces: `splitQuery`) searches LRCLIB by `track_name` +
`artist_name`, anything else is free text; an LRCLIB upload with timed
lines (`syncedLyrics`, LRC) is preferred among duplicates and says **"com
tempo"**, and Importar brings its times in as the slides' marks
(`parseLrc`/`lrcMarks` in songImport.js, tested: in order, a chorus the
recording repeats never pulls the slides ahead, a slide not found stays
unmarked) plus the recording's length; the dialog says they are that
recording's times (its playback or video), not a band's. No other lyric
source (owner 2026-10-22: Letras has no public API, Vagalume's terms are
unclear; the letras.mus.br suggestions stay search-only). **Buscar marcas…**
(owner 2026-10-22, the mockup "Sincronizar · marcas do LRCLIB", S1 = C,
S3 = C, S4 = A; S2 = B reversed on 2026-12-25) asks
LRCLIB for the song's recordings (`lyrics` op `recordings`: every take with
its length and LRC, a busy 503/429 tried again after 1 s and 2 s) and
`rankRecordings` (`src/lib/console/lrcPick.js`, tested) measures each
against the playback: same length (±3 s) and how many slides `lrcMarks`
finds; a slide with no words ([Instrumental] alone) leaves that count, for it
can never match. **Always the list** (owner 2026-12-25, "Sempre a lista": a
take that matched went in by itself, S2 = B): `SyncMarks.jsx` shows every take,
the best one chosen and focused (`firstPick`: a take of the playback's length
with 80 % of the slides found and none out of its order, `autoPick`, else the
first usable), so Enter uses it, ↑ ↓ choose another; its chips say "9 de 10
slides batem", "Recomendada" and, on the row chosen, "Não bate: slide 9"
(`missingChip`; past three, "Não batem: 5 slides"); fewer than half
found = another song with that name, "Usar mesmo assim". With marks on the
song the foot says "As 15 marcas de agora saem · Desfazer traz de volta"
(`marksLeave`) and nothing else asks: one undo step. The marks come in
dashed (`sug`, Salvar off) in that recording's times; Espaço while it
plays sets the first one where the singing starts and every mark moves by
the same amount (`anchorMarks`, "andaram +5,1 s" with Desfazer); "Trocar a
gravação…" opens the same list; Pular keeps
them; any other edit makes them ordinary marks and moves only that slide.
Measured on two lyric videos of the church's playbacks (22/10): the LRC
times hit within a second at the median. The Biblioteca's "Na internet…"
still imports a take's marks (S1 = C). The button is **Buscar marcas ▾**,
a menu (B1 = B below): "Na internet (LRCLIB)…" (all of the above), "De
outra gravação da Mídia…" and, after a separator, "Distribuir pelo tempo…".
**It sits on a strip right under the play controls** (owner 2026-12-25; it was
gold in the empty stage and, after the first mark, grey inside the Letra
group, where he lost it; `markStrip`, `.sync-strip`): Buscar marcas ▾ — gold
while no slide is marked, outlined after —, "Gravar a partir do slide n"
(it goes on from the gold, "· linha 3" or "· vez 4" when that is what is gold: `recFrom`,
blankSlide.js; what is marked before it stays, and stopping leaves the gold where Espaço would mark next;
while recording "Gravando · slide n", gold, and at the end "Gravando · Espaço
tira a letra"), "Slide em branco aqui" and, at the
right end, "n/m slides marcados". It is there in both hosts whenever the song
has slides, with Ocultar edição, Lado a lado or the Letra group folded; that
group keeps No ar, Avanço and the list, and the empty stage only its
sentence: never a second copy of these buttons. In a 960 × 600 window the
stage gives the strip its room (`min-height` 116 px, 72 under a band), so the whole timeline
still shows. **Marcas de outra gravação** (owner 2026-12-16,
mockup "Marcas sem IA", A1 = B, B1 = B, C1 = A, M = A; plan phase 1;
phase 2, the video cuts, is Achar os cortes da letra; no AI, no voice models): the marks made
against one recording (the reference) carried to another of the same song
by the HARMONY. `src/lib/console/audioAlign.js` (pure, tested with
synthetic chord songs: a longer or shorter intro, a part cut, 0.9× tempo →
every mark within 0,15 s; an unrelated song → no match): both files mono
at 22 050 Hz, a log chromagram every 0,1 s (FFT 4096, 60 Hz–2,1 kHz),
smoothed and centred (`features`), DTW whose start and end are free on
either file and whose straight steps pay `SKIP` (a part only one has), cell
cost d − `BIAS` (so the free ends stop where the files stop resembling each
other); each mark follows a line fitted to the path near it (`mapFrame`),
by LINE (`line_starts`, the page's `starts`), always in the FILES' time
(Início and Fim never move the map). A mark is "confira" (`low`) where the
path costs more than `LOW_D`, falls in a part only the reference has, or
runs past 2× / under 0,5×; the two files do not match (`match` false)
when half the marks are low, the path is mostly unlike or covers under
40 % — under 10 % the marks are not moved at all (`HOLD_COVER`), and no
mark lands past the file's end. It runs in a module worker
(`audioAlign.worker.js`, via `marksAlignClient.js`: the browser decodes
the files at 22 050 Hz, the last two kept; the timeline's `WAVES` keeps
only peaks, so it decodes again), console only — never an output's path
(bundle-budget unchanged). The page's rules are
`src/lib/console/marksAlign.js` (tested). **The doors**: (A1 = B) Trocar…
on a song with marks whose old and new files can both be heard (`hearable`:
never a YouTube link, the live clock nor a file over 20 min) keeps the marks and says "Marcas
mantidas. Elas são de “X”." with **Ajustar ao novo arquivo**, and the gold
band (`.sync-note`) offers the same with "Manter como estão" until a mark
is touched; running, the band shows the progress and Cancelar (Esc too),
Trocar… and Salvar wait, and touching a mark cancels it and says why. (B1
= B) "De outra gravação da Mídia…" opens `AlignDialog.jsx`: the reference
among the Mídia's videos and audios (`refRows`: the song's own file, a
YouTube link, a missing file or one over 20 min off, with why; at first the
file the marks were made against, `marksOwner`, else one named like the song) and where
its marks come from — the current marks, or a LRCLIB take of the
reference's length (`rankRecordings` with its duration; asks before
replacing marks). **The result** waits like `sug` but per mark
(`aligned` = { from, door, dashed, low, match, before }): dashed gold,
the "confira" ones orange (`warn`: the flag filled, the time dashed, a chip;
"slide n · confira" on the stage), Salvar off ("Use ou desfaça as marcas
tracejadas"); a mark touched leaves the dashed (`touchAligned`), "Conferir
a próxima" plays from 3 s before the next orange one (`nextToCheck`),
"Usar as marcas" makes them ordinary, Desfazer (and Ctrl+Z: the undo entry
carries `aligned`) puts back the marks before. Not matching (C1 = A): every
mark orange, the orange band "As duas gravações não batem", Desfazer
filled and "Usar mesmo assim". No new item in the menu bar (M = A: it
acts on the page open, Marcar os tempos, never from the bar). The owner
measures real pairs with `node scripts/align-check.mjs <referência>
<playback> <marcas.json>` (ffmpeg decodes; `{ ref, play }`; goal: median
≤ 0,3 s, none past 1 s on pairs of the same structure). **Timers prontos** (Ferramentas › Timers, and its Relógio › Timer): 5, 10, 15, 30 and 60 min always, plus the church's own (`TimerPreset` rows, `src/lib/console/timerPresets.js`); a click prepares the timer, a double click sends it, and a timer on air takes or gives time with `tool.adjust` (−1, +1, +5 min; refused while the screens are locked). **Multiview** (the Programa's pill, or its right-click menu) turns the Programa monitor into **1, 2, 4 or 6 outputs at once** (owner 2026-11-12, P4 = A: the count Seg inside the monitor's top-right corner, shown on hover, and the Programa's menu › Saídas no Multiview; `layout.mvCount`, `MV_COUNTS`/`normalizeCount`; `mvTiles` keeps the WHOLE order and the first `mvCount` show; 2 and 6 letterbox their tiles: each output sits in its own 16:9 box, `.mx-fit` in MultiView.jsx, never cut at the sides — it was only a comment until 2026-12-01), each what is on air as that output shows it, with its own `OutputPref` (Palco and Pastor in their own layouts), and where it is on screen now from the output health rows; a quadrant's label picks its output (`src/lib/console/multiview.js`, tested). Only the Projeção quadrant (else Vídeo) plays videos. **Only the Programa moves** (owner 2026-11-09): every other preview — Telas e saídas' cards, the Editor's canvas, a Multiview tile but its moving one — is a still frame; a design drawn embedded plays its Projeção element only with `LayoutRenderer motion` (the Multiview's moving tile), and a card's design ticks every second only when it shows time (`layoutCountsTime` in layouts.js). The Prévia's output picker (the six buttons beside it) is gone (user decision 2026-10-12: the Multiview shows every output): the Prévia is the prepared stage as Projeção will show it, with Projeção's own settings and its own drawing when it has one (`previewDoc` in src/lib/console/previewDoc.js: a timer, a picture, a video or an aviso prepared keeps the item on air under it).

The desktop app's real data is in `%APPDATA%\KERYX` — never point a test at
it; smoke runs use a temp `KERYX_DATA_DIR`.

Secrets (Base44 tokens for the one-off import) are the user's to set in their
shell. Don't ask for their values and don't write them into tracked files.

## Verifying a change

While working, the loop is `npm test`, `npm run lint`, `npm run build`
and the browser preview — none of them open windows. **The desktop smoke
(`npm run desktop:smoke`, or `KERYX_SMOKE=1 npm run desktop:dev` when
touching `src/api`) runs once per release, never per task** (user
decision 2026-10-13: several sessions each ending in a smoke ran it over
and over): it opens real projection windows on their monitors, takes focus
and plays a test tone for ~5 minutes. Changes are made in batches across
sessions; a feature session stops at test, lint, build and the preview,
says what only the smoke (or `desktop:dev`) can confirm, and does not run
it or offer to. When the user says in some session that the batch is
ready for the release, that session runs the smoke once, on master with
every merged PR, and tells the user right before it starts. The quick look is the browser preview (`npm run dev`, the
side-panel "keryx-ui"): the real store and live engine on sample data in a
temp folder (`scripts/preview/`, `src/api/backends/preview.js`,
docs/desktop-architecture.md 8a); outputs open as tabs from Saídas. The
smoke and `desktop:dev` remain the truth for outputs, audio and displays. `KERYX_SCREENSHOT=<file.png>` makes a smoke run save a screenshot.
**The soak** (`KERYX_SOAK=<minutes>` on a smoke run or the installed app
with `KERYX_SMOKE=1`; `electron/soak.cjs`, plan and verdict in
`soakPlan.cjs`, numbers in `perfMetrics.cjs`, all tested) plays a service
on a loop over the outputs and writes a CSV every 30 s plus a JSON verdict
to the data folder; the diagnostic zip carries `desempenho.json` from the
same module. Only the owner runs it (docs/requisitos.md has the command);
the minimum PC there stays "provisório" until its CSVs come back.
Pure logic lives in tested modules (`src/lib/**`, `shared/`); the UI is
covered by the smoke's in-app checks.

Projection features need two windows to verify: the console drives the
outputs through the live state, on this computer (output windows) and on the
network (screens fed by `/api/events`). A change that looks right in one
window may not be in the other.

## Releasing (one session at a time)

Installed copies read whatever is "Latest" in
`comunidadegerar/keryx-releases`. Two sessions publishing the same version
(or one publish that dies half-way) leaves a release the updater cannot use,
so a release follows these rules. The steps and commands are in README ›
"Releasing a new version".

- **Only the release session releases.** That is the session the user asks
  in chat to publish a given version ("publica a 0.2.15"): the user picks it,
  release by release (user decision, 2026-10-12; before, one fixed session,
  "Plan KERYX phase 6"). It runs the batch's one smoke first, on master
  with every merged PR (see "Verifying a change"), and writes that
  version's note (`docs/release-notes/<version>.md`) before the build. Every other session
  ships features as normal PRs but never changes `version` in
  `package.json`, never opens a `release/<version>` branch or PR, and never
  runs `scripts/release-upload.cjs` (or `electron-builder --publish`). A session that sees a claim by another
  one (below) does not release: it tells the user. The rules below are the
  release session's.
- **Claim the version first.** The next patch after the latest published
  release is taken only when `release/<version>` is on origin with the
  version bump. Before pushing it, look for a claim: a `release/*` branch on
  origin or in any worktree, an open release PR, or a release already
  published. If one exists, do not release: tell the user, who picks the
  session.
- **Publish only when the user asks, once, from the release branch.** A publish
  that fails or is interrupted is never re-run blindly: look at the release
  first.
- **The build never publishes** (`electron-builder --publish never`):
  `node scripts/release-upload.cjs <version>` checks `release/`, refuses if
  `v<version>` exists in any state, and uploads it as **one draft**, the
  installer first and `latest.yml` last. `--publish always` is out: its
  parallel uploads each created the release (two drafts in 0.2.15 and
  0.2.16).
- **An upload makes a draft, never a public release.**
  `node scripts/release-check.cjs <version> --publish` checks it (the
  installer, its `.blockmap` and `latest.yml` are there, `latest.yml` names
  this version, the installer has the sha512 and size it names) and only then
  makes it public as Latest. Never make a draft public by any other route.
- **Repair in this order:** installer, blockmap, `latest.yml` last. Rebuilding
  changes the installer's hash, so after any rebuild `latest.yml` is written
  from the installer actually uploaded; an older `latest.yml` is never
  uploaded. A published version is never reused or deleted: fix forward with
  the next patch.
- The `comunidadegerar` token is for the release the user asked for, and
  nothing else.

## Merging PRs (one at a time)

- **One merge at a time.** Merge a PR only after the previous merge is on
  `master`. Never merge two PRs in a row without re-checking the second.
- **Check `master` right before each merge.** A green CI run only covers the
  `master` it ran against. If `master` moved (the PR shows "out-of-date with
  the base branch", or another PR merged since), update the branch with the
  base (`sync_with_base_branch` in a worktree, or merge `master` in), wait for
  CI to pass again, then merge.
- **Conflicts are resolved in the PR's own session**, then tested again
  (`npm test`, `npm run lint`, `npm run build`) before the merge.

## Watch out for

- **The console has no ticking clock** (`c` has no `now`: it re-rendered the
  whole console every second of the service). What shows the time calls
  `useLiveNow` itself (one shared timer per interval, `useLiveState.js`; the
  top bar's `Clocks`, the timers, the player); `ScreenRenderer` and
  `LayoutRenderer` without `now` keep their own, ticking only while they
  draw something that counts; a one-off read is `keryx.live.now()`.
- **Column names are the entity field names verbatim**, including camelCase
  (`"serviceId"`, `"startedAt"`). Quote them in SQL.
- **Ids are text, not uuid.** Imported Base44 rows keep 24-hex ids; new rows
  get a uuid string. Never cast `id` to uuid.
- **Unknown fields are dropped on write** (logged once per field in the main
  process), not rejected. Unknown fields in a filter or sort are errors.
- **Routes are in `src/App.jsx` only:** `/Console`, `/Janela` (a detached
  page of the console's window; `/Editor` lands there too; desktop only)
  and the output pages
  (`/Projection`, `/LyricProjection`, `/StageView`, `/VideoProjection`,
  `/CommunicationProjection`, `/PastorView`, `/StreamView`), the same output
  pages for network screens. A new output page goes there, in
  `electron/outputs.cjs`, its one factory name in `shared/outputNames.json`
  (main, the network list and the renderer all read it; the stored `name` of
  an output the operator renamed still wins) and, if screens on the network
  may open it, in
  `NETWORK_SCREENS`, and in a group of `GROUPS` (`src/lib/console/outputs.js`:
  Público, Palco, Transmissão). `/StreamView` (Transmissão) is network only:
  an OBS Browser Source, a transparent lower third, text only
  (`src/lib/streamCaption.js`); it is not an output window.
  **Every page is a lazy chunk** (Codex audit 2026-10-16): `lazy()` with
  its Suspense fallback (an output black, Transmissão transparent, the
  console's ground elsewhere — never a spinner), so an output loads the
  renderer and never the console's code. `scripts/bundle-budget.cjs` (a
  Vite plugin, tested) fails the build when an output's JS passes its
  budget or a stylesheet leaves the entry: every stylesheet is imported in
  App.jsx's list, in the old bundle's order (Tailwind last), so splitting
  changed no cascade. A new network page goes in its `OUTPUT_PAGES` too
  (`npm test` checks it against `NETWORK_SCREENS`); a heavy library the
  console needs only on demand is a dynamic `import()` (jspdf, pdf.js).
