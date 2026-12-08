-- Texto "Sobre" próprio de cada link de materiais.
-- Vazio = a página usa o texto institucional padrão (o do estande do TMA).

ALTER TABLE public.event_public_shares
  ADD COLUMN IF NOT EXISTS about_text text,
  ADD COLUMN IF NOT EXISTS about_note text;

COMMENT ON COLUMN public.event_public_shares.about_text IS
  'Texto institucional do link (parágrafos separados por linha em branco). Vazio = texto padrão da página.';
COMMENT ON COLUMN public.event_public_shares.about_note IS
  'Legenda do bloco de texto institucional (para que o texto serve). Vazio = legenda padrão.';

CREATE OR REPLACE FUNCTION public.get_event_public_share(p_token text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'title', s.title,
    'description', s.description,
    'aboutText', s.about_text,
    'aboutNote', s.about_note,
    'eventName', e.name,
    'expiresAt', s.expires_at,
    'attachments', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'title', a.title,
          'url', a.url,
          'fileType', a.file_type,
          'createdAt', a.created_at
        )
        ORDER BY a.created_at DESC
      )
      FROM public.event_attachments a
      WHERE a.event_id = s.event_id
        AND a.is_public = true
    ), '[]'::jsonb)
  )
  FROM public.event_public_shares s
  JOIN public.events e ON e.id = s.event_id
  WHERE s.token = p_token
    AND s.active = true
    AND (s.expires_at IS NULL OR s.expires_at > now());
$$;

REVOKE ALL ON FUNCTION public.get_event_public_share(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_event_public_share(text) TO anon, authenticated;
