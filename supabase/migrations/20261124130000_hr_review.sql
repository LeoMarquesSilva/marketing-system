-- Avaliação de competências (substitui a do Feedz). Proposta e decisões de 24/11/2026 em
-- docs/feedz/proposta-avaliacao.md: 180°, gestor vale 100%, sem 9Box, comitê de calibração,
-- devolutiva pela 1:1 e PDI sugerido a partir dos critérios mais baixos.
-- Acesso só pelo servidor (service role): RLS ligada e sem permissão para anon/authenticated.

-- Biblioteca de critérios (os 14 do ciclo 2026 do Feedz).
create table if not exists public.hr_review_criteria (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  civil_value text not null check (civil_value in ('cliente', 'inovacao', 'valorizacao', 'inteligencia', 'liberdade', 'lideranca')),
  audience text not null default 'todos' check (audience in ('todos', 'gestores')),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hr_review_cycles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  description text check (description is null or char_length(description) <= 8000),
  period_start date not null,
  period_end date not null,
  self_due date not null,
  manager_due date not null,
  -- rascunho → avaliacao (autoavaliação e gestores) → calibracao (comitês) → resultados (entrega e devolutivas) → encerrado
  status text not null default 'rascunho' check (status in ('rascunho', 'avaliacao', 'calibracao', 'resultados', 'encerrado')),
  -- Escala de conceitos: [{ "value": 1, "label": "Não atende", "description": "..." }, ...]
  scale jsonb not null,
  -- { manager_sees_self, comment_required, ai_enabled, leadership_criteria }
  settings jsonb not null default '{}'::jsonb,
  opened_at timestamptz,
  calibration_started_at timestamptz,
  results_started_at timestamptz,
  closed_at timestamptz,
  feedz_id bigint unique,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hr_review_cycles_period check (period_end >= period_start)
);
create index if not exists hr_review_cycles_status_idx on public.hr_review_cycles (status, period_end desc);

-- Critérios congelados no ciclo (mudar a biblioteca não mexe em ciclo aberto).
create table if not exists public.hr_review_cycle_criteria (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.hr_review_cycles(id) on delete cascade,
  criterion_id uuid references public.hr_review_criteria(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  civil_value text not null check (civil_value in ('cliente', 'inovacao', 'valorizacao', 'inteligencia', 'liberdade', 'lideranca')),
  audience text not null default 'todos' check (audience in ('todos', 'gestores')),
  weight numeric(5, 2) not null default 1 check (weight > 0),
  sort_order integer not null default 0,
  feedz_id bigint,
  created_at timestamptz not null default now()
);
create index if not exists hr_review_cycle_criteria_cycle_idx on public.hr_review_cycle_criteria (cycle_id, sort_order);

create table if not exists public.hr_review_participants (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.hr_review_cycles(id) on delete cascade,
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  manager_employee_id uuid references public.hr_employees(id) on delete set null,
  -- Recebe os critérios de liderança.
  is_leader boolean not null default false,
  self_submitted_at timestamptz,
  manager_submitted_at timestamptz,
  manager_submitted_by uuid references public.hr_employees(id) on delete set null,
  -- Média ponderada das notas do gestor (já calibradas).
  final_score numeric(4, 2),
  released_at timestamptz,
  released_by uuid references public.users(id) on delete set null,
  received_at timestamptz,
  feedz_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cycle_id, employee_id)
);
create index if not exists hr_review_participants_manager_idx on public.hr_review_participants (manager_employee_id, cycle_id);
create index if not exists hr_review_participants_employee_idx on public.hr_review_participants (employee_id);

create table if not exists public.hr_review_answers (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.hr_review_participants(id) on delete cascade,
  criterion_id uuid not null references public.hr_review_cycle_criteria(id) on delete cascade,
  reviewer_type text not null check (reviewer_type in ('auto', 'gestor')),
  reviewer_employee_id uuid references public.hr_employees(id) on delete set null,
  score smallint check (score is null or score between 1 and 9),
  comment text check (comment is null or char_length(comment) <= 8000),
  ai_assisted boolean not null default false,
  -- Calibração (só nas notas do gestor): a nota original fica guardada.
  original_score smallint,
  calibrated_at timestamptz,
  calibrated_by uuid references public.hr_employees(id) on delete set null,
  calibration_note text check (calibration_note is null or char_length(calibration_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (participant_id, criterion_id, reviewer_type)
);
create index if not exists hr_review_answers_participant_idx on public.hr_review_answers (participant_id, reviewer_type);

create table if not exists public.hr_review_committees (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.hr_review_cycles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  facilitator_employee_id uuid references public.hr_employees(id) on delete set null,
  status text not null default 'aberto' check (status in ('aberto', 'encerrado')),
  closed_at timestamptz,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hr_review_committees_cycle_idx on public.hr_review_committees (cycle_id);

-- Quem discute no comitê (gestores, sócios).
create table if not exists public.hr_review_committee_members (
  committee_id uuid not null references public.hr_review_committees(id) on delete cascade,
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  primary key (committee_id, employee_id)
);

-- Quem está em pauta (uma pessoa fica em um comitê só por ciclo).
create table if not exists public.hr_review_committee_participants (
  committee_id uuid not null references public.hr_review_committees(id) on delete cascade,
  participant_id uuid not null unique references public.hr_review_participants(id) on delete cascade,
  primary key (committee_id, participant_id)
);

-- Rastro de toda mudança de nota na calibração.
create table if not exists public.hr_review_calibration_log (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.hr_review_participants(id) on delete cascade,
  criterion_id uuid references public.hr_review_cycle_criteria(id) on delete cascade,
  committee_id uuid references public.hr_review_committees(id) on delete set null,
  from_score smallint,
  to_score smallint,
  note text not null check (char_length(btrim(note)) between 3 and 2000),
  changed_by_employee uuid references public.hr_employees(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists hr_review_calibration_log_participant_idx on public.hr_review_calibration_log (participant_id, created_at desc);

alter table public.hr_review_criteria enable row level security;
alter table public.hr_review_cycles enable row level security;
alter table public.hr_review_cycle_criteria enable row level security;
alter table public.hr_review_participants enable row level security;
alter table public.hr_review_answers enable row level security;
alter table public.hr_review_committees enable row level security;
alter table public.hr_review_committee_members enable row level security;
alter table public.hr_review_committee_participants enable row level security;
alter table public.hr_review_calibration_log enable row level security;

revoke all on public.hr_review_criteria, public.hr_review_cycles, public.hr_review_cycle_criteria, public.hr_review_participants,
  public.hr_review_answers, public.hr_review_committees, public.hr_review_committee_members, public.hr_review_committee_participants,
  public.hr_review_calibration_log from anon, authenticated;

-- Os 14 critérios do ciclo "Avaliação de Competências_2026" do Feedz (texto original).
insert into public.hr_review_criteria (name, description, civil_value, audience, sort_order)
select * from (values
  ('Empatia e escuta ativa', 'Demonstra interesse genuíno pelas necessidades, emoções e pontos de vista dos clientes, de forma consistente. Pratica a escuta ativa, com atenção plena, sem interrupções ou julgamentos. Valida o entendimento por meio de perguntas objetivas, resumos ou paráfrases. Age de forma coerente com as informações recebidas e expectativas dos clientes, demonstrando sensibilidade ao contexto emocional e profissional do interlocutor.', 'cliente', 'todos', 1),
  ('Personalização de soluções', 'Adapta a abordagem, os argumentos e as entregas de acordo com o perfil, contexto e objetivo de cada cliente. Demonstra flexibilidade e capacidade de interpretar nuances para propor soluções eficazes e sob medida.', 'cliente', 'todos', 2),
  ('Curiosidade e aprendizado contínuo', 'Busca ativamente novos conhecimentos, tendências e práticas, questionando o status quo com pensamento crítico. Aplica aprendizados na prática e compartilha descobertas relevantes com o time.', 'inovacao', 'todos', 3),
  ('Experimentação e adaptação', 'Testa novas ideias e caminhos de forma controlada, aprendendo com erros e acertos. Ajusta rapidamente sua abordagem diante de mudanças, mantendo a qualidade e o foco em resultados.', 'inovacao', 'todos', 4),
  ('Acolhimento e respeito interpessoal', 'Cria um ambiente seguro e respeitoso para colegas e parceiros. Demonstra abertura para diferenças, trata todos com cordialidade e contribui para um clima de confiança e inclusão.', 'valorizacao', 'todos', 5),
  ('Inteligência emocional', 'Reconhece e gerencia suas próprias emoções e responde de forma empática às emoções dos outros. Mantém equilíbrio emocional mesmo sob pressão e promove interações construtivas.', 'valorizacao', 'todos', 6),
  ('Colaboração e desenvolvimento', 'Trabalha em equipe com generosidade e espírito de cooperação. Compartilha conhecimentos, dá suporte e contribui para o crescimento dos colegas. Valoriza conquistas coletivas mais do que individuais.', 'valorizacao', 'todos', 7),
  ('Planejamento e organização', 'Estrutura suas tarefas com clareza de objetivos, prioridades e prazos. Antecipadamente, identifica recursos e riscos. Utiliza ferramentas e métodos para manter o fluxo de trabalho eficiente.', 'inteligencia', 'todos', 8),
  ('Foco e execução estratégica', 'Mantém atenção nas entregas chave e no impacto para o negócio, evitando dispersões. Realiza o que foi acordado com consistência, agilidade e alinhamento aos objetivos do cliente e da organização.', 'inteligencia', 'todos', 9),
  ('Responsabilidade e ownership', 'Assume a responsabilidade por suas entregas de ponta a ponta, agindo com comprometimento e confiabilidade. Enfrenta problemas com postura resolutiva, sem transferir culpas ou se omitir.', 'inteligencia', 'todos', 10),
  ('Protagonismo e iniciativa', 'Toma a frente na resolução de problemas e identificação de oportunidades. Age sem esperar ordens, mobilizando recursos e colegas para gerar valor com autonomia e confiança.', 'liberdade', 'todos', 11),
  ('Autonomia responsável', 'Toma decisões alinhadas aos objetivos e valores da organização. Sabe quando agir por conta própria e quando envolver outras pessoas, respeitando fluxos e limites com discernimento.', 'liberdade', 'todos', 12),
  ('Gestão de pessoas e desenvolvimento de talentos', 'Conduz sua equipe com escuta, clareza e apoio. Identifica necessidades de desenvolvimento e cria oportunidades de crescimento. Dá feedback frequente e promove um ambiente de alta performance com respeito e acolhimento.', 'lideranca', 'gestores', 13),
  ('Tomada de decisão estratégica orientada a resultados', 'Analisa cenários com visão sistêmica e dados relevantes. Toma decisões com responsabilidade, considerando impactos para o time, o cliente e o negócio. Age com firmeza, priorizando o que gera valor e corrige rotas quando necessário.', 'lideranca', 'gestores', 14)
) as seed(name, description, civil_value, audience, sort_order)
where not exists (select 1 from public.hr_review_criteria);
