-- Mural de celebrações (Feedz → ORQESTRAI, decisões de 24/11/2026 em docs/feedz/proposta-celebracoes.md).
-- Tudo vira post: as datas automáticas (aniversário, tempo de casa e boas-vindas), as conquistas e avisos
-- que a equipe publica e as celebrações importadas do Feedz. Curtidas, elogios CIVIL e mensagens passam a
-- ser do post; as tabelas antigas (por pessoa + tipo + ano) são copiadas e ficam só como reserva.

-- 1) Posts
create table if not exists public.hr_celebration_posts (
  id uuid primary key default gen_random_uuid(),
  -- aniversario | empresa (tempo de casa) | boas_vindas: automáticos, um por pessoa e ano.
  -- post: publicado por alguém (conquista, aviso ou outro) ou importado do Feedz.
  kind text not null check (kind in ('aniversario', 'empresa', 'boas_vindas', 'post')),
  employee_id uuid references public.hr_employees(id) on delete cascade,
  year integer check (year between 2000 and 2100),
  -- Dia da comemoração (a data real; no fim de semana o post sai na sexta ou na segunda).
  celebrated_on date,
  publish_at timestamptz not null default now(),
  topic text check (topic in ('conquista', 'aviso', 'outro')),
  author_employee_id uuid references public.hr_employees(id) on delete set null,
  author_user_id uuid references public.users(id) on delete set null,
  body text not null default '' check (char_length(body) <= 5000),
  image_path text,
  image_width integer,
  image_height integer,
  -- Para quem: pessoas escolhidas, uma área ou todos.
  audience text not null default 'todos' check (audience in ('pessoas', 'area', 'todos')),
  people uuid[] not null default '{}',
  department text,
  -- Até dois valores CIVIL como etiqueta (mesmas chaves do elogio e do BP Awards).
  civil_values text[] not null default '{}' check (
    civil_values <@ array['cliente', 'inovacao', 'valorizacao', 'inteligencia', 'liberdade']::text[]
    and cardinality(civil_values) <= 2
  ),
  source text not null default 'orqestrai' check (source in ('orqestrai', 'feedz')),
  feedz_id bigint unique,
  -- Curtidas do Feedz: só o total vem (a lista de quem curtiu não sai da API).
  feedz_likes integer not null default 0,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.users(id) on delete set null,
  check (kind = 'post' or (employee_id is not null and year is not null and celebrated_on is not null))
);

create unique index if not exists hr_celebration_posts_date_uidx
  on public.hr_celebration_posts (kind, employee_id, year) where kind <> 'post';
create index if not exists hr_celebration_posts_feed_idx
  on public.hr_celebration_posts (publish_at desc) where deleted_at is null;

-- 2) Interações do post
create table if not exists public.hr_celebration_post_likes (
  post_id uuid not null references public.hr_celebration_posts(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.hr_celebration_post_praises (
  post_id uuid not null references public.hr_celebration_posts(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  praise text not null check (praise in ('cliente', 'inovacao', 'valorizacao', 'inteligencia', 'liberdade')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, praise)
);

create table if not exists public.hr_celebration_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.hr_celebration_posts(id) on delete cascade,
  -- Quem escreveu: o usuário (comentário feito aqui) e/ou a pessoa do cadastro (importado do Feedz).
  user_id uuid references public.users(id) on delete set null,
  author_employee_id uuid references public.hr_employees(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  mentions uuid[] not null default '{}',
  source text not null default 'orqestrai' check (source in ('orqestrai', 'feedz')),
  feedz_id bigint unique,
  created_at timestamptz not null default now()
);
create index if not exists hr_celebration_post_comments_post_idx
  on public.hr_celebration_post_comments (post_id, created_at);

create table if not exists public.hr_celebration_post_comment_likes (
  comment_id uuid not null references public.hr_celebration_post_comments(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

-- 3) Configurações (uma linha)
create table if not exists public.hr_celebration_settings (
  id boolean primary key default true check (id),
  birthday_enabled boolean not null default true,
  tenure_enabled boolean not null default true,
  welcome_enabled boolean not null default true,
  digest_enabled boolean not null default true,
  birthday_message text not null default 'Hoje é dia de comemorar! Deixe a sua mensagem de parabéns.',
  tenure_message text not null default 'Mais um ano fazendo parte do nosso time. Obrigado por cada conquista!',
  welcome_message text not null default 'Seja muito bem-vindo(a) ao time Bismarchi | Pires! Estamos felizes com a sua chegada.',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);
insert into public.hr_celebration_settings (id) values (true) on conflict (id) do nothing;

-- 4) Totais por post (o mural lista centenas de posts; contar linha a linha passa do limite do PostgREST)
create or replace view public.hr_celebration_post_stats with (security_invoker = true) as
select
  p.id as post_id,
  (select count(*) from public.hr_celebration_post_likes l where l.post_id = p.id) + p.feedz_likes as likes,
  (select count(*) from public.hr_celebration_post_comments c where c.post_id = p.id) as comments,
  (select count(*) from public.hr_celebration_post_praises r where r.post_id = p.id) as praises
from public.hr_celebration_posts p;

-- 5) Fotos das conquistas e avisos: bucket privado, lido por link assinado
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('celebracoes', 'celebracoes', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

-- 6) Só o servidor (service role) lê e grava; ele confere quem está logado.
alter table public.hr_celebration_posts enable row level security;
alter table public.hr_celebration_post_likes enable row level security;
alter table public.hr_celebration_post_praises enable row level security;
alter table public.hr_celebration_post_comments enable row level security;
alter table public.hr_celebration_post_comment_likes enable row level security;
alter table public.hr_celebration_settings enable row level security;
revoke all on public.hr_celebration_posts, public.hr_celebration_post_likes, public.hr_celebration_post_praises,
  public.hr_celebration_post_comments, public.hr_celebration_post_comment_likes, public.hr_celebration_settings,
  public.hr_celebration_post_stats from anon, authenticated;
grant select, insert, update, delete on public.hr_celebration_posts, public.hr_celebration_post_likes,
  public.hr_celebration_post_praises, public.hr_celebration_post_comments, public.hr_celebration_post_comment_likes,
  public.hr_celebration_settings to service_role;
grant select on public.hr_celebration_post_stats to service_role;

-- 7) Cópia das felicitações da tela inicial (tabelas por pessoa + tipo + ano) para os posts.
-- Pode rodar de novo antes de publicar: só acrescenta o que faltar.
with targets as (
  select employee_id, kind, year from public.hr_celebration_reactions
  union select employee_id, kind, year from public.hr_celebration_comments
  union select employee_id, kind, year from public.hr_celebration_praises
), dated as (
  select t.kind, t.employee_id, t.year,
    -- 29/02 cai em 28/02 nos anos sem dia 29.
    make_date(t.year, extract(month from b.base)::int,
      least(extract(day from b.base)::int,
            extract(day from (make_date(t.year, extract(month from b.base)::int, 1) + interval '1 month - 1 day'))::int)) as celebrated_on
  from targets t
  join public.hr_employees e on e.id = t.employee_id
  cross join lateral (select case when t.kind = 'aniversario' then e.birth_date else e.admission_date end as base) b
  where b.base is not null
)
insert into public.hr_celebration_posts (kind, employee_id, year, celebrated_on, publish_at)
select kind, employee_id, year, celebrated_on, (celebrated_on + time '11:00') at time zone 'UTC'
from dated
on conflict do nothing;

insert into public.hr_celebration_post_likes (post_id, user_id, created_at)
select p.id, r.user_id, r.created_at
from public.hr_celebration_reactions r
join public.hr_celebration_posts p on p.kind = r.kind and p.employee_id = r.employee_id and p.year = r.year
on conflict do nothing;

insert into public.hr_celebration_post_praises (post_id, user_id, praise, created_at)
select p.id, r.user_id, r.praise, r.created_at
from public.hr_celebration_praises r
join public.hr_celebration_posts p on p.kind = r.kind and p.employee_id = r.employee_id and p.year = r.year
on conflict do nothing;

insert into public.hr_celebration_post_comments (id, post_id, user_id, author_employee_id, body, mentions, created_at)
select c.id, p.id, c.user_id, (select e.id from public.hr_employees e where e.user_id = c.user_id limit 1), c.body, c.mentions, c.created_at
from public.hr_celebration_comments c
join public.hr_celebration_posts p on p.kind = c.kind and p.employee_id = c.employee_id and p.year = c.year
on conflict (id) do nothing;

insert into public.hr_celebration_post_comment_likes (comment_id, user_id, created_at)
select l.comment_id, l.user_id, l.created_at
from public.hr_celebration_comment_likes l
join public.hr_celebration_post_comments c on c.id = l.comment_id
on conflict do nothing;
