CREATE OR REPLACE FUNCTION public.created_meeting(_meeting_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meetings m
    WHERE m.id = _meeting_id AND m.created_by = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION public.created_meeting(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.created_meeting(uuid) TO authenticated, service_role;

DROP POLICY "Meeting creators can add participants" ON public.meeting_participants;
CREATE POLICY "Meeting creators can add participants" ON public.meeting_participants
  FOR INSERT TO authenticated
  WITH CHECK ((select public.created_meeting(meeting_id)));

DROP POLICY "Meeting creators can remove participants" ON public.meeting_participants;
CREATE POLICY "Meeting creators can remove participants" ON public.meeting_participants
  FOR DELETE TO authenticated
  USING ((select public.created_meeting(meeting_id)));