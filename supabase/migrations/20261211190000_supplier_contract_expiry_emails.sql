-- Aviso por e-mail de contrato perto do fim (Facilities > Contratos): um registro por contrato e por
-- fim de período, para o e-mail de 60 dias sair uma vez só. Contrato que renova sozinho ganha um
-- registro novo a cada período. Lido e gravado só pelo servidor (cron diário).
create table if not exists public.supplier_contract_expiry_emails (
  contract_id uuid not null references public.supplier_contracts (id) on delete cascade,
  term_end date not null,
  days_left integer not null,
  recipients text[] not null default '{}',
  sent_at timestamptz not null default now(),
  primary key (contract_id, term_end)
);

alter table public.supplier_contract_expiry_emails enable row level security;

comment on table public.supplier_contract_expiry_emails is
  'E-mails de aviso de fim de contrato já enviados (60 dias antes), um por contrato e fim de período.';
