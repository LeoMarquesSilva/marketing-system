-- Fotos de eventos: mensagem do link de convidado (ex.: agradecimento pela presença na festa de 10 anos)
-- e enquadramento da capa. Aparece em /galeria/<token>. Link sem mensagem e álbum sem ajuste continuam iguais.

alter table public.event_photo_album_shares
  add column if not exists message_title text
    check (message_title is null or length(trim(message_title)) between 1 and 80),
  add column if not exists message text
    check (message is null or length(trim(message)) between 1 and 1500);

comment on column public.event_photo_album_shares.message_title is
  'Título da mensagem ao convidado (ex.: Obrigado por celebrar conosco).';
comment on column public.event_photo_album_shares.message is
  'Mensagem ao convidado, em parágrafos separados por linha em branco.';

alter table public.event_photo_albums
  add column if not exists cover_focus_y smallint not null default 50
    check (cover_focus_y between 0 and 100);

comment on column public.event_photo_albums.cover_focus_y is
  'Altura da foto de capa que fica visível na página do convidado: 0 = topo, 50 = meio, 100 = base.';
