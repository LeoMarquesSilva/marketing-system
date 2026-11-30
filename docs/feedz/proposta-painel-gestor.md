# Painel do gestor no ORQESTRAI: proposta

Status em 26/11/2026: **decidida** (seção 6) e em construção.

## 1. O que o Feedz tem

- **Painel do gestor** ("Minha Gestão" e "Acompanhe seu time", em `/gestao/painel`):
  - números do time: tamanho, cobertura de feedback, cobertura de 1:1 e progresso do PDI;
  - um cartão por liderado com frases como "1:1 há 20 dias sem realizar", "feedback há 36 dias sem enviar" e "PDI em dia".
- **Resumo de atividades** (Gestão, com permissão): tabela por pessoa com média e quantidade de feedbacks enviados e recebidos, celebrações, PDIs ativos, 1:1 como gestor e como liderado. Exporta para Excel.
- **Jornada do colaborador**: a ficha de uma pessoa com feedbacks, PDI, 1:1, avaliação e anotações do gestor.
- **Relatório automático do gestor**: ligado nas Configurações da empresa.
- **People Analytics** (set/2026, só admin): painéis de 1:1, PDI e avaliação, com filtro por gestor.

## 2. O que o ORQESTRAI já tem

- **Cada módulo tem a sua visão da equipe**, separada das outras:
  - PDI: aba "Minha equipe" (planos ativos, sem PDI);
  - 1:1: seção "Minha equipe" (cadência, próxima reunião, ações em aberto e o PDI);
  - Feedback: aba "Minha equipe" (cobertura: dias sem receber, sem dar e sem receber do gestor).
- **Quem é a equipe**: `src/lib/rh/team-context.ts`, que os três módulos já usam. São os liderados diretos e indiretos pelo gestor direto, mais a liderança por área (a mesma das Férias).
- **Cadastro hoje**: 60 pessoas ativas; 57 têm gestor direto; **15 gestores**, com equipes diretas de 1 a 12 pessoas.
- **Dados que o painel pode ler sem tabela nova**:
  - PDI: progresso, ações vencidas, última atualização;
  - 1:1: última e próxima reunião, ações em aberto;
  - feedback: dias sem dar e sem receber;
  - avaliação: o ciclo em aberto e o que falta do gestor;
  - comunicados: leitura obrigatória não confirmada;
  - celebrações: aniversário e tempo de casa;
  - férias: `vacation_leaves`;
  - acesso: `users.last_seen_at`.

**O problema**: o gestor precisa abrir três telas para saber como está cada pessoa, e nenhuma delas diz o que fazer primeiro.

## 3. Benchmark

Páginas públicas de ajuda e de produto, lidas em 26/11/2026.

| Sistema | O que vale trazer |
|---|---|
| **Lattice** ([gestor](https://help.lattice.com/en-us/articles/15178873-navigate-lattice-for-managers), [solução](https://lattice.com/solutions/people-managers)) | "My Team": cada liderado com atalho para a 1:1 e a atividade recente. Na 1:1, um painel lateral com todo o histórico da pessoa, para preparar a conversa. |
| **15Five** ([My Team Dashboard](https://success.15five.com/hc/en-us/articles/50988986147355)) | Um painel só, com 1:1, objetivos e reconhecimento da equipe. Para o RH, um indicador por gestor mostra quem precisa de apoio. Nas avaliações de usuários, a reclamação é que esse indicador é difícil de entender. |
| **Leapsome** ([manager dashboard](https://leapsome.com/blog/manager-dashboard), [team dashboard](https://help.leapsome.com/hc/en-us/articles/4402770170257-Utilizing-the-team-dashboard)) | O painel mostra só o que está ligado na empresa. Avaliação com o status de cada participante. |
| **Qulture.Rocks** ([avaliações no Capterra](https://www.capterra.com/p/192315/Qulture-Rocks/reviews/)) | Lição das críticas: "painéis limitados" e a exportação da 1:1 que traz a conversa, quando o RH queria só a quantidade por líder. |
| **Feedz** | O cartão por liderado com a frase pronta ("1:1 há 20 dias sem realizar") é o que mais funciona. A Jornada junta tudo da pessoa. |

**O que levar daqui:**
- uma lista "Precisa de atenção" no topo, já em ordem;
- frases prontas, não números soltos;
- a ação ao lado do aviso (marcar 1:1, dar feedback, abrir o PDI);
- a ficha da pessoa para preparar a 1:1;
- para o RH, números simples por gestor, sem nota ou índice inventado.

## 4. Proposta

### 4.1 Tela "Minha equipe" (`/equipe`)

1. **Topo**: tamanho da equipe e três coberturas, cada uma com a regra que o módulo já usa:
   - 1:1 em dia (prazo das Configurações da 1:1);
   - feedback em dia (prazo da cobertura do Feedback);
   - PDI ativo e sem ação vencida.
2. **Precisa de atenção**: uma lista em ordem, com a frase e o botão da ação. Por exemplo:
   - "Ana: 1:1 há 42 dias" → Marcar 1:1;
   - "Bruno: 2 ações do PDI vencidas" → Abrir PDI;
   - "Carla: sem feedback seu há 60 dias" → Dar feedback.
3. **Um cartão por liderado**, com foto, cargo e área, e os sinais em ícone e frase:
   - 1:1: última e próxima;
   - feedback: dado e recebido;
   - PDI: anel de progresso.
   Filtros em chips: Diretos, Indiretos, Pela área, Com pendência.
4. **Ficha da pessoa** (clique no cartão), numa janela centralizada: o que está pendente e o histórico.
5. **RH e admin** escolhem o gestor num seletor com foto e veem o painel dele.

### 4.2 Regras

- **Nada deduzido**: sem dado na fonte, o painel mostra "Não informado". Não há nota nem índice calculado por conta própria.
- **Os prazos são os que já existem**: os 30 dias da 1:1 e da cobertura de feedback, nas Configurações de cada módulo.
- **O que cada um vê**:
  - o gestor vê o mesmo que já vê em cada módulo;
  - anotação privada da 1:1 e feedback privado continuam valendo as regras de cada módulo;
  - o painel não mostra o texto, só que existe.
- **As abas de equipe de cada módulo continuam** e ganham um link para o painel.
- **Trava**: só RH e admin, como os outros módulos, até a liberação. O painel depende do PDI, da 1:1 e do Feedback, que ainda estão travados.

### 4.3 O que muda no banco

- **Nada**, se a ficha for só leitura.
- **Uma tabela** (`hr_manager_notes`), se entrarem as anotações do gestor por pessoa.
- **Uma linha de configuração**, se entrar o resumo semanal.

## 5. Fora desta etapa

- Cobertura e prazos por gestor exportados em Excel: entra depois, se o RH pedir.
- Turnover, quem não acessa (como lista do RH), organograma por gestor e cargos fazem parte do bloco "Gestão de pessoas".
- Gamificação: depende de decisão da empresa.

## 6. Decisões (26/11/2026)

| # | Pergunta | Decisão |
|---|---|---|
| 1 | O que entra no cartão, além de PDI, 1:1 e feedback | **Tudo**: avaliação do ciclo, comunicados não confirmados, próximas datas (aniversário, tempo de casa e férias em 30 dias) e dias sem entrar no ORQESTRAI. |
| 2 | Como o gestor fica sabendo | **Os três**: cartão na tela inicial (só para quem lidera), resumo semanal no sino e resumo semanal por e-mail (Microsoft 365, com chave para desligar nas Configurações). |
| 3 | Ficha da pessoa | **Linha do tempo + anotações privadas do gestor** (tabela `hr_manager_notes`). |
| 4 | Visão do RH | **Aba Por gestor agora**: uma linha por gestor com o tamanho da equipe e as coberturas, só números. |

Com a trava ligada (só RH e admin), o resumo semanal não sai para ninguém, como nas Celebrações.

## 7. O que foi feito (26/11/2026, sem commit)

- **Telas**:
  - `/equipe` (Minha equipe): topo com as três coberturas e "Precisa de ação", lista "Precisa de atenção" com o botão da ação, "Próximos 30 dias" e um cartão por pessoa (filtros Diretos, Indiretos, Pela área, Com pendência). O RH escolhe outro gestor no seletor com foto (`?gestor=`).
  - Ficha em janela centralizada: como está agora, próximas datas, linha do tempo de 12 meses (feedback, 1:1, PDI, avaliação, celebrações) e "Minhas anotações".
  - `/rh/equipe` (Gestão): coberturas da empresa, uma linha por gestor com a equipe direta (ordem por pendências, menor cobertura ou nome), quem está sem gestor direto e as chaves do resumo semanal.
  - Tela inicial: cartão "Sua equipe" para quem lidera alguém.
- **Peso da pendência**: vira "ação" só quando é do dono do painel (gestor direto ou quem avalia). A dos liderados indiretos aparece como "vale olhar". A frase usa "seu" só para quem está vendo.
- **Privacidade**: feedback privado entra só na contagem da ficha; as anotações só a própria pessoa lê; o painel nunca mostra texto de feedback nem de 1:1.
- **Atalhos nas telas de destino**: `/1-1/<líder>/<liderado>?marcar=1` abre a janela de marcar; `/feedback?dar=<pessoa>` abre Dar feedback; `/pdi?aba=equipe&criar=<pessoa>` abre o novo PDI.
- **Banco**: migration `20261126120000_hr_team_panel.sql` (já aplicada): `hr_manager_notes` e `hr_team_panel_settings`.
- **Código**: `src/lib/rh/equipe/` (regras com 16 testes, servidor e resumo semanal), `src/components/rh/equipe/`, `computeTeam` em `team-context.ts`, trava `TEAM_PANEL_HR_ONLY` e cron `/api/cron/equipe-resumo` (segunda, 8h10).
- **Testado** no navegador do app com dados reais (equipes de 1, 15 e 59 pessoas), no computador e no celular (375 px). A anotação de teste foi apagada.
