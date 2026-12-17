-- Aviso no chat privado do Teams (pedido de 17/12/2026, junto com o aviso da vistagem devolvida).
--
-- A Microsoft só aceita mensagem de chat em nome de uma conta conectada, e essa conexão fica no n8n. O ORQESTRAI guarda
-- aqui o que precisa sair e chama o n8n; o n8n retira, manda pelo Teams e devolve o resultado. `chave` é única: o mesmo
-- aviso não entra duas vezes. Só o servidor lê e grava (RLS ligado, sem política).
--
-- Ligar e desligar: linha `avisosNoTeams` de vistagem_configuracoes ({"chamada": endereço do n8n, "remetente": e-mail
-- da conta, "somentePara": [users.id] para testar só com algumas pessoas}). Sem a linha, nada entra na fila.

create table if not exists public.avisos_teams (
  id uuid primary key default gen_random_uuid(),
  chave text not null unique,
  user_id uuid not null references public.users (id) on delete cascade,
  publicacao_id uuid references public.vistagem_publicacoes (id) on delete cascade,
  html text not null,
  criado_em timestamptz not null default now(),
  vence_em timestamptz not null,
  tentativas integer not null default 0,
  retirado_em timestamptz,
  enviado_em timestamptz,
  encerrado_em timestamptz,
  erro text
);

create index if not exists avisos_teams_na_fila on public.avisos_teams (criado_em)
  where enviado_em is null and encerrado_em is null;

alter table public.avisos_teams enable row level security;
revoke all on public.avisos_teams from anon, authenticated;

comment on table public.avisos_teams is 'Fila dos avisos que o n8n manda no chat privado do Teams.';
comment on column public.avisos_teams.retirado_em is 'Última vez que o n8n retirou o aviso para mandar.';
comment on column public.avisos_teams.encerrado_em is 'Saiu da fila sem mandar (não precisa mais, venceu ou falhou); o porquê fica em erro.';
