-- Revisor de arte (Planner): a IA lê cada slide e compara com o Word do post (ou o texto
-- das telas do Estúdio), apontando frase cortada, palavra faltando, erro de digitação,
-- pontuação, dado divergente e autor diferente do RH. Uma linha por tarefa (última revisão).
create table if not exists public.content_art_reviews (
  request_id uuid primary key references public.marketing_requests(id) on delete cascade,
  status text not null default 'revisando' check (status in ('revisando', 'ok', 'com_erros', 'falhou')),
  reference text check (reference in ('word', 'estudio', 'nenhuma')),
  files_key text,
  slides integer,
  issues jsonb not null default '[]'::jsonb,
  summary text,
  error text,
  reviewed_at timestamptz,
  adjustment_requested_at timestamptz,
  model text,
  updated_by_name text,
  updated_at timestamptz not null default now()
);

comment on table public.content_art_reviews is
  'Planner: última revisão da arte pela IA (arte × Word do post), com os erros por slide e o que já foi pedido à designer.';

alter table public.content_art_reviews enable row level security;
-- Leitura para quem está logado (selo no card e aviso do Planner sem passar pela Vercel); escrita só pelo servidor.
drop policy if exists "Revisões de arte: leitura logada" on public.content_art_reviews;
create policy "Revisões de arte: leitura logada" on public.content_art_reviews for select to authenticated using (true);

-- Gasto de IA por recurso: cada chamada registra tokens e custo estimado (preço efetivo da OpenAI).
create table if not exists public.ai_usage_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  feature text not null,
  model text not null,
  input_tokens integer,
  cached_input_tokens integer,
  output_tokens integer,
  reasoning_tokens integer,
  cost_usd numeric(12, 6),
  ref_kind text,
  ref_id text,
  actor_name text
);

create index if not exists ai_usage_log_created_idx on public.ai_usage_log (created_at desc);
create index if not exists ai_usage_log_feature_idx on public.ai_usage_log (feature, created_at desc);

comment on table public.ai_usage_log is 'Gasto de IA por recurso do ORQESTRAI (tokens e custo estimado por chamada).';

alter table public.ai_usage_log enable row level security;
