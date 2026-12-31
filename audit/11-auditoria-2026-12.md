# Auditoria do app inteiro — 21/12/2026

Pedido do dono: auditar o KERYX inteiro, corrigir tudo o que se confirmar e publicar a próxima versão. As mudanças de aparência passam antes por um mockup.

Este documento resume. O detalhe de cada achado (onde está, o que acontece, como corrigir) está em `11-achados.md`, e o estado de todos eles em `FINDINGS.md`.

## 1. Resultado

O código passa em tudo o que já era conferido: 2063 testes de 2063, o lint limpo e o build dentro do limite. O ciclo principal funciona: preparar, enviar, passar os slides, Esc e Desfazer.

Mesmo assim, a leitura do código e o uso no preview acharam **422 defeitos novos confirmados**. Quase todos aparecem em situações que os testes não montam: um vídeo por cima da letra, uma versão de playback que não é a padrão, dois computadores editando ao mesmo tempo, o relógio do PC errado, o disco cheio, uma TV antiga.

| Gravidade | Novos | O que quer dizer |
|---|---|---|
| P0 | 2 | pode mostrar a coisa errada no culto sem saída, ou perder dados |
| P1 | 47 | atrapalha de verdade o culto ou o operador |
| P2 | 216 | incomoda, com pouco efeito no culto |
| P3 | 157 | acabamento |

Outros 2 ficaram sem prova e estão marcados assim.

Do registro antigo havia 83 linhas abertas. Só duas estavam resolvidas por inteiro (UX-010 e UX-025), e três em parte. O dono já tinha decidido uma (UX-019). As outras continuam valendo.

## 2. Os piores

**P0**
- **Tela preta e Logo não cobrem um vídeo que toca por cima da letra** (DEZ-096). O console mostra preto, e a Projeção e Letras continuam com o vídeo. Vale para o clipe de uma música e para um link do YouTube vindo dos Pedidos.
- **Uma importação que ninguém confirmou troca o banco na próxima abertura** (DEZ-037). Basta fechar o KERYX, ou faltar luz, durante "Importando…". O mesmo acontece com uma restauração que o KERYX disse que não aplicou.

**P1, por assunto**
- **Um vídeo no canal de vídeo ignora o resto.** O Aviso rápido fica escondido atrás dele (DEZ-097), a regra "Recebe" da tela não vale (DEZ-098), e um versículo ou outra música enviados por cima não aparecem no projetor (DEZ-099).
- **Coisas que entram ou saem sozinhas:**
  - o Fim de uma música tira o aviso ou o timer que estava por cima, e acende a Tela preta (DEZ-001);
  - o Autoplay envia o próximo item quando o KERYX abre (DEZ-002), quando o console reinicia (DEZ-354) e quando alguém o liga de outro computador (DEZ-270).
- **O que se envia não é o que se preparou:**
  - corrigir uma música troca a versão do playback e o tom (DEZ-004);
  - um aviso corrigido continua antigo na Prévia (DEZ-373);
  - a Prévia muda sozinha para outra música (DEZ-407);
  - o envio de um clique apaga o que estava preparado (DEZ-017);
  - uma versão que ainda não chegou é trocada pela padrão (DEZ-374).
- **Teclas que chegam ao ar sem querer:** com "Editar este slide…" (DEZ-018), "Exportar vídeo com a letra" (DEZ-400) ou a pergunta do YouTube (DEZ-399) abertos, o Esc encerra e o Enter envia. "Pronto para o culto" abre sozinho e rouba a digitação (DEZ-212).
- **Bíblia:** trocar de versão no meio de um versículo dividido volta ao versículo 1 (DEZ-185). Com 2 ou 3 versículos por slide, o versículo que vai ao ar pode ser outro (DEZ-186).
- **Dados e sincronização:**
  - enviar uma música ao ar apaga uma correção feita em outro computador (DEZ-038);
  - a conta do Google cheia para a sincronização inteira (DEZ-050);
  - o texto espera atrás dos vídeos (DEZ-051);
  - os vídeos enchem o disco do PC da igreja (DEZ-437);
  - "Juntar em uma" apaga cifra e marcas (DEZ-039);
  - "Voltar todos" perde o que foi criado depois do backup (DEZ-053).
- **Música sem playback:** quando o arquivo falta, nem a letra vai ao ar (DEZ-131).
- **Importar letra:** o primeiro verso some quando não tem título (DEZ-087).
- **Segurança:** um pacote `.keryx` de outra igreja pode rodar código dentro do KERYX pelo botão "Abrir no YouTube" (DEZ-074).
- **Vídeo no servidor:** cada pedido interrompido deixa um arquivo aberto. No limite, nenhuma mídia carrega mais (DEZ-057).
- **Um dado malformado derruba o console ou a tela** (DEZ-086, DEZ-261, DEZ-263), e a página de erro não tem saída (DEZ-262).
- **Rede e celular:**
  - as TVs ficam com o conteúdo antigo depois que o KERYX reabre (DEZ-247);
  - "Próximo item" pode enviar outro item (DEZ-058);
  - as folhas do celular fecham o teclado no meio da palavra (DEZ-213).
- **Palco e Pastor:** "Culto há" e "Próximos" mostram o culto da semana passada (DEZ-227), e com um timer no ar o Palco fica preto (DEZ-290).
- **Outros:**
  - no treino, uma janela destacada muda as telas de verdade (DEZ-171);
  - "Revelar por linha" num tema com degradê deixa a letra invisível no projetor (DEZ-132);
  - o grupo Corte de Editar vídeo não recebe cliques desde o #543 (DEZ-119);
  - o Editor de música não salva se a música foi ao ar enquanto ele estava aberto (DEZ-130);
  - os anexos do GERAR nunca chegam à Mídia (DEZ-073);
  - o download das Bíblias trava o KERYX por uns 4 segundos por edição (DEZ-187);
  - com `settings.json` preso, o KERYX não abre o console (DEZ-040);
  - em navegadores antigos o Palco sai com letra minúscula (DEZ-450).

## 3. O que muda na 0.2.39

- **Entra sem perguntar:** 400 achados novos e 48 do registro, que não mudam a aparência. Alguns trazem uma frase nova num aviso ou numa pergunta que já existe, e cada PR lista essas frases.
- **Espera a marca do dono:** 24 achados novos e 11 do registro, reunidos num mockup só. São mudanças de aparência ou escolhas de uso.
- **Fica fora desta versão:** 21 linhas do registro.
  - *Refatorações sem defeito para o operador:* ARCH-006, ARCH-007, ARCH-009, SEC-005, FUNC-101, FUNC-106, FUNC-107, PERF-006, PERF-011, PERF-012, UX-104.
  - *Funções novas:* ARCH-008 (backup no meio do dia), FUNC-102, FUNC-103, FUNC-104, UX-006.
  - *Só o app instalado ou o PC da igreja confirmam:* FUNC-004, FUNC-108, PERF-013.
  - *Segurança que mexe em como o YouTube e o Electron abrem:* SEC-002 e SEC-004. O smoke não cobre tudo o que elas podem quebrar, e pedem uma versão só delas.

## 4. Como foi feito

- **Base:** o master `a399c2b5`, com 0.2.38 e os PRs #530, #542, #543 e #544.
- **Registro:** cada linha aberta foi conferida no código. As que pareciam corrigidas passaram por um segundo olhar, que derrubou três de cinco.
- **Busca:** 39 áreas em quatro rodadas. Cada rodada nova partiu do que um crítico apontou como não olhado.
- **Conferência:** quem conferiu não foi quem achou. P0 e P1 passaram por três revisores, e os outros por um. Um achado só entrou na lista com prova no código. As gravidades são as dos revisores: 29 achados desceram de P1 para P2.
- **Preview do navegador:** seis achados (DEZ-457 a DEZ-462) vieram daqui. Foram percorridos o culto de ponta a ponta em 1366×768, 1240×800 e 1920×1080, as 11 seções das Configurações, Relatórios, Planejar o culto, a Mídia, o Editor de música e o Editor da tela.

## 5. Limites

- **Nada foi visto no app instalado nem no projetor.** As janelas de saída, o som, os monitores e os celulares de verdade foram lidos no código, não usados.
- **A quarta rodada ainda achou 49 defeitos.** A busca parou no limite combinado de quatro rodadas, não por ter secado: há mais a achar, sobretudo em combinações raras.
- **Nenhum achado foi derrubado na conferência**, só dois ficaram sem prova. Quem procurou já tinha ordem de trazer só o que provasse, mas uma conta tão limpa pede cuidado. Por isso cada correção volta a conferir o defeito antes de mexer no código, e o que se mostrar errado é fechado no registro com a prova.
- **Os dados eram de exemplo**, com poucas músicas. O peso de uma biblioteca grande foi calculado, não medido.

## 6. O que já foi feito (22/12)

**A primeira leva está no master: 255 achados corrigidos em 22 grupos**, cada um corrigido por um agente e revisado por outro, juntados em quatro frentes e revisados de novo juntos.

| PR | Frente |
|---|---|
| #546 | dados, sincronização, rede e GERAR |
| #547 | o que a igreja vê e ouve |
| #548 | músicas e Bíblia |
| #549 | console e celular |

- **Um achado caiu ao ser medido:** as letras L e R do player parado não estão cortadas (DEZ-459).
- **As regras novas** ficaram em `docs/invariants.md`, conferidas uma a uma no código, e o `CLAUDE.md` foi corrigido onde a auditoria o deixou errado.
- **As marcas do dono:** 35 pontos do mockup, todas A, menos 22 B (uma música com marcas toca o vídeo só com o som, como hoje) e 26 B (cada computador com a sua versão da Bíblia). Depois, 36 A e 37 A, sobre os alertas com onda; a 36 já entrou (#550).
- **Duas versões (ponto 1 A):** a 0.2.39 leva os graves e os vizinhos; a segunda leva de correções e as marcas vão na 0.2.40.

**Os graves que faltavam (#552):** o vídeo que não abre (FUNC-003), os Próximos do Pastor e do Palco (DEZ-235), a Biblioteca com muitas músicas (PERF-001), e três que os revisores da primeira leva acharam fora do registro: a capa diferente em dois computadores (EXT-005), a resposta ao GERAR e as portas do celular com o disco recusando gravar (EXT-002, EXT-003). Entraram junto o Desfazer durante o fade do Fim (EXT-001, 004 e 006).

## 7. A segunda leva (22/12)

**Mais 179 achados em 18 grupos**, cada um corrigido por um agente e revisado por outro, juntados em quatro partes. Cinco leituras do conjunto não acharam nada acima de P3; o que acharam foi corrigido na última parte.

| PR | Parte |
|---|---|
| #555 | Desfazer, relógio e PC que dorme, Escola bíblica, Planejar o culto, Setlist |
| #556 | Mídia, versões, avisos e som, rascunhos dos editores, Marcar os tempos |
| #557 | telas e alertas, atualização, painéis em janela, temas, desempenho |
| #558 | textos, e o que a revisão do conjunto achou |

- **Mudou uma regra de antes:** o Desfazer do Esc traz um vídeo de volta no segundo em que ele parou (voltava do começo). O dono foi avisado.
- **A função `relato`** mudou só no código (limite por dia, sem identificação é recusado). Vale depois de publicada de novo no Supabase, com o ok do dono.
- **Um computador ainda na 0.2.39** pode deixar um item da Setlist em outro lugar, se o item foi apagado num computador e editado no outro ao mesmo tempo. Nenhum item nem texto se perde. A nota pede para atualizar todos.

**Ficou para o dono decidir** (hoje tudo continua como era):

- Onde o Painel mora numa tela com menos de 1400 px: hoje, na bandeja (UX-007).
- As palavras do rodapé dos Slides depois do Esc; proposta: "Marcar anterior" e "Marcar próximo" (UX-020).
- O Aviso rápido aparecer por cima do Logo; hoje ele espera a tela ser liberada (DEZ-390).
- O chip do Aviso rápido na pílula mudar quando nenhuma tela o recebe (DEZ-298).
- O "Copiando o arquivo…" na linha da Sequência de um aviso (DEZ-164).
- O sino no Timer de discussão da Escola (DEZ-350).
- A presença da mesma turma marcada em dois computadores antes de sincronizar: hoje fica a de um só. Precisa de uma tabela nova (DEZ-336).
- Renomear uma categoria para o nome de outra que já existe, juntando as duas; hoje é recusado (DEZ-445).

## 8. As marcas do dono (22 a 25/12)

**Os 35 pontos do mockup estão no master**, construídos em dez áreas, cada uma revista contra o desenho, juntadas em duas partes e lidas de novo por seis revisores.

| PR | Parte |
|---|---|
| #563 | no ar, Palco, letras, Bíblia, backups, avisos na linha |
| #564 | barra do topo, teclas, falhas e resgate, Configurações, planejador |

- **A revisão do conjunto achou dez pontos, nenhum acima de P2.** Nove foram corrigidos, cada um com um teste que falhava antes. O décimo segue a marca 32: um vídeo por cima da letra para as setas, também quando é o clipe da própria música.
- **O encontro de duas marcas teria perdido dados:** o resgate de um banco danificado (3) lia as Bíblias dele e trazia parte delas, sem dizer. Agora vêm só do arquivo ao lado das cópias (35).
- **Consertados junto com a documentação:** relógio, cronômetro e timer apareciam com a palavra em inglês em Esteve no ar e nos Recentes da busca; e o Voltar da Bíblia a um vídeo era feito em dois passos.

**Mais o que ficou para o dono decidir** (hoje fica como está):

- Com o texto escondido em Camadas, as linhas da Setlist e dos Slides continuam verdes, e Saídas e o Multiview ainda dizem o item.
- Quem entra na Escala sem função aparece como "Equipe".
- Um som começado por cima de um aviso que já tem música toca junto com ele.
- Com o relógio no ar, o Palco mostra a hora duas vezes.
- Configurações › Bíblia e músicas ainda tem a etiqueta "da igreja", embora a versão da Bíblia agora seja de cada computador.

## 9. As respostas do dono (27/12)

**Os 14 pontos que as seções 7 e 8 deixaram em aberto têm resposta.** Falta só saber se a função `relato` já foi publicada de novo no Supabase.

**Construídos primeiro, os visuais (#581):**

- O Aviso rápido aparece por cima do Logo; a Tela preta continua escondendo (DEZ-390).
- O texto escondido em Camadas aparece como "Texto oculto", em cinza, na Setlist, nos Slides, em No ar, em Saídas e no Multiview. O Palco continua com a letra.
- O botão da pílula diz "Aviso rápido · nenhuma tela" quando nenhuma tela pública o mostra (DEZ-298).
- Com o Relógio no ar, o Palco mostra a hora uma vez só.
- Depois do Esc, o rodapé dos Slides diz "Marcar anterior" e "Marcar próximo" (UX-020).
- Bíblia e músicas tem uma etiqueta por grupo.
- A Sequência de um aviso mostra "Copiando o arquivo…" (DEZ-164).

**Construídos depois, os de comportamento:**

- Um som começado por cima de um aviso com música cala a música do aviso; o aviso fica na tela, e Tocar junto continua valendo (DEZ-392).
- O Timer de discussão da Escola toca o sino no fim, só ele (DEZ-350).
- Renomear uma categoria para o nome de outra pergunta e junta as duas (DEZ-445).
- Um fundo em uso não pode ser excluído, e o KERYX diz o que o usa. Troca a regra do #556 (DEZ-380).
- Quem entra na Escala sem função fica só com o nome; um "Equipe" já salvo fica.

**Decidido, ainda por construir:** a presença é guardada uma a uma, numa tabela nova que sincroniza, com plano próprio (DEZ-336).

**Sem código:** abaixo de 1400 px, Ferramentas começa na bandeja e abre pelo Ver (UX-007).
