# Avaliação de competências no ORQESTRAI: proposta

Status em 24/11/2026: **aprovada e construída** (decisões na seção 5). Telas: /avaliacao (Minhas avaliações, formulário, resultado e comitê) e /rh/avaliacao (Gestão), só RH e admin pela trava REVIEW_HR_ONLY. Tabelas hr_review_* na migration 20261124130000. Testado de ponta a ponta com um ciclo de teste, já apagado. A importação de 2025 e 2026 do Feedz fica para depois que o ciclo 2026 fechar lá.

## 1. Como a empresa usa a avaliação hoje no Feedz

Dados lidos em 24/11/2026 no Feedz (perfil admin, só leitura), pelas telas de Administrar Avaliações e pela API interna (`/api/avaliacoes/{id}/participantes/ninebox`, `/api/avaliacoes/{id}/relatorios/analise-completa-por-criterios`, `/api/avaliacao-desempenho/{id}/status/participantes`). Os números abaixo são agregados; nenhuma nota individual foi copiada para cá.

### 1.1 Ciclos

| Ciclo | Status | Participantes | Autoavaliação | Gestores | Resultado entregue |
|---|---|---|---|---|---|
| Avaliação de Competências_2025 (id 143540) | Finalizada | 47 | 47 de 47 (100%) | 39 de 48 (81%), 2 gestores não responderam | 39 de 47 |
| **Avaliação de Competências_2026** (id 164041) | **Em andamento** | 48 | 48 de 48 (100%), prazo 21/11 | 41 de 48 (85%), 2 gestores com 7 pendentes, prazo 16/11 | 2 de 48 até hoje |

- Um ciclo por ano, aberto entre agosto e setembro, com respostas em outubro e novembro.
- **Modelo 180°**: autoavaliação e gestor. Pares, liderados e clientes internos estão desligados.
- **Peso**: o gestor vale 100%. A nota final é a nota do gestor; a autoavaliação é só referência.
- **Calibração**: não é usada. Nenhum comitê e nenhuma nota mudou na calibragem nos dois ciclos.
- **Devolutiva**: a opção "informar o status da devolutiva" está ligada, mas nenhuma devolutiva foi registrada em 2025, e ninguém marcou "recebi o resultado".

### 1.2 Critérios e escala

Escala de 4 conceitos, igual para todos os critérios:

| Nota | Conceito | Descrição no Feedz |
|---|---|---|
| 1 | Não atende | Não demonstra o comportamento ou demonstra em frequência muito baixa. |
| 2 | Atende parcialmente | Demonstra o comportamento em pelo menos 50% do tempo, ou seja, às vezes sim e às vezes não. Ainda não é algo constante, mas acontece. |
| 3 | Atende plenamente | Demonstra o comportamento de forma constante, sempre age de acordo com o comportamento esperado. |
| 4 | Supera | Supera as expectativas no comportamento. Além de agir de forma constante, é referência e inspira os demais. |

12 critérios para todos, agrupados nos 5 valores CIVIL, e 2 a mais para quem é gestor no ciclo. Todos têm peso 1 e comentário obrigatório.

| Valor | Critério | O que se espera (texto do Feedz) |
|---|---|---|
| Cliente no centro | Empatia e escuta ativa | Demonstra interesse genuíno pelas necessidades, emoções e pontos de vista dos clientes. Pratica a escuta ativa, valida o entendimento com perguntas, resumos ou paráfrases e age de forma coerente com o que ouviu. |
| Cliente no centro | Personalização de soluções | Adapta a abordagem, os argumentos e as entregas ao perfil, contexto e objetivo de cada cliente, propondo soluções sob medida. |
| Inovação constante | Curiosidade e aprendizado contínuo | Busca novos conhecimentos, tendências e práticas, questiona o status quo, aplica o que aprende e compartilha com o time. |
| Inovação constante | Experimentação e adaptação | Testa ideias de forma controlada, aprende com erros e acertos e ajusta rápido a abordagem diante de mudanças. |
| Valorização das pessoas | Acolhimento e respeito interpessoal | Cria um ambiente seguro e respeitoso, aberto às diferenças, com cordialidade, confiança e inclusão. |
| Valorização das pessoas | Inteligência emocional | Reconhece e gerencia as próprias emoções, responde com empatia às dos outros e mantém o equilíbrio sob pressão. |
| Valorização das pessoas | Colaboração e desenvolvimento | Trabalha em equipe com generosidade, compartilha conhecimento e contribui para o crescimento dos colegas. |
| Inteligência em resultados | Planejamento e organização | Estrutura tarefas com objetivos, prioridades e prazos, antecipa recursos e riscos e usa métodos para manter o fluxo eficiente. |
| Inteligência em resultados | Foco e execução estratégica | Mantém a atenção nas entregas-chave e no impacto para o negócio e cumpre o que foi acordado com consistência e agilidade. |
| Inteligência em resultados | Responsabilidade e ownership | Assume as entregas de ponta a ponta, com comprometimento, postura resolutiva e sem transferir culpas. |
| Liberdade para criar | Protagonismo e iniciativa | Toma a frente na resolução de problemas e nas oportunidades, sem esperar ordens, mobilizando recursos e colegas. |
| Liberdade para criar | Autonomia responsável | Decide alinhado aos objetivos e valores, sabe quando agir sozinho e quando envolver outras pessoas. |
| Liderança (gestores) | Gestão de pessoas e desenvolvimento de talentos | Conduz a equipe com escuta, clareza e apoio, cria oportunidades de crescimento e dá feedback frequente. |
| Liderança (gestores) | Tomada de decisão estratégica orientada a resultados | Analisa cenários com visão sistêmica e dados, decide considerando time, cliente e negócio e corrige rotas quando preciso. |

### 1.3 O que os números mostram

| O que | 2025 | 2026 |
|---|---|---|
| Nota final média (escala 1 a 4) | 2,81 | 2,79 |
| Autoavaliação média | 2,91 | 2,86 |
| Diferença média autoavaliação − gestor | +0,05 | +0,02 |
| Pessoas que se deram mais de 0,25 acima do gestor / abaixo | 10 / 10 | 12 / 11 |

Critérios mais baixos e mais altos no relatório por critério do Feedz (que cobre 22 pessoas em 2025 e 23 em 2026):

- **Mais baixos em 2026**: Protagonismo e iniciativa (2,30), Tomada de decisão (2,60, só gestores), Personalização de soluções (2,65), Planejamento e organização (2,65).
- **Mais altos em 2026**: Colaboração e desenvolvimento (3,13), Acolhimento e respeito (3,09), Responsabilidade e ownership (3,00).
- **Protagonismo e iniciativa** foi o que mais caiu: de 2,65 em 2025 para 2,30 em 2026.

### 1.4 Problemas encontrados

1. **O 9Box do Feedz não funciona para a BP.** O eixo de "resultados/entregas" vem das metas, e a BP não usa metas no Feedz. Por isso todo mundo cai na linha de baixo do quadro:
   - 2025: 33 "Questionável", 13 "Insuficiente" e 1 "Diamante Bruto";
   - 2026: 30 "Questionável", 15 "Insuficiente" e 3 "Diamante Bruto".

   Quem "atende plenamente" aparece como "Questionável". Hoje o quadrante não sai para o colaborador, mas está ligado no resultado.
2. **As notas se concentram entre 2,5 e 3,1.** Quase ninguém recebe 1 ou 4, e a avaliação separa pouco quem está muito bem de quem precisa de atenção.
3. **Dois gestores não terminam a avaliação** nos dois anos (9 avaliações em 2025 e 7 em 2026). Quem fica sem a nota do gestor fica sem resultado.
4. **A devolutiva não é registrada.** O resultado é "entregue", mas não há registro de que a conversa aconteceu nem de que a pessoa recebeu.
5. **O gestor avalia de memória.** O Feedz não mostra, na hora de avaliar, os feedbacks, as 1:1 e o PDI do período. No ORQESTRAI essas três coisas já estão juntas.

## 2. Benchmark

| Sistema | O que vale trazer |
|---|---|
| **Lattice** ([performance](https://lattice.com/performance), [talent reviews](https://lattice.com/platform/performance/talent-reviews)) | A IA rascunha a avaliação a partir de 1:1, feedbacks e metas do período. Tem grupos de calibração montados pelo organograma, e as notas da calibração seguem para a remuneração. |
| **Culture Amp** ([resumo por IA](https://support.cultureamp.com/en/articles/12309663-highlights-and-opportunities), [vieses](https://www.cultureamp.com/blog/performance-review-bias)) | "Destaques e oportunidades": resumo por IA de tudo o que a pessoa recebeu no período, contra o viés de lembrar só do último mês. Recomenda tratar a autoavaliação como reflexão, não como nota que ancora o gestor: quem se dá nota alta tende a puxar a do gestor para cima, e mulheres se avaliam mais baixo que homens com o mesmo desempenho. Tem um assistente que sugere deixar o comentário mais específico e justo. |
| **Leapsome** ([avaliações](https://leapsome.com/product/performance-reviews), [IA](https://www.leapsome.com/blog/introducing-leapsome-ai-for-reviews)) | Competências da empresa acompanhadas ano a ano. A IA melhora a redação, mas **nunca muda a nota**. Antes da calibração, a IA aponta gestores muito lenientes ou muito duros. Mapa de calor por área. |
| **Qulture.Rocks** ([avaliações de usuários](https://www.capterra.com/p/192315/Qulture-Rocks/reviews/)) | Os usuários valorizam a integração avaliação → PDI → 1:1 e o histórico de calibrações. As críticas são relatórios e calibração pouco fluidos. |

## 3. Como ficaria no ORQESTRAI

### 3.1 Telas

**Minhas avaliações (`/avaliacao`)**, para todos:

- **Minha autoavaliação**: um critério por vez, agrupado pelos valores CIVIL com os selos. A escala aparece em 4 cartões com o texto de cada conceito, sem botão de rádio do navegador. Comentário obrigatório e barra de progresso. Dá para salvar rascunho e voltar depois.
- **Avaliar minha equipe** (gestor): lista dos liderados com foto, situação (não começou, rascunho, enviada) e prazo.
  - Na avaliação de cada pessoa, um bloco **"O que aconteceu no período"** reúne os feedbacks recebidos, as 1:1 com anotações e as ações combinadas, e o andamento do PDI.
  - O bloco abre em modal centralizado, com link para cada item.
- **Meu resultado**, depois da entrega:
  - gráfico de teia por valor CIVIL;
  - barras por critério com a sua nota e a do gestor, e os comentários do gestor;
  - comparação com o ano anterior;
  - botão "Recebi e conversei com meu gestor".

**Gestão (`/rh/avaliacao`)**, para RH e admin:

- **Ciclos**: criar ciclo em passos (nome e período, prazos, critérios, participantes) e duplicar o do ano anterior.
  - Os participantes vêm do cadastro do RH, e o gestor de cada um vem da hierarquia que o PDI e as 1:1 já usam.
- **Acompanhamento**: quem respondeu e quem falta, por pessoa e por gestor, com botão "Lembrar" (sino e e-mail).
- **Resultados**:
  - distribuição das notas;
  - média por valor, por critério e por área;
  - ranking de critérios e comparação 2025 × 2026;
  - consistência por gestor: a média de cada gestor contra a da empresa, para achar quem é muito leniente ou muito duro.
- **Entrega**: liberar o resultado para gestores e colaboradores, de uma vez ou por pessoa, e acompanhar devolutivas e confirmações.
- **Critérios e escala**: biblioteca com os 14 critérios atuais, editável para o ciclo 2027.

### 3.2 Ligações com o que já existe

- **PDI**: ao entregar o resultado, o sistema sugere um PDI em rascunho com os critérios mais baixos como frentes, como os PDIs de 2026 foram montados à mão a partir de 2025. O gestor revisa antes de abrir.
- **1:1**: a devolutiva vira uma 1:1 da categoria "Devolutiva Avaliação de Competências", que já existe nas 1:1, marcada direto da tela de resultado. Quando a 1:1 é concluída, a devolutiva fica registrada.
- **Feedback**: os feedbacks do período entram como evidência para o gestor.
- **Sino**: avisos de início do ciclo, prazo chegando, resultado liberado e devolutiva marcada.

### 3.3 IA (opcional)

- **Resumo do período** para o gestor: lê os feedbacks, as anotações de 1:1 e o PDI da pessoa e devolve destaques e pontos de atenção por valor CIVIL, com a fonte de cada item.
- **Melhorar comentário**: o mesmo botão do Feedback, deixando o comentário específico e respeitoso.
- **Regra**: a IA nunca sugere nem muda nota, como no Leapsome.

### 3.4 Migração do Feedz

- **2025**: importar participantes, gestor, nota por critério (autoavaliação e gestor), comentários, nota final e datas de entrega. O histórico serve para a comparação ano a ano.
- **2026**: depende da decisão 1. Ou termina no Feedz e é importado depois, ou é importado já e a entrega e as devolutivas acontecem no ORQESTRAI.
- **Como**: pelas mesmas APIs internas usadas no PDI e no feedback. As respostas com comentários exigem baixar o relatório "Todas as respostas" de cada ciclo; o arquivo, a origem e o tamanho serão confirmados antes do download.
- **9Box**: não importar o quadrante (ver 1.4).

### 3.5 Dados (resumo)

- **Tabelas**: ciclos, critérios do ciclo (cópia da biblioteca, com valor CIVIL e texto), participantes (pessoa, gestor, prazos e situação), respostas (quem avaliou, tipo, nota e comentário por critério), resultados (nota final, datas de entrega, devolutiva e confirmação).
- **Acesso**: segredo por padrão. A pessoa vê só o próprio resultado depois da entrega, e o gestor só a equipe dele. O RH vê tudo. O admin vê tudo enquanto o módulo estiver em teste.
- **Rastro**: quem mudou nota ou prazo, e quando.

### 3.6 Lançamento

- Começa só para RH e admin, com uma trava como a do Feedback e das 1:1.
- O ciclo 2027 é o primeiro a rodar inteiro no ORQESTRAI.

## 4. Decisões que são suas

1. **Ciclo 2026**: terminar no Feedz (faltam 7 avaliações de gestor, as entregas e as devolutivas) e importar depois, ou importar já e fazer a entrega e as devolutivas aqui?
2. **Modelo**: manter 180° (autoavaliação e gestor) ou abrir para pares e liderados (360°)?
3. **Peso**: o gestor continua valendo 100%, ou a nota final passa a misturar a autoavaliação?
4. **Autoavaliação e gestor**: o gestor só vê a autoavaliação depois de enviar a dele, para evitar ancoragem, ou vê lado a lado enquanto avalia?
5. **9Box**: tirar, trocar o eixo de resultados por uma pergunta de potencial ao gestor, ou manter como no Feedz?
6. **Evidências do período** (feedbacks, 1:1 e PDI) na tela do gestor: incluir?
7. **IA**: resumo do período e melhorar comentário, só melhorar comentário, ou sem IA?
8. **Devolutiva**: pela 1:1 de devolutiva com a confirmação do colaborador, ou só marcar "entregue"?
9. **PDI a partir da avaliação**: rascunho automático com os critérios mais baixos, ou o gestor monta do zero?
10. **Calibração**: painel de consistência por gestor (sem comitê), comitê de calibração como o do Feedz, ou nada?
11. **O que o colaborador vê**: notas por critério e comentários do gestor (como hoje), só o conceito final, ou só a nota final?
12. **Lançamento**: só RH e admin primeiro, como o Feedback e as 1:1?

## 5. Decidido em 24/11/2026

| # | Tema | Decisão |
|---|---|---|
| 1 | Ciclo 2026 | **Termina no Feedz.** O RH fecha o ciclo lá (avaliações pendentes, entregas e devolutivas) e o ORQESTRAI importa 2025 e 2026 depois, como histórico. |
| 2 | Modelo | **180°**: autoavaliação e gestor. |
| 3 | Peso | **O gestor vale 100%.** A autoavaliação é referência. |
| 4 | Autoavaliação na tela do gestor | **Como no Feedz**: o gestor vê a autoavaliação enquanto avalia. Uma configuração do ciclo permite esconder até ele enviar. |
| 5 | 9Box | **Sai.** O resultado fica por critério e por valor CIVIL. |
| 6 | Evidências do período | **Entram.** Feedbacks, 1:1 e PDI da pessoa na tela do gestor. |
| 7 | IA | **Resumo do período e "Melhorar com IA" nos comentários.** A IA nunca sugere nem muda nota. |
| 8 | Devolutiva | **Pela 1:1 "Devolutiva Avaliação de Competências"**, marcada da tela do resultado, com a confirmação do colaborador. |
| 9 | PDI | **Rascunho automático** com os critérios mais baixos; o gestor revisa e abre. |
| 10 | Calibração | **Comitê de calibração** (escolha dele, no lugar do painel recomendado). Ver 5.1. |
| 11 | O que o colaborador vê | **Notas por critério e comentários do gestor**, teia CIVIL e comparação com o ano anterior. |
| 12 | Lançamento | **Só RH e admin primeiro**, com trava como a do Feedback e das 1:1. |

### 5.1 Como fica o comitê de calibração

- **Quando**: entre o fim das avaliações dos gestores e a entrega do resultado. O ciclo ganha a etapa "Calibração", e nada é entregue antes de o comitê fechar.
- **Quem**:
  - o RH cria um ou mais comitês por ciclo (por exemplo, um por área ou por hub);
  - cada comitê tem um facilitador (do RH), os avaliadores (os gestores e sócios que discutem) e as pessoas avaliadas em pauta.
- **Tela do comitê**:
  - tabela das pessoas em pauta com foto, gestor, nota do gestor e autoavaliação;
  - distribuição das notas do grupo, para enxergar quem destoa;
  - média de cada gestor contra a do comitê. O painel de consistência entra aqui, como ferramenta do comitê.
- **Ajuste**: o facilitador muda a nota final da pessoa (por critério ou a final) com justificativa obrigatória. Guarda a nota original, a calibrada, quem mudou e quando.
- **Fechamento**: o facilitador encerra o comitê e as notas calibradas viram o resultado.
- **Quem vê o quê**: o colaborador vê só a nota final calibrada. Quem participou do comitê não vê as notas fora da pauta dele.

## 6. Importação do histórico (26/11/2026)

- **Ciclo 2025 importado** (Feedz 143540, finalizado). Entraram:
  - 43 pessoas, 980 respostas (546 de autoavaliação e 434 de gestor) e as 9 calibragens, com a nota original e o histórico;
  - 35 resultados liberados, com a data e quem entregou.
  - As notas finais conferem com as do Feedz, inclusive as calibradas.
- **Ficaram de fora**:
  - 4 pessoas sem cadastro no ORQESTRAI: Ana Luiza, Letícia Santos, Erick Costa e Gabriela Benetton;
  - os campos de ação salarial, estratégia de retenção e movimentação prevista, que não fazem parte do módulo;
  - os comitês do Feedz (só as calibragens vieram).
- **Ciclo 2026**: continua aberto no Feedz (1 resultado entregue de 48). Pelo combinado (decisão 1), entra depois que o RH fechar lá, com o mesmo script.
- **Como**: `scripts/importar-avaliacao-feedz.mjs <respostas.xlsx> <entregas.xls> --ciclo=<json> [--aplicar]`.
  - O relatório "Todas as respostas" não baixa na hora: o Feedz gera e avisa no sino ("Seu relatório está pronto!").
  - O de entregas traz CPF, que não é lido.
  - Os arquivos são apagados depois da importação.
