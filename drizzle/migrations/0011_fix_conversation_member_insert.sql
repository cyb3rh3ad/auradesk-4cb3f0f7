CREATE OR REPLACE FUNCTION public.created_conversation(_conversation_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id = _conversation_id AND c.created_by = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION public.created_conversation(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.created_conversation(uuid) TO authenticated, service_role;

DROP POLICY "Users can add members to conversations they created" ON public.conversation_members;
CREATE POLICY "Users can add members to conversations they created" ON public.conversation_members
  FOR INSERT TO authenticated
  WITH CHECK ((select public.created_conversation(conversation_id)));