-- Gestão de Prazos (14/12/2026): a planilha "FATAIS e D-1" da Insolvência dentro do Orquestra.
-- Uma linha por prazo e por dia. As colunas do VIOS são preenchidas pela rotina (6h15 e 12h20); Enviado, Revisado,
-- Protocolado, Reagendado/Cancelado e Responsável pela Revisão são do jurídico; "Computável como fatal?", de quem acompanha.

create table if not exists public.gestao_prazos (
  id uuid primary key default gen_random_uuid(),
  dia date not null,                          -- dia do controle (a aba da planilha)
  quadro text not null check (quadro in ('fatal', 'd1')),
  ci text not null,                           -- CI da tarefa "3. PROTOCOLAR" no VIOS

  -- VIOS
  data_tarefa date not null,                  -- data da tarefa quando entrou na lista
  ci_processo text,
  cnj text,
  area text,
  carteira text,
  tarefa text,                                -- nome da peça (tarefa pai)
  responsaveis_protocolo text[] not null default '{}',
  revisor_vios text,                          -- responsável da "2. REVISAR", só como dica
  vios_situacao text,                         -- Aberta, Concluída ou Cancelada
  vios_data date,                             -- data de hoje no VIOS (diferente de data_tarefa = reagendada)
  vios_enviado_em date,
  vios_revisado_em date,
  vios_protocolado_em date,

  -- Jurídico
  enviado boolean,
  revisado boolean,
  protocolado boolean,
  reagendado text,
  observacao text,
  responsavel_revisao text,

  -- Quem acompanha
  computavel_fatal boolean,
  computavel_motivo text,

  atualizado_por text,                        -- última pessoa que preencheu (a rotina do VIOS não mexe aqui)
  atualizado_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (dia, ci)
);

create index if not exists gestao_prazos_ci_idx on public.gestao_prazos (ci, dia desc);

-- Cada dia que já tem lista e quando ela foi conferida com o VIOS.
create table if not exists public.gestao_prazos_dias (
  dia date primary key,
  atualizado_em timestamptz not null default now(),
  vios_lido_em timestamptz,                   -- leitura mais recente do VIOS entre as tarefas da lista
  antigos jsonb not null default '[]'::jsonb  -- prazos abertos há mais de 30 dias, fora da lista, para conferir no VIOS
);

create table if not exists public.gestao_prazos_historico (
  id bigint generated always as identity primary key,
  prazo_id uuid not null references public.gestao_prazos (id) on delete cascade,
  campo text not null,
  de text,
  para text,
  por text,
  em timestamptz not null default now()
);

create index if not exists gestao_prazos_historico_prazo_idx on public.gestao_prazos_historico (prazo_id, em desc);

-- Histórico: cada campo preenchido por uma pessoa vira uma linha, na mesma transação.
create or replace function public.gestao_prazos_registrar() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  antes jsonb := to_jsonb(old);
  depois jsonb := to_jsonb(new);
  coluna text;
begin
  foreach coluna in array array['enviado', 'revisado', 'protocolado', 'reagendado', 'observacao', 'responsavel_revisao', 'computavel_fatal', 'computavel_motivo'] loop
    if (antes ->> coluna) is distinct from (depois ->> coluna) then
      insert into public.gestao_prazos_historico (prazo_id, campo, de, para, por)
      values (new.id, coluna, antes ->> coluna, depois ->> coluna, new.atualizado_por);
    end if;
  end loop;
  return null;
end;
$$;

drop trigger if exists gestao_prazos_historico_trg on public.gestao_prazos;
create trigger gestao_prazos_historico_trg
  after update on public.gestao_prazos
  for each row execute function public.gestao_prazos_registrar();

-- Quem lê: admin, quem tem a chave da Gestão de Prazos em Usuários e a Insolvência. É o que o tempo real confere.
create or replace function public.gestao_prazos_pode_ver() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.auth_id = (select auth.uid())
      and u.is_active is not false
      and (
        lower(coalesce(u.role, '')) = 'admin'
        or '/operacoes-legais/gestao-prazos' = any (coalesce(u.permissions, '{}'))
        or lower(trim(coalesce(u.department, ''))) in ('insolvência', 'insolvencia')
      )
  );
$$;

revoke all on function public.gestao_prazos_pode_ver() from public;
grant execute on function public.gestao_prazos_pode_ver() to authenticated;

-- Só leitura para o navegador (tempo real); toda gravação passa pela API, que confere o papel de cada um.
alter table public.gestao_prazos enable row level security;
alter table public.gestao_prazos_dias enable row level security;
alter table public.gestao_prazos_historico enable row level security;

drop policy if exists gestao_prazos_ler on public.gestao_prazos;
create policy gestao_prazos_ler on public.gestao_prazos
  for select to authenticated using ((select public.gestao_prazos_pode_ver()));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'gestao_prazos'
  ) then
    alter publication supabase_realtime add table public.gestao_prazos;
  end if;
end $$;

comment on table public.gestao_prazos is 'Gestão de Prazos da Insolvência (Operações Legais): FATAIS e D-1 de cada dia, com o preenchimento do jurídico.';
