-- Saneamento de processos: o gasto da OpenAI é cobrado da área dona do processo (10/12/2026, um projeto por área).
-- Cada leitura dos autos guarda qual área pagou, para somar o custo por área no ORQESTRAI mesmo se a área do processo
-- mudar depois. Vazio: leitura sem área (chave de reserva) ou anterior a esta mudança.
-- A leitura de entrada guarda a mesma informação em proc_entrada_itens.leitura->>'area_cobrada' (jsonb, sem coluna).

alter table public.proc_documentos add column if not exists area_cobrada text;

comment on column public.proc_documentos.area_cobrada is 'Área do escritório que pagou a leitura pela IA (projeto da área na OpenAI). Vazio: chave de reserva ou leitura antiga.';
