CREATE OR REPLACE FUNCTION public.plan_storage_bytes(_plan text)
RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT (CASE _plan WHEN 'professional' THEN 10240 WHEN 'advanced' THEN 1024 ELSE 100 END)::bigint * 1073741824;
$$;
REVOKE EXECUTE ON FUNCTION public.plan_storage_bytes(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.plan_storage_bytes(text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.plan_storage_allowances()
RETURNS TABLE(plan text, storage_bytes bigint) LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT p, public.plan_storage_bytes(p) FROM unnest(ARRAY['free', 'advanced', 'professional']) AS p;
$$;
REVOKE EXECUTE ON FUNCTION public.plan_storage_allowances() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.plan_storage_allowances() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.my_storage_allowance()
RETURNS TABLE(plan text, used_bytes bigint, limit_bytes bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _plan text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  SELECT coalesce((SELECT s.plan::text FROM public.user_subscriptions s WHERE s.user_id = auth.uid()), 'free') INTO _plan;
  RETURN QUERY SELECT _plan, public.refresh_my_storage_usage(), public.plan_storage_bytes(_plan);
END $$;
REVOKE EXECUTE ON FUNCTION public.my_storage_allowance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_storage_allowance() TO authenticated;

CREATE OR REPLACE FUNCTION public.storage_has_room()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, storage AS $$
  SELECT coalesce((
      SELECT sum((o.metadata->>'size')::bigint) FROM storage.objects o
      WHERE o.bucket_id = 'user-files' AND (storage.foldername(o.name))[1] = auth.uid()::text
    ), 0)
    < public.plan_storage_bytes(coalesce((SELECT s.plan::text FROM public.user_subscriptions s WHERE s.user_id = auth.uid()), 'free'));
$$;
REVOKE EXECUTE ON FUNCTION public.storage_has_room() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.storage_has_room() TO authenticated;