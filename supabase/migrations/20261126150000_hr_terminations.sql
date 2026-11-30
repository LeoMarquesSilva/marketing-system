-- Gestão de pessoas: desligamentos e turnover (docs/feedz/proposta-gestao-pessoas.md, decisões de 26/11/2026).
-- A situação ativo/inativo continua vindo do VIOS (sincronização diária). O registro do desligamento
-- guarda o que o VIOS não tem: último dia, tipo, motivo, "saída lamentada?", "recontrataria?" e a
-- entrevista de desligamento feita pelo RH. Acesso só pelo servidor (service role), só RH e admin.

create table if not exists public.hr_termination_reasons (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Lista do Feedz para começar (o RH edita no painel).
insert into public.hr_termination_reasons (name, sort_order) values
  ('Nova oportunidade', 10),
  ('Insatisfação com a chefia', 20),
  ('Baixo desempenho', 30),
  ('Salário', 40),
  ('Trancou a faculdade', 50),
  ('Abandono', 60),
  ('Outro', 999)
on conflict (name) do nothing;

create table if not exists public.hr_terminations (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  last_day date not null,
  -- pedido_demissao = voluntário; dispensa e fim_contrato = involuntário; comum_acordo; outro.
  kind text check (kind in ('pedido_demissao', 'dispensa', 'comum_acordo', 'fim_contrato', 'outro')),
  reason_id uuid references public.hr_termination_reasons(id) on delete set null,
  -- Só no voluntário. Só RH vê.
  regrettable boolean,
  rehire text check (rehire in ('sim', 'nao', 'talvez')),
  notes text check (notes is null or char_length(notes) <= 4000),
  -- Retrato no dia da saída (o cadastro pode mudar depois).
  department text,
  position text,
  manager_employee_id uuid references public.hr_employees(id) on delete set null,
  admission_date date,
  -- Entrevista de desligamento (mesmas perguntas para todos, conduzida pelo RH).
  interview jsonb,
  interview_at timestamptz,
  interview_by uuid references public.users(id) on delete set null,
  source text not null default 'orqestrai' check (source in ('orqestrai', 'feedz')),
  feedz_id bigint unique,
  created_by uuid references public.users(id) on delete set null,
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hr_terminations_last_day_idx on public.hr_terminations (last_day desc);
create index if not exists hr_terminations_employee_idx on public.hr_terminations (employee_id);

alter table public.hr_termination_reasons enable row level security;
alter table public.hr_terminations enable row level security;
