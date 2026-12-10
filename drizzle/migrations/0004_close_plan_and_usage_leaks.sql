-- Plans: backend only
DROP POLICY IF EXISTS "Users can update their own subscription" ON public.user_subscriptions;
DROP POLICY IF EXISTS "Users can insert their own subscription" ON public.user_subscriptions;
REVOKE INSERT, UPDATE, DELETE ON public.user_subscriptions FROM anon, authenticated;

-- Promo codes: owner only
DROP POLICY IF EXISTS "Anyone can view active promo codes" ON public.promo_codes;

-- Usage counters: backend only
DROP POLICY IF EXISTS "Users can insert their own token usage" ON public.ai_token_usage;
DROP POLICY IF EXISTS "Users can update their own token usage" ON public.ai_token_usage;
REVOKE INSERT, UPDATE, DELETE ON public.ai_token_usage FROM anon, authenticated;
DROP POLICY IF EXISTS "Users can insert their own storage usage" ON public.file_storage_usage;
DROP POLICY IF EXISTS "Users can update their own storage usage" ON public.file_storage_usage;
REVOKE INSERT, UPDATE, DELETE ON public.file_storage_usage FROM anon, authenticated;

-- Storage: measured from the real files
CREATE OR REPLACE FUNCTION public.refresh_my_storage_usage()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$
DECLARE _total bigint;
BEGIN
  IF auth.uid() IS NULL THEN RETURN 0; END IF;
  SELECT coalesce(sum((o.metadata->>'size')::bigint), 0) INTO _total
  FROM storage.objects o
  WHERE o.bucket_id = 'user-files' AND (storage.foldername(o.name))[1] = auth.uid()::text;
  INSERT INTO public.file_storage_usage (user_id, total_bytes) VALUES (auth.uid(), _total)
  ON CONFLICT (user_id) DO UPDATE SET total_bytes = excluded.total_bytes;
  RETURN _total;
END $$;
REVOKE EXECUTE ON FUNCTION public.refresh_my_storage_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_my_storage_usage() TO authenticated;

CREATE OR REPLACE FUNCTION public.storage_has_room()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, storage AS $$
  SELECT coalesce((
      SELECT sum((o.metadata->>'size')::bigint) FROM storage.objects o
      WHERE o.bucket_id = 'user-files' AND (storage.foldername(o.name))[1] = auth.uid()::text
    ), 0)
    < (CASE coalesce((SELECT s.plan::text FROM public.user_subscriptions s WHERE s.user_id = auth.uid()), 'free')
         WHEN 'professional' THEN 10240 WHEN 'advanced' THEN 1024 ELSE 100 END)::bigint * 1073741824;
$$;
REVOKE EXECUTE ON FUNCTION public.storage_has_room() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.storage_has_room() TO authenticated;

DROP POLICY IF EXISTS "Users can upload their own files" ON storage.objects;
CREATE POLICY "Users can upload their own files" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'user-files' AND (select auth.uid())::text = (storage.foldername(name))[1] AND public.storage_has_room());

-- Latest message per chat (runs with the caller's own access)
CREATE OR REPLACE FUNCTION public.last_messages(_conversation_ids uuid[])
RETURNS TABLE(conversation_id uuid, content text, created_at timestamptz, sender_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT DISTINCT ON (m.conversation_id) m.conversation_id, m.content, m.created_at, m.sender_id
  FROM public.messages m
  WHERE m.conversation_id = ANY(_conversation_ids)
  ORDER BY m.conversation_id, m.created_at DESC;
$$;
REVOKE EXECUTE ON FUNCTION public.last_messages(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.last_messages(uuid[]) TO authenticated;

-- Account deletion: rows not linked to the account automatically
CREATE OR REPLACE FUNCTION public.delete_user_data(_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.ai_chat_sessions WHERE user_id = _user;
  DELETE FROM public.blocked_users WHERE user_id = _user OR blocked_user_id = _user;
  DELETE FROM public.channel_messages WHERE sender_id = _user;
  DELETE FROM public.decision_votes WHERE user_id = _user;
  DELETE FROM public.decision_rooms WHERE created_by = _user;
  DELETE FROM public.pinned_messages WHERE pinned_by = _user;
  DELETE FROM public.promise_notifications WHERE user_id = _user;
  DELETE FROM public.promise_signatures WHERE user_id = _user;
  DELETE FROM public.promises WHERE creator_id = _user;
  DELETE FROM public.push_tokens WHERE user_id = _user;
  DELETE FROM public.web_push_subscriptions WHERE user_id = _user;
  DELETE FROM public.scheduled_messages WHERE sender_id = _user;
  DELETE FROM public.spatial_profiles WHERE user_id = _user;
  DELETE FROM public.house_furniture WHERE user_id = _user;
  DELETE FROM public.team_invites WHERE created_by = _user;
  DELETE FROM public.user_ai_preferences WHERE user_id = _user;
  DELETE FROM public.user_presence WHERE user_id = _user;
  DELETE FROM public.user_reports WHERE reporter_id = _user;
  DELETE FROM public.voice_channel_participants WHERE user_id = _user;
  DELETE FROM public.qr_login_sessions WHERE approved_by = _user;
  DELETE FROM public.help_requests WHERE requester_id = _user;
  UPDATE public.help_requests SET helper_id = NULL WHERE helper_id = _user;
  DELETE FROM public.help_requests h USING public.teams t WHERE h.team_id = t.id AND t.created_by = _user;
END $$;
REVOKE EXECUTE ON FUNCTION public.delete_user_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_data(uuid) TO service_role;

-- Internal routines are not callable from outside
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_promo_usage() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.initialize_user_subscription() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_conversation_timestamp() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.search_messages(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_messages(text, integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.search_profiles(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_profiles(text) TO authenticated;

-- Lookup indexes
CREATE INDEX IF NOT EXISTS messages_conversation_created_idx ON public.messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_sender_idx ON public.messages (sender_id);
CREATE INDEX IF NOT EXISTS channel_messages_channel_created_idx ON public.channel_messages (channel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_chat_messages_session_idx ON public.ai_chat_messages (session_id, created_at);
CREATE INDEX IF NOT EXISTS conversation_members_user_idx ON public.conversation_members (user_id);
CREATE INDEX IF NOT EXISTS conversations_created_by_idx ON public.conversations (created_by);
CREATE INDEX IF NOT EXISTS decision_options_room_idx ON public.decision_options (room_id);
CREATE INDEX IF NOT EXISTS decision_rooms_team_idx ON public.decision_rooms (team_id);
CREATE INDEX IF NOT EXISTS decision_votes_option_idx ON public.decision_votes (option_id);
CREATE INDEX IF NOT EXISTS friendships_friend_idx ON public.friendships (friend_id);
CREATE INDEX IF NOT EXISTS help_requests_helper_idx ON public.help_requests (helper_id);
CREATE INDEX IF NOT EXISTS help_requests_requester_idx ON public.help_requests (requester_id);
CREATE INDEX IF NOT EXISTS help_requests_team_idx ON public.help_requests (team_id);
CREATE INDEX IF NOT EXISTS meeting_participants_user_idx ON public.meeting_participants (user_id);
CREATE INDEX IF NOT EXISTS meetings_created_by_idx ON public.meetings (created_by);
CREATE INDEX IF NOT EXISTS meetings_team_idx ON public.meetings (team_id);
CREATE INDEX IF NOT EXISTS nicknames_target_idx ON public.nicknames (target_user_id);
CREATE INDEX IF NOT EXISTS pinned_messages_message_idx ON public.pinned_messages (message_id);
CREATE INDEX IF NOT EXISTS promise_notifications_promise_idx ON public.promise_notifications (promise_id);
CREATE INDEX IF NOT EXISTS promises_team_idx ON public.promises (team_id);
CREATE INDEX IF NOT EXISTS promo_code_usage_user_idx ON public.promo_code_usage (user_id);
CREATE INDEX IF NOT EXISTS promo_codes_created_by_idx ON public.promo_codes (created_by);
CREATE INDEX IF NOT EXISTS scheduled_messages_conversation_idx ON public.scheduled_messages (conversation_id);
CREATE INDEX IF NOT EXISTS scheduled_messages_due_idx ON public.scheduled_messages (scheduled_at) WHERE sent = false;
CREATE INDEX IF NOT EXISTS team_channels_team_idx ON public.team_channels (team_id);
CREATE INDEX IF NOT EXISTS team_members_user_idx ON public.team_members (user_id);
CREATE INDEX IF NOT EXISTS teams_created_by_idx ON public.teams (created_by);