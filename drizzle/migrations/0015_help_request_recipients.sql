ALTER TABLE public.help_requests ADD COLUMN recipient_ids uuid[] NOT NULL DEFAULT '{}';
CREATE INDEX help_requests_recipient_ids_idx ON public.help_requests USING gin (recipient_ids);

-- True when every chosen person is someone the signed-in person is connected with.
CREATE OR REPLACE FUNCTION public.can_ask_for_help(_recipients uuid[])
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT cardinality(_recipients) <= 20
     AND NOT EXISTS (
       SELECT 1 FROM unnest(_recipients) r
       WHERE r = auth.uid() OR NOT public.can_see_user(r)
     );
$$;
REVOKE EXECUTE ON FUNCTION public.can_ask_for_help(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_ask_for_help(uuid[]) TO authenticated;

DROP POLICY IF EXISTS "Users can create help requests" ON public.help_requests;
CREATE POLICY "Users can create help requests" ON public.help_requests
FOR INSERT TO authenticated
WITH CHECK (
  (SELECT auth.uid()) = requester_id
  AND status = 'pending'
  AND helper_id IS NULL
  AND (team_id IS NULL OR public.is_team_member(team_id, (SELECT auth.uid())))
  AND (team_id IS NULL OR recipient_ids = '{}')
  AND public.can_ask_for_help(recipient_ids)
);

DROP POLICY IF EXISTS "Users can view relevant help requests" ON public.help_requests;
CREATE POLICY "Users can view relevant help requests" ON public.help_requests
FOR SELECT TO authenticated
USING (
  requester_id = (SELECT auth.uid())
  OR helper_id = (SELECT auth.uid())
  OR (team_id IS NOT NULL AND public.is_team_member(team_id, (SELECT auth.uid())))
  OR (team_id IS NULL AND status = 'pending' AND (
        (SELECT auth.uid()) = ANY (recipient_ids)
        OR (recipient_ids = '{}' AND public.can_see_user(requester_id))
     ))
);

CREATE OR REPLACE FUNCTION public.accept_help_request(_request uuid)
RETURNS TABLE (id uuid, requester_id uuid, title text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  RETURN QUERY
  UPDATE public.help_requests h
     SET status = 'accepted', helper_id = auth.uid(), updated_at = now()
   WHERE h.id = _request
     AND h.status = 'pending'
     AND h.requester_id <> auth.uid()
     AND (
       (h.team_id IS NOT NULL AND public.is_team_member(h.team_id, auth.uid()))
       OR (h.team_id IS NULL AND auth.uid() = ANY (h.recipient_ids))
       OR (h.team_id IS NULL AND h.recipient_ids = '{}' AND public.can_see_user(h.requester_id))
     )
  RETURNING h.id, h.requester_id, h.title;
END;
$$;