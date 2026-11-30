-- Planner › Posts: legenda e mensagem do grupo da equipe geradas pela IA (lendo a arte)
-- quando o post ou reel entra no banco. Os textos do post ficam no checklist da tarefa
-- ("Legenda para publicação" e "Mensagem para o grupo da equipe"); a mensagem do reel,
-- em reel_deliveries.team_message. Esta tabela guarda só o estado da geração e o tipo.
create table if not exists public.content_bank_copy (
  item_kind text not null check (item_kind in ('request', 'reel')),
  item_id uuid not null,
  post_type text,
  status text not null default 'gerando' check (status in ('gerando', 'pronto', 'falhou')),
  error text,
  notes text,
  caption_generated_at timestamptz,
  message_generated_at timestamptz,
  model text,
  updated_by_name text,
  updated_at timestamptz not null default now(),
  primary key (item_kind, item_id)
);

comment on table public.content_bank_copy is
  'Planner › Posts: estado da geração de legenda e mensagem do grupo (IA lendo a arte) e o tipo de publicação.';

alter table public.content_bank_copy enable row level security;

alter table public.reel_deliveries add column if not exists team_message text;
comment on column public.reel_deliveries.team_message is 'Mensagem para o grupo da equipe no WhatsApp (guia de mensagens).';
