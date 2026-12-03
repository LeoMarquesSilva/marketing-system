-- Mala Direta: sondagem do Jus.br (só leitura) por processo, feita pelo robô do Jus.br (robos/autos) com a sessão do
-- advogado. O robô pede os processos em POST /api/robos/peticoes/proximos e devolve em POST /api/robos/peticoes/sondagem.
--   pode            o portal deixa peticionar direto (PJe, e-SAJ e outros integrados)
--   eproc           o portal cria o rascunho e a petição termina no eproc do tribunal
--   stj             a petição termina no sistema do STJ
--   nao_permite     o portal não deixa peticionar neste processo ou tribunal
--   nao_encontrado  o Jus.br não achou o processo (ou não mostra: segredo, tribunal fora da PDPJ)
--   erro            a sondagem falhou (o robô tenta de novo depois)

alter table public.mala_direta_itens
  add column if not exists jusbr_situacao text
    check (jusbr_situacao in ('pode', 'eproc', 'stj', 'nao_permite', 'nao_encontrado', 'erro')),
  add column if not exists jusbr_sondagem jsonb,
  add column if not exists jusbr_sondado_em timestamptz,
  add column if not exists jusbr_reservado_em timestamptz,
  add column if not exists jusbr_robo text;

comment on column public.mala_direta_itens.jusbr_sondagem is
  'Resumo do que o Jus.br disse do processo (tribunal, grau, órgão, fonte de dados, permitePeticionar, dados do rascunho). Só leitura.';
comment on column public.mala_direta_itens.jusbr_reservado_em is
  'Quando o robô pegou o processo para sondar (outro robô só pega de novo depois de 15 min).';

create index if not exists mala_direta_itens_a_sondar
  on public.mala_direta_itens (lote_id)
  where jusbr_sondado_em is null and cnj is not null;
