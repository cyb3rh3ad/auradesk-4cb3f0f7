DROP POLICY "Users can create friend requests" ON public.friendships;
CREATE POLICY "Users can create friend requests" ON public.friendships
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id AND status = 'pending' AND user_id <> friend_id);

DROP POLICY "Users can update friendships they're part of" ON public.friendships;

CREATE OR REPLACE FUNCTION public.my_friend_requests()
RETURNS TABLE(id uuid, direction text, other_id uuid, username text, full_name text, avatar_url text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT f.id,
         CASE WHEN f.friend_id = auth.uid() THEN 'incoming' ELSE 'outgoing' END,
         p.id, p.username, p.full_name, p.avatar_url, f.created_at
  FROM public.friendships f
  JOIN public.profiles p
    ON p.id = CASE WHEN f.friend_id = auth.uid() THEN f.user_id ELSE f.friend_id END
  WHERE f.status = 'pending'
    AND (f.friend_id = auth.uid() OR f.user_id = auth.uid())
    AND NOT EXISTS (
      SELECT 1 FROM public.blocked_users b
      WHERE b.user_id = auth.uid() AND b.blocked_user_id = p.id
    )
  ORDER BY f.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.accept_friend_request(_request_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _sender uuid;
BEGIN
  UPDATE public.friendships
     SET status = 'accepted'
   WHERE id = _request_id AND friend_id = auth.uid() AND status = 'pending'
  RETURNING user_id INTO _sender;

  IF _sender IS NULL THEN
    RAISE EXCEPTION 'Friend request not found';
  END IF;

  -- A request I had sent to the same person is now redundant.
  DELETE FROM public.friendships
   WHERE status = 'pending' AND user_id = auth.uid() AND friend_id = _sender;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.my_friend_requests() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.accept_friend_request(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_friend_requests() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accept_friend_request(uuid) TO authenticated, service_role;