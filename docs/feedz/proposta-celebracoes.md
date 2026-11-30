# Celebrações no ORQESTRAI: proposta

Status em 24/11/2026: **decidida** (seção 5) e em construção.

## 1. Como a empresa usa as celebrações hoje no Feedz

Dados lidos em 24/11/2026 no Feedz (perfil admin, só leitura):
- a tela Celebrações;
- a API interna `/api/celebracoes?per_page=` (autor, para quem, texto em HTML, curtidas, comentários, marcados, data);
- as Configurações de celebrações (`/empresa/celebracoes`).

### 1.1 Volume e quem posta

- **240 celebrações** de 03/09/2025 a 23/11/2026: de 9 a 31 por mês, caindo de cerca de 20 por mês no fim de 2025 para cerca de 12 em 2026.
- **22 autores**, mas **a Andressa Silva fez 147 (61%)**. Os seguintes: você (23), Renato Vallim (11), Valentina Iacovacci (11), Wagner Armani (10) e Felipe Camargo (8).
- **Para quem**: 204 "com todos", 35 para pessoas e 1 para uma área (Contratos e Societário).
- **Formato**: 212 têm imagem e 162 são **só a imagem**. Nenhuma tem vídeo, e nenhuma usa a competência/valor da empresa (o campo existe e está vazio em todas).

### 1.2 Os três usos que existem de fato

| Uso | Quantas | Engajamento médio | O que é |
|---|---|---|---|
| **Datas** | 147 (61%) | 21 curtidas, 4,7 comentários | A arte do Marketing "Aniversariante do dia" (e a de tempo de casa), postada **à mão** pela Andressa "com todos", quase sempre entre 8h e 9h. Na segunda-feira saem as do fim de semana. |
| **Avisos** | 57 (24%) | 19 curtidas, 2 comentários | Ranking do TotalPass, Festa 10 anos, Arraiá, Fotos corporativas, lançamento do BI, abertura da Avaliação de Competências. É comunicado publicado no lugar errado. |
| **Conquistas** | 36 (15%) | 16 curtidas, 2,1 comentários | Vitórias de trabalho: decisão favorável, improcedência, recuperação concluída, cliente novo, reconhecimento da revista Análise, projeto entregue. Quase sempre de um sócio ou gestor para a equipe. **Só 2 nos últimos seis meses.** |

### 1.3 Configurações

- **As quatro celebrações automáticas estão desligadas**: boas-vindas, aniversário, tempo de casa e aniversário da empresa. As mensagens padrão do Feedz continuam lá ("Ihaaa! Hoje temos aniversariantes…"), com a Ana Clara como autora e o e-mail para toda a empresa marcado, mas nada é disparado. Por isso a Andressa posta à mão.
- O módulo tem limite de celebrações por dia para colaborador (gestor e admin não têm limite) e mural aberto para todos.

### 1.4 O que o ORQESTRAI já tem

- **Tela inicial** (no ar para todos desde 11 e 12/11/2026): aniversário e tempo de casa do dia e da semana, com a **arte do Marketing** (botão "Artes", tabela `hr_birthday_arts`, 20 artes já enviadas), curtidas, comentários marcando colegas, **elogio por valor CIVIL** e o cartão para as redes.
  - Uso até agora: 8 curtidas, 2 elogios e nenhum comentário, porque a equipe ainda celebra no Feedz.
- **Feedback contínuo**: o Reconhecimento pode ir para um **mural público** (aba Mural em `/feedback`).
- **Comunicados**: mural na tela inicial, com etiquetas, curtidas e comentários. É o lugar dos 57 avisos.

### 1.5 Problemas encontrados

- **Trabalho manual todo dia**: alguém do RH baixa a arte e posta no Feedz, inclusive as do fim de semana na segunda.
- **Mural misturado**: um em cada quatro posts é aviso, e o aviso some no meio dos aniversários.
- **As conquistas sumiram**: eram o uso mais valioso (vitórias da equipe contadas pelos sócios) e caíram para 2 em seis meses.
- **Ninguém confere quem nunca é celebrado**: o volume é alto, mas não existe nenhuma visão de quem ficou de fora.

## 2. Benchmark

Páginas públicas de produto e de ajuda, lidas em 24/11/2026. Onde a página recusou o acesso automático, valeu o trecho da página oficial na busca.

| Sistema | O que vale trazer |
|---|---|
| **Bonusly** ([celebrações](https://help.bonus.ly/en/articles/466903-celebrations), [gestores](https://help.bonus.ly/en/articles/1788421-how-can-managers-use-bonusly)) | Datas automáticas às 8h, com mensagem, imagem e prévia. Tempo de casa com destaque nos marcos. Da data de nascimento guarda **só dia e mês**, e **cada pessoa decide se entra; o admin não passa por cima**. Avisa o gestor quando um liderado passa 30 dias sem reconhecimento. |
| **HeyTaco** ([como funciona](https://heytaco.com/how), [guia do admin](https://heytaco.helpscoutdocs.com/article/208-heytaco-administrator-guide)) | Cada pessoa escolhe se o próprio aniversário e o tempo de casa são **públicos, privados ou não celebrados**. Ranking de quem mais recebe pode ser desligado. |
| **Workvivo** ([reconhecimento](https://www.workvivo.com/blog/employee-recognition-feature-spotlight/)) | Boas-vindas, tempo de casa (o admin escolhe os anos) e aniversário automáticos; "Esconder aniversário" no perfil. |
| **Kudos** ([como funciona](https://www.kudos.com/blog/how-kudos-works)) | **E-mail semanal ao gestor** com as próximas celebrações do time, em vez de e-mail para a empresa a cada post. Cartão que vários colegas assinam. |
| **Lattice** ([Praise](https://lattice.com/platform/performance/praise), [Praise Wall](https://lattice.com/blog/introducing-the-lattice-praise-wall)) | Valor da empresa **opcional** no elogio e contagem de quais valores cada pessoa recebeu. Praise Wall: os 20 últimos elogios públicos em slides para a TV do escritório. |
| **Culture Amp** ([shoutouts](https://support.cultureamp.com/en/articles/7048443-how-to-give-shoutouts)) | Qualquer colega acrescenta o valor depois do post. Quem recebe é convidado a agradecer. Aba "Liderados" para preparar a 1:1. |
| **Factorial** ([celebrações](https://help.factorialhr.com/en_US/communities/about-celebration-cards-and-claps)) | Painel "Hoje" com aniversário, tempo de casa e recém-chegados. Quem posta escolhe se o colega recebe e-mail. |
| **Viva Engage / Teams Praise** ([Praise no Teams](https://learn.microsoft.com/en-us/microsoftteams/manage-praise-app), [fórum](https://techcommunity.microsoft.com/discussions/viva_engage_administration/viva-engage-for-recognition-feels-limited-what-are-you-all-using/4514918)) | Lição do fórum: o recurso fica escondido e é esquecido. Funcionou o ritual: o líder postando toda semana e minutos de reconhecimento na reunião geral. |
| **Feedz** ([celebrações automáticas](https://ajuda.feedz.com.br/pt-BR/articles/6486160-como-personalizar-as-celebracoes-automaticas)) | Junta os aniversariantes do dia num post só. Avaliações de usuários reclamam que as moedas da gamificação premiam quem mais envia celebrações. |

**O que eles ensinam**:
- **Data automática com hora certa e um post por dia**, com o fim de semana indo para sexta ou segunda. Ninguém deveria postar à mão.
- **Privacidade decidida pela pessoa**: só dia e mês, e a escolha dela vale mais que a do RH.
- **E-mail em resumo, não a cada post**. O e-mail para toda a empresa a cada aniversário, que o Feedz oferece, é o exemplo do que evitar.
- **Olhar para quem fica de fora**, sem ranking público de quem mais recebe.
- **O risco maior é o mural parar**, não o excesso: com 1 a 5 posts por semana, vale estar na tela inicial e contar com o hábito dos sócios.

## 3. Como ficaria no ORQESTRAI

### 3.1 A ideia

Um **mural de celebrações** com três tipos de post, cada um com a sua origem:

1. **Datas, sozinhas**: aniversário, tempo de casa e boas-vindas no dia da admissão saem às 8h sem ninguém postar.
   - Usam a arte do Marketing que já sobe no botão "Artes" da tela inicial. Sem arte, entra um cartão padrão no visual do escritório, com a foto da pessoa.
   - Data no sábado ou no domingo sai na sexta ou na segunda.
   - Tempo de casa com destaque nos marcos (1, 5 e 10 anos).
   - Isso substitui os 61% que hoje a Andressa posta à mão.
2. **Conquistas**: o botão "Celebrar" para qualquer pessoa contar uma vitória de alguém, de uma área ou de todos, com texto, foto e colegas marcados.
3. **Reconhecimentos públicos do Feedback**: o que já vai para o mural do Feedback aparece também aqui. O mural é a vitrine; o reconhecimento continua sendo criado no Feedback.

Os **avisos vão para os Comunicados**, que agora existem e têm etiquetas, mural e leitura obrigatória.

### 3.2 Telas

**Mural (`/celebracoes`)**, para todos:
- No topo, o botão **"Celebrar uma conquista"**, que abre o post em **modal centralizado**.
- Filtros por tipo (Todas, Datas, Conquistas, Reconhecimentos) e por "minhas" (recebidas e enviadas).
- Cada post mostra foto e nome de quem foi celebrado, a arte ou a foto do post, curtidas, comentários (marcando colegas) e o elogio CIVIL que já existe na tela inicial.

**Tela inicial**: o bloco de aniversários e tempo de casa continua como está. Ganha um link "Ver o mural" e, quando houver, a última conquista.

**Celebrar uma conquista**, em um passo só:
- quem (pessoas, uma área ou todos), com a foto de cada pessoa escolhida;
- tipo da conquista (decisão favorável, cliente novo, projeto entregue, reconhecimento externo, outro);
- texto e foto opcional;
- valor CIVIL opcional, como etiqueta.

**Gestão (`/rh/celebracoes`)**, para o RH:
- **Datas automáticas**: liga e desliga por tipo, mensagem padrão de cada uma e quem assina ("Pessoas e Cultura").
- **Moderação**: apagar post ou comentário, com registro de quem apagou.
- **Números**: posts por mês, por tipo e por área, e **quem não foi celebrado** em 90 dias.
- **Quem pediu para não aparecer**: lista de quem escondeu o próprio aniversário.

### 3.3 Ligações com o que já existe

- **Artes**: a tabela `hr_birthday_arts` e o botão "Artes" do Marketing continuam. A arte subida para o dia vira a imagem do post automático.
- **Curtidas, comentários e elogio CIVIL**: as tabelas `hr_celebration_*` passam a servir aos três tipos de post. As 8 curtidas e os 2 elogios de hoje são mantidos.
- **Sino**: aviso para quem foi celebrado ou marcado, pela tabela `notifications`.
- **E-mail**: nenhum e-mail para a empresa a cada post. Se você quiser, um resumo semanal ao gestor com as datas da semana do time, pelo Microsoft 365.
- **Feedback**: o reconhecimento público só aparece no mural, sem ser copiado. Apagar no Feedback tira do mural.
- **Comunicados**: no "Celebrar", um lembrete curto de que aviso vai em Comunicados.

### 3.4 Privacidade

- A data de nascimento mostra só o dia e o mês, nunca o ano nem a idade.
- Cada pessoa escolhe em "Minha ficha", separado para aniversário e para tempo de casa: **mural**, **só para mim** ou **não celebrar**. O RH vê a lista, mas não muda a escolha.
- Sem ranking de quem mais recebe. O RH vê quem não foi celebrado, para agir, sem expor ninguém.

### 3.5 Migração do Feedz

- **O que dá para trazer**: autor, para quem, texto, imagem, data, curtidas e comentários dos 240.
- **Sugestão**: trazer as **36 conquistas** (são a memória das vitórias da equipe) e deixar de fora os avisos, que não são celebração, e as artes de aniversário, que se repetem todo ano.

### 3.6 Lançamento

- O mural novo começa só para RH e admin, com trava como a dos outros módulos do Feedz.
- O bloco de aniversários da tela inicial continua no ar para todos, como hoje.
- Depois, abre para todos, a Andressa para de postar no Feedz e o módulo de lá é desligado.

### 3.7 Fica para depois

- **Modo TV**: as últimas celebrações em slides na recepção, como o Praise Wall do Lattice.
- **Gamificação**: só se a empresa decidir manter, e sem premiar o volume de posts.
- **Visão do gestor**: os reconhecimentos dos liderados no painel do gestor, para a 1:1.

## 4. Decisões que são suas

1. **Um mural só**: datas, conquistas e reconhecimentos públicos do Feedback juntos (recomendado), ou o mural só com datas e conquistas, deixando o reconhecimento no Feedback?
2. **Datas automáticas**: aniversário, tempo de casa e boas-vindas saem sozinhos às 8h, com a arte do Marketing ou o cartão padrão, e a Andressa para de postar? Entra também o aniversário do escritório?
3. **Quem pode celebrar uma conquista**: todos, como no Feedz, ou só gestores e sócios?
4. **Avisos**: o mural aceita só celebração, e os avisos (TotalPass, festa, Arraiá) vão para os Comunicados?
5. **Privacidade**: cada pessoa escolhe, para aniversário e tempo de casa, entre mural, só para mim ou não celebrar, sem o RH poder mudar (recomendado)? Ou todos aparecem, como hoje?
6. **Avisos de celebração**: só o sino para quem foi celebrado ou marcado (recomendado); sino e resumo semanal por e-mail ao gestor; ou e-mail para toda a empresa, como o Feedz permite?
7. **Valor CIVIL na conquista**: etiqueta opcional, ou só o elogio por clique que já existe?
8. **Histórico do Feedz**: trazer só as 36 conquistas (recomendado), trazer os 240, ou começar do zero?
9. **Lançamento**: mural novo só para RH e admin primeiro, com a tela inicial como está para todos?

## 5. Decidido em 24/11/2026

| # | Tema | Decisão |
|---|---|---|
| 1 | Mural | **Um mural só**: datas, conquistas e os reconhecimentos públicos do Feedback. O reconhecimento continua sendo criado no Feedback; o mural só mostra. |
| 2 | Datas | **Automáticas às 8h**: aniversário, tempo de casa e boas-vindas, com a arte do Marketing ou o cartão padrão. Fim de semana vai para sexta ou segunda. A Andressa para de postar à mão. |
| 3 | Quem posta | **Todos** podem publicar uma conquista. |
| 4 | Avisos | **O mural aceita avisos também**, como hoje no Feedz. |
| 5 | Privacidade | **Todos aparecem**, sem opção de esconder. A data continua mostrando só dia e mês. |
| 6 | Avisos de celebração | **Sino** para quem foi celebrado ou marcado **e resumo semanal por e-mail ao gestor** com as datas da semana do time. Nenhum e-mail para a empresa. |
| 7 | CIVIL | **Etiqueta opcional** (1 ou 2 valores) de quem posta, e os colegas continuam somando elogios por clique. |
| 8 | Histórico | **Trazer os 240** com imagens, curtidas e comentários. O tamanho das imagens é confirmado antes de baixar. |
| 9 | Lançamento | **Só RH e admin primeiro**, com trava no código. O bloco de aniversários da tela inicial continua para todos, e as datas automáticas só começam quando abrir para todos. |

## 6. O que foi construído (24/11/2026)

- **Banco**: migration `20261124200000_hr_celebration_posts.sql`.
  - Tudo é post (`hr_celebration_posts`): as datas (aniversário, tempo de casa e boas-vindas, uma por pessoa e ano), as conquistas, os avisos e as celebrações do Feedz.
  - Curtidas, elogios CIVIL e mensagens passam a ser do post (`hr_celebration_post_*`), com a visão `hr_celebration_post_stats` para os totais.
  - Configurações em `hr_celebration_settings` e fotos no bucket privado `celebracoes`.
  - A migration copia as felicitações que já existiam na tela inicial (8 curtidas e 2 elogios em 3 datas). **Antes de publicar**, rodar de novo o passo 7 da migration: ele só acrescenta o que entrou nas tabelas antigas desde então.
- **Tela inicial**: o bloco de aniversários continua igual para todos; por dentro, as felicitações agora gravam no post da data. A coluna de parabéns, elogios e mensagens virou o componente `celebration-social.tsx`, usado também no mural.
- **Datas sem cron**: os posts das datas são criados quando alguém abre o mural (uma vez a cada 10 minutos por servidor), às 8h do dia; sábado vai para sexta e domingo para segunda.
- **Avisos**: sino para quem é marcado ou escolhido. As datas só avisam a pessoa quando o mural abrir para todos (com a trava ligada, ninguém recebe).
- **Resumo semanal**: `/api/cron/celebracoes-resumo` toda segunda às 8h (vercel.json); não faz nada enquanto a trava estiver ligada.
- **Telas**: `/celebracoes` (mural com filtros, busca, paginação, coluna "Hoje e próximos 7 dias", publicar, editar, apagar) e `/rh/celebracoes` (números de 90 dias, gráfico por mês, quem não foi celebrado em 90 dias com o botão Celebrar, datas automáticas e resumo). Trava `CELEB_HR_ONLY`.
- **Importação** (`scripts/importar-celebracoes-feedz.mjs`, arquivo `celebracoes-feedz-2026-11-24.json` em Downloads): 240 celebrações, 212 imagens (453 MB baixados, guardados em 24,1 MB como WebP de 1600 px), 874 comentários e o total de 4.744 curtidas. Ficaram de fora 8 comentários de pessoas que saíram e não estão no cadastro; um post sem autor aparece como "Ex-colaborador(a)". As celebrações do Feedz entram sem tipo (não deduzimos se eram conquista ou aviso).
- **Sem repetição com o Feedz** (pedido seu, 24/11): até a data do último post importado do Feedz, aniversário e tempo de casa ficam só com a arte que a Andressa postou; as datas automáticas desse período saem do mural (continuam no bloco da tela inicial). Rodar a importação de novo antes do lançamento move esse corte sozinho.
- **Imagens sem faixa azul**: a arte ocupa a largura do cartão (retrato limitado a 4:5) e o feed ficou com 40rem, como um feed de rede social.
- **Testado** só com você: publicar conquista, curtir, elogiar, comentar e apagar no mural; abrir aniversário (o mesmo modal da tela inicial); Gestão; celular. O post de teste foi apagado.
