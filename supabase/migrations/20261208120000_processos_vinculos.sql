-- Recursos, incidentes e demais processos ligados a um processo principal. A ficha do principal lista os vinculados
-- e a do vinculado mostra o principal (só exibição: nada é copiado de um cadastro para o outro). O recurso pode ser
-- só em face de algumas partes ou só sobre alguns assuntos: `pessoas` (as do principal envolvidas; nulo = todas) e
-- `objeto` dizem o recorte. Um nível só: o principal não é vinculado de outro, e o vinculado não tem vinculados.
-- Só pela service role.

create table if not exists public.proc_vinculos (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null references public.proc_processos(id) on delete cascade,
  vinculado_id uuid not null references public.proc_processos(id) on delete cascade,
  tipo text not null check (tipo in ('recurso', 'incidente', 'cumprimento', 'apenso', 'conexo', 'rj_do_devedor')),
  objeto text check (objeto is null or char_length(objeto) <= 500),
  pessoas uuid[],
  criado_por uuid,
  criado_por_nome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint proc_vinculos_distintos check (principal_id <> vinculado_id),
  -- Cada processo tem no máximo um principal.
  constraint proc_vinculos_vinculado_unico unique (vinculado_id)
);

create index if not exists proc_vinculos_principal_idx on public.proc_vinculos (principal_id);

drop trigger if exists proc_vinculos_set_updated_at on public.proc_vinculos;
create trigger proc_vinculos_set_updated_at
before update on public.proc_vinculos
for each row execute function public.set_updated_at();

alter table public.proc_vinculos enable row level security;

comment on table public.proc_vinculos is
  'Processo vinculado (recurso, incidente, cumprimento, apenso, conexo, RJ do devedor) ao seu principal, com o recorte de partes e o objeto.';
comment on column public.proc_vinculos.pessoas is
  'Pessoas (proc_pessoas) do principal envolvidas no vinculado; nulo = todas as partes do principal.';
comment on column public.proc_vinculos.objeto is
  'O que o vinculado discute, quando não é o processo todo (ex.: só a penhora, só os honorários).';
