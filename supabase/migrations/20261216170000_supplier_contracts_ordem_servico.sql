-- Ordem de serviço em Facilities > Contratos (pedido de 16/12/2026): fornecedor que não tem contrato,
-- só ordem/pedido. Entra como uma formalização do contrato, com número, data, itens e cláusulas.
-- order_items: [{ description, quantity, unit, unit_price, total, charge }], em que charge diz se o
-- item entra no valor: 'cobrado', 'nao_cobrado' (comodato, bonificação) ou 'desconto'.
alter table public.supplier_contracts drop constraint if exists supplier_contracts_formalization_check;
alter table public.supplier_contracts
  add constraint supplier_contracts_formalization_check
  check (formalization in ('contrato_assinado', 'proposta_aceita', 'aceite_por_email', 'termo_de_adesao', 'ordem_servico'));

alter table public.supplier_contracts
  add column if not exists order_number text,
  add column if not exists order_date date,
  add column if not exists order_items jsonb not null default '[]'::jsonb check (jsonb_typeof(order_items) = 'array'),
  add column if not exists clauses text;

-- A mesma ordem do mesmo fornecedor não entra duas vezes.
create unique index if not exists supplier_contracts_order_number_unique
  on public.supplier_contracts (supplier_id, lower(btrim(order_number)))
  where order_number is not null;

alter table public.supplier_documents drop constraint if exists supplier_documents_kind_check;
alter table public.supplier_documents
  add constraint supplier_documents_kind_check
  check (kind in ('contrato', 'ordem_servico', 'aditivo', 'proposta', 'distrato', 'cartao_cnpj', 'certidao', 'alvara', 'seguro', 'outro'));

comment on column public.supplier_contracts.order_number is 'Número da ordem de serviço ou do pedido, como está no documento.';
comment on column public.supplier_contracts.order_date is 'Data de emissão da ordem de serviço.';
comment on column public.supplier_contracts.order_items is 'Itens e serviços da ordem; charge = cobrado, nao_cobrado ou desconto.';
comment on column public.supplier_contracts.clauses is 'Cláusulas e condições da ordem, uma por linha.';
