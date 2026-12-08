-- Pedido de autos "desde" uma data: o robô baixa só os documentos juntados a partir dela (relatório de andamentos de
-- um período, sem trazer os autos inteiros). Nulo = como sempre (tudo o que ainda não foi baixado).
alter table public.proc_autos_pedidos add column if not exists desde date;

comment on column public.proc_autos_pedidos.desde is
  'Só documentos juntados a partir desta data (o robô ignora os anteriores). Nulo: todos os que faltam.';
