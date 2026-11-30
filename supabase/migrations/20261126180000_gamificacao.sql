-- Gamificação (docs/feedz/proposta-gamificacao.md, decisões de 26/11/2026): o RH liga e ajusta modelos de
-- referência (reconhecimento entre colegas, pontos por ação, missões, medalhas e disputa por área), escolhe o
-- prêmio e o que o ranking mostra. Os pontos das ações são calculados a partir dos módulos (feedback, mural,
-- 1:1, PDI, comunicados, pesquisas, avaliação, BP Awards); só os pontos dados entre colegas e as missões ficam
-- em tabela própria. Acesso só pelo servidor (service role).

create table if not exists public.gami_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  cycle text not null default 'mensal' check (cycle in ('mensal', 'trimestral')),
  -- Modelos ligados: colegas, acoes, missoes, medalhas, areas.
  models text[] not null default '{}',
  peer_allowance integer not null default 100 check (peer_allowance between 10 and 10000),
  peer_max_per_person integer not null default 50 check (peer_max_per_person between 1 and 10000),
  ranking_visibility text not null default 'top3' check (ranking_visibility in ('completo', 'top3', 'so_rh')),
  prize_mode text not null default 'nenhum' check (prize_mode in ('nenhum', 'meta', 'top', 'sorteio', 'destaque_civil')),
  prize_description text check (prize_description is null or char_length(prize_description) <= 500),
  prize_value numeric(10, 2) check (prize_value is null or prize_value >= 0),
  prize_goal integer check (prize_goal is null or prize_goal > 0),
  prize_top_n integer not null default 3 check (prize_top_n between 1 and 20),
  prize_min_givers integer not null default 3 check (prize_min_givers between 1 and 50),
  exclude_partners boolean not null default true,
  -- Quem posta por função (RH, Marketing): faz e dá pontos, mas não concorre.
  excluded_employee_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);
insert into public.gami_settings (id) values (true) on conflict (id) do nothing;

-- Pontos e limite por ação (o catálogo de ações e os nomes ficam no código).
create table if not exists public.gami_action_rules (
  key text primary key check (char_length(key) between 2 and 60),
  points integer not null default 0 check (points between 0 and 100000),
  cycle_limit integer check (cycle_limit is null or cycle_limit between 1 and 1000),
  is_active boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);

-- Reconhecimento entre colegas: pontos dados, com valor CIVIL e mensagem.
create table if not exists public.gami_kudos (
  id uuid primary key default gen_random_uuid(),
  from_employee_id uuid not null references public.hr_employees(id) on delete cascade,
  to_employee_id uuid not null references public.hr_employees(id) on delete cascade,
  points integer not null check (points between 1 and 10000),
  civil_value text not null check (civil_value in ('cliente', 'inovacao', 'valorizacao', 'inteligencia', 'liberdade')),
  message text not null check (char_length(btrim(message)) between 3 and 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.users(id) on delete set null,
  constraint gami_kudos_not_self check (from_employee_id <> to_employee_id)
);
create index if not exists gami_kudos_created_idx on public.gami_kudos (created_at desc);
create index if not exists gami_kudos_to_idx on public.gami_kudos (to_employee_id, created_at desc);
create index if not exists gami_kudos_from_idx on public.gami_kudos (from_employee_id, created_at desc);

-- Missões: desafios que valem pontos ao completar.
create table if not exists public.gami_missions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text check (description is null or char_length(description) <= 500),
  action_key text not null check (char_length(action_key) between 2 and 60),
  target integer not null check (target between 1 and 1000),
  points integer not null check (points between 0 and 100000),
  starts_on date not null,
  ends_on date not null,
  is_active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint gami_missions_period check (ends_on >= starts_on)
);

-- Prêmios do ciclo: quem ganhou e quando foi entregue (o Feedz não registrava).
create table if not exists public.gami_awards (
  id uuid primary key default gen_random_uuid(),
  cycle_start date not null,
  cycle_end date not null,
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  rule text not null check (rule in ('meta', 'top', 'sorteio', 'destaque_civil', 'manual')),
  placement integer,
  civil_value text,
  points integer,
  prize text check (prize is null or char_length(prize) <= 500),
  awarded_at timestamptz not null default now(),
  delivered_at timestamptz,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid references public.users(id) on delete set null,
  unique (cycle_start, employee_id, rule)
);
create index if not exists gami_awards_cycle_idx on public.gami_awards (cycle_start desc);

alter table public.gami_settings enable row level security;
alter table public.gami_action_rules enable row level security;
alter table public.gami_kudos enable row level security;
alter table public.gami_missions enable row level security;
alter table public.gami_awards enable row level security;
