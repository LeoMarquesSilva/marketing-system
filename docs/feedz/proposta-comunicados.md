# Comunicados no ORQESTRAI: proposta

Status em 24/11/2026: **construída e testada** (decisões na seção 5, o que foi feito na seção 6). Telas `/comunicados` e `/rh/comunicados`, mural na tela inicial e janela da leitura obrigatória, tudo só para RH e admin pela trava `COMMS_HR_ONLY`. Os 81 comunicados do Feedz já estão importados.

## 1. Como a empresa usa os comunicados hoje no Feedz

Dados lidos em 24/11/2026 no Feedz (perfil admin, só leitura), pela tela Comunicados e pela API interna:
- `/api/comunicados/geral` e `/api/comunicados/destaque` (lista, `limit` e `page`);
- `/api/comunicados/{id}/visualizar` (conteúdo; abrir por aqui **não** marca como lido);
- `/api/comunicados/{id}/comentarios` (curtidas e comentários);
- `/api/comunicados/etiquetas` e `/api/comunicados/status`;
- `/comunicados/detalhes/{id}` (autor, destaque, e-mail, leitores com data), página sem API própria.

### 1.1 Volume e autores

- **81 comunicados** de agosto de 2025 a 16/11/2026: cerca de 5 por mês, com pico de **20 em outubro de 2026**, 11 deles do ciclo de Avaliação de Competências.
- **7 autores**. Você publicou 35, a Catharina (Pessoas e Cultura) 22, e uma terceira pessoa 18. Os outros quatro publicaram de 1 a 3 cada.
- A aba "Dos Gestores" está vazia: nenhum gestor publicou para a própria equipe.

### 1.2 Formato

| O que tem | Quantos | Observação |
|---|---|---|
| **Só uma arte** (imagem, sem texto) | 52 de 81 (64%) | A arte do Marketing **é** o comunicado. O texto dentro da imagem não aparece na busca nem é lido no celular com zoom. |
| Só texto | 27 | Mediana de 485 caracteres entre os que têm texto; o maior tem 3.192. |
| Link | 31 | Para o ORQESTRAI (6), SharePoint, Microsoft Forms, site e parceiros. |
| PDF, tabela, vídeo | 1, 3 e 0 | Quase não usam. |

### 1.3 Público, leitura e reações

- **Público**: 67 foram para todos, 13 só para gestores e 1 só para Sócios e Diretoria. A segmentação por área nunca foi usada.
- **Leitura confirmada** ("Marcar como lido"): média de **68%**, e de **75%** nos 36 comunicados de setembro a novembro de 2026. Cada comunicado chega a 9 a 59 pessoas.
- **Curtidas**: **536** em 58 comunicados, cerca de 9 por comunicado.
- **Comentários**: só **21** em 11 comunicados, apesar de a barra estar ligada em 62.

### 1.4 Configurações usadas

- **Destaque**: 73 dos 81 estão "em destaque". Como quase tudo é destaque, a marca não separa o importante do resto.
- **Expiração**: 37 têm data para sair da tela inicial.
- **Agendamento**: 3. **Arquivados**: 0. **Banner**: nunca usado.
- **Etiquetas**: 17, e 20 comunicados estão sem etiqueta. As mais usadas: Ciclo de Avaliação de Competências (15), Café com Cultura (10), Gestão de Pessoas (9), Confraternização (5) e BPM (4). Há etiquetas em caixa alta e outras em caixa baixa, uma com espaço no fim ("Sócios e Diretoria ").

### 1.5 Problemas encontrados

- **Tudo pede "Marcar como lido"**, do feriado à orientação da avaliação. Um em cada três destinatários não marca, e o RH não tem como separar o aviso que precisa de ciência do que é só informativo.
- **A arte sem texto** não é encontrada pela busca, não entra no e-mail e não tem descrição para quem usa leitor de tela.
- **Lista de leitores** só sai por Excel enviado por e-mail; não há taxa de leitura por área nem botão para lembrar quem não leu.
- **O Marketing faz a arte no Planner** (tipo de solicitação "Comunicado") e alguém sobe a mesma imagem no Feedz à mão.

## 2. Benchmark

| Sistema | O que vale trazer |
|---|---|
| **Simpplr** ([leitura obrigatória](https://support.simpplr.com/hc/en-us/articles/360050902393), [o que é](https://help.simpplr.com/hc/en-us/articles/5794879120019)) | Só o conteúdo marcado como **"must read"** pede confirmação. Opcional: uma pergunta rápida de checagem. Críticas dos clientes: o relatório de quem leu é fraco e some quando o conteúdo sai do ar. |
| **Workvivo** ([recursos no G2](https://www.g2.com/products/workvivo/features)) | Exige leitura e confirmação só nas atualizações críticas. Os painéis mostram alcance, tempo de leitura e reações. A crítica mais comum é o excesso de avisos, que faz o importante passar despercebido. |
| **LumApps** ([recursos no G2](https://www.g2.com/products/lumapps/features)) | Confirmação de recebimento ou leitura, com resultados por pessoa, equipe e região. |
| **Microsoft Viva Connections** ([anúncios](https://learn.microsoft.com/viva/connections/announcements-viva-connections)) | Anúncios com público por área, local e cargo. O menos urgente pode ser dispensado. A Microsoft recomenda **usar com moderação**, porque aviso demais é ignorado. |
| **MangoApps** e **Appspace** ([confirmação de leitura](https://www.mangoapps.com/articles/employee-acknowledgment-tracking), [notícias](https://www.mangoapps.com/apps/news-feed)) | Quem leu e quem não leu, com data e hora de cada confirmação, servindo de registro para auditoria. |

**O que os cinco ensinam**: separar o **informativo** (aparece no mural, não cobra) da **leitura obrigatória** (pede ciência, entra na janela da entrada, tem lembrete e relatório). Esse é o ponto que o Feedz não resolve, e explica os 68%.

## 3. Como ficaria no ORQESTRAI

### 3.1 Telas

**Mural na tela inicial (`/`)**, para todos:
- Bloco "Comunicados" com os mais recentes ainda no ar. A arte aparece grande e o texto vem resumido, com um selo de "não lido".
- Clique abre o comunicado em **modal centralizado**: arte, texto, links, curtir e, se o comunicado permitir, comentar.

**Comunicados (`/comunicados`)**, para todos:
- Lista com busca e filtros por etiqueta e por "não lidos".
- O comunicado já expirado continua aqui, mas sai do mural.

**Janela na entrada**: quando há um comunicado de **leitura obrigatória** não lido, ele abre ao entrar no sistema, no mesmo padrão dos convites do BP Awards e das pesquisas.
- Botões "Li e estou ciente" e "Ver depois". "Ver depois" adia para o dia seguinte.
- Uma janela por vez: se houver convite de pesquisa no mesmo dia, um espera o outro.

**Gestão (`/rh/comunicados`)**, para quem publica:
- **Lista**: rascunho, agendado, no ar, expirado e arquivado, com leitura (%), curtidas e comentários de cada um.
- **Novo comunicado**, em passos:
  1. **Conteúdo**: assunto, etiqueta, arte (enviar imagem ou puxar a arte do Planner) e texto com negrito, listas e links.
  2. **Público**: todos, áreas, só gestores, Sócios e Diretoria ou pessoas escolhidas, com a contagem de quem vai receber.
  3. **Envio**: informativo ou leitura obrigatória, agora ou agendado, expiração, comentários ligados ou não e aviso por e-mail.
  4. **Prévia**: como aparece no mural, na janela e no e-mail.
- **Detalhe de cada comunicado**:
  - leitura por área;
  - lista de quem leu e de quem não leu, com foto e data;
  - botão "Lembrar quem não leu" (sino e e-mail);
  - exportar a lista;
  - curtidas e comentários, com opção de apagar comentário.
- **Etiquetas**: cadastro com cor, para arrumar as 17 de hoje.

### 3.2 Ligações com o que já existe

- **Planner**: a solicitação do tipo "Comunicado" já existe. Quando o Marketing entrega a arte, a tarefa ganha o botão **"Publicar como comunicado"**, que abre o editor com a arte e o assunto preenchidos. Acaba a etapa de baixar a imagem e subir no Feedz.
- **Sino geral**: aviso "novo comunicado" para o público escolhido, usando a tabela `notifications` do Feedback e da Avaliação.
- **E-mail**: pelo Microsoft 365, como no Feedback: só o aviso e o botão para abrir no sistema.
- **Público "gestores"**: vem da liderança por área (cargo no RH + escopo em Usuários) e do gestor direto que o PDI e as 1:1 já usam.
- **Push no celular**: o sino ainda não manda push (faltam web-push e VAPID no servidor do Next). Fica para quando o sino ganhar push.

### 3.3 IA (opcional)

- **Ler a arte**: ao subir a imagem, a IA transcreve o texto dela. A transcrição alimenta a busca, a descrição para leitor de tela e o resumo do e-mail. Resolve os 64% que hoje são só imagem.
- **Melhorar o texto**: o mesmo botão do Feedback, para deixar o texto claro e curto.

### 3.4 Migração do Feedz

- **O que dá para trazer**: assunto, etiqueta, data, autor, público, expiração, conteúdo, as 54 artes, curtidas, comentários e a lista de leitores com a data de leitura.
- **Artes**: estão no armazenamento do Feedz. Precisam ser baixadas e guardadas no Storage do ORQESTRAI. O tamanho total será confirmado antes de baixar.
- **Leitores**: vêm da página de detalhes de cada comunicado, que não tem API própria.

### 3.5 Dados (resumo)

- **Tabelas** (prefixo `comms_`): comunicados (conteúdo, tipo, público, datas, configurações), etiquetas, destinatários calculados no envio, leituras (pessoa, data, "ciente"), curtidas e comentários.
- **Público congelado no envio**: quem entrou depois não aparece como "não lido".
- **Acesso**: o colaborador vê só o que foi para ele. Quem publica vê leitura e comentários.

### 3.6 Lançamento

- Começa só para RH e admin, com uma trava como a do Feedback e da Avaliação, para testar com comunicados de verdade antes de abrir.
- Depois, abre para todos e o Feedz deixa de ser usado para comunicados.

## 4. Decisões que são suas

1. **Quem publica**: RH, Marketing e admin; ou também os gestores e sócios para a própria área?
2. **Tipos**: separar "informativo" de "leitura obrigatória", ou todo comunicado pede "marcar como lido", como no Feedz?
3. **Janela na entrada**: só para leitura obrigatória, para todo comunicado não lido, ou nunca?
4. **Curtidas e comentários**: curtidas sempre e comentários escolhidos por comunicado, ambos sempre, ou nenhum?
5. **Aviso por e-mail**: escolhido por comunicado (ligado por padrão na leitura obrigatória), sempre, ou nunca?
6. **Lembrete para quem não leu**: botão manual "Lembrar", automático depois de alguns dias, ou nenhum?
7. **Planner**: botão "Publicar como comunicado" na tarefa com a arte entregue?
8. **Histórico do Feedz**: importar os 81 com artes e leitores, importar só o texto e os números, ou começar do zero?
9. **IA**: ler a arte e melhorar o texto, só ler a arte, ou sem IA?
10. **Etiquetas**: manter as 17 ou começar com uma lista enxuta, revisada pelo RH?
11. **Lançamento**: só RH e admin primeiro?

## 5. Decidido em 24/11/2026

| # | Tema | Decisão |
|---|---|---|
| 1 | Quem publica | **RH, Marketing e admin** para qualquer público, e **gestores e sócios** só para a própria área ou equipe (pela liderança por área e pelo gestor direto). |
| 2 | Tipos | **Separar** informativo de leitura obrigatória. |
| 3 | Janela na entrada | **Só para leitura obrigatória** não lida. |
| 4 | Reações | **Curtidas sempre**; comentários escolhidos por comunicado, desligados por padrão. |
| 5 | E-mail | **Escolhido por comunicado**: ligado por padrão na leitura obrigatória, desligado no informativo. |
| 6 | Lembrete | **Botão manual "Lembrar"** para quem não leu (sino e e-mail). |
| 7 | Planner | **Não, por enquanto.** O RH pede a arte ao Marketing pelo Responsum, e o Marketing entrega por lá. Quem publica sobe a arte no editor. |
| 8 | Histórico | **Importar tudo**: os 81, com as 54 artes, leitores, curtidas e comentários. O tamanho das artes é confirmado antes de baixar. |
| 9 | IA | **Sem IA.** |
| 10 | Etiquetas | **Lista enxuta**, revisada pelo RH (proposta em 5.1). |
| 11 | Lançamento | **Só RH e admin primeiro**, com trava como a do Feedback e da Avaliação. |
| 12 | Mudar leitura obrigatória já publicada | **Quem edita escolhe**: "Só corrigir" (digitação; as confirmações continuam valendo) ou "Salvar e pedir nova confirmação" (todos confirmam de novo; as confirmações antigas ficam no histórico). |

### 5.1 Etiquetas: proposta a confirmar

| Etiqueta nova | Junta as do Feedz |
|---|---|
| Avaliação de Competências | Ciclo de Avaliação de Competências |
| Pessoas e Cultura | Gestão de Pessoas, Equipe de Clima, Fotos corporativas |
| Desenvolvimento e liderança | Programa Legacy - Formação de Líderes |
| Café com Cultura | Café com Cultura |
| Eventos e confraternizações | Confraternização, Arraiá BP 2026, Festa 10 anos, Feijoada Solidária |
| BPM | BPM |
| Expediente, feriados e recesso | Feriados, Recesso e Bônus |
| Facilities | Facilities |
| Sistemas | Responsum |
| Sócios e Diretoria | Sócios e Diretoria |
| Comercial e Financeiro | Comercial \| Financeiro |

Os 20 comunicados sem etiqueta entram sem etiqueta. O RH muda nomes e cores depois, no cadastro.

**12. Botão de ação** (pedido durante a construção): no Feedz o link ia na imagem; aqui a maioria leva para telas do próprio ORQESTRAI. Decisão: **botão de ação com contagem de cliques**. O editor tem um campo "Botão" com texto e destino (atalhos para BP Awards, Festa, Avaliação, PDI, 1:1, Feedback, Café com Cultura, Fotos, Minha ficha e Meus links; outra tela colando o link; ou link externo). Clicar na arte leva ao mesmo lugar. Tela do sistema abre na mesma aba; link de fora, em outra. O relatório mostra quem clicou.

## 6. O que foi construído (24/11/2026)

- **Banco**: migration `20261124150000_comms_announcements.sql` (tabelas `comms_*`, bucket privado `comunicados`, visão `comms_announcement_stats` com os totais por comunicado, porque o histórico já passa de 4 mil destinatários e o PostgREST corta em 1.000 linhas).
- **Código**: `src/lib/comunicados/` (regras com testes, servidor e cliente), `src/components/comunicados/`, rotas em `src/app/api/comunicados` e `src/app/api/rh/comunicados`.
- **Agendamento sem cron**: o agendado entra no ar na primeira leitura de alguém depois da hora (página, mural ou janela), com um aviso só, mesmo com duas leituras ao mesmo tempo.
- **Quem publica para todos**: RH, admin, área Marketing e a chave nova "Comunicados · publicar para toda a empresa" em Usuários. Líderes publicam só para a equipe (entram pelo botão da página).
- **Quem publicou** não recebe o próprio comunicado, a menos que se escolha pelo nome em "Pessoas escolhidas".
- **Importação** (`scripts/importar-comunicados-feedz.mjs`, arquivo `comunicados-feedz-2026-11-24.json` em Downloads, só id, nome e e-mail dos colaboradores):
  - 81 comunicados, 54 artes (128,7 MB baixados do Feedz, guardados em 10,7 MB como WebP de 1600 px), 2.736 leituras casadas, 529 curtidas, 21 comentários e 13 botões vindos do link da imagem;
  - tudo como "informativo", sem aviso disparado;
  - ficaram de fora 5 pessoas que não estão no cadastro (Erick Costa, Rebeka Barreto, Mateus Cangerana, Débora Külkamp Freitas e Gabriela Benetton) e o autor de 1 comunicado.
- **Testado de ponta a ponta** só com você como destinatário (agendar, publicar, entrada automática do agendado, janela de ciência, curtir, comentar, apagar comentário, lembrar, arquivar, duplicar, apagar, etiquetas, botão e clique), no computador e no celular. Os dados de teste foram apagados.
- **Nova confirmação ao editar** (decisão 12): ao salvar uma leitura obrigatória já publicada com assunto, texto ou arte diferentes, o rodapé do editor pergunta "Só corrigir" ou "Salvar e pedir nova confirmação".
  - Só corrigir: o conteúdo muda, aparece "Atualizado em …" para quem lê, e nada mais acontece.
  - Pedir nova confirmação: as confirmações vão para a tabela `comms_ack_history` (quem confirmou, quando, e quem pediu a nova), todos os destinatários voltam a ver o comunicado como não lido, a janela de ciência volta a abrir com o aviso "Este comunicado mudou em …", e sai aviso no sino (e e-mail, se o comunicado usa).
  - Etiqueta, expiração, botão e comentários não contam como mudança de conteúdo. O relatório de leitura mostra quando foi pedida a nova confirmação e quantas confirmações anteriores ficaram guardadas.
  - Testado com você como único destinatário nos dois caminhos; o comunicado de teste foi apagado.
