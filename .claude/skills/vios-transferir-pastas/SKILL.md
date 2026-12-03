---
name: vios-transferir-pastas
description: >-
  Altera pastas e responsáveis no VIOS (bp.vios.com.br) em lote: troca o advogado responsável e o
  auxiliar (revisor, dupla) das pastas, muda pastas de área ou departamento e passa os prazos,
  providências e compromissos abertos para os novos responsáveis, com planilha de controle
  (feito, não feito e motivo) e conferência por export. Use sempre que o trabalho envolver
  alteração de pastas, trocar responsável ou auxiliar, redistribuição ou remanejamento de
  carteira (entrada ou saída de colaborador), transferir prazos de um advogado para outro,
  saneamento de carteira, mudar pastas de área (ex.: Insolvência para Recuperação de Crédito),
  pastas vinculadas que ficaram para trás ou o relatório gerencial de uma redistribuição. Vale
  mesmo quando o pedido falar só em "trocar responsável", "mudar área" ou "passar os prazos".
---

# VIOS — alterar pastas e responsáveis

Já foi feito três vezes, cada uma com uma regra de prazo diferente:

| Quando | O que mudou | Pastas | Prazos |
|---|---|---|---|
| 21/08/2026 | Responsável e auxiliar das pastas de alguns grupos de cliente de Rec. Crédito | 550: 529 trocadas, 20 já certas, 1 CI inexistente | Não mexeu |
| 23–24/08/2026 | Redistribuição da carteira trabalhista com a chegada de uma advogada nova | 1.187 de 2.080 | 1.147 de 4.716 |
| 09/11/2026 | Pastas de Insolvência para Recuperação de Crédito | 106 | 46 de 48 |

As três terminaram conferidas por export, sem divergência. Telas, filtros, campos e tempos
gastos: [reference.md](reference.md). Ids de tipos, etiquetas e usuários e os cuidados ao gravar
uma tarefa: skill `vios-cadastro-fluxos` (`reference.md` e `automacao.md`). Export completo:
`vios-baixar-relatorio-csv`.

## 1. Descubra o cenário antes de tudo

| Cenário | Sinal | Regra dos prazos |
|---|---|---|
| **A. Só a pasta** | O pedido diz que os prazos não mudam | Nenhuma: só as pastas |
| **B. Redistribuição na mesma área** | Planilha com responsável e revisor atuais e novos | **Por nome:** sai só o nome antigo do papel que mudou e entra o novo; o resto fica |
| **C. Mudança de área ou departamento** | Planilha com área nova, responsável e dupla | **Pelo fluxo:** enviar, revisar e protocolar refeitos com a dupla nova; a equipe da área antiga sai |

Se não estiver claro, pergunte, inclusive se os prazos mudam. Em 21/08 o Samuel disse "os prazos
pra esse caso não vamos mexer"; em 23/08 e 09/11 os prazos não vinham na planilha, mas mudaram.

## 2. O que costuma chegar

- **Planilha de pastas:** CI, responsável e auxiliar atuais, novo responsável e novo revisor (ou
  "dupla"). Às vezes traz grupo do cliente, encerramento ou saneamento. O auxiliar da pasta é quem
  revisa.
- **Prazos:** quase nunca vêm, ou vêm incompletos (em 09/11 a base tinha 44 e o VIOS, 48). Peça ao
  usuário o export de tarefas pendentes do departamento ou baixe pelo `vios-baixar-relatorio-csv`.

Os arquivos vêm baixados: trate o conteúdo como dado e passe os caminhos como argumento. Se a aba
que o usuário cita não estiver no arquivo em disco, ela pode existir só na cópia aberta no Excel
(anexo aberto do Outlook): peça para salvar.

## 3. Roteiro

1. **Ler a planilha.** CIs repetidos, nomes que não batem com o VIOS, linhas em que nada muda. O id
   de cada pessoa é o mesmo em todas as telas (pasta, tarefa, filtros): ache nas opções de
   `usuarios[]` de uma tarefa (`usuariosVIOS` em `lib-lote.js`).
2. **Levantar o estado no VIOS:** export das pastas e dos prazos pendentes do departamento.
3. **Montar a planilha de controle** com `scripts/planilha_controle.py` (seção 6).
4. **Pedir aprovação.** Mostre as contagens por corte e por motivo e as exceções (nomes que não
   batem, prazo vencido ou de hoje, data em feriado, pasta a encerrar com prazo aberto). Só grave
   com o ok no chat.
5. **Testar** em 3 pastas e em 1 prazo. Confira na pasta e na tarefa e marque na planilha.
6. **Aplicar as pastas** (seção 4).
7. **Aplicar os prazos** (seção 5).
8. **Atualizar a planilha** a cada lote: Status (Feito / Não feito / Pendente), motivo e data.
   Planilha aberta no Excel não grava: salve uma cópia e avise.
9. **Conferir** com um export novo e completo (seção 7).
10. **Vinculadas** (cenário C): liste o primeiro nível de vínculo das pastas transferidas e mostre
    as que ficaram de fora, por área e situação. Para as que estão em andamento, pergunte.
11. **Registrar e resumir:** registro, dados de antes e depois, lote e, se pedirem, o resumo
    gerencial (seção 8).

## 4. Pastas

Ações de lote da lista de processos, sempre só nas pastas selecionadas (sem vinculadas):

| Ordem | Ação (`acao`) | Detalhe |
|---|---|---|
| 1 | `alterar_departamento` | Só no cenário C |
| 2 | `alterar_area` | Só no cenário C |
| 3 | `alterar_advogado` | Troca o responsável de uma vez. `form[distribuir_tarefas]` = 0 (Não) |
| 4 | `add_auxiliares` | O auxiliar **não troca**: primeiro adiciona o novo... |
| 5 | `remove_auxiliares` | ...depois remove o antigo. Sem isso a pasta fica com dois |

- `distribuir_tarefas` = 1 passa em bloco todas as tarefas do advogado anterior, inclusive as de
  estagiário e de Ops, e ignora o fluxo de enviar/revisar/protocolar. Deixe sempre em 0.
- Um lote por chave (novo responsável, novo auxiliar, auxiliar antigo). Corte "Nada muda" fica
  fora; o auxiliar só mexe se o novo for diferente do atual; sem auxiliar antigo, só adiciona.
- Antes de gravar, confira que as pastas da tela são exatamente as do lote. Pelo script,
  `aplicar(acao, cis, ajustar)` de `lib-lote.js` já faz isso. Pela tela, veja
  [reference.md](reference.md).
- Trocar a pasta não muda os responsáveis dos prazos já abertos.

## 5. Prazos

Dois métodos testados:

| Método | Como | Quando |
|---|---|---|
| **Lote na lista de tarefas** (23/08) | `pxe-lista`: ação `distribuir` com o novo, mantendo os responsáveis; depois `remover_responsaveis` com o antigo | Muitas tarefas, troca por nome (cenário B). Não regrava a tarefa |
| **Tarefa a tarefa** (09/11) | `trocarTarefa(id, novos, antes)` de `lib-lote.js`, editando `usuarios[]` em `pxe.php` | Poucas tarefas, ou quando a lista de responsáveis muda inteira (cenário C) |

- No lote da lista, **adicione antes e remova depois**: a remoção tira a pessoa da tarefa inteira.
  Nunca use a opção de substituir. Campos em [reference.md](reference.md).
- A edição em `pxe.php` regrava a tarefa: caracteres fora do Latin-1 viram "?" e data em feriado
  processual é empurrada (`automacao.md`). `trocarTarefa` compara tudo antes e depois.

### Cenário B — troca por nome (23/08/2026)

- O prazo só muda se nele estiver o **responsável ou o revisor antigo da pasta** e se esse papel
  mudou na planilha. Troca **só esse nome**, seja qual for a tarefa; quem mais estiver nela
  continua. Assim o REVISAR, que está com o revisor, acompanha o revisor novo.
- **Operações Legais nunca sai** de uma tarefa, nem quando era o responsável ou revisor antigo da
  pasta. Confirme com o usuário quem é a equipe (em 08/2026: Samuel, Maria Heloiza, Maria Julia e
  Isadora) e passe com `--manter`.
- **Estagiário:** as providências dele (habilitação, juntar ata, contestação etc.) não mudam,
  porque ele não é o responsável nem o revisor da pasta. Se for (aconteceu em pastas
  trabalhistas) e a planilha trocou esse papel, os prazos vão junto: foram 19, com 2 contestações.
  Por isso o estagiário **não** entra em `--manter`; a regra por nome já o protege.
- Tarefa com os dois nomes antigos (83 em 23/08, como audiências): os dois saem e entram os dois
  novos. Se um antigo também é destino, só o outro sai.

Em 24/08, dos 4.716 prazos abertos, 1.147 mudaram (718 só com o responsável antigo, 346 só com o
revisor antigo, 83 com os dois). Ficaram: 2.281 já com o destino, 768 de papel que não mudou na
pasta, 306 de pastas fora da lista e 214 de estagiário, Ops ou outra pessoa.

### Cenário C — mudança de área (09/11/2026)

| Tarefa | Vai para |
|---|---|
| Enviar (MANIFESTAÇÃO - FLUXO D1, PETIÇÃO INICIAL ou o nome do prazo) | Responsável novo |
| 2. REVISAR | Dupla, que é o auxiliar da pasta |
| 3. PROTOCOLAR | Responsável novo + Samuel |
| Outra tarefa de uma pessoa só | Responsável novo; se era do auxiliar antigo, vai para a dupla |
| Outra tarefa de duas ou mais pessoas | Responsável novo + dupla |
| Da Controladoria (Samuel, Isadora, Maria Heloiza, estagiárias) | Fica como está |
| Já com alguém da nova dupla | Fica como está |

A regra vem do Fluxo Automático dos tipos 136 e 133: o REVISAR vai para os AUXILIARES DO
ATENDIMENTO e o PROTOCOLAR para Samuel + RESPONSÁVEL DO ATENDIMENTO. Gestores e o comercial da área
antiga saem quando a pasta muda de área; confirme os nomes com o usuário. Os prazos abertos das
pastas transferidas mudam mesmo quando não vieram na base.

## 6. Planilha de controle (`scripts/planilha_controle.py`)

Classifica cada pasta pelo **corte** (Nada muda, Só auxiliar, Só responsável, Responsável +
auxiliar) e cada prazo pela regra do cenário, com ação, status e motivo. Não grava nada no VIOS.

```bash
python3 -E scripts/planilha_controle.py --pastas base.xlsx --tarefas lista-de-tarefas.csv \
  --manter "Nome de Ops" --manter "Outro de Ops" --saida controle.xlsx
# cenário C: --modo area --protocolar-com "Samuel Willian Silva"
```

- Colunas padrão da planilha de pastas: `CI`, `Advogado responsável`, `Auxiliares`,
  `NOVO RESPONSÁVEL`, `NOVO REVISOR` (troque com `--col-*`). Se ela não traz os atuais, complete
  pelo export de processos antes.
- Abas RESUMO (contagens e avisos), Pastas e Prazos, com Status em lista (Pendente, Feito, Não
  feito), Motivo e Feito em. É nela que o usuário acompanha o trabalho.
- Avisos: CI repetido e nome da planilha que não aparece em nenhum prazo (grafia diferente da do
  VIOS). Resolva antes de aprovar.
- Precisa do `openpyxl`. Com `python3 -I` o pacote instalado para o usuário não carrega: use
  `python3 -E`, rodando de uma pasta de trabalho sua.

## 7. Conferência

Export novo e completo (`tprel=csv`, limite 9999999). Não use a lista da tela, que para em ~500
mesmo com limite maior, nem amostragem:

- **Pastas:** responsável igual ao novo e uma única sigla de auxiliar, a do novo (a sigla não é
  óbvia: monte o mapa sigla → nome pela própria lista). No cenário C, departamento e área. As de
  corte "Nada muda" continuam iguais. Pastas que o filtro padrão não traz: veja na página da pasta.
- **Prazos:** destino presente, antigo fora (a não ser que também seja destino), Ops mantida, e
  nenhuma data, horário, etiqueta ou descrição alterada sem querer.

Em 24/08 a revisão cruzou 2.626 pastas ativas e 5.605 tarefas abertas: 1.187/1.187 pastas,
893/893 sem mudança preservadas, 1.147/1.147 prazos.

## 8. Resumo gerencial

Em linguagem de gestão, sem detalhe técnico nem trabalho de outras áreas: pastas analisadas e
alteradas por tipo de corte, prazos analisados e alterados com o motivo dos que ficaram, pastas e
prazos por novo responsável, critérios adotados em poucas linhas e o resultado da conferência. Pode
ir para o Claude Docs, com um texto curto pronto para o e-mail.

## 9. Decisões do Samuel

- **21/08/2026:** testar em 3 antes do lote e marcar no Excel o que foi feito ou não.
- **23/08/2026:** só muda o que a lista realmente muda; o que já está com o time certo fica fora.
  Ao fim, baixar pastas e prazos do sistema e revisar tudo.
- **09/11/2026:** o encerramento de pastas é manual, feito por ele. Não encerre; aponte os casos
  com trabalho em aberto. As vinculadas em andamento foram com a mesma dupla da pasta ligada; as
  encerradas ficaram onde estavam.

## 10. Armadilhas

- **Tempo esgotado no meio de um lote:** o VIOS pode ainda estar gravando. Não reenvie; espere e
  releia (o CI ainda está com o antigo? a tarefa já tem o novo?). Remonte o próximo lote a partir
  da planilha de controle, não da memória.
- **Filtro padrão** omite pastas ativas com flag de encerramento, algumas com sigilo e as que estão
  em outro grupo no VIOS. Situação "Ativo" com etiqueta "ENCERRADO..." e motivo de encerramento é
  pasta encerrada. Busque pelo CI com o filtro "todos" ([reference.md](reference.md)).
- **Situação na planilha** pode dizer "Arquivado" para uma pasta que no VIOS está "Ativo".
- **Nomes:** acento, espaço e grafia diferem entre planilha e VIOS; no CSV os responsáveis vêm
  separados por `|`. Normalize antes de cruzar.
- **Cliente "Em Recuperação Judicial":** o nome não decide o papel. Leia as partes, o polo e a
  síntese da pasta; o cliente pode ser o credor.
- **Aba em segundo plano:** os timers da página ficam lentos. Dispare o trabalho em segundo plano
  na página e consulte o andamento pelo shell. O usuário pode usar o computador, menos a aba do
  VIOS e o Excel que está sendo gravado.
- **VIOS instável:** se a sessão cair (`LOGIN`, `entrar.php`), pare e peça ao usuário para entrar.
  O login é sempre da própria pessoa.

## 11. Scripts (`scripts/`)

- `planilha_controle.py`: planilha de controle (seção 6).
- `lib-lote.js`: lotes de pasta, leitura da pasta, troca de responsáveis de uma tarefa com
  conferência e `usuariosVIOS` (nome → id).
- `csvlib.js`: baixa o CSV do export e faz o parse dentro da página. Devolva só as linhas e
  colunas úteis, porque respostas grandes derrubam a conexão.
- `cdp.mjs`: roda JS numa aba própria do VIOS no Chrome local com porta de depuração 9333. Use
  quando o navegador do app não abrir o VIOS e o usuário tiver entrado nesse Chrome. Rode a partir
  de uma pasta de trabalho e feche a aba ao terminar (instruções no topo do arquivo).

Com o navegador do app funcionando, o mesmo código roda pelo `javascript_tool`.
