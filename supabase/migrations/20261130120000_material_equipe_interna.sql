-- Visitas e cadastros feitos por quem está logado no ORQESTRAI (testes da equipe) ficam marcados
-- e saem da conta da aba Materiais do E-mail marketing.
alter table public.product_material_events add column if not exists internal boolean not null default false;
alter table public.product_lead_responses add column if not exists internal boolean not null default false;

comment on column public.product_material_events.internal is 'Acesso de alguém logado no ORQESTRAI (teste da equipe): fora da conta do funil.';
comment on column public.product_lead_responses.internal is 'Cadastro feito por alguém logado no ORQESTRAI (teste da equipe): fora da conta do funil.';
