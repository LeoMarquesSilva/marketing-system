-- Saneamento das áreas sem roteiro próprio (Cível, Tributário, Contratos, Insolvência e as demais que não são Rec.
-- Crédito nem Trabalhista): os campos de praxe do contencioso e os de cada área. 1:1 com o processo, como
-- proc_credito e proc_trabalhista; entra no catálogo de campos (tabela "contencioso"). Só pela service role.

create table if not exists public.proc_contencioso (
  processo_id uuid primary key references public.proc_processos(id) on delete cascade,

  -- Contencioso (todas as áreas): decisões, trânsito e garantia do juízo
  decisoes_relevantes text,
  resultado_sentenca text check (
    resultado_sentenca is null or resultado_sentenca in (
      'procedente', 'parcialmente_procedente', 'improcedente', 'extinto_sem_merito', 'acordo_homologado'
    )
  ),
  transito_julgado date,
  deposito_judicial numeric(16, 2),

  -- Tributário
  tributo text,
  esfera text check (esfera is null or esfera in ('federal', 'estadual', 'municipal')),
  numero_cda text,
  periodo_apuracao text,
  valor_debito numeric(16, 2),
  garantia_tipo text check (
    garantia_tipo is null or garantia_tipo in ('deposito_judicial', 'seguro_garantia', 'fianca_bancaria', 'penhora', 'nenhuma')
  ),
  garantia_valor numeric(16, 2),
  exigibilidade_suspensa text check (exigibilidade_suspensa is null or exigibilidade_suspensa in ('sim', 'nao')),
  tese text,

  -- Insolvência (recuperação judicial, extrajudicial e falência)
  tipo_insolvencia text check (
    tipo_insolvencia is null or tipo_insolvencia in ('recuperacao_judicial', 'recuperacao_extrajudicial', 'falencia')
  ),
  administrador_judicial text,
  classe_credito text check (
    classe_credito is null or classe_credito in ('trabalhista', 'garantia_real', 'quirografario', 'me_epp', 'extraconcursal', 'fiscal')
  ),
  valor_credito numeric(16, 2),
  situacao_credito text check (
    situacao_credito is null or situacao_credito in ('listado', 'habilitado', 'divergencia', 'impugnado', 'retificado', 'nao_listado')
  ),
  data_deferimento date,
  situacao_plano text check (
    situacao_plano is null or situacao_plano in ('nao_apresentado', 'apresentado', 'aprovado', 'homologado', 'rejeitado', 'em_cumprimento', 'convolado_falencia')
  ),
  data_agc date,

  -- Contratos
  contrato_discutido text,
  data_contrato date,
  valor_contrato numeric(16, 2),
  obrigacao_discutida text,
  multa_contratual numeric(16, 2),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists proc_contencioso_set_updated_at on public.proc_contencioso;
create trigger proc_contencioso_set_updated_at
before update on public.proc_contencioso
for each row execute function public.set_updated_at();

alter table public.proc_contencioso enable row level security;

comment on table public.proc_contencioso is
  'Saneamento do contencioso (1:1): decisões, trânsito e depósito judicial; campos de praxe do Tributário (tributo, CDA, garantia, exigibilidade), da Insolvência (classe e valor do crédito, AJ, plano) e de Contratos.';
