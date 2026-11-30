-- Pedidos trabalhistas: o mesmo processo não tem o mesmo pedido duas vezes.
-- A tela e o servidor já gravam o nome da lista fechada e barram o repetido; este índice é a trava no banco.
-- Rodar DEPOIS do ajuste dos pedidos já gravados (nomes levados para a lista e repetidos juntados): com repetido
-- no banco, a criação do índice falha e diz qual é.

create unique index if not exists proc_trab_pedidos_processo_pedido_idx
  on public.proc_trab_pedidos (processo_id, lower(pedido));
