-- Triagem de rescisão indireta (RI) da Carteira Trabalhista: o que a leitura dos autos achou para a triagem
-- (pedido de RI, alíneas do art. 483, situação declarada, tutela, estabilidade, alegações, fase, próximo ato,
-- resultado, proposta de acordo em ata) e as mudanças que viram alerta. A cor é calculada no código, pelas regras
-- guardadas em proc_configuracoes (chave triagem_rescisao_indireta). Tudo só pela service role, depois do gate de
-- Processos (como as demais proc_*).
--
-- Tabela própria (e não colunas em proc_trabalhista): a ficha lê proc_trabalhista inteira, e o código trata a falta
-- desta tabela como "triagem indisponível" até a migration ser aplicada.

create table if not exists public.proc_trab_rescisao (
  processo_id uuid primary key references public.proc_processos(id) on delete cascade,
  -- A. Pedido de RI. Nulo em todos os campos = não localizado nos autos lidos.
  pedido_ri boolean,
  -- B. Alíneas do art. 483 invocadas; inferidas = a inicial não indica e a leitura classificou pelos fatos.
  alineas text[] not null default '{}',
  alineas_inferidas boolean not null default false,
  -- C. Fatos alegados para a RI.
  fatos_ri text check (fatos_ri is null or char_length(fatos_ri) <= 300),
  -- E. Situação declarada na inicial.
  situacao_declarada text check (situacao_declarada is null or situacao_declarada in ('continua_trabalhando', 'afastou_se', 'nao_informa')),
  data_afastamento date,
  -- F. Tutela de urgência de RI.
  tutela_pedida boolean,
  tutela_decisao text check (tutela_decisao is null or tutela_decisao in ('deferida', 'indeferida', 'pendente')),
  -- I. Estabilidade alegada e de que tipo; alegação de doença, acidente ou gestação mesmo sem estabilidade.
  estabilidade_alegada boolean,
  estabilidade_tipos text[] not null default '{}',
  alegacoes_saude text[] not null default '{}',
  -- J. Assédio, dano moral e discriminação, separados.
  assedio boolean,
  dano_moral boolean,
  discriminacao boolean,
  -- L. Fase na escala do relatório.
  fase text check (fase is null or fase in ('aguardando_1a_audiencia', 'instrucao', 'aguardando_sentenca', 'sentenciado', 'recurso', 'execucao')),
  -- M. Próximo ato designado lido nos autos (a Pauta prevalece).
  proximo_ato_data date,
  proximo_ato_descricao text,
  -- N. Resultado da RI e a decisão de onde saiu.
  resultado_ri text check (resultado_ri is null or resultado_ri in ('procedente', 'improcedente', 'nao_julgada')),
  resultado_ri_decisao text check (resultado_ri_decisao is null or resultado_ri_decisao in ('sentenca', 'acordao', 'rr')),
  -- O. Proposta ou tentativa de acordo em ata (aceita ou não).
  proposta_acordo_ata boolean,
  proposta_acordo_valor numeric(16, 2) check (proposta_acordo_valor is null or proposta_acordo_valor >= 0),
  data_ajuizamento date,
  afastamento_inss_em_curso boolean,
  afastamento_inss_desde date,
  -- Pedidos da inicial como a leitura achou (rótulos da lista fechada): o relatório usa quando a ficha não tem.
  pedidos_lidos text[] not null default '{}',
  -- Origem de cada dado: {campo: {documentoId, numPje, pagina, trecho, confianca}}.
  origens jsonb not null default '{}'::jsonb,
  -- Campos corrigidos à mão: a releitura dos autos não os sobrescreve.
  editados text[] not null default '{}',
  documento_id uuid references public.proc_documentos(id) on delete set null,
  lido_em timestamptz,
  atualizado_por_nome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint proc_trab_rescisao_alineas check (alineas <@ array['a', 'b', 'c', 'd', 'e', 'f', 'g']::text[]),
  constraint proc_trab_rescisao_estabilidade check (
    estabilidade_tipos <@ array['doenca_acidente', 'gestante', 'cipa', 'dirigente_sindical', 'norma_coletiva', 'afastamento_inss']::text[]
  ),
  constraint proc_trab_rescisao_saude check (alegacoes_saude <@ array['doenca', 'acidente', 'gestacao']::text[])
);

drop trigger if exists proc_trab_rescisao_set_updated_at on public.proc_trab_rescisao;
create trigger proc_trab_rescisao_set_updated_at
before update on public.proc_trab_rescisao
for each row execute function public.set_updated_at();

comment on table public.proc_trab_rescisao is
  'Triagem de rescisão indireta (1:1 com o processo trabalhista): fatos lidos nos autos, com a origem de cada um. A cor sai do código.';

-- Mudanças que viram alerta na Carteira: RI julgada e tutela de RI decidida.
create table if not exists public.proc_trab_rescisao_eventos (
  id uuid primary key default gen_random_uuid(),
  processo_id uuid not null references public.proc_processos(id) on delete cascade,
  campo text not null check (campo in ('resultadoRi', 'tutelaDecisao')),
  de text,
  para text not null,
  documento_id uuid references public.proc_documentos(id) on delete set null,
  autor_nome text,
  created_at timestamptz not null default now()
);

create index if not exists proc_trab_rescisao_eventos_processo_idx on public.proc_trab_rescisao_eventos (processo_id, created_at desc);
create index if not exists proc_trab_rescisao_eventos_data_idx on public.proc_trab_rescisao_eventos (created_at desc);

alter table public.proc_trab_rescisao enable row level security;
alter table public.proc_trab_rescisao_eventos enable row level security;
