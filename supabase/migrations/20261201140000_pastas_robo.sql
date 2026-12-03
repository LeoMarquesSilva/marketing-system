-- Abertura de Pastas, fase 2 (01/12/2026): o pedido do jurídico substitui o Power Apps e vai sozinho para os robôs.
-- O jurídico escolhe as tarefas no mesmo editor da Vistagem (guardadas em `tarefas`, já validadas). O Orquestra abre a
-- pasta no VIOS pelo robô (capa do DJEN/e-SAJ, com o que o cadastro completar em `capa_ajustes`) e lança as tarefas
-- na pasta; `robo` guarda as linhas da fila do SAMA e o resultado. Com a capa incompleta, o pedido fica na fila do
-- cadastro. Status novo: 'robo' (com o robô).

alter table public.pastas_solicitacoes
  add column if not exists escritorio text,
  add column if not exists data_referencia date,
  add column if not exists tarefas jsonb,
  add column if not exists pasta_ci text,
  add column if not exists capa_ajustes jsonb,
  add column if not exists robo jsonb,
  add column if not exists publicacao_id uuid;

comment on column public.pastas_solicitacoes.escritorio is 'Área do pedido como a Vistagem escreve (lista de tarefas do VIOS).';
comment on column public.pastas_solicitacoes.data_referencia is 'Data da intimação/publicação informada pelo jurídico (os atalhos de dias contam dela).';
comment on column public.pastas_solicitacoes.tarefas is 'Tarefas do editor da Vistagem, validadas como na vistagem (AgendamentoValidado[]).';
comment on column public.pastas_solicitacoes.pasta_ci is 'CI da pasta no VIOS: a que já existia ou a que o robô abriu.';
comment on column public.pastas_solicitacoes.capa_ajustes is 'Edições do cadastro na capa da abertura (por cima do DJEN/e-SAJ).';
comment on column public.pastas_solicitacoes.robo is 'Linhas da fila do SAMA (abertura e tarefas), situação e resultado.';
comment on column public.pastas_solicitacoes.publicacao_id is 'Publicação da Vistagem que virou este pedido (sem pasta no VIOS).';

alter table public.pastas_solicitacoes drop constraint if exists pastas_solicitacoes_status_check;
alter table public.pastas_solicitacoes
  add constraint pastas_solicitacoes_status_check
  check (status in ('pendente', 'robo', 'corrigir', 'conferir', 'cumprido', 'cancelado'));

alter table public.pastas_solicitacoes drop constraint if exists pastas_solicitacoes_origem_check;
alter table public.pastas_solicitacoes
  add constraint pastas_solicitacoes_origem_check
  check (origem in ('orquestra', 'sharepoint', 'vistagem'));

-- Chave da tela (admin): mandar os pedidos ao robô. Começa desligada; desligada, tudo fica com o cadastro.
alter table public.pastas_central
  add column if not exists robo_ligado boolean not null default false,
  add column if not exists robo_mudado_por text,
  add column if not exists robo_mudado_em timestamptz;

create unique index if not exists pastas_solicitacoes_publicacao_uq
  on public.pastas_solicitacoes (publicacao_id)
  where publicacao_id is not null and status <> 'cancelado';

notify pgrst, 'reload schema';
