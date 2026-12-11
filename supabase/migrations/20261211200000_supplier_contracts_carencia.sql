-- Carência dos contratos de Facilities (pedido de 11/12/2026): prazo mínimo de permanência, contado
-- do início do contrato, e a multa para sair antes dele (valor em reais ou percentual das parcelas
-- restantes). grace_months nulo = sem carência.
alter table public.supplier_contracts
  add column if not exists grace_months integer check (grace_months between 1 and 120),
  add column if not exists grace_penalty_value numeric(14, 2) check (grace_penalty_value >= 0),
  add column if not exists grace_penalty_kind text check (grace_penalty_kind in ('valor', 'percentual'));

comment on column public.supplier_contracts.grace_months is 'Carência (permanência mínima) em meses, a partir do início do contrato; nulo = sem carência.';
comment on column public.supplier_contracts.grace_penalty_value is 'Multa para sair durante a carência: reais ou percentual, conforme grace_penalty_kind.';
comment on column public.supplier_contracts.grace_penalty_kind is 'valor = multa em reais; percentual = % das parcelas restantes.';
