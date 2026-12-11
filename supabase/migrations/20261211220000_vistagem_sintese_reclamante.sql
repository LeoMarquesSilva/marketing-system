-- Síntese do processo e reclamante na tabela de publicações (pedido de 11/12/2026).
-- Preenchidas pelo Orquestra depois da triagem e na rotina da manhã (src/lib/vistagem/sintese-reclamante-lote.ts);
-- as antigas, pelo script scripts/publicacoes-sintese-reclamante.mts.
alter table public.vistagem_publicacoes
  add column if not exists sintese text,
  add column if not exists reclamante text;

comment on column public.vistagem_publicacoes.sintese is
  'Observações (síntese do processo) do VIOS, copiada do SIOE (processos_completo.observacoes) pela pasta (CI). Na duplicidade, a da pasta da principal. Atualizada enquanto a publicação está na esteira.';
comment on column public.vistagem_publicacoes.reclamante is
  'Só na Justiça do Trabalho: a parte "Reclamante" do VIOS (SAMA vios_tarefas); sem a marca, o polo em que o cliente não está; sem o processo no VIOS, o mesmo pelas partes do DJEN.';
