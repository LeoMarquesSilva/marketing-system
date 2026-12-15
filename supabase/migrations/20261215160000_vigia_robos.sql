-- Vigia dos robôs (pedido de 15/12/2026): aviso no WhatsApp de todo erro de robô e de tudo que está parado há mais de
-- 1 dia, e o agente diário que confere os agendamentos no VIOS e abre chamado no Responsum.

-- O que já foi avisado, para o mesmo erro (ou a mesma inconsistência) não sair duas vezes.
create table if not exists public.vigia_ocorrencias (
  chave text primary key,                 -- erro: "<fila>:<id>:<tentativa>"; inconsistência: "<regra>:<tarefa>"
  tipo text not null check (tipo in ('erro', 'inconsistencia')),
  robo text,                              -- nome do robô ou da regra, como sai no aviso
  processo text,
  detalhe text,
  ocorrido_em timestamptz,
  reservada_em timestamptz,               -- uma rodada está enviando; reserva velha volta a valer
  avisada_em timestamptz,                 -- quando saiu no WhatsApp (null: ainda não saiu)
  chamado_id text,                        -- chamado no Responsum (só inconsistência)
  criada_em timestamptz not null default now()
);

create index if not exists vigia_ocorrencias_a_avisar_idx on public.vigia_ocorrencias (tipo, criada_em) where avisada_em is null;

-- Uma linha por rotina e dia: garante uma rodada só e guarda o que foi conferido e a mensagem (reenviada se não sair).
create table if not exists public.vigia_rodadas (
  id uuid primary key default gen_random_uuid(),
  rotina text not null check (rotina in ('parados', 'conferencia')),
  dia date not null,
  iniciada_em timestamptz not null default now(),
  concluida_em timestamptz,
  resumo jsonb,
  mensagem text,
  enviada_em timestamptz,
  chamado_id text,
  erro text,
  unique (rotina, dia)
);

alter table public.vigia_ocorrencias enable row level security;
alter table public.vigia_rodadas enable row level security;

comment on table public.vigia_ocorrencias is 'Erros de robô e inconsistências de agendamento já avisados no WhatsApp / Responsum (src/lib/vigia).';
comment on table public.vigia_rodadas is 'Rodadas diárias do vigia: parados há mais de 1 dia e conferência dos agendamentos no VIOS (src/lib/vigia).';
