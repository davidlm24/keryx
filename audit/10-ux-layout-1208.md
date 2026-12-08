# Auditoria de layout e hierarquia — 08/12/2026

Pedido do dono: procurar no console e nas janelas do KERYX os seguintes problemas de **forma**:
- cartões demais e caixas dentro de caixas, com componentes aninhados;
- empilhamento vertical e colunas únicas repetidas;
- layout monótono e hierarquia fraca;
- bordas desnecessárias e espaço mal usado.

E ainda: opções demais, opções duplicadas, ordem dos elementos e facilidade de uso.

Este documento não muda código. Toda proposta que mexe no desenho passa antes por um mockup com as marcas do dono. A vistoria de 07/12 (`09-ux-vistoria-1207.md`), que tratou de fluxo, estado ao vivo e textos, não é repetida aqui; ela só aparece quando um achado de layout encosta nela.

## 1. Como foi feito, e o que não foi

- **Base:** a `master` em 0fe650af (o PR 516 incluído), na prévia do navegador (`npm run dev`), com os dados de exemplo: 3 músicas, 1 culto, 1 tema e nenhuma Bíblia instalada. A faixa amarela "PRÉVIA DE DESENVOLVIMENTO" só existe na prévia.
- **Capturas:** 48 telas em `audit/screens-1208/`, em três tamanhos:
  - `big` = 1920×1080, o monitor da igreja;
  - `mid` = 1240×800;
  - `small` = 960×600, o notebook.
- **Medidas:** um script de leitura rodado em cada tela contou caixas, profundidade de caixas, controles visíveis, passos de tipo, texto abaixo de 12 px e a fração de "tinta" (ver o § 8, com os limites).
- **Método:** a crítica da skill **impeccable**, rodada em duas avaliações isoladas (dual-agent):
  - **A**, uma revisão de design sobre as capturas e o código, com as heurísticas de Nielsen, a carga cognitiva e as personas;
  - **B**, a evidência mecânica: o detector da impeccable, as medidas e o CSS.

  Além disso, um levantamento no código de todos os menus e portas. Os três foram cruzados aqui: o que só um viu está marcado como tal.
- **Decisões do dono:** cada achado foi conferido contra as decisões do CLAUDE.md.
  - Quando uma decisão registrada produz o problema, o achado diz **"revisitar decisão"** e cita a decisão.
  - Quando o app não cumpre a decisão, o achado diz **"erro"**.
- **Fora do escopo:** o celular, que teve rodadas próprias em 07 e 08/11, e as saídas, que são o que a congregação vê.
- **O que a prévia não mostra:**
  - monitores reais e som;
  - uma igreja com 200 músicas, 9 temas fixados ou uma Setlist de 25 itens;
  - a Bíblia com uma edição instalada.

  Os números de lista vazia e de "tinta" baixa refletem em parte os dados de exemplo; isso está dito em cada caso.

## 2. Resumo

O console é **de um produto só**: a linguagem de estado (verde no ar, dourado na prévia, as palavras NO AR e PRÉVIA, o "coberto"), o modelo preparar-e-enviar com Desfazer, o Pronto para o culto e a grade dos 66 livros não poderiam ser de outro app. O console **não sofre de cartões aninhados**. As linhas não têm fundo em repouso, e a cadeia mais funda é painel › texto. Os popovers estão limpos. O excesso de caixas está **nas janelas**, não no console.

O problema principal é de **hierarquia e de espaço**. Sete pontos pesam mais:

1. **O caminho do culto não aparece no "teste de apertar os olhos".** O maior objeto da tela é o Programa, que só confirma. A Prévia, onde o operador confere o próximo slide antes do Enter, tem menos da metade da largura dele. A Setlist, o mapa do culto, vira uma caixa de 4 linhas no canto em 1240 e em 960. (L2, L5)
2. **O que está vazio ocupa lugar.** Isso vale para:
   - o player parado, uma faixa de 64 px com botões apagados;
   - os 8 espaços tracejados de Temas;
   - as 3 camadas "vazio";
   - o "Selecionado · nenhum" da Bíblia, com 60 % da coluna;
   - a área de Notas vazia como aba inicial do Painel.

   Devolver esse espaço ao conteúdo ao vivo não exige layout novo. (L6–L9)
3. **Os botões de pânico não têm palavra.** Tela preta, Logo e Limpar são ícones numa pílula de 9 controles. A pílula fica por cima da imagem do Programa, exatamente onde aparecem a letra no terço inferior e o Aviso rápido. (L3)
4. **A mesma coisa em dois lugares.** Por exemplo:
   - Slides e No ar mostram a mesma lista;
   - Telas e saídas lista cada saída duas vezes;
   - o Planejar o culto tem dois jeitos de adicionar;
   - Ver e Configurações › Console repetem os painéis e a densidade.

   (L4, L11, L17, § 5)
5. **A Bíblia no notebook quebra uma decisão do dono.** Os livros ficam cortados embaixo, e os capítulos vêm de 3 em 3, de modo que Salmos 119 pede cerca de 40 cliques. A regra registrada é "os 66 livros sempre inteiros, nunca rolados". (L1)
6. **As janelas empilham superfícies e texto miúdo.** Dentro de uma janela há 5 níveis de fundo (o último degrau é de 5/255). Os Relatórios põem um cartão dentro de um painel dentro da janela. Em 18 das 48 telas o texto mediano tem 11 px. (L14, L15)
7. **Parágrafos fixos de instrução** ficam na frente do trabalho no Editor de música, no Editor da tela e no Editor de temas. O dono já escolheu outra regra para o Editar vídeo: "o ? ao lado dos controles, nunca um parágrafo fixo". (L13)

**Nota de heurísticas (avaliação A): 29/40, "bom".** As mais fracas são Consistência (2), Reconhecer em vez de lembrar (2) e Estética minimalista (2). As mais fortes são Controle e liberdade (4) e Flexibilidade e eficiência (4).

## 3. Achados

Severidade, pelo uso ao vivo:
- **alta:** atrapalha durante o culto ou quebra uma decisão;
- **média:** atrapalha a preparação ou desperdiça uma área grande;
- **baixa:** acabamento.

"Mockup" diz se a proposta muda o desenho e precisa passar pelo dono antes.

### Console ao vivo

**L1 · Bíblia no notebook: livros cortados, capítulos de 3 em 3**
- **Categoria:** espaço mal usado; facilidade de uso.
- **Tela:** `biblia-small`; `biblia-mid` para a paginação.
- **O que se vê:** em 960×600, a última linha do Novo Testamento (2Pe, 1Jo… Ap) fica cortada embaixo. Capítulos mostra "1 2 3 ›" e Versículos "14 15 16 ›". Em 1240, Capítulos pagina de 5 em 5 e deixa altura vazia embaixo.
- **Por que dói:** Salmos 119 vira umas 40 páginas de "›", e o fim do NT some.
- **Severidade:** alta.
- **Onde:** `src/lib/console/bibleFit.js` (`booksFit` devolve o menor tamanho mesmo quando não cabe; `numGrid`); `.bpick-books .bgrid` em `console.css`.
- **Decisão:** **erro**. "The 66 books are always whole, never scrolled" (owner 2026-10-29, R6) não se cumpre aqui.
- **Proposta:** abaixo de uns 680 px de altura, as três grades viram uma só, em etapas (livros → capítulos → versículos, com voltar), ou só as siglas numa grade de 8 colunas. Nunca paginar abaixo de 12 células.
- **Mockup:** sim.

**L2 · A Prévia é pequena e o Programa é o herói**
- **Categoria:** hierarquia; espaço.
- **Tela:** `console-big`, `console-mid`, `console-small` (e as `-ar-`).
- **O que se vê:**
  - Em 1920, o Programa ocupa a largura toda do centro (≈1000×560) e a Prévia tem ≈440×250, numa faixa com o Painel ao lado.
  - Em 960, a Prévia tem ≈280×160, com a pílula de Enviar ao ar dentro dela.
  - No teste de apertar os olhos, o primeiro objeto é o Programa, e o caminho Setlist → Prévia → Programa não aparece.
- **Por que dói:** a Prévia é onde se confere o que vai ao ar. Ela é a tela menor e mais baixa.
- **Severidade:** alta.
- **Onde:** `dock.js` (`prevPct` 44, `programaNatural`); `PreviaPanel` em `CenterPanel.jsx`.
- **Decisão:** **revisitar decisão**. "The Prévia (44 % of the centre at first)" e "the Programa alone … never takes more than its 16:9 … the rest goes to its neighbour (the Prévia's band)".
- **Proposta:** Prévia e Programa com a mesma largura 16:9, lado a lado ou um sobre o outro, e a faixa da Prévia com a altura do 16:9 dela.
- **Mockup:** sim, junto com L3, L5 e L6: os quatro disputam a mesma coluna.

**L3 · A pílula do Programa: 9 controles só de ícone, por cima da imagem**
- **Categoria:** hierarquia; facilidade de uso.
- **Tela:** `console-ar-big`, `console-ar-mid`, `console-ar-small`.
- **O que se vê:** "NENHUMA TELA · título · 1/2 · ↶ · camadas · multiview · Tela preta · Logo · Limpar · Encerrar" numa pílula de vidro no canto inferior direito do monitor. Em 960 ela se dobra num "…".
- **Por que dói:**
  - Tela preta, Logo e Limpar são as ações de pânico, e quem não decorou B, L e C precisa passar o mouse para ler o nome.
  - A pílula cobre o canto do monitor onde aparecem a letra no terço inferior, o Aviso rápido e a faixa de legendas.
- **Severidade:** alta.
- **Onde:** `ProgramaPill` em `CenterPanel.jsx`; `.prog-pill` e `kx-pill` (`bundle.css`).
- **Decisão:** **revisitar decisão**. "Its caption and controls are one pill inside the screen, bottom-right" (Rodada E1) e "Hover buttons are glyphs only" (G1). A G1 fala de botões de hover; os da pílula não são.
- **Proposta:** a pílula sai da imagem para uma faixa logo abaixo do monitor, junto com o player parado de L6. Tela preta, Logo e Limpar ganham a palavra a partir de 1240 e mantêm B, L e C.
- **Mockup:** sim.

**L4 · Slides e No ar mostram a mesma lista**
- **Categoria:** duplicadas; empilhamento.
- **Tela:** `console-ar-big`.
- **O que se vê:** com a Prévia vazia, a coluna Slides (altura toda) e a faixa No ar embaixo mostram os mesmos dois slides, com os mesmos estados.
- **Por que dói:** dois alvos para a mesma ação, cerca de 110 px gastos e a dúvida "em qual lista eu estou?". É também a confusão de nomes das personas: Slides, No ar, Prévia e Programa para quase a mesma coisa.
- **Severidade:** média.
- **Onde:** `SlidesPanel.jsx` (`handIsPrev`, `columnSource`); `OnAirPanel.jsx`; `MODULES.onair` (`dock.js`).
- **Decisão:** **revisitar decisão**. "Slides shows the Prévia's slides … else what is on air" junto com "No ar exists only while lyrics are on air".
- **Proposta:** a faixa No ar se recolhe (`gone`) enquanto os Slides mostram o ar. Assim ela aparece só quando a coluna está ocupada com outro item.
- **Mockup:** não; é uma regra de quando dobrar.

**L5 · A Setlist rebaixada em 1240 e 960**
- **Categoria:** ordem e hierarquia dos elementos.
- **Tela:** `console-mid`, `console-small`.
- **O que se vê:** a Setlist é uma caixa de ≈360×270 no canto inferior direito. A Biblioteca e os Slides ficam com duas colunas inteiras, e a dos Slides fica quase vazia quando nada está no ar.
- **Por que dói:** a ordem do culto é o mapa dos 90 minutos. No notebook, mostra uns 4 itens.
- **Severidade:** média.
- **Onde:** `fromArrangement`, faixas "medium" e "narrow" (`dock.js`).
- **Decisão:** **revisitar decisão**. "Medium, no right column — Camadas a drawer, the Setlist beside the Prévia; narrow, also the Biblioteca over the Slides".
- **Proposta:** na faixa média, a Setlist ganha a coluna direita inteira e os Slides vão para baixo da Prévia, ou viram aba da Biblioteca.
- **Mockup:** sim, com L2.

**L6 · O player parado reserva uma faixa inteira**
- **Categoria:** espaço.
- **Tela:** `console-big`, `console-mid`, `console-small`.
- **O que se vê:** 64 px com ⏮ −10 ▷ +10 ⏭ ■ apagados, "0:00", "--:--" e o volume em 100 %, com 55 % de opacidade.
- **Por que dói:** parece um player travado. No notebook, é cerca de 12 % da altura sem uso durante letra e Bíblia.
- **Severidade:** média.
- **Onde:** `PlayerBar.jsx` (`.player.is-idle`); `.pslot` (`console.css`); `PLAYER_SLOT` (`dock.js`).
- **Decisão:** **revisitar decisão**. "The player always visible, dimmed while idle — only its icon then, no placeholder words". A captura mostra mais do que "só o ícone": "0:00" e "--:--" são palavras de espera.
- **Proposta:** parado, uma tira de 28 px (volume, medidores e a faixa da pílula de L3). Com mídia, as duas linhas de hoje.
- **Mockup:** sim, com L2 e L3.

**L7 · Temas: 8 espaços tracejados**
- **Categoria:** cartões demais; monotonia.
- **Tela:** `console-big`, `console-ar-big`.
- **O que se vê:**
  - Um tema real e 8 "+" tracejados, ocupando cerca de 200 px da coluna direita o tempo todo.
  - Nas medidas, 9 das 30 caixas do console parado são esses espaços: a borda mais frequente da tela principal.
  - A legenda do nome deixa a 1ª fileira mais alta que as outras.
- **Severidade:** média. Em parte vem dos dados de exemplo: uma igreja com 9 temas fixados não vê nenhum espaço vazio.
- **Onde:** `ThemeStrip.jsx` (`TEMAS_SLOTS = 9`); `.tm-empty` (`console.css`).
- **Decisão:** **revisitar decisão**. "The Temas panel is its 9 slots … an empty slot is a dashed + … the panel is as tall as its slots".
- **Proposta:** só os temas reais e **um** "+", com o painel na altura do que tem.
- **Mockup:** não.

**L8 · Camadas sempre aberta, quase toda "vazio"**
- **Categoria:** contêiner demais.
- **Tela:** `console-big`.
- **O que se vê:** 4 linhas (Logo no canto, Sobreposição · vazio, Texto principal, Fundo · vazio) acima de Temas, em toda abertura.
- **Por que dói:** cerca de 140 px para um painel em que, segundo o próprio dono (28/10), só o Fundo é usado.
- **Severidade:** baixa.
- **Onde:** `Layers.jsx`; `Measure` / `locked.camadas`.
- **Decisão:** não contraria K1–K5. "Camadas is as tall as what it holds" permite um resumo.
- **Proposta:** uma linha-resumo ("Fundo · papel de parede · 🔒") que abre a lista inteira com um clique ou quando há logo ou sobreposição ativa.
- **Mockup:** sim.

**L9 · Coluna direita da Bíblia: "Selecionado" grande e Enviar ao ar fraco**
- **Categoria:** espaço; hierarquia.
- **Tela:** `biblia-big`, `biblia-mid`, `biblia-small`.
- **O que se vê:**
  - "Selecionado · nenhum" ocupa cerca de 60 % da altura da coluna e repete o texto já marcado em Ler.
  - "Enviar ao ar" é um botão cinza de ≈30 px no canto, longe da lista de versículos.
- **Por que dói:** o alvo de enviar é o controle menos visível da página. O `surfaces.md` pede *Enviar ao ar* com 40 px.
- **Severidade:** média.
- **Onde:** `BibleEnv.jsx` (o bloco Selecionado e o rodapé).
- **Decisão:** parcial. "The Selecionado list shows the slides that go out" fica, só que compacta.
- **Proposta:** Selecionado vira uma linha sob o monitor No ar ("Jo 3:16-18 · 2 slides"), com Enviar ao ar primário na largura toda logo abaixo. A altura liberada vai para as anotações e para o "Antes".
- **Mockup:** sim, com L1.

**L10 · O popover Saídas repete cada informação**
- **Categoria:** opções demais; duplicadas.
- **Tela:** `pop-saidas-mid`.
- **O que se vê:**
  - Cada uma das 6 linhas traz interruptor, ícone, nome, uma linha "Janela", a palavra "Fechada", o chip Recebe e o chip Destino: cerca de 40 elementos antes de Travar e do rodapé.
  - "Janela" repete o "Automático · janela" do chip, e "Fechada" repete o interruptor desligado.
  - 76 % do texto tem menos de 12 px, o maior índice das 48 telas.
- **Por que dói:** na emergência ("o projetor apagou"), o olho percorre 6 linhas duplas.
- **Severidade:** média.
- **Onde:** `Popovers.jsx` (`.kx-out-meta`, `.kx-out-ctl`; `rowStatus`, `placementWord` em `outputs.js`).
- **Decisão:** "Recebe and Destino share one line with no words (P1 = A)" fica. A linha meta não é decisão.
- **Proposta:** tirar a linha meta e a palavra de estado quando repetem o chip ou o interruptor; mostrar os chips só nas saídas abertas ou no foco; recolher o grupo Palco quando todas estão fechadas.
- **Mockup:** não.

### Janelas e páginas

**L11 · Telas e saídas lista cada saída duas vezes**
- **Categoria:** duplicadas; empilhamento vertical.
- **Tela:** `cfg-telas-mid`, `cfg-telas-small`.
- **O que se vê:**
  - O mapa dos monitores lista as 6 saídas ("X · Automático — não abre sozinha"), e a grade de cartões logo abaixo lista as mesmas 6 ("Abre numa janela").
  - Em 960, os cartões ficam abaixo da dobra.
  - Esta é a tela com mais passos de tipo (17) e com chips dentro de caixas com anel, dentro da janela.
- **Severidade:** média.
- **Onde:** `settings/TelasSection.jsx` (`.mmap-out`, `.mmap-loose`, a grade `auto-fill`).
- **Decisão:** **revisitar decisão**. O mapa (30/11, quadro 3 = B) e os cartões enxutos (H2) foram decididos em separado e hoje convivem.
- **Proposta:** uma lista só, com as miniaturas nos chips do mapa (ou o mapa dentro de cada cartão); o clique abre o Editor.
- **Mockup:** sim.

**L12 · Editor de música: a letra começa no meio da janela**
- **Categoria:** empilhamento vertical.
- **Tela:** `page-song-mid`, `page-song-big`, `page-song-small`.
- **O que se vê:**
  - Acima da caixa da letra há:
    - 3 cabeçalhos dobráveis;
    - os chips das 6 partes, "Dividir aqui" e "Duplicar estrofe";
    - Acorde e Anotação, os 6 chips de acordes e "Importar cifra";
    - um parágrafo de sintaxe de 3 linhas.
  - Em 960×600 sobram uns 170 px de letra.
  - Três controles de tamanho convivem: Estrofe/2/4/Outro, Tamanho na tela e o P/M/G das miniaturas, cujo sentido não se lê.
- **Severidade:** média.
- **Onde:** `SongEditor.jsx` (`.ed-help` e as barras de chips).
- **Decisão:** parcial. As dobras sobre a letra são do dono (30/11); o parágrafo, não.
- **Proposta:** uma barra só (Parte ▾, Acorde ▾ com os acordes do tom, Duplicar, Importar cifra, "?"). As dobras viram uma linha "Dados · Notas · Tamanho". O P/M/G das miniaturas ganha nome ou vai para o cabeçalho dos Slides.
- **Mockup:** sim.

**L13 · Parágrafos fixos de instrução nos editores**
- **Categoria:** hierarquia; espaço.
- **Tela:** `page-song-*`, `page-tela_palco-mid`, `page-tela_projecao-mid`, `page-tema-*`.
- **O que se vê:**
  - Editor de música: o parágrafo de sintaxe.
  - Editor da tela: três parágrafos sob o canvas.
  - Editor de temas: um parágrafo de 3 linhas sob o canvas ("A caixa abraça a letra…").
- **Severidade:** baixa.
- **Decisão:** a regra do Editar vídeo (vistoria 07/12, V3 = A): "the timeline's instructions are the '?' beside the controls, never a fixed paragraph". A proposta só a estende aos outros editores.
- **Proposta:** a mesma regra em todos os editores.
- **Mockup:** não; o padrão já foi aprovado.

**L14 · Janelas: cinco níveis de fundo e cartão dentro de cartão**
- **Categoria:** contêiner demais; aninhamento; bordas.
- **Tela:** `page-relatorios-mid` (o pior caso); todas as janelas.
- **O que se vê:**
  - **O remapeamento.** Dentro da janela, as cores sobem um degrau (`.console .kx-win` e `.win-body .kx-panel`, `console.css` ≈1365), então um campo ou cartão do console vira o 3º ou 4º degrau. Uma janela mostra bg-1, bg-2, bg-3, bg-4 e o preto das prévias, e o degrau bg-3 → bg-4 é de 5/255.
  - **Os Relatórios.** Seguem a cadeia `kx-win` › painel (bg-2) › `.rp-card` (bg-3) › texto: 96 % dos textos estão a 3 caixas de profundidade, o maior índice das 48 telas.
  - **O anel colado ao fundo.** Uma mudança de fundo com um anel na mesma borda se repete em `kx-mon-screen`, `.envtabs`, `.cfg-prev`, `.dmon .box`, `.cfg-door` (um cartão com borda e **mais escuro** que o painel onde está), `.sync-frame` e outros, além dos tokens de sombra de popover, diálogo e janela, que já trazem um anel de 1 px.
- **Severidade:** média.
- **Onde:** `console.css` (o remapeamento, `.rp-card`, `.cfg-door`); `tokens.css` (as sombras).
- **Decisão:** "the page's panels sit 6 px under the rule … one grey step up (`.win-body .kx-panel`: bg-2, fields bg-3, pressed bg-4)" (owner 2026-10-22) é decisão: **revisitar decisão** só para o degrau extra dos cartões internos.
- **Proposta:** dentro de uma janela, um painel não carrega cartão próprio. Os Relatórios ficam com títulos e linhas sobre o painel, e o fundo **ou** o anel marca a borda, nunca os dois.
- **Mockup:** sim, pela regra do dono para mudança visual, mas pequeno.

**L15 · As janelas falam em 11 px**
- **Categoria:** hierarquia.
- **Tela:** as Configurações, o Planejar o culto, os Relatórios, a Escola, o material, o aviso e o Editor da tela.
- **O que se vê:** o texto mediano tem **11 px em 18 das 48 telas**, todas janelas ou popovers; o console fica em 12–13. Texto abaixo de 12 px:

  | Tela | Texto < 12 px |
  |---|---|
  | Saídas | 76 % |
  | Escola | 69 % |
  | Configurações › Bíblia | 68 % |
  | Configurações › Console | 64 % |
  | Configurações › Temas | 59 % |
  | Configurações › Culto | 56 % |
  | Planejar o culto | 53 % |

- **Por que dói:** o `surfaces.md` reserva os 11 px para telemetria. A persona "voluntário de 60 anos no notebook" lê dicas cinzas de 11 px competindo com os rótulos.
- **Severidade:** média.
- **Onde:** as dicas e as linhas de escopo (`fs-meta`), em `console.css` e nas seções.
- **Decisão:** não contraria. A regra de tipo é que só a telemetria use 11 px.
- **Proposta:** rótulos e valores em 12–13; 11 só para metadados de verdade; e menos dicas (L16).
- **Mockup:** não.

**L16 · Configurações: conexões em três seções e títulos em três camadas**
- **Categoria:** ordem e hierarquia; empilhamento.
- **Tela:** `cfg-rede-mid`, `cfg-conexoes-mid`, `cfg-sincronizacao-mid`; todas as `cfg-*`.
- **O que se vê:**
  - KERYX no celular mora em "Telas na rede", o GERAR sozinho em "Conexões" e a conta Google em "Sincronização". O menu da barra junta celular e sincronização em Ferramentas › Conexões.
  - Toda seção empilha três títulos antes do primeiro ajuste: CONFIGURAÇÕES, o nome da seção e "deste computador" / "da igreja · viaja no backup".
  - Cada grupo é separado duas vezes, por 12 px e por um filete (`kx-group`, `bundle.css` ≈267). As seções com pouco conteúdo ficam com 7–13 % de tinta.
- **Severidade:** média.
- **Onde:** `settings/SettingsView.jsx` (a linha de escopo); `lib/console/settings.js` (`SCOPE_LABEL`); `RedeSection.jsx`, `PhonesBlock.jsx`, `ConexoesSection.jsx`, `SyncSection.jsx`.
- **Decisão:** **revisitar decisão**. Conexões com o GERAR primeiro (D1 = A, 18/11) e o KERYX no celular em Telas na rede (27/10).
- **Proposta:**
  - "Conexões" junta celular, GERAR e Sincronização, como o menu já faz, e "Telas na rede" fica só com as telas.
  - O escopo vira um chip na linha do título.
  - O grupo se separa por espaço **ou** por filete.
- **Mockup:** não, exceto o chip.

**L17 · Planejar o culto: dois jeitos de adicionar e um Excluir fora do lugar**
- **Categoria:** duplicadas; ordem.
- **Tela:** `page-planner-big`, `page-planner-mid`, `page-planner-small`.
- **O que se vê:**
  - O campo Adicionar rápido acima da lista e uma barra de 9 botões "Adicionar:" abaixo dela, em 2 linhas no notebook.
  - "Excluir culto…" dentro do grupo "Papel de parede e tema".
  - O interruptor se chama "Avançar sozinho" aqui e "Autoplay" na Setlist.
- **Severidade:** média.
- **Onde:** `ServicePlanner.jsx` (`.pl-add-k`, `.pl-danger`).
- **Decisão:** o Adicionar rápido é do dono (30/11). O nome "Autoplay" só no rótulo da Setlist é decisão (O3), mas dois nomes para o mesmo interruptor em duas telas pede **revisitar**.
- **Proposta:** os 9 tipos viram "Adicionar ▾" ao lado do campo, e o Excluir culto… vai para o menu da aba.
- **Mockup:** não.

**L18 · Editor da tela: ajustes desalinhados e fantasmas sobrepostos**
- **Categoria:** hierarquia.
- **Tela:** `page-tela_palco-mid`, `page-tela_projecao-mid`.
- **O que se vê:**
  - Uns interruptores têm a descrição ao lado; outros (Cifra, Anotações) a têm embaixo.
  - Em "No ar", os elementos apagados se sobrepõem: um relógio 09:55 atravessa a letra, e há dois títulos.
- **Severidade:** baixa.
- **Onde:** `settings/ajustes/*`; `is-off`, `is-rule`, `is-empty` do `LayoutRenderer`.
- **Decisão:** não contraria. Mostrar a causa de cada elemento é decisão; o jeito de desenhar, não.
- **Proposta:** uma coluna de descrição constante; o fantasma desenhado só no elemento escolhido ou sob o mouse, ou como contorno sem o texto.
- **Mockup:** sim.

**L19 · Editor de temas: a barra de texto em 3 linhas e o título de "Nome e padrão"**
- **Categoria:** aninhamento; hierarquia.
- **Tela:** `page-tema-mid`, `page-tema-small`.
- **O que se vê:** a barra "tipo Word" quebra em 3 linhas na coluna de 400 px, e o grupo "Nome e padrão" mostra o próprio título.
- **Severidade:** baixa.
- **Onde:** `editor/TextBar.jsx`; `ThemeEditor.jsx`; a regra do primeiro grupo em `console.css`.
- **Decisão:** **erro**. "The first static group right under a panel's title shows no title of its own (… the Editor de temas' Nome e padrão …)". A barra entre o título e o grupo provavelmente quebra o seletor.
- **Proposta:** a barra corre por cima do canvas, na largura toda, ou guarda o excesso em "Mais ▾"; o seletor considera a barra.
- **Mockup:** não, só para a correção do título.

**L20 · As janelas não usam o monitor de 1920**
- **Categoria:** espaço.
- **Tela:** `page-song-big`, `page-planner-big`, `page-tema-big`.
- **O que se vê:**
  - As janelas ficam com 1240–1360 px, centradas, deixando cerca de 560 px de console escurecido.
  - Os Slides do Editor de música ficam com ~500 px vazios.
- **Severidade:** baixa.
- **Onde:** `src/lib/console/winLayout.js` (os tamanhos padrão).
- **Decisão:** **revisitar decisão**. "Two sizes (Padrão, and .is-editor) … one size per kind kept on this computer".
- **Proposta:** o tamanho padrão em % da tela (≈85 × 88 %), com o tamanho que o operador guardou ainda valendo.
- **Mockup:** não.

**L21 · A faixa de Editar painéis quebra em 1240**
- **Categoria:** layout.
- **Tela:** `console-editar-paineis-mid`.
- **O que se vê:** "Concluir", a saída principal, fica sozinho na 2ª linha. Os cabeçalhos aparecem truncados ("BIBLI…"), e a Prévia diz "PRÉVIA" duas vezes (cabeçalho de edição e selo).
- **Severidade:** baixa.
- **Onde:** `Arrange.jsx`.
- **Decisão:** coerente com "wraps only when it must" (A4, 14/11); a proposta só faz não precisar.
- **Proposta:** Concluir sempre na ponta direita; Tamanhos, No ar e Travar num "Opções ▾".
- **Mockup:** não.

### Acabamentos

**L22 · O verde de "ok" é o mesmo do "no ar"** (baixa)
- `--air` e `--ok` valem os dois `#30a46c` (`tokens.css`).
- Os chips de licença "CC BY 4.0" de `cfg-biblia-mid` usam o verde do NO AR.
- O dono separou os nomes ("green 'OK/connected/done' is `ok`, never the on-air tokens"), mas o valor igual desfaz a intenção.
- **Proposta:** `ok` com outro tom, ou chips de licença neutros.
- **Mockup:** não.

**L23 · Tipo de material: 9 cartões com descrição** (baixa)
- `page-material-mid`: 9 cartões (≈220 px) acima do Título, numa coluna centrada com ~240 px vazios de cada lado (`MaterialView.jsx`, `.sv-types`).
- **Proposta:** uma lista à esquerda (como o "Tipo" do Aviso), com a descrição só do escolhido.
- **Mockup:** não.

**L24 · Versículos são cartões; a regra diz linhas** (baixa; conferir com o dono)
- `.kx-verse` é um cartão com fundo e cantos (`bundle.css` ≈520), como se vê em `biblia-mid`.
- O CLAUDE.md diz "Slides and verses are rows … a row with a 1 px separator and no card" (14/10), mas a regra de padding de 16/10 fala em "verse cards".
- **Ação:** perguntar qual vale antes de mexer.

**L25 · Botões de cabeçalho com glifos obscuros** (baixa)
- O "|||\" da Biblioteca ("Abrir a Biblioteca de mídia"), o "Ref." e a paleta da Bíblia só se leem pelo tooltip.
- **Decisão:** **revisitar decisão** só para as portas de cabeçalho, não para os botões de hover (G1).
- **Proposta:** uma palavra curta nas portas de cabeçalho a partir de 1240.
- **Mockup:** não.

## 4. Onde o problema se concentra

| Categoria do pedido | Achados | Leitura |
|---|---|---|
| Cartões demais | L7, L14, L23, L24 | Pouco no console; nas janelas e nos espaços vazios de Temas. |
| Contêiner demais / caixas em caixas | L8, L14, L19 | Concentrado nas janelas (o remapeamento de fundos). O console é plano. |
| Aninhamento excessivo | L14 (Relatórios), L19 | Só os Relatórios passam de 2 níveis reais. |
| Empilhamento vertical | L11, L12, L16 | Editor de música, Telas e saídas, Configurações. |
| Coluna única repetida / monotonia | L5, L7, L16 | As faixas 1240 e 960 derivam da de 1920 tirando colunas. |
| Hierarquia visual fraca | **L2**, L3, L9, L15, L18, L22 | O maior peso: o Programa ganha da Prévia e da Setlist. |
| Bordas desnecessárias | L14, L16 | O fundo e o anel na mesma borda; o grupo separado duas vezes. |
| Espaço mal usado | **L1**, L2, L6, L7, L8, L9, L20 | Os vazios em repouso e a Bíblia no notebook. |
| Opções demais | L10, L17, § 5 | Saídas, Planejar o culto e 12 menus com mais de 8 itens. |
| Opções duplicadas | L4, L11, L17, § 5 | Ver × Configurações, Slides × No ar, mapa × cartões. |
| Ordem dos elementos | L5, L16, L17 | A Setlist, as conexões, o Excluir culto. |
| Facilidade de uso | L1, L3, L25 | Pânico sem palavra e a Bíblia no notebook. |

## 5. Opções e portas

Levantado no código (`menuBar.js`, `menuLabels.js`, os menus de linha e os "+" de cada painel, `settingsSearch.js`).

### Menus com mais de 8 itens

- **Barra:** Culto (8 fixos + até 13 cultos), Música (12 + submenu), Ferramentas (10–11), Ajuda (9) e Ver (15 ou mais).
- **Linhas:**
  - a música na Biblioteca (10);
  - a mídia na Biblioteca (até 12);
  - o "Mostrar na Biblioteca" (10);
  - o item da Setlist (11 a 15: "Ao terminar" com 4 opções, Subir, Descer, Quem canta, Tirar quem canta…);
  - o tema em Temas (9);
  - o arquivo na Mídia (até 13);
  - o título da Setlist, com muitos cultos.

**Candidatos a um segundo nível** (não a sair):
- no item da Setlist, Subir e Descer (o arrastar e o teclado já fazem) e o grupo "Ao terminar" num submenu;
- na mídia da Biblioteca, "Abrir a Mídia", quase igual a "Editar" para uma imagem ou PDF (os dois abrem a Mídia);
- em Temas, as três opções de miniatura do "+" num submenu "Miniaturas".

### Portas repetidas que **ficam** (decisão do dono)

- "Adicionar à setlist" em toda linha que pode ir e o "um lugar para todas as portas".
- "Planejar o culto" na barra (Culto), no botão da Setlist e no Pronto para o culto.
- Tela preta, Logo, Limpar e Encerrar na pílula, com o mesmo menu no clique direito.
- "Sobre" e "Atualizar agora" no menu do logo e em Ajuda.
- Toda a barra também na busca (`/`).

### Repetições que **não** têm decisão por trás

| Ação | Portas | Proposta |
|---|---|---|
| Painéis: módulos, densidade, restaurar | Ver e Configurações › Console | Configurações só aponta para o Ver. |
| Versículos por slide, Ref. | a linha da Bíblia e Configurações › Bíblia e músicas | Idem: o lugar vivo manda. |
| Trocar o culto ativo | menu Culto e o título da Setlist (a mesma lista); a aba do Planejar | Ficar com o título da Setlist e a barra. |
| Verificar tudo | Ajuda, Saídas, Pronto para o culto, Primeiros passos e a busca | Tirar do Saídas (o Pronto já leva). |
| Configurações › Telas e saídas | o logo › "Configurações", o Saídas › "Telas e saídas", o Multiview › "Ajustes das saídas…" | Um nome só: "Telas e saídas". |
| Tema da Bíblia | Música › Tema da Bíblia…; Temas › "Usar na Bíblia"; Configurações › Temas padrão | Um nome só. |
| Edições da Bíblia | Música (2 itens), o "+" da Bíblia, o Pronto para o culto, Configurações | Fica (são portas de contexto), mas com um nome. |
| Planejar o culto | além das 3 decididas: o menu do título da Setlist e **dois** botões no Pronto para o culto ao mesmo tempo | Um botão no Pronto; o do título sai. |
| Atalhos | Ajuda e Configurações › Console › Atalhos (que mostra a lista inteira) | Contraria "Atalhos only in Ajuda": Configurações mostra só os ajustes. |
| Do computador… / Link do YouTube… | menu Mídia, o "+" de cada aba da Biblioteca, a barra da Mídia, o campo da aba Vídeos | Fica; o campo da aba Vídeos é o que sobra. |

### Mesmo sentido com nomes diferentes

- "Importar músicas…" (barra) e "Do computador…" (o "+" de Letras).
- "Importar uma pasta…" e "Uma pasta inteira…".
- "Buscar letras na internet…" e "Na internet…".
- Enviar ao ar, "Ir" (botão da linha da Setlist) e "Tocar" (botão da Mídia).
- "Tocar todos" e "Tocar em sequência" (a mesma função na Mídia).
- "Encerrar…", "Encerrar a projeção" e "Encerrar tudo".
- "Mostrar logo" e "Logo".
- "Abrir a pasta de dados" (Ajuda) e "Pasta de dados › Abrir".
- "Novidades" e "Ver novidades".
- "Autoplay" e "Avançar sozinho" (L17).

### Mesmo nome, coisas diferentes

- **"Atalhos":** a lista em Ajuda; os ajustes de teclas em Configurações; e os atalhos de regra em Ajustes › Conteúdo.
- **"Novo culto":** abre o Planejar no menu Culto, mas copia a Setlist em "Guardar no culto…".
- **"Timers":** o menu põe um timer na Prévia, o "+" da Setlist adiciona um item, e o Painel tem uma aba com esse nome.
- **"Avisos":** a lista da igreja (Ferramentas) e o visual do Aviso rápido (Configurações › Telas e saídas).
- **"Mídia":** o nome do menu e o 1º item dele.
- **"Restaurar":** os painéis (Console) e um backup (Backup).

### Fora da regra do "…" (o "…" só quando o comando pede algo antes de agir)

"Editar…" (Camadas), "Qualquer outro culto…", "Ajustes das saídas…", "Camadas…", "Configurações › Temas e fundos…", "Bíblias instaladas…" e "Editar tema…" abrem uma página ou um painel; não pedem nada.

### Textos e comentários desatualizados no código

- `menuBar.js:15` fala em "four menus" (são cinco).
- `menuBar.js:225` cita um título "Culto de hoje" que não existe mais.
- O botão Menu diz "Culto, Música, Mídia e Ferramentas" e deixa a Ajuda de fora (`TopBar.jsx:103`).
- `settingsSearch.js:99` lista "No ar e Setlist" nos módulos (o certo é "Painel", sem a Setlist).
- `ConsoleSection.jsx:114` diz que os Atalhos estão no menu do logo, e não estão.
- Seis entradas de `MENU_LABELS` são construídas por um menu só, contra a regra "2+ menus": abrirNoYouTube, temasEFundos, fundos, avisoRapido, timers e favoritar.
- Ações compartilhadas escritas à mão em vez de `menuItem`: Fixar no console, Tornar padrão, Escolher fundo…, Limpar a seleção, Encerrar o culto…, e os itens da pílula duplicados em `Console.jsx` (menu e busca).

## 6. O que está bom e deve ficar

- **Uma linguagem de estado:**
  - verde no ar, dourado na prévia;
  - o cinza do "parou aqui" e as listras do coberto;
  - o estado também em palavra (`StateTag`, `.kx-state`).

  É igual em Slides, No ar, Setlist e Biblioteca.
- **Preparar e enviar com rede de segurança:** Esc com Desfazer, Travar telas, as teclas ao vivo. É o modelo certo para uma cabine escura.
- **O Pronto para o culto:** cada pendência com o botão que a resolve. É o melhor padrão do app e serve de modelo para o Verificar e para o Saídas (L10).
- **A grade dos livros da Bíblia** (sigla, nome e a barra do testamento), rápida em 1920 e em 1240.
- **Uma janela com Voltar**, a barra enxuta e o mesmo quadro em todas as páginas. O Planejar o culto, com formulário e setlist lado a lado, está bem proporcionado.
- **O console é plano:** as linhas não têm fundo em repouso, e os popovers têm zero caixas aninhadas. O excesso de caixas é problema das janelas, não do console, e o redesenho não precisa mexer na estrutura do dock.
- **O teclado e a busca** (`/`, Ctrl+Enter, Shift+Enter) servem bem quem já conhece o app.

## 7. Proposta em fases pequenas

**Fase E · Acabamentos sem desenho novo**
- **Itens:** L10, L13, L15, L17, L19, L21, L22, L23, os nomes e o "…" do § 5, e os comentários desatualizados.
- **O que fazer:** textos, uma regra de CSS, a ordem de um menu e duas correções contra decisões (L19 e o "Atalhos" de Configurações). L22 muda um token, e o dono escolhe o tom.
- **Modelo:** Sonnet ou Opus, médio.

**Fase F · "O vazio não ocupa lugar"**
- **Itens:** L4, L7, L8.
- **O que fazer:** o espaço volta para o conteúdo ao vivo sem layout novo.
- **Antes:** um mockup curto, porque L7 e L4 revisitam decisões.

**Fase G · O centro do console**
- **Itens:** L2, L3, L5, L6.
- **O que fazer:** um mockup só, porque os quatro disputam a mesma coluna. O tamanho da Prévia contra o Programa, a pílula saindo da imagem, a tira do player parado e a Setlist nas faixas 1240 e 960 são uma decisão de produto com efeitos cruzados.
- **Modelo:** Fable no mockup, Opus na construção.

**Fase H · A Bíblia no notebook**
- **Itens:** L1, L9.
- **O que fazer:** um mockup das grades em etapas ou só com as siglas, mais a coluna direita compacta com Enviar ao ar.
- **Por que primeiro:** L1 é **erro** contra uma decisão registrada; entre as fases com mockup, esta é a primeira a fazer.

**Fase I · Janelas mais leves**
- **Itens:** L11, L12, L14, L16, L18, L20.
- **O que fazer:** um mockup com Relatórios, Telas e saídas, Editor de música e uma seção de Configurações aplicando "painel sem cartão interno", "fundo ou anel" e "conexões juntas".

**Não recomendo:**
- Trocar o modelo do dock ou dos painéis livres: o problema está nos padrões de cada faixa de largura, não no modelo.
- Tirar portas decididas (§ 5): elas atendem hábitos diferentes, e a busca cobre o resto.
- Pôr palavra em todo botão de hover: a regra G1 serve as linhas. A mudança vale só para as ações de pânico (L3) e as portas de cabeçalho (L25).
- Um tema claro ou "menos escuro": a cabine escura pede o que está aí.

## 8. Evidências e limites das medidas

**Capturas** (`audit/screens-1208/`, 48 arquivos):
- Console: `console-{big,mid,small}` (parado) e `console-ar-*` (música no ar).
- Bíblia: `biblia-*`.
- Painéis: `console-editar-paineis-mid`.
- Popovers e menus: `pop-*`. A `pop-biblioteca-linha-mid` saiu com o menu do Programa, não o da linha; o menu da linha foi conferido no código (§ 5).
- Configurações: `cfg-*` (as 11 seções em 1240) e `cfg-telas-small`.
- Páginas da janela: `page-*`.

**O detector da impeccable** não acusou nada de layout no código (JSX e CSS) nem na página aberta. As regras de cartão aninhado e de espaçamento pedem o DOM desenhado, e a página nunca termina de carregar (o fluxo de eventos fica aberto). Pelo DevTools, ele achou só a faixa amarela da prévia e as listras dos estados "vazio" e "coberto". Os dois são falsos positivos.

**Medidas, por tela** (os números completos ficaram fora do repositório):

| Tela | Caixas acima do texto (mediana / máx., já corrigidas) | Controles | Texto < 12 px | Tinta |
|---|---|---|---|---|
| console-big (parado) | 1 / 3 | 78 | 35 % | 24 % |
| console-ar-big | 1 / 3 | 86 | 40 % | 26 % |
| biblia-big | 2 / 3 | 136 | 46 % | 20 % |
| console-small | 1 / 2 | 40 | 35 % | 26 % |
| pop-saidas-mid | 0 / 2 | 16 | 76 % | 42 % |
| cfg-telas-mid | 1 / 3 | 34 | 65 %* | 31 % |
| page-relatorios-mid | 2 / 3 | 9 | 53 % | 29 % |
| page-song-mid | 1 / 3 | 40 | 38 % | 43 % |
| page-planner-mid | 1 / 3 | 45 | 53 % | 32 % |
| cfg-backup-mid | 0 / 1 | 14 | 13 % | 7 % |

\* Inflado pelas miniaturas das saídas.

**Limites:**
- **Contorno da página:** o `body` e o contorno do console contam como caixas (+2 na página inteira, +1 numa janela). A tabela já desconta.
- **Botões com fundo:** um segmentado, um campo ou uma célula de livro contam como caixa. Por isso a Bíblia soma 113 caixas: são as células.
- **Tinta:** a "tinta" ignora o que tem `pointer-events: none` (o véu de Editar painéis) e conta como vazio o espaço interno das linhas.
- **Miniaturas:** o tipo dentro das telas em miniatura (monitores, cartões, canvas) entra nos passos de tipo e no texto pequeno.
- **Dados de exemplo:** listas curtas, nenhuma Bíblia instalada e um tema só.
