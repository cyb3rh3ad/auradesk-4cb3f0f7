DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['app_config', 'qr_login_sessions', 'spatial_profiles'] LOOP
    IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;