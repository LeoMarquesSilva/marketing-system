-- Pauta de Audiências (30/11/2026): nome da parte contrária, pelas partes do processo no VIOS (cópia do SAMA,
-- vios_tarefas.partes_ativas/partes_passivas). A rotina preenche as que faltam; a tela e o Excel mostram.
alter table public.aud_audiencias add column if not exists parte_contraria text;
