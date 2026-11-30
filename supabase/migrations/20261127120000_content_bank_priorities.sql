-- Planner › Posts: prioridade do banco de conteúdo ("Próximos a postar").
-- Uma linha por post (marketing_requests) ou reel (reel_deliveries) com o que o
-- Marketing decide à mão: validade (atemporal ou com data), a data marcada e
-- fixar/segurar na fila. A data da notícia vem do Gerador (content_roteiros).
create table if not exists public.content_bank_priorities (
  item_kind text not null check (item_kind in ('request', 'reel')),
  item_id uuid not null,
  validity text check (validity in ('atemporal', 'data')),
  publish_date date,
  publish_date_mode text check (publish_date_mode in ('no_dia', 'ate')),
  manual text check (manual in ('fixado', 'segurado')),
  manual_at timestamptz,
  updated_by_id uuid,
  updated_by_name text,
  updated_at timestamptz not null default now(),
  primary key (item_kind, item_id),
  -- "Tem data" sempre leva a data e o modo (no dia / até o dia).
  constraint content_bank_priorities_date_required check (
    validity is distinct from 'data' or (publish_date is not null and publish_date_mode is not null)
  )
);

comment on table public.content_bank_priorities is
  'Planner › Posts: validade, data marcada e fixar/segurar de cada item do banco de conteúdo.';

-- Leitura e escrita só pelo servidor (service role), como as demais tabelas do Planner.
alter table public.content_bank_priorities enable row level security;
