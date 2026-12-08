-- Aviso de robô fora do ar (04/12/2026): os robôs do Easypanel que a rodada de 5 em 5 minutos confere e o estado de
-- cada um. Os endereços entram direto no banco, não nesta migração: o repositório é público.
create table if not exists public.robos_saude (
  servico text primary key,               -- nome do serviço no Easypanel (vai no aviso: "Easypanel › <servico>")
  nome text not null,                     -- como o robô aparece no aviso
  url text not null,                      -- endereço conferido (502/503/504 ou sem resposta = fora do ar)
  ativo boolean not null default true,
  falhas integer not null default 0,      -- verificações seguidas com falha
  fora_desde timestamptz,                 -- a primeira falha da sequência atual
  ultimo_erro text,
  avisado_em timestamptz,                 -- quando saiu o aviso de "fora do ar" (null: não avisado)
  verificado_em timestamptz
);

alter table public.robos_saude enable row level security;

comment on table public.robos_saude is
  'Robôs do Easypanel conferidos de 5 em 5 minutos (rota /api/cron/pauta-tick); aviso no WhatsApp de Operações Legais quando um cai ou volta.';
