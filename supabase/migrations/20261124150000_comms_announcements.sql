-- Comunicados (substituem os do Feedz). Decisões de 24/11/2026 em docs/feedz/proposta-comunicados.md:
-- informativo × leitura obrigatória, público congelado no envio, curtidas sempre, comentário opcional,
-- e-mail escolhido por comunicado, botão "Lembrar" e histórico importado do Feedz.
-- Acesso só pelo servidor (service role): RLS ligada e nada liberado para anon/authenticated.

-- 1) Etiquetas (lista enxuta aprovada; o RH ajusta nomes e cores no cadastro).
create table if not exists public.comms_tags (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text not null default 'teal',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.comms_tags (name, color, sort_order) values
  ('Avaliação de Competências', 'violet', 10),
  ('Pessoas e Cultura', 'teal', 20),
  ('Desenvolvimento e liderança', 'indigo', 30),
  ('Café com Cultura', 'amber', 40),
  ('Eventos e confraternizações', 'rose', 50),
  ('BPM', 'emerald', 60),
  ('Expediente, feriados e recesso', 'sky', 70),
  ('Facilities', 'slate', 80),
  ('Sistemas', 'cyan', 90),
  ('Sócios e Diretoria', 'navy', 100),
  ('Comercial e Financeiro', 'orange', 110)
on conflict (name) do nothing;

-- 2) Comunicados.
create table if not exists public.comms_announcements (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  -- Texto com formatação simples (negrito, listas e links), nunca HTML.
  body text not null default '',
  tag_id uuid references public.comms_tags (id) on delete set null,
  kind text not null default 'informativo' check (kind in ('informativo', 'obrigatorio')),
  image_path text,
  image_width integer,
  image_height integer,
  -- {type: todos|areas|gestores|socios|pessoas|equipe, areas?: [], people?: []}
  audience jsonb not null default '{"type":"todos"}'::jsonb,
  audience_label text,
  status text not null default 'rascunho' check (status in ('rascunho', 'agendado', 'publicado', 'arquivado')),
  publish_at timestamptz,
  expires_at timestamptz,
  comments_enabled boolean not null default false,
  email_enabled boolean not null default false,
  author_user_id uuid references public.users (id) on delete set null,
  author_employee_id uuid references public.hr_employees (id) on delete set null,
  published_at timestamptz,
  notified_at timestamptz,
  last_reminder_at timestamptz,
  source text not null default 'orqestrai' check (source in ('orqestrai', 'feedz')),
  feedz_id bigint unique,
  -- Números do Feedz (lá só dá para saber quem leu; quem não leu vem como total).
  feedz_read_count integer,
  feedz_unread_count integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists comms_announcements_status_idx on public.comms_announcements (status, publish_at desc);

-- 3) Destinatários, calculados na publicação (quem entra depois não vira "não lido").
create table if not exists public.comms_recipients (
  announcement_id uuid not null references public.comms_announcements (id) on delete cascade,
  employee_id uuid not null references public.hr_employees (id) on delete cascade,
  seen_at timestamptz,
  acknowledged_at timestamptz,
  reminded_at timestamptz,
  primary key (announcement_id, employee_id)
);

create index if not exists comms_recipients_employee_idx on public.comms_recipients (employee_id);

-- 4) Curtidas e comentários.
create table if not exists public.comms_likes (
  announcement_id uuid not null references public.comms_announcements (id) on delete cascade,
  employee_id uuid not null references public.hr_employees (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (announcement_id, employee_id)
);

create table if not exists public.comms_comments (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.comms_announcements (id) on delete cascade,
  employee_id uuid references public.hr_employees (id) on delete set null,
  body text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.users (id) on delete set null
);

create index if not exists comms_comments_announcement_idx on public.comms_comments (announcement_id, created_at);

-- 5) Artes: bucket privado; o navegador sobe por link assinado e lê por link assinado.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comunicados', 'comunicados', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

-- 5b) Botão de ação (pedido de 24/11/2026: no Feedz o link ia na imagem; aqui a maioria leva para
-- telas do próprio ORQESTRAI). Destino interno é caminho ("/bp-awards"); externo, http(s).
-- O primeiro clique de cada destinatário fica guardado para o relatório.
alter table public.comms_announcements add column if not exists cta_label text;
alter table public.comms_announcements add column if not exists cta_url text;
alter table public.comms_recipients add column if not exists clicked_at timestamptz;

-- 5b2) Nova ciência ao editar (pedido de 24/11/2026): quem confirmou uma versão de leitura obrigatória
-- que depois mudou não pode continuar "ciente" sem saber. Ao salvar com "pedir nova confirmação", as
-- confirmações anteriores vão para o histórico (prova do que cada um confirmou e quando) e zeram.
alter table public.comms_announcements add column if not exists content_updated_at timestamptz;
alter table public.comms_announcements add column if not exists reconfirm_requested_at timestamptz;

create table if not exists public.comms_ack_history (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.comms_announcements (id) on delete cascade,
  employee_id uuid not null references public.hr_employees (id) on delete cascade,
  acknowledged_at timestamptz not null,
  superseded_at timestamptz not null default now(),
  superseded_by uuid references public.users (id) on delete set null
);
create index if not exists comms_ack_history_announcement_idx on public.comms_ack_history (announcement_id);
alter table public.comms_ack_history enable row level security;
revoke all on public.comms_ack_history from anon, authenticated;

-- 5c) Totais por comunicado (destinatários, leituras, cliques, curtidas, comentários) numa consulta só:
-- o histórico do Feedz já passa de 4 mil destinatários e o PostgREST devolve no máximo 1.000 linhas.
-- Leitura: na obrigatória vale a ciência; no informativo, abrir.
create or replace view public.comms_announcement_stats with (security_invoker = true) as
select
  a.id as announcement_id,
  (select count(*) from public.comms_recipients r where r.announcement_id = a.id) as recipients,
  (select count(*) from public.comms_recipients r
     where r.announcement_id = a.id
       and (case when a.kind = 'obrigatorio' then r.acknowledged_at is not null
                 else (r.seen_at is not null or r.acknowledged_at is not null) end)) as read,
  (select count(*) from public.comms_recipients r where r.announcement_id = a.id and r.clicked_at is not null) as clicks,
  (select count(*) from public.comms_likes l where l.announcement_id = a.id) as likes,
  (select count(*) from public.comms_comments c where c.announcement_id = a.id and c.deleted_at is null) as comments
from public.comms_announcements a;

revoke all on public.comms_announcement_stats from anon, authenticated;

-- 6) Segurança: só o servidor.
alter table public.comms_tags enable row level security;
alter table public.comms_announcements enable row level security;
alter table public.comms_recipients enable row level security;
alter table public.comms_likes enable row level security;
alter table public.comms_comments enable row level security;

revoke all on public.comms_tags, public.comms_announcements, public.comms_recipients, public.comms_likes, public.comms_comments from anon, authenticated;
