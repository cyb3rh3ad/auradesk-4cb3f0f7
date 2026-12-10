-- Helper: is the signed-in user connected to another user (friend, shared team or shared conversation)?
CREATE OR REPLACE FUNCTION public.can_see_user(_other uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM public.friendships f
      WHERE f.status = 'accepted'
        AND ((f.user_id = auth.uid() AND f.friend_id = _other)
          OR (f.friend_id = auth.uid() AND f.user_id = _other))
    )
    OR EXISTS (
      SELECT 1 FROM public.team_members a
      JOIN public.team_members b ON a.team_id = b.team_id
      WHERE a.user_id = auth.uid() AND b.user_id = _other
    )
    OR EXISTS (
      SELECT 1 FROM public.conversation_members a
      JOIN public.conversation_members b ON a.conversation_id = b.conversation_id
      WHERE a.user_id = auth.uid() AND b.user_id = _other
    );
$$;
REVOKE ALL ON FUNCTION public.can_see_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_see_user(uuid) TO authenticated, service_role;

-- Exact lookup of a person by username or email; returns no private details.
CREATE OR REPLACE FUNCTION public.find_user_by_handle(_handle text)
RETURNS TABLE (id uuid, username text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.username
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND length(trim(_handle)) >= 3
    AND (p.username = trim(_handle) OR lower(p.email) = lower(trim(_handle)))
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.find_user_by_handle(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_user_by_handle(text) TO authenticated, service_role;

-- app_config: backend only
DROP POLICY "Authenticated users can read config" ON public.app_config;

-- qr_login_sessions: no direct reads or updates
DROP POLICY "Anyone can read QR sessions" ON public.qr_login_sessions;
DROP POLICY "Authenticated users can approve" ON public.qr_login_sessions;

CREATE OR REPLACE FUNCTION public.claim_qr_login_session(_token text)
RETURNS TABLE (status text, access_token text, refresh_token text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _s public.qr_login_sessions%ROWTYPE;
BEGIN
  IF _token IS NULL OR length(_token) < 32 THEN
    RETURN;
  END IF;

  SELECT * INTO _s FROM public.qr_login_sessions q WHERE q.token = _token FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF _s.expires_at < now() THEN
    RETURN QUERY SELECT 'expired'::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF _s.status = 'approved' THEN
    UPDATE public.qr_login_sessions q
    SET status = 'used', access_token = NULL, refresh_token = NULL
    WHERE q.id = _s.id;
    RETURN QUERY SELECT 'approved'::text, _s.access_token, _s.refresh_token;
    RETURN;
  END IF;

  RETURN QUERY SELECT _s.status, NULL::text, NULL::text;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_qr_login_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_qr_login_session(text) TO anon, authenticated, service_role;

-- user_presence
DROP POLICY "Authenticated users can view presence" ON public.user_presence;
CREATE POLICY "Users can view presence of people they know"
  ON public.user_presence FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR public.can_see_user(user_id));

-- user_subscriptions: own row only (existing own-row policy stays)
DROP POLICY "Require authentication for subscriptions access" ON public.user_subscriptions;

-- profiles: the existing own / friends / team / conversation policies stay
DROP POLICY "Require authentication for profiles access" ON public.profiles;

-- spatial_profiles
DROP POLICY "Anyone authenticated can view spatial profiles" ON public.spatial_profiles;
CREATE POLICY "Users can view spatial profiles of people they know"
  ON public.spatial_profiles FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR public.can_see_user(user_id));

-- house_furniture
DROP POLICY "Anyone can view furniture" ON public.house_furniture;
CREATE POLICY "Users can view furniture of people they know"
  ON public.house_furniture FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR public.can_see_user(user_id));

-- promise_notifications
DROP POLICY "Users can insert notifications for promise members" ON public.promise_notifications;
CREATE POLICY "Users can insert notifications for promise members"
  ON public.promise_notifications FOR INSERT TO authenticated
  WITH CHECK (
    (public.is_promise_accessible(promise_id, (select auth.uid())) OR public.is_promise_signer(promise_id, (select auth.uid())))
    AND (public.is_promise_accessible(promise_id, user_id) OR public.is_promise_signer(promise_id, user_id))
  );

-- chat-files uploads: only into the uploader's own folder (<conversation>/<user id>/<file>)
DROP POLICY "Authenticated users can upload chat files" ON storage.objects;
CREATE POLICY "Authenticated users can upload chat files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-files' AND (storage.foldername(name))[2] = (select auth.uid())::text);