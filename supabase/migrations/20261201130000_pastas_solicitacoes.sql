-- Abertura de Pastas (Operações Legais): a esteira "ABERTURA / ENCERRAMENTO PASTA" da Central de Solicitações do
-- Power Apps passa para o Orquestra. Pedido de abertura de pasta (com ou sem agendamentos) ou de serviço; o cadastro
-- assume, abre no VIOS (ou devolve ao jurídico) e a conferência marca Cumprido.
-- Na transição, a lista do SharePoint (SOLICITAÇÃO DE AGENDAMENTOS E REAGENDAMENTOS) continua recebendo pedidos do
-- Power Apps e dos fluxos do Power Automate: o Orquestra importa e devolve o andamento (sharepoint_*).
-- Todo acesso passa pelas rotas da aplicação (service role): sem policy.

create table if not exists public.pastas_solicitacoes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('abertura', 'abertura_agendamentos', 'servico')),
  status text not null default 'pendente' check (status in ('pendente', 'corrigir', 'conferir', 'cumprido', 'cancelado')),
  origem text not null default 'orquestra' check (origem in ('orquestra', 'sharepoint')),
  processo text not null,
  descricao text not null default '',
  observacao text not null default '',
  departamento text,
  area text,
  tipo_acao text,
  cliente text,
  demanda_risco boolean not null default false,
  enviar_responsavel text,
  enviar_data date,
  revisar_responsavel text,
  revisar_data date,
  protocolo_responsavel text,
  protocolo_data date,
  solicitante text,
  solicitante_user_id uuid,
  assumido_por text,
  assumido_em timestamptz,
  inconsistencia text,
  inconsistencia_motivo text,
  devolvido_em timestamptz,
  devolvido_por text,
  corrigido_em timestamptz,
  link_vios text,
  feito_em timestamptz,
  feito_por text,
  conferido_em timestamptz,
  conferido_por text,
  cancelado_em timestamptz,
  cancelado_por text,
  cancelado_motivo text,
  -- Item da lista do SharePoint (o "ID" que a equipe conhece) e o estado da ponte com ela.
  sharepoint_id text unique,
  sharepoint_status text,
  sharepoint_modificado_em timestamptz,
  sharepoint_pendente_desde timestamptz,
  -- Reserva enquanto uma gravação na lista está em andamento (duas ao mesmo tempo criariam o item duas vezes).
  sharepoint_enviando_em timestamptz,
  sharepoint_erro text,
  sharepoint_anexos boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists pastas_solicitacoes_status_idx on public.pastas_solicitacoes (status, criado_em desc);
create index if not exists pastas_solicitacoes_solicitante_idx on public.pastas_solicitacoes (solicitante_user_id);
create index if not exists pastas_solicitacoes_pendente_sp_idx on public.pastas_solicitacoes (sharepoint_pendente_desde)
  where sharepoint_pendente_desde is not null;

create table if not exists public.pastas_historico (
  id bigint generated always as identity primary key,
  solicitacao_id uuid not null references public.pastas_solicitacoes (id) on delete cascade,
  em timestamptz not null default now(),
  por text,
  acao text not null,
  detalhe text
);
create index if not exists pastas_historico_solicitacao_idx on public.pastas_historico (solicitacao_id, em);

-- Uma linha só: até onde a lista do SharePoint foi lida e se o andamento volta para ela (começa desligado).
create table if not exists public.pastas_central (
  id smallint primary key default 1 check (id = 1),
  lida_ate timestamptz,
  lida_em timestamptz,
  erro text,
  gravar boolean not null default false,
  gravar_mudado_por text,
  gravar_mudado_em timestamptz
);
insert into public.pastas_central (id) values (1) on conflict (id) do nothing;

alter table public.pastas_solicitacoes enable row level security;
alter table public.pastas_historico enable row level security;
alter table public.pastas_central enable row level security;

revoke all on public.pastas_solicitacoes, public.pastas_historico, public.pastas_central from anon, authenticated;
grant all on public.pastas_solicitacoes, public.pastas_historico, public.pastas_central to service_role;

notify pgrst, 'reload schema';
