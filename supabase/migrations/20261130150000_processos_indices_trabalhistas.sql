-- Processos: índices da atualização monetária trabalhista (ADC 58/59 do STF e Lei 14.905/2024), um por mês.
--
-- Séries do Banco Central (SGS), em % ao mês:
-- - ipca_e: IPCA-E (SGS 10764), correção da fase pré-judicial;
-- - tr: TR do primeiro dia do mês (SGS 7811), juros da fase pré-judicial (art. 39, caput, da Lei 8.177/91);
-- - selic: SELIC acumulada no mês (SGS 4390), do ajuizamento até 29/08/2024;
-- - ipca: IPCA (SGS 433), correção a partir de 30/08/2024;
-- - taxa_legal: juros a partir de 30/08/2024, calculada pela Res. CMN 5.171/2024 com a SELIC diária (SGS 1178)
--   e o IPCA-15 (SGS 7478) do mês anterior; nunca negativa.
-- Mês sem o índice publicado fica nulo naquela coluna.
--
-- Acesso: RLS ligado e sem policy, como as outras tabelas proc_*.

create table if not exists public.proc_indices_trabalhistas (
  mes date primary key,
  ipca_e numeric(12, 6),
  ipca numeric(12, 6),
  selic numeric(12, 6),
  tr numeric(12, 6),
  taxa_legal numeric(12, 6),
  importado_em timestamptz not null default now(),
  constraint proc_indices_trabalhistas_primeiro_dia check (extract(day from mes) = 1)
);

comment on table public.proc_indices_trabalhistas is
  'Índices mensais (% a.m.) da atualização trabalhista, do Banco Central (SGS): IPCA-E, TR, SELIC, IPCA e taxa legal (Res. CMN 5.171/2024).';

alter table public.proc_indices_trabalhistas enable row level security;
revoke all on public.proc_indices_trabalhistas from anon, authenticated;
grant select, insert, update, delete on public.proc_indices_trabalhistas to service_role;
