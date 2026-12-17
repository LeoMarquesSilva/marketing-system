-- Processos e Entrada de clientes (17/12/2026): o painel de prazos passa a incluir também Providência e Compromisso,
-- como na Vistagem. Até aqui só havia o Prazo. O que já existe fica como PRAZO, e as colunas novas, vazias.
-- Só acrescenta: o código anterior continua funcionando com a tabela assim.

alter table public.proc_prazos
  add column if not exists etiqueta text not null default 'PRAZO'
    check (etiqueta in ('PRAZO', 'PROVIDENCIA', 'COMPROMISSO')),
  add column if not exists data date,
  add column if not exists hora text
    check (hora is null or hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists hora_fim text
    check (hora_fim is null or hora_fim ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists data_limite date;

comment on column public.proc_prazos.etiqueta is
  'Classe da tarefa no VIOS, como em vistagem_agendamentos: PRAZO (fatal contada da intimação), PROVIDENCIA (só a data) ou COMPROMISSO (data e horário).';
comment on column public.proc_prazos.data is
  'PROVIDENCIA e COMPROMISSO: a data da tarefa no VIOS, escolhida no calendário. No PRAZO fica vazia (vale data_enviar).';
comment on column public.proc_prazos.hora is 'COMPROMISSO: horário (HH:MM).';
comment on column public.proc_prazos.hora_fim is 'COMPROMISSO: hora final no VIOS (HH:MM); vazia, vai 1 hora depois do horário.';
comment on column public.proc_prazos.data_limite is 'SESSÃO DE JULGAMENTO: data limite no VIOS, quando passa da data da sessão.';
