# Vistoria de UX e arquitetura de interação — 07/12/2026

Pedido do dono: uma auditoria da operação ao vivo (console, Bíblia, editor de vídeo, menus), com diagnóstico priorizado, inventário das ações repetidas, tabela de fluxos e um plano em fases pequenas. Este documento não muda código. As ondas 1 a 4, que nasceram da mesma vistoria e já tinham as marcas do dono, estão em PRs próprios e aparecem aqui como "feito".

## Como foi feito, e o que não foi

- **Lido no código:** três varreduras (controles ao vivo, Bíblia, menus e portas repetidas), com arquivo e linha. É a fonte da maior parte do inventário.
- **Visto na prévia do navegador** (`npm run dev`, dados de exemplo, 1366 × 768): o console com uma música no ar e outra na prévia, o Editar vídeo, a Bíblia e Configurações › Console. As capturas estão em `audit/screens-1207/`.
- **Não testado:** saídas reais (projetor, palco, telas na rede), som, teclado físico com o KERYX em primeiro plano, vários monitores, o celular. A prévia não tem saídas. Tudo o que depende disso está marcado **[desktop]**.
- Nada aqui foi medido com voluntários. Os "passos" da tabela de fluxos contam interações (um clique, uma tecla, um texto digitado), não tempo.

Legenda das evidências: **[código]** lido no código · **[prévia]** visto na prévia · **[hipótese]** inferido, não conferido · **[desktop]** precisa do aplicativo.

## 1. Diagnóstico priorizado

Gravidade: **Alta** = pode pôr a coisa errada na tela ou deixar o operador sem saber o que está no ar · **Média** = atrasa ou confunde, sem risco para a tela · **Baixa** = acabamento.

| # | Problema | Onde | Gravidade | Estado |
|---|---|---|---|---|
| D1 | "No ar" e "na prévia" eram só cor nas linhas; as palavras existiam só para leitor de tela | `kx.jsx` `Row`, `SlidesPanel.jsx` [código] | Alta | **Feito** (Onda 2, PR 509): etiquetas NO AR e PRÉVIA [prévia] |
| D2 | Tela preta, Logo, Limpar e Parar não diziam o que deixam no lugar; só a pergunta do Encerrar dizia | `CenterPanel.jsx`, `PlayerBar.jsx` [código] | Alta | **Feito** (Onda 1, PR 508): `airActions.js`, testado contra `applyOp` |
| D3 | O Esc encerra na hora e o botão pergunta; sem escolha para quem prefere outra coisa | `Console.jsx`, `liveKeys.js` [código] | Alta | **Feito** (Onda 2): `User.esc_key`. O padrão não mudou. Teclado real **[desktop]** |
| D4 | Autoplay ligado só aparecia no interruptor do rodapé, com a mesma palavra ligado ou desligado | `Rundown.jsx` [código] | Alta | **Feito** (Onda 2): etiqueta no cabeçalho e frase no rodapé [prévia] |
| D5 | Da Bíblia não há como voltar ao que estava no ar antes: o "Voltar ao anterior" só existe na pílula do Programa, no outro ambiente | `BibleEnv.jsx` (a pílula do No ar só tem Tela preta, Logo, Limpar, Encerrar) [código] | Alta | **Feito** (Fase A): a linha "Antes: … · Voltar" sob a tela do No ar [prévia] |
| D6 | O duplo clique envia ao ar e não havia como desligar; o aviso disso era um tooltip | 16 listas [código] | Média | **Feito** (Onda 2): `User.double_click` |
| D7 | Na Bíblia nada dizia onde digitar a referência | `BibleEnv.jsx` [código] | Média | **Feito** (Onda 4, PR 511) [prévia] |
| D8 | Editar vídeo: "Aqui" não dizia o que marca; o Fim dizia "Sai do ar aqui" (é onde o som começa a descer); tudo com o mesmo peso | `SyncView.jsx` [código] | Média | **Feito** (Ondas 1 e 3, PRs 508 e 510) [prévia] |
| D9 | Adicionar à setlist cai em lugares diferentes conforme a porta: música vai ao fim, seção e aviso vão para baixo do item da prévia, o arrasto cai onde soltar | `useSetlistWrites.js` (`addSong`, `addRowToSetlist`, `addStageToSetlist`) [código] | Média | **Feito** (Fase B, escolha A do dono): toda porta põe o item depois do item da setlist que está na prévia, senão no fim [prévia] |
| D10 | O aviso de adicionar diz só "na setlist": não diz se é a Setlist compartilhada ou um culto. A Mídia aberta pelo Planejar o culto adiciona à Setlist do console, não ao culto que está sendo planejado | `useSetlistWrites.js` `ensureService`, `MediaView.jsx` [código] | Média | **Feito** (Fase B): o aviso diz onde entrou e em qual lista; a Mídia vinda do planejador adiciona ao culto dele |
| D11 | A pergunta de mudanças não salvas só oferece Descartar ou Cancelar; quem quer salvar tem de cancelar e procurar o Salvar | `ConfirmDialog.jsx` e os editores [código] | Média | **Feito** (Fase C): Salvar, Descartar e Continuar editando, o Enter em Continuar [prévia] |
| D12 | Na Bíblia, o modo Buscar deixa o seletor Ler / Comparar sem nada marcado | `BibleEnv.jsx` (`MODES` não tem "buscar") [código] | Baixa | **Feito** (Fase D): o seletor mostra Busca enquanto a busca está aberta [prévia] |
| D13 | Vídeos e imagens da Biblioteca só entravam na setlist arrastando | `Library.jsx` [código] | Média | **Feito** (Onda 1) |
| D14 | O Ver listava os painéis do console com a Bíblia na tela | `Popovers.jsx`, `layoutChoices.js` [código] | Baixa | **Feito** (Onda 1) [prévia] |
| D15 | Textos velhos (relógio do culto, (+) da Setlist, Primeiros passos, "Biblioteca de mídia") e dois erros pequenos | vários [código] | Baixa | **Feito** (Onda 1) |
| D16 | Ações que só aparecem ao passar o mouse nas linhas (Editar, Adicionar, Telas de vídeo): quem usa só o teclado as vê ao focar a linha, mas num toque não aparecem | `bundle.css` `.kx-row-acts` [código] | Baixa | **Aberto**, sem fase: o clique direito tem as mesmas ações; registrar e não mexer |
| D17 | Com a janela baixa, a linha nova da referência tira 32 px dos Livros; as células podem descer um degrau | `BibleEnv.jsx` `REF_H` [hipótese] | Baixa | Conferir no notebook da igreja **[desktop]** |

## 2. Inventário das ações repetidas

"Mesma ação" = chama a mesma função com o mesmo efeito.

| Ação | Onde aparece | Mesma ação? | Ajuda ou confunde | Decisão |
|---|---|---|---|---|
| Planejar o culto | Botão da Setlist, título da Setlist, menu Culto, Pronto para o culto, Primeiros passos, "Todos os cultos…" | Sim (`openPlanner`). Diferença: três portas passam o id da Setlist compartilhada e as outras passam nada; o planejador trata igual [hipótese: lido, não rodado] | Ajuda: acesso global e no contexto | Manter. Passar o mesmo argumento em todas (Fase D) |
| Abrir a Mídia | Menu Mídia › Mídia, ícone no cabeçalho da Biblioteca, "Abrir a Mídia" no clique direito | Sim (`openMedia`) | Confundia pelo nome ("Biblioteca de mídia") | **Feito**: um nome só |
| Abas da Biblioteca × página Mídia | Letras, Imagens, Vídeos no console; a Mídia como janela | Não: a aba é a lista rápida para preparar e enviar; a Mídia é onde se organiza (categorias, detalhes, excluir) | Ajuda, mas a diferença não está escrita | Manter. Uma linha no tooltip do ícone (Fase D) |
| Link do YouTube… | Menu Mídia, (+) da aba Vídeos | Não era (um abria o diálogo conferido, o outro só focava um campo) | Confundia | **Feito**: os dois abrem o diálogo |
| Adicionar à setlist | (+) da Setlist, passar do mouse e clique direito na Biblioteca, arrastar, busca (Shift+Enter), Mídia, Pedidos, Escola, Bíblia | O mesmo destino (`ensureService`), mas quatro caminhos de escrita e posições diferentes | A repetição ajuda; a posição diferente confunde | Manter as portas; uma regra de posição (Fase B) |
| Enviar ao ar | Botão da Prévia, Enter, Ctrl+Enter, duplo clique, clique direito, "Ir" na Setlist | Sim (o envio do console) | Ajuda | Manter. O duplo clique agora é escolha da igreja |
| Tela preta, Logo, Limpar | Pílula do Programa, menu do Programa (clique direito e "…"), pílula do No ar da Bíblia, teclas B, L, C, alerta de saída | Sim | Ajuda (emergência em qualquer lugar) | Manter. Textos de uma fonte só (**feito**) |
| Encerrar | Pílula (pergunta), menu do Programa (pergunta), Esc (na hora, com Desfazer), celular (segurando) | Mesmo efeito, confirmação diferente | Confundia | **Feito**: o Esc é escolha da igreja |
| Camadas | Painel no dock, gaveta pela pílula, Ver › Camadas | Não são três portas ao mesmo tempo: a gaveta só existe com o painel na bandeja; o Ver liga e desliga o painel | Não confunde | Manter |
| Tema da Bíblia… | Linha acima do No ar, menu Música › Bíblia, "Mais" do Livros | Sim (`chooseBibleTheme`) | A terceira era sobra | **Feito**: saiu do "Mais" |
| Versículos: grade e texto | Painel Versículos (números) e painel Texto (leitura) | Mesma seleção e mesmo duplo clique | Ajuda (achar × ler); em tela pequena a grade pode sair | Manter. O Ver agora deixa tirar Versículos (**feito**) |
| Fechar um editor | Cancelar, ×, Esc, clique fora, Voltar, Destacar | Sim: todos passam pela mesma pergunta | Ajuda | Manter. Falta o Salvar na pergunta (Fase C) |
| Ajustar o corte | Arrastar a bandeira, digitar o tempo, "Início aqui", − / +, Achar o som | Métodos diferentes para o mesmo valor | Ajuda; o peso igual atrapalhava | **Feito**: ajuste fino recolhido |
| Editar um vídeo | Editar (Biblioteca, Mídia, Setlist), "Editar o vídeo…" no planejador | Sim (página `mediaedit`) | Antes eram três portas diferentes | **Feito** (PR 507) |

## 3. Organização proposta

### Console

A estrutura fica: Biblioteca, Slides, Programa em cima com o player, Prévia e Painel embaixo, Setlist e Camadas à direita. Ela passou por várias rodadas com as marcas do dono e não proponho redesenhá-la. O que muda é a leitura dos estados:

| Estado | Como se lê hoje (com as ondas) |
|---|---|
| Selecionado / na prévia | Lavado dourado na linha + etiqueta PRÉVIA; o selo PRÉVIA no monitor da Prévia |
| No ar | Lavado verde + etiqueta NO AR; a palavra "No ar" na pílula do Programa |
| Coberto (Tela preta ou Logo) | Listras cinzas na linha, "coberto · Tela preta" no cabeçalho, a etiqueta fica cinza |
| Sem saída | "Nenhuma tela" em laranja no topo e na pílula |
| Saída com problema | O alerta no topo com Reabrir **[desktop]** |
| Autoplay ligado | Etiqueta AUTOPLAY no cabeçalho da Setlist; no rodapé, "o próximo entra sozinho" |
| Travado | "Travado" em azul na pílula e o alerta com Destravar |

Fluxo principal: um clique prepara, Enter ou o botão envia, ← → andam no ar. O caminho rápido (duplo clique, busca com Ctrl+Enter) continua.

### Bíblia

Fica sem prévia própria (o No ar é a tela, como no Holyrics). Proposta para o que falta:

- **Voltar ao que estava no ar** na pílula do No ar (D5).
- O seletor Ler / Comparar ganha o terceiro estado quando a busca está aberta (D12).
- Em tela baixa, deixar Recentes / Favoritos / Anotações como um botão só [proposta, precisa de mockup e da marca do dono].

### Editar vídeo

Já está na forma proposta: vídeo e linha do tempo à esquerda; Informações, Corte e Letra à direita; um Salvar. O que resta é a pergunta ao sair (Fase C).

## 4. Fluxos: hoje e proposto

Passos = interações a partir do console aberto com o culto na tela. "Medido" = executado na prévia nesta vistoria; "lido" = contado no código; "proposta" = ainda não existe.

| Fluxo | Hoje | Passos | Fonte | Proposto | Risco / benefício |
|---|---|---|---|---|---|
| Encontrar e projetar uma música | Duplo clique na linha da Biblioteca. Ou: `/`, digitar, Ctrl+Enter | 1, ou 3 | medido (duplo clique) · lido (busca) | Igual | — |
| Avançar e voltar slides | → e ← | 1 | lido | Igual | **[desktop]** teclado real |
| Preparar outro slide sem projetar | Um clique no slide | 1 | medido (a etiqueta PRÉVIA aparece) | Igual | — |
| Buscar e projetar um versículo | Na Bíblia: digitar "jo 3 16", Enter, Enter | 3 | medido até a seleção · lido (o segundo Enter) | Igual; a linha nova conta onde digitar | — |
| Voltar à música depois da Bíblia | Clicar em Console, "Voltar ao anterior" na pílula, escolher o item | 3 | lido | Na Bíblia: "Voltar ao anterior" na pílula do No ar, escolher | 2 passos; benefício alto na interrupção do culto. Risco baixo: é o mesmo histórico |
| Adicionar um item à setlist | "+" no passar do mouse da linha | 1 | medido para música · lido para vídeo e imagem (Onda 1) | Igual, com uma regra de posição | Ver Fase B |
| Reproduzir e parar um vídeo | Duplo clique; Parar no player | 1 + 1 | lido | Igual | **[desktop]** som |
| Recuperar um slide enviado por engano | ← (ou um duplo clique no certo) | 1 | lido | Igual | — |
| Recuperar um item enviado por engano | "Voltar ao anterior", escolher. Ou Esc e Desfazer | 2 | lido | Igual | — |
| Identificar e resolver uma saída desconectada | O alerta no topo, Reabrir | 1 | lido | Igual | **[desktop]**: não há saídas na prévia |
| Editar e salvar um corte de vídeo | Clique direito, Editar, "Início aqui", "Fim aqui", Salvar | 5 | medido | Igual | Era 6 ou mais por três portas antes do PR 507 |

## 5. Plano em fases pequenas

Cada fase é um PR independente. As que mudam a tela pedem mockup e a marca do dono antes.

### Feito (em PR, esperando o OK do dono para o merge)

| Onda | PR | O que |
|---|---|---|
| 1 | davidlm24/keryx#508 | Botões que dizem o que fazem; textos; adicionar à setlist nos vídeos; Ver por ambiente; dois erros |
| 2 | davidlm24/keryx#509 | Etiquetas NO AR / PRÉVIA; Autoplay à vista; Esc e duplo clique por escolha |
| 3 | davidlm24/keryx#510 | O Corte do Editar vídeo enxuto |
| 4 | davidlm24/keryx#511 | A linha da referência na Bíblia |

### Fase A — Voltar ao anterior na Bíblia (D5) · feita

Marca do dono F1 = A: uma linha sob a tela, "Antes: Hino de exemplo · 2/6", com o botão Voltar (um clique). Regra em `src/lib/console/bibleBack.js`. O texto abaixo é o plano original.

- **O que:** o botão "Voltar ao anterior" na pílula do No ar da Bíblia, com o mesmo popover do Programa.
- **Arquivos:** `src/components/console/BibleEnv.jsx` (a pílula), `CenterPanel.jsx` (`ScreenActions` ou um botão ao lado), `src/pages/Console.jsx` (o popover `hist` hoje ancora no Programa).
- **Aceite:** com uma música no ar, enviar um versículo pela Bíblia e voltar à música sem trocar de ambiente; travado, recusa com a mensagem de sempre.
- **Testes:** os de `restore.js` já cobrem o que volta; conferir na prévia. Mockup pequeno antes (a pílula ganha um botão).

### Fase B — Uma regra para onde o item entra na setlist (D9, D10) · feita

Escolha do dono: A (depois do item da setlist que está na prévia; sem ele, no fim). Regra em `addSlot` (`src/lib/console/setlistAdd.js`). O texto abaixo é o plano original.

- **O que:** decidir uma regra (proposta: sempre depois do item na prévia, se ele é da setlist; senão no fim) e dizer no aviso para onde foi ("na Setlist" ou "em <culto>"). A Mídia aberta pelo planejador adiciona ao culto do planejador.
- **Arquivos:** `src/components/console/useSetlistWrites.js`, `src/lib/console/setlist.js` (`addedSay`), `src/components/console/WinPages.jsx` (a Mídia vinda do planejador).
- **Aceite:** as cinco portas (linha, clique direito, busca, Mídia, Pedidos) põem o item no mesmo lugar; o aviso nomeia a lista.
- **Testes:** `setlist.test.mjs` (a posição e a frase). É decisão do dono: muda um hábito (música ia ao fim).

### Fase C — Salvar na pergunta de mudanças não salvas (D11) · feita

Marcas do dono C1 = A (três botões: Salvar, Descartar, Continuar editando) e C2 = A (o Enter aperta Continuar editando). A pergunta é `unsavedQuestion` (`src/lib/console/confirm.js`). O texto abaixo é o plano original.

- **O que:** a pergunta ganha "Salvar" ao lado de "Descartar" e "Continuar editando", nos editores que têm Salvar.
- **Arquivos:** `src/components/console/ConfirmDialog.jsx` (um terceiro botão opcional), `SongEditor.jsx`, `SyncView.jsx`, `MediaEditor.jsx`, `NoticeEditor.jsx`, `src/components/editor/ThemeEditor.jsx`, `ScreenEditor.jsx`; `src/lib/console/confirm.js` (o foco inicial continua no botão seguro).
- **Aceite:** Esc responde "continuar"; Enter não descarta; Salvar grava e segue o caminho pedido (fechar, voltar, destacar).
- **Testes:** `confirm.test.mjs`. Mockup antes (três botões na ordem do Windows).

### Fase D — Acabamentos sem desenho (D12 e sobras do inventário) · feita

Feitos: o seletor Ler / Comparar / Busca; todas as portas do Planejar o culto abrem o culto ativo (ou nenhum, na Setlist compartilhada); o ícone da Mídia diz a diferença para as abas da Biblioteca. O texto abaixo é o plano original.

- **O que:** o estado Buscar no seletor Ler / Comparar; todas as portas do Planejar o culto com o mesmo argumento; o tooltip do ícone da Mídia dizendo a diferença para as abas.
- **Arquivos:** `BibleEnv.jsx`, `src/pages/Console.jsx`, `ReadyPop.jsx`.
- **Aceite:** nada muda de lugar; só os textos e o estado do seletor.
- **Testes:** os existentes.

### Não recomendado

- Redesenhar as colunas do console ou "tirar bordas" em geral: sem um ponto concreto, é risco sem ganho, e a vistoria externa viu só a prévia pequena.
- Dicas de primeiro uso: não há sistema para isso; o Primeiros passos cobre.
- Presets "Notebook" e "Operação": o console já troca de arranjo pela largura e tem Painéis salvos.

## 6. Evidências

Capturas da prévia do navegador (1366 × 768, dados de exemplo), em `audit/screens-1207/`:

- `console-estados.png` — uma música no ar e outra na prévia, com as etiquetas; o Autoplay ligado.
- `editar-video.png` — o Editar vídeo com uma letra ligada.
- `editar-video-corte.png` — o grupo Corte enxuto.
- `biblia-referencia.png` — a linha da referência e o salto rápido em João 3:16.
- `atalhos.png` — as duas escolhas novas em Configurações › Console › Atalhos.

Referências de código das afirmações principais:

- O que cada comando tira e deixa: `shared/live-state.mjs` (`screen.set`, `text.clear`, `clear`, `media.clear`), conferido por `src/lib/console/airActions.test.mjs`.
- Esc: `src/lib/console/liveKeys.js` (a tecla), `src/lib/console/keys.js` (`escapeTarget`, `ESC_GRACE_MS`), `src/pages/Console.jsx` (o que encerra).
- Referências da Bíblia: `src/lib/bibleBooks.js` (`parseReference`), `src/lib/console/quickRef.js` (`referenceFrom`), com testes para "jo 3 16" e "1co 13 4-7".
- Adicionar à setlist: `src/components/console/useSetlistWrites.js` (os caminhos de escrita e `ensureService`).
- A pergunta dos editores: `src/components/console/ConfirmDialog.jsx`; os guardas em `SongEditor.jsx`, `SyncView.jsx`, `NoticeEditor.jsx`, `ThemeEditor.jsx`.

### O que precisa do aplicativo desktop

- O Esc nas três escolhas, com o KERYX em primeiro plano e numa janela de saída.
- O duplo clique desligado em cada lista.
- O alerta de saída desconectada e o Reabrir, com um projetor de verdade.
- O som: Parar, o fade do corte, o Ouvir do Editar vídeo.
- A Bíblia e o console no notebook da igreja (a altura dos Livros com a linha nova; as etiquetas em colunas estreitas).
