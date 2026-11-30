# Gestão de pessoas no ORQESTRAI: proposta

Status em 26/11/2026: **aguardando as decisões da seção 6**. Nada foi construído nem gravado no banco.

Este é o bloco que sobrou do Feedz depois do Painel do gestor: desligamentos e turnover, quem não acessa o sistema, organograma por gestor direto, e cargos e carreira. O "resumo por pessoa" (Jornada) já existe na ficha do Painel do gestor.

## 1. O que o Feedz tem

- **Turnover** (só admin):
  - 22 desligamentos nos últimos 12 meses;
  - **tipo**: 68% voluntário, 27% involuntário e o resto comum acordo;
  - **motivo**: nova oportunidade, insatisfação com a chefia, baixo desempenho, salário, trancou a faculdade, abandono e outro;
  - gráficos por mês e por departamento, histórico exportável e edição do "último dia trabalhado".
  - Taxa = desligados no período ÷ média de ativos (ativos no início + ativos no fim, ÷ 2).
- **Desengajados**: quem não entra há mais de 30 dias, exportável.
- **Organograma**: árvore pelo gestor direto, com foto, cargo e área; zoom e exportação. A opção "todos veem o organograma completo" está desligada.
- **Cargos e carreira**: 34 cargos, com duplicados ("ADVOGADA PLENO" e "Advogado(a) Pleno"). A ficha de cada cargo (missão, responsabilidades, requisitos, competências) está **em branco**.

## 2. O que o ORQESTRAI já tem

- **Cadastro** (`hr_employees`): 60 ativos e 21 inativos. A data de admissão está em todos.
- **Data de desligamento**: o campo `termination_date` existe (no formulário de colaborador das Férias), mas **está vazio nos 81 cadastros**. Sem tipo nem motivo.
- **Admissões**: 40 nos últimos 12 meses.
- **Gestor direto**: 57 dos 60 ativos têm. Hoje ele só aparece no PDI e no Painel do gestor.
- **Organograma** (`/rh/organograma`, só RH): "Por equipe" e "Organograma completo", montados pela estrutura (`org_chart_members`), não pelo gestor direto.
- **Último acesso** (`users.last_seen_at`): só 1 pessoa ativa está há mais de 30 dias sem entrar. O Painel do gestor já mostra isso por pessoa.
- **Cargos**: 23 cargos diferentes entre os ativos, sem os duplicados do Feedz (vêm do VIOS e da ficha cadastral). Não existe cadastro de cargos nem ficha do cargo.

**Os problemas:**
- Não dá para calcular turnover no ORQESTRAI: falta a data, o tipo e o motivo de cada saída.
- Quem saiu só vira "inativo", e o histórico fica no Feedz.

## 3. Benchmark

Páginas públicas de ajuda e de produto, lidas em 26/11/2026.

| Sistema | O que vale trazer |
|---|---|
| **BambooHR** ([encerrar vínculo](https://bamboohr.screenstepslive.com/m/53914/l/587308-end-employment), [relatório de turnover](https://bamboohr.screenstepslive.com/m/53902/l/691371-employee-turnover)) | Ao desligar: tipo (voluntário, involuntário, falecimento) e motivo de uma lista que o RH amplia. No voluntário, a pergunta **"saída lamentada?"**, que só quem tem permissão vê. Relatório por motivo, gestor, área, tempo de casa e tipo. |
| **HiBob** ([offboarding](https://www.hibob.com/employee-offboarding-software/), [attrition](https://www.hibob.com/he/hr-glossary/attrition)) | Entrevista de desligamento junto do registro. Saída por área, gestor e **tempo de casa**: o exemplo deles mostra a saída concentrada entre 1 e 2 anos de casa. |
| **Sólides** ([rotatividade](https://solides.com.br/blog/rotatividade/), [pesquisa demissional](https://solides.com.br/blog/pesquisa-demissional-mapa-rh-dp/)) | Classificar toda saída do mesmo jeito antes de olhar a taxa. Turnover por área, cargo, gestor, tempo de casa e tipo. As mesmas perguntas para todos na entrevista. Dado da pesquisa: 34% das empresas coletam o motivo e não fazem nada com ele. |
| **Gupy** ([análise demissional](https://www.gupy.io/blog/analise-demissional)) | A entrevista é feita pelo RH, **nunca pelo gestor direto**, para a resposta ser franca. |
| **Factorial** ([organograma](https://help.factorialhr.com/en_US/sobre-o-organograma)) | Organograma com filtro e exportação para Excel, para ver linhas de reporte e vagas em aberto. |

**O que levar daqui:**
- Registrar a saída numa janela só: data, tipo, motivo e "lamentada?".
- Ver o turnover por área, gestor, tempo de casa e motivo, não só a taxa.
- Entrevista de desligamento curta, conduzida pelo RH, com as mesmas perguntas para todos.
- Organograma por gestor direto, com filtro e exportação.

## 4. Proposta

### 4.1 Desligamentos e turnover

1. **Registrar desligamento**: botão na ficha da pessoa (Fichas cadastrais), numa janela centralizada. Campos:
   - último dia;
   - tipo: pedido de demissão, dispensa, comum acordo, fim de contrato ou estágio, outro;
   - motivo, numa lista que o RH edita (a do Feedz para começar);
   - saída lamentada? (só no voluntário);
   - recontrataria? (sim, não, talvez);
   - observação.

   Ao salvar, a pessoa vira inativa no último dia. O registro fica numa tabela própria (`hr_terminations`).
2. **Painel de turnover** (`/rh/turnover`):
   - **Números do período**: taxa (fórmula do Feedz), desligamentos, admissões e saídas lamentadas.
   - **Por mês**: admissões × desligamentos, com voluntário e involuntário separados.
   - **Por recorte**: área, gestor, faixa de tempo de casa (até 6 meses, 6 a 12, 1 a 2 anos, 2 a 5, mais de 5) e motivo.
   - **Histórico**: lista com foto, área, gestor, tipo e motivo; o detalhe abre numa janela centralizada; exportação para Excel.
3. **Entrevista de desligamento** (se aprovada): formulário curto que o RH preenche na conversa, com as mesmas perguntas para todos. As respostas ficam no registro do desligamento e entram no painel (principal motivo, o que faria ficar, nota para a experiência).
4. **Migração**: os 22 desligamentos do Feedz (data, tipo e motivo), ligados aos cadastros inativos pelo nome e pelo e-mail.

### 4.2 Organograma por gestor direto

- Nova visão "Quem responde a quem" em `/rh/organograma`, ao lado de "Por equipe" e "Organograma completo".
- A árvore sai do gestor direto, com foto, cargo, área e o tamanho de cada equipe.
- Quem está sem gestor aparece num bloco à parte.
- Busca por pessoa e exportação.

### 4.3 Quem não acessa

- Uma lista no painel de Gestão de pessoas com o último acesso de cada pessoa ativa, filtro "mais de 30 dias" e "nunca entrou".
- Hoje é só 1 pessoa, então é pequena e barata.

### 4.4 Cargos e carreira

- Fica para depois.
- Precisa da lista oficial de cargos e das trilhas definidas pelo RH. A ficha do cargo do Feedz está em branco, então não há o que migrar.
- Os 23 cargos de hoje estão limpos (sem os duplicados do Feedz).

## 5. Regras

- **Acesso**: trava só RH e admin, como os outros módulos.
- **Dados sensíveis**: motivo, "lamentada?" e entrevista nunca aparecem para o colaborador.
- **Nada deduzido**: saída sem tipo ou motivo aparece como "Não informado" e entra no total, mas não nos recortes por tipo e motivo.

## 6. Decisões (26/11/2026)

| # | Pergunta | Decisão |
|---|---|---|
| 1 | O que entra agora | **Desligamentos e turnover, organograma por gestor direto e quem não acessa.** Cargos: a lista oficial já existe na ficha do RH (`HR_POSITION_OPTIONS`, 21 cargos fechados). A trilha de carreira ainda não existe na empresa, então carreira fica para quando existir. |
| 2 | O que registrar no desligamento | **Completo**: último dia, tipo, motivo, "saída lamentada?" e "recontrataria?" (esses dois só o RH vê). |
| 3 | Entrevista de desligamento | **Formulário pelo RH**, com as mesmas perguntas para todos; as respostas ficam no registro e entram no painel. |
| 4 | Quem vê o turnover | **Só RH e admin.** |

## 7. O que foi feito (26/11/2026, sem commit)

- **Turnover** (`/rh/turnover`, menu Gestão de pessoas):
  - período em chips;
  - números: taxa pela fórmula do Feedz, desligamentos, admissões e saídas lamentadas;
  - gráfico por mês (admissões × voluntário, involuntário e outros), com tabela;
  - recortes por área, gestor direto, tempo de casa e motivo;
  - resumo das entrevistas e histórico com exportação para Excel.
- **Registro do desligamento**: janela com último dia, tipo, motivo, "lamentada?" (só no pedido de demissão), "recontrataria?" e observação.
  - O registro fica em `hr_terminations` e grava a data em `hr_employees.termination_date`.
  - O ativo/inativo continua vindo do VIOS.
  - O bloco "saíram sem registro" lista os inativos do VIOS sem registro, que ficam fora das contas até o RH registrar.
- **Atalho no aviso do VIOS**: quando alguém fica inativo, o sino do RH mostra "Registrar desligamento", que abre `/rh/turnover?registrar=<pessoa>`.
- **Entrevista de desligamento**: 11 perguntas fixas (texto, escala de 1 a 5, recomendaria de 0 a 10 e voltaria), em `src/lib/rh/desligamentos/interview.ts`.
- **Motivos**: os 7 do Feedz, editáveis no botão Motivos.
- **Quem não acessa** (`/rh/acessos`): último acesso de cada ativo, filtros e "copiar e-mails".
- **Organograma**: nova visão "Por gestor direto" em `/rh/organograma?visao=gestor`, com árvore pelo gestor direto, abrir e recolher, busca, Excel e ficha ao clicar.
- **Feedz**: 27 desligamentos no histórico completo (`docs/feedz/desligamentos-feedz.json`). Entraram 16, casados um a um com o cadastro (`scripts/importar-desligamentos-feedz.mjs`). Ficaram de fora 11, sem cadastro no ORQESTRAI ou com nome incompleto no Feedz:
  - Rebeka Barreto, Erick Costa, Ana Luiza, Maria Eduarda, Camila Faustino, Gabriela Benetton, Mateus Cangerana, Luca Iacovacci, Simone Valerio;
  - "Caroline" e "Lucas", que o Feedz só traz pelo primeiro nome.
- **Problema de dado**: a admissão dos inativos no ORQESTRAI (vem do VIOS) está quase toda em 02/03/2026 ou 25/05/2026, em 6 casos depois da própria saída.
  - Esses 6 ficam com tempo de casa "Não informado".
  - O pico de 14 admissões em março e a média de ativos do início do período também saem dessas datas.
  - O Feedz não expõe a admissão dos desligados.
- **Banco**: migration `20261126150000_hr_terminations.sql` (aplicada).
- **Testado** no navegador com o ciclo completo (registrar, entrevista, apagar), no computador e no celular; nada de teste ficou no banco. 9 testes novos das regras.
