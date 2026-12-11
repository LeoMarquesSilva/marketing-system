-- LexNext Lab: o braço de tecnologia do escritório vendendo sistemas a outros
-- escritórios e empresas.
--
-- lab_clients    clientes e possíveis clientes do Lab (escritórios, agências, empresas)
-- lab_briefings  questionário que o cliente responde por link (/briefing/<token>), sem login;
--                as perguntas ficam gravadas em `sections` (cópia do modelo no dia da criação),
--                as respostas em `answers` (por id de pergunta), salvas sozinhas enquanto ele escreve
-- lab_proposals  propostas comerciais: o PDF enviado, os valores e em que pé está
--
-- Acesso: chave /lexnextlab em users.permissions (nem admin entra sem ela). Tudo é lido e
-- gravado pelo servidor (service role); arquivos no bucket privado LEXNEXTLAB.

create table if not exists public.lab_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 160),
  -- Ex.: "Agência de marketing", "Escritório de advocacia".
  segment text check (segment is null or length(segment) <= 120),
  stage text not null default 'prospeccao'
    check (stage in ('prospeccao', 'briefing', 'proposta', 'fechado', 'pausado', 'perdido')),
  contact_name text check (contact_name is null or length(contact_name) <= 160),
  contact_role text check (contact_role is null or length(contact_role) <= 120),
  contact_email text check (contact_email is null or length(contact_email) <= 200),
  contact_phone text check (contact_phone is null or length(contact_phone) <= 40),
  city text check (city is null or length(city) <= 120),
  website text check (website is null or length(website) <= 300),
  instagram text check (instagram is null or length(instagram) <= 120),
  notes text check (notes is null or length(notes) <= 8000),
  logo_path text,
  created_by uuid references public.users(id) on delete set null,
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lab_briefings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.lab_clients(id) on delete cascade,
  -- Link público: /briefing/<token>. Aleatório e longo, é a única "senha" do link.
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{20,64}$'),
  title text not null check (length(trim(title)) between 1 and 160),
  -- Recado de abertura para quem vai responder.
  intro text not null default '' check (length(intro) <= 4000),
  template text not null check (length(template) <= 80),
  sections jsonb not null check (jsonb_typeof(sections) = 'array'),
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  -- aberto: o cliente responde; respondido: ele enviou (ainda pode ajustar); encerrado: só leitura.
  status text not null default 'aberto' check (status in ('aberto', 'respondido', 'encerrado')),
  -- Para a lista, sem carregar as respostas.
  question_count integer not null default 0,
  answered_count integer not null default 0,
  first_opened_at timestamptz,
  last_opened_at timestamptz,
  last_saved_at timestamptz,
  submitted_at timestamptz,
  created_by uuid references public.users(id) on delete set null,
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lab_briefings_client_idx on public.lab_briefings (client_id);

create table if not exists public.lab_proposals (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.lab_clients(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 160),
  status text not null default 'rascunho'
    check (status in ('rascunho', 'enviada', 'em_analise', 'aceita', 'recusada')),
  summary text check (summary is null or length(summary) <= 4000),
  -- Valores de referência (total da implantação e mensalidade); as condições vão em texto.
  setup_value numeric(12, 2) check (setup_value is null or setup_value >= 0),
  monthly_value numeric(12, 2) check (monthly_value is null or monthly_value >= 0),
  conditions text check (conditions is null or length(conditions) <= 4000),
  sent_on date,
  valid_until date,
  decided_on date,
  file_path text,
  file_name text check (file_name is null or length(file_name) <= 240),
  file_size bigint check (file_size is null or file_size >= 0),
  notes text check (notes is null or length(notes) <= 8000),
  created_by uuid references public.users(id) on delete set null,
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lab_proposals_client_idx on public.lab_proposals (client_id);

create or replace function public.set_lab_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists lab_clients_set_updated_at on public.lab_clients;
create trigger lab_clients_set_updated_at before update on public.lab_clients
for each row execute function public.set_lab_updated_at();

drop trigger if exists lab_briefings_set_updated_at on public.lab_briefings;
create trigger lab_briefings_set_updated_at before update on public.lab_briefings
for each row execute function public.set_lab_updated_at();

drop trigger if exists lab_proposals_set_updated_at on public.lab_proposals;
create trigger lab_proposals_set_updated_at before update on public.lab_proposals
for each row execute function public.set_lab_updated_at();

alter table public.lab_clients enable row level security;
alter table public.lab_briefings enable row level security;
alter table public.lab_proposals enable row level security;

revoke all on public.lab_clients from anon, authenticated;
revoke all on public.lab_briefings from anon, authenticated;
revoke all on public.lab_proposals from anon, authenticated;
revoke all on function public.set_lab_updated_at() from public, anon, authenticated;

-- Logos dos clientes, PDFs das propostas e anexos que o cliente sobe no briefing.
insert into storage.buckets (id, name, public, file_size_limit)
values ('LEXNEXTLAB', 'LEXNEXTLAB', false, 31457280)
on conflict (id) do nothing;
