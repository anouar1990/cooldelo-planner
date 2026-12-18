-- ============================================================================
-- STAGING ONLY — Target: 0machine-staging (aokqgkwlbnxclrnawtja)
-- S05 (Step 15): Private Storage Buckets, Storage RLS, public.designs 8-Priv
--                Hardening (incl. PG 17 MAINTAIN), and 2 Synthetic SVG Fixtures
-- ============================================================================
DO $$
DECLARE
  v_designs_oid oid := to_regclass('public.designs');
BEGIN
  IF v_designs_oid IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: public.designs missing before S05.';
  END IF;
  IF has_column_privilege('authenticated'::regrole, v_designs_oid, 'file_url', 'SELECT') THEN
    RAISE EXCEPTION 'Preflight failed: authenticated still has SELECT on public.designs.file_url (Step 14 missing).';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname NOT IN (
        'project_photos_owner_select', 'project_photos_owner_insert',
        'project_photos_owner_update', 'project_photos_owner_delete',
        'designs_admin_all'
      )
  ) THEN
    RAISE EXCEPTION 'Preflight failed: unexpected pre-existing policy on storage.objects.';
  END IF;
END $$;

-- P10-3 + P12-2: Least-privilege grants on public.designs (preserves Step 14 12-col SELECT on authenticated)
REVOKE ALL ON TABLE public.designs FROM PUBLIC, anon, service_role;
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
ON TABLE public.designs
FROM authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.designs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.designs TO service_role;

-- 1. Private 'designs' bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('designs', 'designs', false, 52428800, ARRAY['image/svg+xml', 'application/dxf', 'image/png', 'image/jpeg', 'image/webp', 'application/zip'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Private 'project-photos' bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('project-photos', 'project-photos', false, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. Idempotent Storage RLS policies
DROP POLICY IF EXISTS "project_photos_owner_select" ON storage.objects;
DROP POLICY IF EXISTS "project_photos_owner_insert" ON storage.objects;
DROP POLICY IF EXISTS "project_photos_owner_update" ON storage.objects;
DROP POLICY IF EXISTS "project_photos_owner_delete" ON storage.objects;
DROP POLICY IF EXISTS "designs_admin_all" ON storage.objects;

CREATE POLICY "project_photos_owner_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'project-photos' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "project_photos_owner_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'project-photos' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "project_photos_owner_update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'project-photos' AND (storage.foldername(name))[1] = (select auth.uid())::text)
  WITH CHECK (bucket_id = 'project-photos' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "project_photos_owner_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'project-photos' AND (storage.foldername(name))[1] = (select auth.uid())::text);

CREATE POLICY "designs_admin_all" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'designs' AND COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true)
  WITH CHECK (bucket_id = 'designs' AND COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true);

-- 4. Two synthetic non-PII SVG fixtures matching parseDesignFileTargets() relative path contract
INSERT INTO public.designs (
  id, title, description, category, tags, thumbnail_url,
  file_url, file_type, file_id, file_size, downloads_count
)
VALUES
  (
    '11111111-1111-4111-8111-111111111111',
    '[STAGING FIXTURE A] Free Geometric Calibration Coaster',
    'Synthetic non-PII staging fixture for Free Design Vault verification.',
    'Coasters',
    ARRAY['free', 'staging-fixture', 'svg'],
    NULL,
    'fixtures/fixture-a-free-coaster.svg',
    'svg',
    'staging-fixture-a',
    257,
    0
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    '[STAGING FIXTURE B] Pro Layered Enclosure Panel',
    'Synthetic non-PII staging fixture for Paid Design Vault RLS & download authorization verification.',
    'Boxes & Enclosures',
    ARRAY['pro', 'staging-fixture', 'svg'],
    NULL,
    'fixtures/fixture-b-paid-panel.svg',
    'svg',
    'staging-fixture-b',
    511,
    0
  )
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  tags = EXCLUDED.tags,
  thumbnail_url = EXCLUDED.thumbnail_url,
  file_url = EXCLUDED.file_url,
  file_type = EXCLUDED.file_type,
  file_id = EXCLUDED.file_id,
  file_size = EXCLUDED.file_size;

-- 5. Inline Postflight (aclexplode PUBLIC check + 8-privilege designs verification + private buckets)
DO $$
DECLARE
  v_designs_oid oid := to_regclass('public.designs');
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('storage.objects')) THEN
    RAISE EXCEPTION 'Postflight failed: RLS is disabled on storage.objects.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'designs' AND public = false AND file_size_limit = 52428800
      AND allowed_mime_types = ARRAY['image/svg+xml','application/dxf','image/png','image/jpeg','image/webp','application/zip']
  ) OR NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'project-photos' AND public = false AND file_size_limit = 10485760
      AND allowed_mime_types = ARRAY['image/png','image/jpeg','image/webp']
  ) THEN
    RAISE EXCEPTION 'Postflight failed: staging storage bucket privacy, size limit, or MIME allowlist mismatch.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class c, LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a
    WHERE c.oid = v_designs_oid AND a.grantee = 0
  ) OR EXISTS (
    SELECT 1 FROM pg_attribute att, LATERAL aclexplode(att.attacl) a
    WHERE att.attrelid = v_designs_oid AND att.attnum > 0 AND NOT att.attisdropped AND att.attacl IS NOT NULL AND a.grantee = 0
  ) THEN
    RAISE EXCEPTION 'Postflight failed: explicit PUBLIC grant found on public.designs.';
  END IF;

  IF has_table_privilege('anon'::regrole, v_designs_oid, 'SELECT')
     OR has_table_privilege('anon'::regrole, v_designs_oid, 'INSERT')
     OR has_table_privilege('authenticated'::regrole, v_designs_oid, 'SELECT')
     OR has_column_privilege('authenticated'::regrole, v_designs_oid, 'file_url', 'SELECT')
     OR NOT has_column_privilege('authenticated'::regrole, v_designs_oid, 'title', 'SELECT')
     OR has_table_privilege('authenticated'::regrole, v_designs_oid, 'TRUNCATE')
     OR has_table_privilege('authenticated'::regrole, v_designs_oid, 'REFERENCES')
     OR has_table_privilege('authenticated'::regrole, v_designs_oid, 'TRIGGER')
     OR has_table_privilege('authenticated'::regrole, v_designs_oid, 'MAINTAIN')
     OR has_table_privilege('service_role'::regrole, v_designs_oid, 'TRUNCATE')
     OR has_table_privilege('service_role'::regrole, v_designs_oid, 'REFERENCES')
     OR has_table_privilege('service_role'::regrole, v_designs_oid, 'TRIGGER')
     OR has_table_privilege('service_role'::regrole, v_designs_oid, 'MAINTAIN')
     OR NOT has_table_privilege('authenticated'::regrole, v_designs_oid, 'INSERT')
     OR NOT has_table_privilege('authenticated'::regrole, v_designs_oid, 'UPDATE')
     OR NOT has_table_privilege('authenticated'::regrole, v_designs_oid, 'DELETE') THEN
    RAISE EXCEPTION 'Postflight failed: public.designs 8-privilege matrix violated.';
  END IF;
END $$;
