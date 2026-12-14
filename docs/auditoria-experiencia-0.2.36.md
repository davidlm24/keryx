# Keryx Desktop 0.2.36 · Auditoria da experiência

## Avaliação após a revisão

**3,7/5 · boa para operação, ainda exige descoberta na personalização.** A referência inicial era 3,2/5. A avaliação é heurística, com o perfil de painel operacional (`saas-dashboard`). Usei as capturas do Electron, os testes de interação e o código da versão 0.2.36. Não houve pesquisa com operadores nem medição de tempo durante um culto.

| Área | Antes | Agora | Evidência e limite |
| --- | --- | --- | --- |
| Identidade visual | 4 | 4 | Fundo escuro, seleção dourada e estado por texto ajudam a distinguir contexto de transmissão. Em painéis muito estreitos, a cor ainda chama mais atenção do que os metadados. |
| Organização do console | 4 | 4 | Programa ocupa a maior área e a Prévia tem cabeçalho próprio. Slides e a faixa inferior podem mostrar a mesma letra. Quando o espaço é pequeno, guardar a faixa na bandeja abre espaço para a Biblioteca. |
| Navegação e descoberta | 3 | 3 | Sincronizar passou ao menu da música. O botão **Editar painéis** fica na barra superior. **Como organizar** explica as zonas de encaixe durante a edição. |
| Consistência | 2 | 4 | A mídia e a música usam o mesmo preparo. O modo Treino fica explícito no console e a simulação recebe os envios locais. Uma janela de saída real continua mostrando o programa real. |
| Edição e sincronização | 2 | 4 | A comparação e o arraste resolvem os dois obstáculos demonstrados. A 960×600, ocultar as propriedades ajuda a ler duas letras longas. |
| Legibilidade e acessibilidade | 3 | 3 | Os estados têm texto e a navegação no trecho ampliado aceita teclado. Nas listas estreitas, títulos e detalhes podem ocupar duas linhas. O botão de ações oferece os mesmos comandos do menu de contexto. |
| Recursos disponíveis | 4 | 4 | A configuração modular e as janelas destacadas atendem a postos diferentes. A simulação permite conferir uma saída de cada vez em um único monitor. |

### Ensaio com um monitor

1. Clique no indicador de telas da barra superior e escolha **Adicionar tela de simulação**. O mesmo comando fica em **Configurações → Telas e saídas**.
2. Confira a faixa **TREINO**. Escolha Projeção, Letras, Vídeo, Avisos, Palco, Pastor ou Transmissão na janela. Prepare o conteúdo e use **Enviar ao ar** no console. A janela exibe o resultado visual do treino em 16∶9, sem reproduzir áudio em duplicidade.
3. Fechar a janela mantém o console em treino. **Mostrar simulação** abre a janela de novo. **Sair do treino** fecha a simulação e retoma o controle ao vivo. Confira o Programa antes do próximo envio.
4. **Sempre numa janela** define o destino de uma saída real e a abre imediatamente. A área projetada mantém 16∶9 ao redimensionar. Isso é útil para acompanhar o programa real. Para ensaiar, use o comando de simulação. O treino isola os envios de conteúdo. Alterações na Biblioteca, nas configurações de telas ou na Setlist continuam sendo edições reais.

### Organização do posto

Clique em **Editar painéis** na barra superior. Abra **Como organizar** para consultar a ajuda. A seta ao lado de **Editar painéis** abre a lista de painéis, os arranjos salvos e a densidade. Arraste pelo título até a borda de um painel para dividir o espaço ou até o centro para agrupar em abas. O menu do título permite mover sem arrastar. A bandeja guarda módulos fora do console. Abra **Opções** para ajustar tamanhos, posição da faixa No ar e trava dos divisores. Use **Concluir** ou **Esc** ao terminar.

Em um notebook, priorize a Biblioteca, a sequência do culto, o Programa e a Prévia. Mantenha uma única lista de slides quando for suficiente. Num posto maior, deixe a faixa **No ar** visível se precisar consultar a letra atual enquanto prepara a próxima. Salve cada organização pelo menu **Painéis** na barra de edição.

## Preparação de um culto

### Fundos e transições

Em **Fundos → Gerados**, escolha Eclipse suave, Cáusticas, Contornos topográficos ou Sombras de folhas. Cada fundo tem duas combinações prontas. Use **Com letra** para avaliar a leitura, ajuste as cores e o movimento e abra **Efeitos** para aplicar granulação, vinheta e brilho. A granulação permanece fixa, como uma textura fotográfica. Em saídas sem WebGL, o fundo aparece como um degradê estático da mesma paleta. Guarde a combinação em um tema.

No **Editor de temas**, escolha **Foco aleatório** ou **Revelar por linha** em Transição. **Ver de novo** reproduz a entrada da letra na prévia. A duração pode ser ajustada no próprio tema.

#### Revisão dos fundos gerados

Os 29 fundos foram comparados no Electron com a primeira combinação de cada um, em quadro estático e em movimento. A revisão usou o perfil de painel operacional (`saas-dashboard`).

- **Luz e vidro.** O Vidro largo voltou a renderizar depois da correção do shader e ganhou painéis foscos com luz difusa. O Vidro canelado mantém seus frisos finos. Refração apresenta um cristal facetado na borda e Reflexos usa fitas diagonais. O Vitral conserva as peças no lugar enquanto a iluminação percorre o painel.
- **Formas e texturas.** Linhas em movimento ganhou filetes inclinados, Blocos ganhou peças em relevo e Mosaico mantém suas faixas horizontais. A Grade de luz suaviza as linhas distantes. Aurora concentra as cortinas luminosas acima do texto. Aquarela usa camadas de pigmento translúcido com uma paleta fria na abertura.
- **Granulação.** A textura monocromática usa amostras aleatórias independentes, fixas na resolução da saída. Ela é aplicada depois do brilho e pode aparecer sobre o degradê de contingência.
- **Catálogo.** A busca aceita nomes sem acentos e pode ser combinada com as categorias Ambiente, Luz e vidro, Texturas e Geometria. A estrela guarda o fundo em **Favoritos**. O botão de ocultar retira o fundo do catálogo e **Ocultos → Restaurar** recoloca o item. As referências a fundos em temas e cultos continuam disponíveis.

### Editor de telas

Em **Composição**, use **Adicionar** para buscar um elemento e clique para inseri-lo no centro ou arraste-o para o ponto desejado. A lista controla a ordem e a visibilidade. O cadeado bloqueia a posição e o tamanho, mantendo os demais ajustes editáveis.

Use **Zoom** para ampliar o canvas e **Ajustar** para voltar ao tamanho inicial. Arraste elementos ou alças para ajustar o desenho. As guias indicam alinhamentos, a grade é opcional e Alt permite mover sem encaixar. Pressione Esc durante o gesto para cancelar. A composição entra em vigor ao salvar a tela. Os ajustes da saída são aplicados ao alterá-los.

### Sincronização

1. Em **Letras**, abra o menu da música com o botão direito. **Editar letra** abre o texto, os slides e as cifras. **Sincronizar** abre a linha do tempo. O editor de texto também tem o botão **Sincronizar**.
2. Quando a música ainda não tem arquivo, use **Vídeo ou playback…** para escolher uma mídia local. Sem mídia, o relógio serve para ensaiar e marcar a letra. Para um vídeo do YouTube, use a cópia baixada em **Mídia**.
3. Em **Vídeos** e **Áudios**, **Editar** abre a mesma linha do tempo. O grupo **Informações** começa recolhido ao entrar pela letra. **Corte** reúne início, fim e fade. **Letra** contém as marcações, o avanço e o modo de reprodução.
4. Se o vídeo já contém a letra, selecione **Lado a lado**. O original fica à esquerda e o slide do Keryx à direita. **Ocultar edição** amplia a comparação. O aplicativo lembra a preferência neste computador.
5. Com zoom, segure e arraste a seleção na faixa acima da régua para percorrer a música sem buscar outro ponto da reprodução. Também é possível clicar na faixa ou focá-la com Tab e usar as setas, Home e End. Para mudar o ponto de reprodução, arraste a régua de tempo.
6. Escolha **Só o som** para projetar os slides com o tema do culto. **Vídeo e letra** usa também a saída de vídeo. Essa escolha é independente da disposição da prévia.
7. Clique em **Salvar** ou pressione **Ctrl+S**. Confira o modo na Biblioteca ou na Setlist antes de usar **Enviar ao ar**.

## Comportamentos importantes

- O vínculo usa o arquivo da música. Os cortes pertencem ao arquivo. Cada versão mantém a própria letra, as marcas, a introdução, o avanço e o modo de reprodução.
- Uma entrada antiga de vídeo ou áudio com uma só letra é resolvida ao carregar a Setlist. Com várias letras, prepare o item e escolha a versão. A escolha fica gravada nesse item. A verificação de prontidão sinaliza os casos pendentes antes do Autoplay.
- O controle remoto mostra as versões separadamente. Envio exclusivo às telas de vídeo e fundo musical continuam sendo ações explícitas.
- Ao localizar novamente um arquivo ausente em Mídia, as letras vinculadas acompanham a nova localização. A prontidão também verifica arquivos de músicas antigas que não têm mais uma linha em Mídia.
- O salvamento da linha do tempo usa uma transação. Uma alteração concorrente no corte impede a gravação de uma versão antiga. Uma miniatura gerada em segundo plano pode ser mantida sem bloquear a edição.
- O rascunho local depende do armazenamento disponível no perfil. Ao reabrir o mesmo item e a mesma revisão, use **Recuperar rascunho** para continuar. O salvamento e o descarte intencional encerram o rascunho. Um rascunho recuperado precisa ser salvo para entrar na Biblioteca.

## Outros pontos da auditoria

| Área | Mudança |
| --- | --- |
| Console, Biblioteca e Setlist | Estado da prévia e do ar, indicação do vínculo, ações para iniciar listas vazias e comandos explícitos de envio |
| Mídia e Planejador | Inclusão de links em Adicionar, escolhas de versão e ajustes visuais recolhidos |
| Pronto para o culto | Uma ação de planejamento e avisos para vínculos ambíguos ou arquivos ausentes |
| Bíblia e Temas | Tamanho de leitura no menu Aa e agrupamento de controles de texto |
| Editor de telas e Avisos | Orientações conforme a seleção e indicação de simulação local |
| Escola bíblica e Configurações | Instruções conforme o duplo clique e acesso ao menu Ver para os painéis |
| Relatórios | Gráfico mensal alinhado ao intervalo e aviso quando a consulta alcança o limite do histórico |

## Validação reproduzível

Execute `npm test`, `npm run lint` e `npm run desktop:smoke`. Este último inclui o build de produção e abre o Electron. Para manter os dados de teste isolados, execute o smoke sem definir `KERYX_DATA_DIR` ou indique uma pasta temporária exclusiva.

A cobertura da linha do tempo está em `electron/smoke.cjs`. O teste grava um clipe local, abre a sincronização por Letra e por Vídeo, verifica a continuidade da reprodução, a geometria em 960×600, 1366×768 e 1920×1080, a gravação de corte e a saída de áudio sem imagem. Também exercita uma Setlist antiga e a escolha entre duas versões.

A regressão de arraste pressiona o mouse na seleção, move o cursor para fora da faixa, volta e solta. O teste verifica o deslocamento nas duas direções e a posição do vídeo. O teste de simulação usa uma música local, verifica a letra em Projeção, alterna para Palco e confirma o isolamento do conteúdo, o áudio mudo da janela e o fechamento ao sair do treino. A abertura de uma saída real em janela é verificada separadamente.

O Editor de telas integrado e destacado é exercitado nos mesmos três tamanhos. O teste com 40 camadas envia 120 eventos de ponteiro no mesmo quadro e verifica uma atualização da geometria da prévia. Ao soltar, uma única ação de desfazer restaura a posição. Ao pressionar Esc durante o gesto, a edição é cancelada. O redimensionamento da caixa de letra no Editor de temas foi verificado no Electron com prévia durante o gesto, desfazer e cancelamento.

| Fluxo | Implementação |
| --- | --- |
| Área ampliada e arraste | [SyncTimeline.jsx](../src/components/console/SyncTimeline.jsx) e [SyncView.jsx](../src/components/console/SyncView.jsx) |
| Simulação e isolamento | [Console.jsx](../src/pages/Console.jsx), [SimulationWindow.jsx](../src/components/console/SimulationWindow.jsx) e [liveClient.js](../src/api/liveClient.js) |
| Janelas reais | [placement.js](../src/lib/console/placement.js) e [outputs-manager.cjs](../electron/outputs-manager.cjs) |
| Ajuda durante a edição de painéis | [Arrange.jsx](../src/components/console/Arrange.jsx) |

As verificações automáticas usam dados de teste. A saída física do projetor, a mesa de áudio e o material real da igreja exigem uma passagem de som no local.
