-- Fenix IA na ficha do processo: o chat em que o advogado conversa com a IA já sabendo tudo do processo.
--
-- 1. Texto dos autos, página a página, pesquisável (full-text em português). A leitura grava as páginas ao extrair o
--    PDF; documentos lidos antes desta migration entram na primeira vez que alguém abre a Fenix no processo (o PDF
--    continua no bucket processos-autos enquanto o descarte estiver desligado).
-- 2. Conversas e mensagens, por processo e por usuário, com tokens e custo de cada resposta.
--
-- Acesso: RLS ligado e sem policy, como nas outras tabelas proc_*. As telas passam pelas rotas da API, que conferem a
-- liberação de Processos (ou da Carteira Trabalhista nos processos trabalhistas) e usam a service role.

/* ------------------------------------------------------------------ páginas dos autos */

create table if not exists public.proc_documento_paginas (
  documento_id uuid not null references public.proc_documentos(id) on delete cascade,
  processo_id uuid not null references public.proc_processos(id) on delete cascade,
  pagina integer not null check (pagina > 0),
  texto text not null,
  busca tsvector generated always as (to_tsvector('portuguese', texto)) stored,
  primary key (documento_id, pagina)
);

create index if not exists proc_documento_paginas_busca_idx on public.proc_documento_paginas using gin (busca);
create index if not exists proc_documento_paginas_processo_idx on public.proc_documento_paginas (processo_id, documento_id, pagina);

comment on table public.proc_documento_paginas is
  'Texto de cada página dos autos (camada de texto do PDF), para a Fenix IA buscar e citar a página. Páginas sem texto (digitalizadas) não entram.';

alter table public.proc_documentos add column if not exists paginas_gravadas_em timestamptz;
comment on column public.proc_documentos.paginas_gravadas_em is
  'Quando o texto das páginas foi gravado em proc_documento_paginas (nulo: ainda não foi).';

/*
 * Busca nos autos de um processo. Primeiro as páginas que têm todos os termos, depois as que têm parte deles,
 * pela relevância. O trecho volta com os termos achados entre « ».
 */
create or replace function public.proc_fenix_buscar(p_processo uuid, p_consulta text, p_documento uuid default null, p_limite integer default 8)
returns table (documento_id uuid, pagina integer, relevancia real, todos boolean, trecho text)
language sql
stable
set search_path = public
as $$
  with base as (
    -- O stemmer do português não junta singular e plural em "-ção/-ções" ('prescriçã' x 'prescriçõ'): esses termos
    -- viram busca por prefixo ('prescriç':*), que acha os dois.
    select regexp_replace(websearch_to_tsquery('portuguese', p_consulta)::text, '''([^'']+)[ãõ]''', '''\1'':*', 'g') as texto
  ),
  consulta as (
    select
      nullif(b.texto, '')::tsquery as todos,
      nullif(replace(b.texto, ' & ', ' | '), '')::tsquery as algum
    from base b
  ),
  achadas as (
    select p.documento_id, p.pagina, p.texto, ts_rank_cd(p.busca, c.algum) as relevancia, p.busca @@ c.todos as todos, c.algum
    from public.proc_documento_paginas p, consulta c
    where p.processo_id = p_processo
      and (p_documento is null or p.documento_id = p_documento)
      and c.algum is not null
      and p.busca @@ c.algum
    order by (p.busca @@ c.todos) desc, ts_rank_cd(p.busca, c.algum) desc, p.pagina
    limit least(greatest(coalesce(p_limite, 8), 1), 20)
  )
  select a.documento_id, a.pagina, a.relevancia, a.todos,
    ts_headline('portuguese', a.texto, a.algum, 'MaxWords=70, MinWords=30, MaxFragments=2, FragmentDelimiter=" … ", StartSel=«, StopSel=»')
  from achadas a
  order by a.todos desc, a.relevancia desc, a.pagina;
$$;

comment on function public.proc_fenix_buscar is
  'Fenix IA: busca full-text (português) nas páginas dos autos de um processo, com o trecho de cada página achada.';

/* ------------------------------------------------------------------ conversas */

create table if not exists public.proc_fenix_conversas (
  id uuid primary key default gen_random_uuid(),
  processo_id uuid not null references public.proc_processos(id) on delete cascade,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  usuario_nome text,
  titulo text not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists proc_fenix_conversas_processo_idx on public.proc_fenix_conversas (processo_id, usuario_id, atualizado_em desc);

comment on table public.proc_fenix_conversas is
  'Conversas com a Fenix IA, por processo e por usuário. Cada pessoa vê as próprias; admin vê todas do processo.';

create table if not exists public.proc_fenix_mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.proc_fenix_conversas(id) on delete cascade,
  papel text not null check (papel in ('user', 'assistant')),
  texto text not null,
  -- Buscas e leituras de páginas que a Fenix fez para responder: [{ ferramenta, entrada }].
  ferramentas jsonb not null default '[]'::jsonb,
  modelo text,
  tokens_entrada integer,
  tokens_cache integer,
  tokens_saida integer,
  custo_us numeric(10, 5),
  criado_em timestamptz not null default now()
);

create index if not exists proc_fenix_mensagens_conversa_idx on public.proc_fenix_mensagens (conversa_id, criado_em);

comment on table public.proc_fenix_mensagens is
  'Mensagens das conversas com a Fenix IA. As respostas guardam modelo, tokens e custo em US$ (só registro, sem limite).';

/* ------------------------------------------------------------------ acesso */

alter table public.proc_documento_paginas enable row level security;
alter table public.proc_fenix_conversas enable row level security;
alter table public.proc_fenix_mensagens enable row level security;

revoke all on public.proc_documento_paginas, public.proc_fenix_conversas, public.proc_fenix_mensagens from anon, authenticated;
grant select, insert, update, delete on public.proc_documento_paginas, public.proc_fenix_conversas, public.proc_fenix_mensagens to service_role;

revoke all on function public.proc_fenix_buscar(uuid, text, uuid, integer) from public, anon, authenticated;
grant execute on function public.proc_fenix_buscar(uuid, text, uuid, integer) to service_role;
