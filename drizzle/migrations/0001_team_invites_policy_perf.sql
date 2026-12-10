DROP POLICY "Team members can view their team invite" ON public.team_invites;
DROP POLICY "Owners and admins can delete team invite" ON public.team_invites;

CREATE POLICY "Team members can view their team invite"
  ON public.team_invites FOR SELECT TO authenticated
  USING (team_id IN (SELECT m.team_id FROM public.team_members m WHERE m.user_id = (select auth.uid())));

CREATE POLICY "Owners and admins can delete team invite"
  ON public.team_invites FOR DELETE TO authenticated
  USING (team_id IN (SELECT m.team_id FROM public.team_members m WHERE m.user_id = (select auth.uid()) AND m.role IN ('owner','admin')));