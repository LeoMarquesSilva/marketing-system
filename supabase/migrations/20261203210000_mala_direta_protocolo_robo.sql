-- Mala Direta, fase 2: o robô do Jus.br monta o rascunho e protocola.
-- Nada sai sozinho: a controladoria manda cada processo ao robô na tela, escolhendo o modo
-- ("rascunho": o robô monta a petição com os arquivos no Jus.br e para, para a pessoa conferir e protocolar;
--  "protocolar": o robô protocola e traz o recibo). O id do rascunho é gravado assim que ele existe, para um
-- processo nunca ser protocolado duas vezes (na volta, o robô confere a situação desse rascunho antes de tudo).

alter table public.mala_direta_itens drop constraint if exists mala_direta_itens_protocolo_status_check;
alter table public.mala_direta_itens
  add constraint mala_direta_itens_protocolo_status_check
  check (protocolo_status in ('aguardando', 'fila', 'protocolando', 'rascunho', 'protocolada', 'juntada', 'recusada', 'erro', 'manual'));

alter table public.mala_direta_itens
  add column if not exists protocolo_modo text check (protocolo_modo in ('rascunho', 'protocolar')),
  add column if not exists protocolo_reservado_em timestamptz,
  add column if not exists protocolo_robo text,
  add column if not exists protocolo_detalhe jsonb;

comment on column public.mala_direta_itens.protocolo_modo is
  'O que a controladoria pediu ao robô: rascunho (monta no Jus.br e para) ou protocolar.';
comment on column public.mala_direta_itens.protocolo_reservado_em is
  'Quando um robô pegou o processo; passada a reserva, ele volta para a fila (o robô caiu no meio).';
comment on column public.mala_direta_itens.protocolo_detalhe is
  'O que o robô fez no Jus.br (rascunho, documentos, protocolo, recibo), sem dados das partes.';

create index if not exists mala_direta_itens_fila_protocolo_idx
  on public.mala_direta_itens (protocolo_reservado_em)
  where protocolo_status in ('fila', 'protocolando');
