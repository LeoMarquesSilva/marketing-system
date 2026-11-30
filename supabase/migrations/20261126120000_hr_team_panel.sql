-- Painel do gestor (docs/feedz/proposta-painel-gestor.md, decisões de 26/11/2026).
-- O painel só lê os módulos que já existem (PDI, 1:1, feedback, avaliação, comunicados,
-- celebrações, férias). Tabelas novas: as anotações privadas do gestor e as configurações
-- do resumo semanal. Acesso só pelo servidor (service role), como os outros módulos do RH.

create table if not exists public.hr_manager_notes (
  id uuid primary key default gen_random_uuid(),
  -- Sobre quem é a anotação.
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  -- Quem escreveu. Só essa pessoa lê (decisão 3: anotações privadas do gestor).
  author_user_id uuid not null references public.users(id) on delete cascade,
  author_employee_id uuid references public.hr_employees(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hr_manager_notes_author_idx on public.hr_manager_notes (author_user_id, employee_id, created_at desc);

create table if not exists public.hr_team_panel_settings (
  id boolean primary key default true check (id),
  -- Resumo semanal ao gestor (decisão 2): sino e e-mail, cada um com a sua chave.
  digest_bell_enabled boolean not null default true,
  digest_email_enabled boolean not null default true,
  digest_last_sent_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);
insert into public.hr_team_panel_settings (id) values (true) on conflict (id) do nothing;

alter table public.hr_manager_notes enable row level security;
alter table public.hr_team_panel_settings enable row level security;
