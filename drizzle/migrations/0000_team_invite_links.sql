CREATE TABLE public.team_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL UNIQUE REFERENCES public.teams(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  created_by uuid NOT NULL,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, DELETE ON public.team_invites TO authenticated;
GRANT ALL ON public.team_invites TO service_role;

ALTER TABLE public.team_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Team members can view their team invite"
  ON public.team_invites FOR SELECT TO authenticated
  USING (public.is_team_member(team_id, auth.uid()));

CREATE POLICY "Owners and admins can delete team invite"
  ON public.team_invites FOR DELETE TO authenticated
  USING (public.check_team_role(team_id, auth.uid(), ARRAY['owner'::text, 'admin'::text]));

CREATE OR REPLACE FUNCTION public.get_or_create_team_invite(_team_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _code text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_team_member(_team_id, auth.uid()) THEN
    RAISE EXCEPTION 'Not a member of this team';
  END IF;

  SELECT code INTO _code FROM public.team_invites
  WHERE team_id = _team_id AND (expires_at IS NULL OR expires_at > now());
  IF _code IS NOT NULL THEN
    RETURN _code;
  END IF;

  DELETE FROM public.team_invites WHERE team_id = _team_id;
  _code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  INSERT INTO public.team_invites (team_id, code, created_by)
  VALUES (_team_id, _code, auth.uid());
  RETURN _code;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_team_invite_preview(_code text)
RETURNS TABLE (team_name text, team_avatar_url text, member_count bigint, inviter_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.name,
         t.avatar_url,
         (SELECT count(*) FROM public.team_members m WHERE m.team_id = t.id),
         (SELECT COALESCE(p.full_name, p.username) FROM public.profiles p WHERE p.id = i.created_by)
  FROM public.team_invites i
  JOIN public.teams t ON t.id = i.team_id
  WHERE i.code = _code AND (i.expires_at IS NULL OR i.expires_at > now());
$$;

CREATE OR REPLACE FUNCTION public.accept_team_invite(_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _team_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  SELECT team_id INTO _team_id FROM public.team_invites
  WHERE code = _code AND (expires_at IS NULL OR expires_at > now());
  IF _team_id IS NULL THEN
    RAISE EXCEPTION 'Invite link is invalid or expired';
  END IF;

  INSERT INTO public.team_members (team_id, user_id, role)
  VALUES (_team_id, auth.uid(), 'member')
  ON CONFLICT (team_id, user_id) DO NOTHING;

  RETURN _team_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_team_invite(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_team_invite(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_team_invite_preview(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_team_invite(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_team_invite(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_team_invite_preview(text) TO anon, authenticated;