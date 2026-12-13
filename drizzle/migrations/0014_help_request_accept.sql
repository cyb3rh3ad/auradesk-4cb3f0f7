DROP POLICY IF EXISTS "Users can view relevant help requests" ON public.help_requests;
CREATE POLICY "Users can view relevant help requests" ON public.help_requests
FOR SELECT TO authenticated
USING (
  requester_id = (SELECT auth.uid())
  OR helper_id = (SELECT auth.uid())
  OR (team_id IS NOT NULL AND public.is_team_member(team_id, (SELECT auth.uid())))
  OR (team_id IS NULL AND status = 'pending' AND public.can_see_user(requester_id))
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
       OR (h.team_id IS NULL AND public.can_see_user(h.requester_id))
     )
  RETURNING h.id, h.requester_id, h.title;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.accept_help_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_help_request(uuid) TO authenticated;