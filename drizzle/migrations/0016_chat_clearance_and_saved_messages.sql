ALTER TABLE public.conversations
  ADD COLUMN clear_after_hours integer CHECK (clear_after_hours IN (24, 72, 168)),
  ADD COLUMN clear_from timestamptz;

ALTER TABLE public.messages
  ADD COLUMN saved_at timestamptz,
  ADD COLUMN saved_by uuid;

CREATE INDEX conversations_clearing_idx ON public.conversations (id) WHERE clear_after_hours IS NOT NULL;

-- The one rule for when a message has run out of time.
CREATE FUNCTION public.chat_message_expired(_sent timestamptz, _saved timestamptz, _hours integer, _from timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT _hours IS NOT NULL
     AND _saved IS NULL
     AND _sent >= coalesce(_from, '-infinity'::timestamptz)
     AND _sent < now() - make_interval(hours => _hours);
$$;

CREATE FUNCTION public.can_use_conversation(_conversation uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_conversation_member(_conversation, auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = _conversation AND c.team_id IS NOT NULL AND public.is_team_member(c.team_id, auth.uid())
      );
$$;

CREATE FUNCTION public.set_chat_clearance(_conversation uuid, _hours integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_use_conversation(_conversation) THEN
    RAISE EXCEPTION 'Not a member of this chat';
  END IF;
  IF _hours IS NOT NULL AND _hours NOT IN (24, 72, 168) THEN
    RAISE EXCEPTION 'Unknown timer';
  END IF;
  UPDATE public.conversations
     SET clear_after_hours = _hours,
         clear_from = CASE WHEN _hours IS NULL THEN NULL ELSE coalesce(clear_from, now()) END
   WHERE id = _conversation;
END $$;

CREATE FUNCTION public.set_message_saved(_message uuid, _saved boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  UPDATE public.messages m
     SET saved_at = CASE WHEN _saved THEN coalesce(m.saved_at, now()) END,
         saved_by = CASE WHEN _saved THEN coalesce(m.saved_by, auth.uid()) END
   WHERE m.id = _message
     AND m.deleted_at IS NULL
     AND public.can_use_conversation(m.conversation_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found';
  END IF;
END $$;

-- Erases messages whose time is up and hands back their text, so the backend can remove their files.
CREATE FUNCTION public.clear_expired_chat_messages(_limit integer DEFAULT 500)
RETURNS SETOF text LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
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
  RETURNING d.content;
$$;

REVOKE EXECUTE ON FUNCTION public.can_use_conversation(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.set_chat_clearance(uuid, integer) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.set_message_saved(uuid, boolean) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.clear_expired_chat_messages(integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_use_conversation(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_chat_clearance(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_message_saved(uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.clear_expired_chat_messages(integer) TO service_role;

-- Previews and search skip messages whose time is up.
CREATE OR REPLACE FUNCTION public.last_messages(_conversation_ids uuid[])
 RETURNS TABLE(conversation_id uuid, content text, created_at timestamp with time zone, sender_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT DISTINCT ON (m.conversation_id) m.conversation_id, m.content, m.created_at, m.sender_id
  FROM public.messages m
  JOIN public.conversations c ON c.id = m.conversation_id
  WHERE m.conversation_id = ANY(_conversation_ids)
    AND NOT public.chat_message_expired(m.created_at, m.saved_at, c.clear_after_hours, c.clear_from)
  ORDER BY m.conversation_id, m.created_at DESC;
$function$;

CREATE OR REPLACE FUNCTION public.search_messages(search_query text, max_results integer DEFAULT 50)
 RETURNS TABLE(id uuid, conversation_id uuid, sender_id uuid, content text, created_at timestamp with time zone, conversation_name text, sender_name text, sender_avatar text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF length(trim(search_query)) < 2 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT 
    m.id,
    m.conversation_id,
    m.sender_id,
    m.content,
    m.created_at,
    COALESCE(c.name, p_other.full_name, p_other.email, 'Chat') AS conversation_name,
    COALESCE(p_sender.full_name, p_sender.email, 'Unknown') AS sender_name,
    p_sender.avatar_url AS sender_avatar
  FROM public.messages m
  INNER JOIN public.conversation_members cm 
    ON cm.conversation_id = m.conversation_id AND cm.user_id = auth.uid()
  INNER JOIN public.conversations c 
    ON c.id = m.conversation_id
  LEFT JOIN public.profiles p_sender 
    ON p_sender.id = m.sender_id
  LEFT JOIN LATERAL (
    SELECT p2.full_name, p2.email
    FROM public.conversation_members cm2
    INNER JOIN public.profiles p2 ON p2.id = cm2.user_id
    WHERE cm2.conversation_id = m.conversation_id 
      AND cm2.user_id != auth.uid()
    LIMIT 1
  ) p_other ON NOT c.is_group
  WHERE m.content ILIKE '%' || trim(search_query) || '%'
    AND m.deleted_at IS NULL
    AND NOT public.chat_message_expired(m.created_at, m.saved_at, c.clear_after_hours, c.clear_from)
  ORDER BY m.created_at DESC
  LIMIT max_results;
END;
$function$;