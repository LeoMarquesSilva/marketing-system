-- Mala Direta: o modelo diz se a mala precisa de anexo (pedido do usuário em 04/12/2026: a "Reiteração de Renúncia"
-- vai sem anexo). Os modelos que já existem continuam exigindo.

alter table public.mala_direta_modelos
  add column if not exists anexo_obrigatorio boolean not null default true;

comment on column public.mala_direta_modelos.anexo_obrigatorio is
  'A mala com este modelo só pode ser pedida com anexo (substabelecimento, notificação…). Falso: o anexo é opcional.';
