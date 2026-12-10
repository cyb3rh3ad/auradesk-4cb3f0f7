DO $$
DECLARE
  r record;
  _sql text;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (coalesce(qual, '') LIKE '%auth.uid()%' OR coalesce(with_check, '') LIKE '%auth.uid()%')
      AND coalesce(qual, '') NOT ILIKE '%select auth.uid()%'
      AND coalesce(with_check, '') NOT ILIKE '%select auth.uid()%'
  LOOP
    _sql := format('ALTER POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
    IF r.qual IS NOT NULL THEN
      _sql := _sql || ' USING (' || replace(r.qual, 'auth.uid()', '(select auth.uid())') || ')';
    END IF;
    IF r.with_check IS NOT NULL THEN
      _sql := _sql || ' WITH CHECK (' || replace(r.with_check, 'auth.uid()', '(select auth.uid())') || ')';
    END IF;
    EXECUTE _sql;
  END LOOP;
END $$;