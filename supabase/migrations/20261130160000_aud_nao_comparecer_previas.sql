-- Pauta de Audiências (30/11/2026): "Não compareceremos (BP)" e prévias da agenda do Outlook.
-- 1) nao_comparecer: a audiência fica na pauta com selo, mas sai da distribuição, do WhatsApp e do Outlook.
alter table public.aud_audiencias add column if not exists nao_comparecer boolean not null default false;

-- 2) Prévias: reuniões de alinhamento que o cliente (ou a equipe) marca na agenda do Outlook entram com origem
--    'outlook' e tipo 'previa'; cada leitura das agendas fica registrada com fonte 'outlook'.
alter table public.aud_audiencias drop constraint if exists aud_audiencias_origem_check;
alter table public.aud_audiencias add constraint aud_audiencias_origem_check check (origem in ('pje', 'vios', 'manual', 'jusbr', 'outlook'));

alter table public.aud_leituras drop constraint if exists aud_leituras_fonte_check;
alter table public.aud_leituras add constraint aud_leituras_fonte_check check (fonte in ('pje', 'djen', 'vios', 'jusbr', 'outlook'));
