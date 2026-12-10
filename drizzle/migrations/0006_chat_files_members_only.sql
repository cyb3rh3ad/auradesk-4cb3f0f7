CREATE OR REPLACE FUNCTION public.can_read_chat_file(_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN split_part(_name, '/', 1) ~ '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$'
      THEN public.is_conversation_member(split_part(_name, '/', 1)::uuid, auth.uid())
    ELSE false
  END;
$$;
REVOKE EXECUTE ON FUNCTION public.can_read_chat_file(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_chat_file(text) TO authenticated;

DROP POLICY IF EXISTS "Chat files are publicly readable" ON storage.objects;
CREATE POLICY "Chat members can read chat files" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'chat-files' AND public.can_read_chat_file(name));

DROP POLICY IF EXISTS "Authenticated users can upload chat files" ON storage.objects;
CREATE POLICY "Chat members can upload chat files" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'chat-files'
  AND (storage.foldername(name))[2] = ((select auth.uid()))::text
  AND public.can_read_chat_file(name)
);