-- Mala Direta: a nossa última saída do processo (renúncia ou substabelecimento sem reserva), que a Reiteração de
-- Renúncia cita ("conforme o Id b87ecad"). Só para os modelos que usam o campo REFERENCIA. O robo-mala-direta pede os
-- processos em POST /api/robos/peticoes/referencia/proximos, lê o Jus.br (só leitura) e devolve em
-- POST /api/robos/peticoes/referencia. A peça só é gerada com a referência escolhida.

alter table public.mala_direta_itens
  add column if not exists referencia jsonb,
  add column if not exists referencia_em timestamptz,
  add column if not exists referencia_reservada_em timestamptz,
  add column if not exists referencia_robo text,
  add column if not exists referencia_tentativas integer not null default 0;

comment on column public.mala_direta_itens.referencia is
  'A busca da última renúncia: { situacao (achou, nao_achou, nao_encontrado, erro), escolhida, saidas, mensagem, escolhidaPor }. Cada saída: { tipo, id, data, documento, assinante, confirmada, motivo }.';
comment on column public.mala_direta_itens.referencia_em is
  'Quando o robô terminou a busca (nulo: na fila).';
comment on column public.mala_direta_itens.referencia_reservada_em is
  'Quando o robô pegou o processo para buscar (outro robô só pega de novo depois de 15 min).';

create index if not exists mala_direta_itens_a_referenciar
  on public.mala_direta_itens (lote_id)
  where referencia_em is null and cnj is not null;
