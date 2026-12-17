-- Lembrete da vistagem devolvida (pedido de 17/12/2026).
--
-- Quem vistou recebe uma notificação no navegador quando a Conferência ou o Check devolve. Se a publicação continua
-- sem vistar 2 horas úteis depois, sai um lembrete, uma vez por devolução: esta coluna guarda quando ele saiu. Uma
-- devolução nova (devolvido_em mais recente) volta a valer sozinha, sem precisar limpar a coluna.

alter table public.vistagem_publicacoes
  add column if not exists devolucao_lembrete_em timestamptz;

comment on column public.vistagem_publicacoes.devolucao_lembrete_em is
  'Quando saiu o lembrete de 2 horas úteis da última devolução (só vale se for depois de devolvido_em).';
