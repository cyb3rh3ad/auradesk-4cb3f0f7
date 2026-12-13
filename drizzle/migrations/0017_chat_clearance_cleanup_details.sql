DROP FUNCTION public.clear_expired_chat_messages(integer);

CREATE FUNCTION public.clear_expired_chat_messages(_limit integer DEFAULT 500)
RETURNS TABLE(conversation_id uuid, sender_id uuid, content text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.messages d
   WHERE d.id IN (
     SELECT m.id
       FROM public.conversations c
       JOIN public.messages m ON m.conversation_id = c.id
      WHERE c.clear_after_hours IS NOT NULL
        AND public.chat_message_expired(m.created_at, m.saved_at, c.clear_after_hours, c.clear_from)
      ORDER BY m.created_at
      LIMIT _limit
   )
  RETURNING d.conversation_id, d.sender_id, d.content;
$$;

REVOKE EXECUTE ON FUNCTION public.clear_expired_chat_messages(integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clear_expired_chat_messages(integer) TO service_role;