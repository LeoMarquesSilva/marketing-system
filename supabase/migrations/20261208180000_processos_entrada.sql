-- Entrada de cliente novo (ou carteira transferida de outro escritório), para todas as áreas do VIOS:
--   proc_entradas        o lote (a lista que o cliente mandou);
--   proc_entrada_itens   cada linha da lista, com a área sugerida/confirmada, o polo do cliente e o envio ao robô;
--   proc_entrada_dados   os campos de transferência do processo (1:1, grupo "Entrada do cliente" do catálogo);
--   proc_prazos          prazos do processo (de qualquer processo, não só da entrada): sugeridos pela IA com o
--                        motivo e o trecho dos autos, aceitos pela equipe, calculados pelo motor da vistagem e
--                        mandados ao robô de agendamento do VIOS sem publicação.
-- Só pela service role (RLS sem policy), como as demais proc_*.

create table if not exists public.proc_entradas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 200),
  grupo_cliente text,
  cliente text,
  -- Palavras que identificam o cliente nos nomes das partes (para achar o polo).
  palavras_cliente text[] not null default '{}',
  arquivo_nome text,
  aba text,
  colunas jsonb not null default '{}'::jsonb,
  totais jsonb not null default '{}'::jsonb,
  situacao text not null default 'em_saneamento' check (situacao in ('em_saneamento', 'concluida', 'cancelada')),
  criado_por uuid,
  criado_por_nome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists proc_entradas_set_updated_at on public.proc_entradas;
create trigger proc_entradas_set_updated_at
before update on public.proc_entradas
for each row execute function public.set_updated_at();

alter table public.proc_entradas enable row level security;

create table if not exists public.proc_entrada_itens (
  id uuid primary key default gen_random_uuid(),
  entrada_id uuid not null references public.proc_entradas(id) on delete cascade,
  -- Nulo quando o número não é um CNJ válido (a linha fica como pendência).
  processo_id uuid references public.proc_processos(id) on delete set null,
  linha integer not null,
  cnj text,
  numero_original text,
  cnj_corrigido boolean not null default false,
  dados_originais jsonb not null default '{}'::jsonb,
  cor text,
  repetida_de integer,
  problema text check (problema is null or problema in ('sem_cnj', 'cnj_invalido')),

  -- Classe e assuntos da capa (DataJud), que a regra da área usa.
  classe text,
  assuntos text[] not null default '{}',

  -- Área do VIOS (qualquer área do escritório): sugerida pela regra ou pela IA, confirmada pela equipe.
  area text,
  area_origem text check (area_origem is null or area_origem in ('regra', 'ia', 'manual')),
  area_motivo text,
  area_confirmada_por uuid,
  area_confirmada_por_nome text,
  area_confirmada_em timestamptz,
  polo_cliente text check (polo_cliente is null or polo_cliente in ('ativo', 'passivo')),

  situacao text not null default 'a_conferir' check (situacao in ('a_conferir', 'conferido', 'pendencia')),
  pendencia text,

  -- Leitura de entrada pela IA (campos de transferência e prazos em curso): quando e o resultado.
  lido_em timestamptz,
  leitura jsonb,

  -- Envio ao robô de agendamento do VIOS (abertura da pasta + agendamentos), pela Central de Solicitações.
  pedido_pasta_id uuid,
  envio jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint proc_entrada_itens_linha_unica unique (entrada_id, linha)
);

create index if not exists proc_entrada_itens_entrada_idx on public.proc_entrada_itens (entrada_id, situacao);
create index if not exists proc_entrada_itens_processo_idx on public.proc_entrada_itens (processo_id);

drop trigger if exists proc_entrada_itens_set_updated_at on public.proc_entrada_itens;
create trigger proc_entrada_itens_set_updated_at
before update on public.proc_entrada_itens
for each row execute function public.set_updated_at();

alter table public.proc_entrada_itens enable row level security;

create table if not exists public.proc_entrada_dados (
  processo_id uuid primary key references public.proc_processos(id) on delete cascade,
  contrario_principal text,
  pedido_bloqueio text check (pedido_bloqueio is null or pedido_bloqueio in ('sim', 'nao')),
  pedido_bloqueio_detalhe text,
  bens_penhorados text,
  defesas_adotadas text,
  ultima_movimentacao_data date,
  ultima_movimentacao text,
  renuncia_comunicada text check (renuncia_comunicada is null or renuncia_comunicada in ('sim', 'nao')),
  renuncia_data date,
  renuncia_documento_id uuid references public.proc_documentos(id) on delete set null,
  renuncia_pagina integer,
  updated_at timestamptz not null default now()
);

drop trigger if exists proc_entrada_dados_set_updated_at on public.proc_entrada_dados;
create trigger proc_entrada_dados_set_updated_at
before update on public.proc_entrada_dados
for each row execute function public.set_updated_at();

alter table public.proc_entrada_dados enable row level security;

create table if not exists public.proc_prazos (
  id uuid primary key default gen_random_uuid(),
  processo_id uuid not null references public.proc_processos(id) on delete cascade,
  entrada_item_id uuid references public.proc_entrada_itens(id) on delete set null,

  -- O que é: o ato pedido e o tipo de tarefa da lista da área no VIOS.
  ato text not null,
  tarefa_id text,
  tarefa_nome text,
  area text,

  -- Como foi contado.
  data_intimacao date,
  forma_intimacao text,
  dias integer check (dias is null or dias between 1 and 365),
  contagem text check (contagem is null or contagem in ('uteis', 'corridos')),
  origem_dias text check (origem_dias is null or origem_dias in ('decisao', 'legal', 'manual')),
  fundamento text,
  tribunal text,
  orgao text,

  -- Resultado do motor da vistagem (fatal e fluxo Enviar, Revisar, Protocolar) e a memória do cálculo.
  data_fatal date,
  data_enviar date,
  data_revisar date,
  data_protocolar date,
  calculo jsonb,

  -- Por que o prazo foi achado: documento, página, trecho da intimação e por que não houve manifestação depois.
  origem text not null default 'manual' check (origem in ('ia', 'manual')),
  documento_id uuid references public.proc_documentos(id) on delete set null,
  pagina integer,
  trecho text,
  motivo text,
  sem_manifestacao text,
  confianca text check (confianca is null or confianca in ('alta', 'media', 'baixa')),

  -- Prazo da IA nunca é aceito sozinho: sugerido → aceito ou recusado; depois cumprido, perdido ou cancelado.
  situacao text not null default 'sugerido' check (situacao in ('sugerido', 'aceito', 'recusado', 'cumprido', 'perdido', 'cancelado')),
  responsavel text,
  revisor text,
  observacao text,
  decidido_por uuid,
  decidido_por_nome text,
  decidido_em timestamptz,

  -- Envio ao robô de agendamento (linha "criar" da fila do SAMA, sem publicação).
  envio jsonb,

  criado_por uuid,
  criado_por_nome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists proc_prazos_processo_idx on public.proc_prazos (processo_id, situacao);
create index if not exists proc_prazos_fatal_idx on public.proc_prazos (data_fatal) where situacao in ('sugerido', 'aceito');
create index if not exists proc_prazos_item_idx on public.proc_prazos (entrada_item_id);

drop trigger if exists proc_prazos_set_updated_at on public.proc_prazos;
create trigger proc_prazos_set_updated_at
before update on public.proc_prazos
for each row execute function public.set_updated_at();

alter table public.proc_prazos enable row level security;

comment on table public.proc_entradas is 'Lote de entrada de cliente novo ou carteira transferida: a lista de processos que o cliente mandou.';
comment on table public.proc_entrada_itens is 'Linha da lista de entrada: processo, área do VIOS sugerida e confirmada, polo do cliente, pendências e envio ao robô.';
comment on column public.proc_entrada_itens.dados_originais is 'Colunas da lista como vieram (autor, réu, valores, observação e as não reconhecidas).';
comment on column public.proc_entrada_itens.cor is 'Cor da fonte do número na lista do cliente (ARGB): etiqueta de origem para filtro.';
comment on column public.proc_entrada_itens.envio is 'Estado do envio ao robô: situação, ids da fila do SAMA (abertura e tarefas), CI da pasta e erro.';
comment on table public.proc_entrada_dados is 'Campos de transferência do processo (contrário, bloqueio/penhora, defesas, última movimentação, renúncia do advogado anterior).';
comment on table public.proc_prazos is 'Prazos do processo: sugeridos pela IA (com motivo e trecho) ou incluídos à mão, aceitos pela equipe, calculados pelo motor da vistagem e agendados no VIOS pelo robô.';
comment on column public.proc_prazos.calculo is 'Memória do cálculo: contagem, feriados e dias sem expediente no período, recesso, ajustes e o fluxo do tipo de tarefa.';
comment on column public.proc_prazos.sem_manifestacao is 'Por que o prazo está em curso: não há manifestação do cliente nos autos depois da intimação.';
