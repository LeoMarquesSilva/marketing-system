-- Central de Solicitações (02/12/2026): o antigo módulo "Abertura de Pastas" segue a esteira da Vistagem. O pedido vai
-- sozinho ao robô; o que ele não faz fica nas Pendências da controladoria; o que ele fez passa pelo Check, com as
-- mesmas listas do Check da Vistagem: A checar ('conferir'), Em revisão ('revisar', status novo) e Checadas
-- ('cumprido'). "Encontrei erro" guarda o erro em `check_erro`; o "Check OK" pode levar uma observação (`check_nota`).
-- Só acrescenta: o código de antes não usa 'revisar' nem as colunas novas.

alter table public.pastas_solicitacoes
  add column if not exists check_erro jsonb,
  add column if not exists check_nota text;

comment on column public.pastas_solicitacoes.check_erro is 'Erro apontado no Check (tipo, descricao, por, em): o pedido fica Em revisão até o novo check.';
comment on column public.pastas_solicitacoes.check_nota is 'Observação do Check OK.';

alter table public.pastas_solicitacoes drop constraint if exists pastas_solicitacoes_status_check;
alter table public.pastas_solicitacoes
  add constraint pastas_solicitacoes_status_check
  check (status in ('pendente', 'robo', 'corrigir', 'conferir', 'revisar', 'cumprido', 'cancelado'));

notify pgrst, 'reload schema';
