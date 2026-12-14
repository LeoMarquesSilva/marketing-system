-- Gestão de Prazos › Redistribuições (14/12/2026): a planilha "REDISTRIBUIÇÕES E ORIENTAÇÕES" da Insolvência dentro do
-- Orquestra. Depende da 20261214160000 (gestao_prazos_dias e gestao_prazos_pode_ver).

-- Cada troca de responsável e/ou data de uma tarefa (Enviar ou Revisar) e se ela já está no VIOS.
create table if not exists public.gestao_redistribuicoes (
  id uuid primary key default gen_random_uuid(),
  dia date not null,                          -- dia do pedido (a aba da planilha)
  ci text not null,                           -- CI da tarefa trocada
  tipo text not null check (tipo in ('ENVIAR', 'REVISAR')),
  ci_processo text,
  cnj text,
  area text,
  carteira text,
  tarefa text,                                -- nome da peça
  data_tarefa date not null,                  -- data da tarefa antes da troca
  protocolar_ci text,
  protocolar_em date,                         -- o "D-1" da planilha

  responsavel text not null,                  -- quem sai (ou quem fica, quando só a data muda)
  novo_responsavel text,
  nova_data date,

  -- pendente: falta no VIOS · enviado: com o robô · ok: está no VIOS · erro: o robô não conseguiu · desfeita: cancelada aqui
  vios text not null default 'pendente' check (vios in ('pendente', 'enviado', 'ok', 'erro', 'desfeita')),
  vios_por text,                              -- quem confirmou: a pessoa, "Robô" ou "VIOS" (a cópia do VIOS já mostra)
  vios_em timestamptz,
  vios_detalhe text,
  fila_id uuid,                               -- linha da fila do robô, no SAMA

  pedido_por text not null,
  criado_em timestamptz not null default now(),
  check (novo_responsavel is not null or nova_data is not null)
);

create index if not exists gestao_redistribuicoes_dia_idx on public.gestao_redistribuicoes (dia);
-- Uma troca por vez em cada tarefa: a seguinte só depois que a anterior estiver no VIOS ou for desfeita.
create unique index if not exists gestao_redistribuicoes_aberta_idx on public.gestao_redistribuicoes (ci) where vios in ('pendente', 'enviado', 'erro');

-- As tarefas de 24 horas e as orientações do dia, e o que está pronto para revisão.
create table if not exists public.gestao_orientacoes (
  id uuid primary key default gen_random_uuid(),
  dia date not null,
  quadro text not null check (quadro in ('24h', 'revisao')),
  ci text not null,

  -- VIOS
  data_tarefa date not null,                  -- data da tarefa quando entrou na lista
  ci_processo text,
  cnj text,
  area text,
  carteira text,
  tarefa text,
  etapa text,                                 -- Enviar, Revisar ou Protocolar, quando a tarefa é de um fluxo
  responsaveis text[] not null default '{}',
  protocolar_em date,
  vios_situacao text,
  vios_data date,
  vios_concluida_em date,

  -- Equipe
  status text,
  observacao text,
  incluida_por text,                          -- incluída à mão, pela CI
  removida boolean not null default false,

  atualizado_por text,
  atualizado_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (dia, quadro, ci)
);

alter table public.gestao_prazos_dias add column if not exists orientacoes_em timestamptz;

-- Como a troca chega ao VIOS: manual (a pessoa troca lá), simular (o robô preenche e não grava) ou gravar.
create table if not exists public.gestao_prazos_config (
  unica boolean primary key default true check (unica),
  redistribuicao_vios text not null default 'manual' check (redistribuicao_vios in ('manual', 'simular', 'gravar'))
);
insert into public.gestao_prazos_config (unica) values (true) on conflict (unica) do nothing;

-- Só leitura para o navegador (tempo real); toda gravação passa pela API.
alter table public.gestao_redistribuicoes enable row level security;
alter table public.gestao_orientacoes enable row level security;
alter table public.gestao_prazos_config enable row level security;

drop policy if exists gestao_redistribuicoes_ler on public.gestao_redistribuicoes;
create policy gestao_redistribuicoes_ler on public.gestao_redistribuicoes
  for select to authenticated using ((select public.gestao_prazos_pode_ver()));

drop policy if exists gestao_orientacoes_ler on public.gestao_orientacoes;
create policy gestao_orientacoes_ler on public.gestao_orientacoes
  for select to authenticated using ((select public.gestao_prazos_pode_ver()));

do $$
declare
  tabela text;
begin
  foreach tabela in array array['gestao_redistribuicoes', 'gestao_orientacoes'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tabela
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tabela);
    end if;
  end loop;
end $$;

comment on table public.gestao_redistribuicoes is 'Gestão de Prazos da Insolvência: trocas de responsável e data, e a situação delas no VIOS.';
comment on table public.gestao_orientacoes is 'Gestão de Prazos da Insolvência: tarefas de 24 horas, orientações e prazos prontos para revisão de cada dia.';
