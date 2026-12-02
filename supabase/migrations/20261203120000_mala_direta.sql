-- Mala Direta (Operações Legais): petição igual em muitos processos de um grupo cliente (substabelecimento, renúncia…),
-- no lugar da macro do Word e do SharePoint. O jurídico pede (modelo + anexos), o Orquestra tira a foto das pastas do
-- grupo no SIOE, cada advogado responsável diz quais recebem, a controladoria valida e o Orquestra cria a pasta no
-- SharePoint da Controladoria (Núcleo de Protocolo › Força Tarefa) com a base, uma subpasta por processo e a petição;
-- depois do protocolo, o comprovante entra na subpasta.
-- Todo acesso passa pelas rotas da aplicação (service role): sem policy.

create table if not exists public.mala_direta_modelos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'outro',
  arquivo_path text not null,
  arquivo_nome text not null,
  campos text[] not null default '{}',
  ativo boolean not null default true,
  criado_por text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.mala_direta_lotes (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  modelo_id uuid references public.mala_direta_modelos (id) on delete set null,
  modelo_nome text not null,
  tipo text not null,
  grupo_cliente text not null,
  situacoes text[] not null default array['Ativo'],
  observacao text not null default '',
  anexos jsonb not null default '[]'::jsonb,
  status text not null default 'conferencia'
    check (status in ('conferencia', 'validacao', 'validado', 'concluido', 'cancelado')),
  solicitante_id uuid,
  solicitante_nome text,
  solicitante_email text,
  conferencia_concluida_em timestamptz,
  data_peca date,
  validado_por text,
  validado_em timestamptz,
  -- {driveId, pastaId, pastaNome, webUrl, baseId, anexosId}
  sharepoint jsonb,
  sharepoint_erro text,
  cancelado_por text,
  cancelado_em timestamptz,
  motivo_cancelamento text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists mala_direta_lotes_status_idx on public.mala_direta_lotes (status, criado_em desc);

create table if not exists public.mala_direta_itens (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.mala_direta_lotes (id) on delete cascade,
  ci text,
  cnj text,
  cliente text,
  cliente_peca text,
  area text,
  advogado_responsavel text,
  situacao text,
  acao text,
  fase_processual text,
  sistema_tribunal text,
  incluido_manual boolean not null default false,
  decisao text not null default 'pendente' check (decisao in ('pendente', 'recebe', 'nao_recebe')),
  motivo text,
  decidido_por text,
  decidido_em timestamptz,
  rota text check (rota in ('jusbr', 'eproc', 'manual')),
  peca_path text,
  peca_gerada_em timestamptz,
  peca_erro text,
  -- {pastaId, webUrl, pecaId, comprovanteId}
  sharepoint jsonb,
  sharepoint_erro text,
  protocolo_status text not null default 'aguardando'
    check (protocolo_status in ('aguardando', 'fila', 'protocolando', 'protocolada', 'juntada', 'recusada', 'erro', 'manual')),
  protocolo_numero text,
  protocolo_em timestamptz,
  protocolo_por text,
  protocolo_erro text,
  peticao_id_jusbr text,
  recibo_path text,
  tentativas integer not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists mala_direta_itens_lote_idx on public.mala_direta_itens (lote_id);
create index if not exists mala_direta_itens_responsavel_idx on public.mala_direta_itens (advogado_responsavel) where decisao = 'pendente';

create table if not exists public.mala_direta_historico (
  id bigint generated always as identity primary key,
  lote_id uuid not null references public.mala_direta_lotes (id) on delete cascade,
  item_id uuid references public.mala_direta_itens (id) on delete cascade,
  em timestamptz not null default now(),
  por text,
  acao text not null,
  detalhe text
);
create index if not exists mala_direta_historico_lote_idx on public.mala_direta_historico (lote_id, em);

alter table public.mala_direta_modelos enable row level security;
alter table public.mala_direta_lotes enable row level security;
alter table public.mala_direta_itens enable row level security;
alter table public.mala_direta_historico enable row level security;

revoke all on public.mala_direta_modelos, public.mala_direta_lotes, public.mala_direta_itens, public.mala_direta_historico from anon, authenticated;
grant all on public.mala_direta_modelos, public.mala_direta_lotes, public.mala_direta_itens, public.mala_direta_historico to service_role;

-- Modelos (.docx), anexos da petição, peças em PDF/A e comprovantes: bucket privado, só pelas rotas (URL assinada).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mala-direta', 'mala-direta', false, 52428800, null)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
