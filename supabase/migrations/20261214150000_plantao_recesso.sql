-- Plantão do recesso (14/12/2026): cada equipe informa quem responde por ela, e em quais dias, enquanto o
-- escritório está em recesso. Os gestores e coordenadores informam pela tela inicial; o quadro aparece para todos.
-- O período fica aqui, separado de company_recess, que é o lançamento de férias do RH e pode ter outras datas.

create table if not exists public.recess_duty_periods (
  id uuid primary key default gen_random_uuid(),
  start_date date not null,
  end_date date not null,
  answer_until date not null,             -- até quando os gestores devem informar (só aviso: dá para corrigir depois)
  off_dates date[] not null default '{}', -- dias do período em que ninguém trabalha, nem o plantão (Natal e Ano-Novo)
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table if not exists public.recess_duty_answers (
  period_id uuid not null references public.recess_duty_periods(id) on delete cascade,
  team_key text not null,                 -- equipe do organograma (src/lib/rh/org-chart.ts)
  no_duty boolean not null default false, -- a equipe informou que não terá plantão
  -- [{ "employeeId": uuid, "start": "YYYY-MM-DD", "end": "YYYY-MM-DD", "note": text | null }]
  shifts jsonb not null default '[]'::jsonb check (jsonb_typeof(shifts) = 'array'),
  answered_by uuid references public.users(id) on delete set null,
  answered_at timestamptz not null default now(),
  primary key (period_id, team_key)
);

create index if not exists recess_duty_answers_answered_by_idx on public.recess_duty_answers(answered_by);

-- Só o servidor lê e grava (a API confere quem lidera cada equipe).
alter table public.recess_duty_periods enable row level security;
alter table public.recess_duty_answers enable row level security;
revoke all on public.recess_duty_periods from anon, authenticated;
revoke all on public.recess_duty_answers from anon, authenticated;
grant select, insert, update, delete on public.recess_duty_periods to service_role;
grant select, insert, update, delete on public.recess_duty_answers to service_role;

insert into public.recess_duty_periods (start_date, end_date, answer_until, off_dates)
select '2026-12-18', '2027-01-04', '2026-12-16', '{2026-12-25,2027-01-01}'
where not exists (select 1 from public.recess_duty_periods where start_date = '2026-12-18');

comment on table public.recess_duty_periods is 'Períodos de recesso em que as equipes informam o plantão.';
comment on table public.recess_duty_answers is 'Quem responde por cada equipe no recesso, por dia (uma linha por equipe).';
