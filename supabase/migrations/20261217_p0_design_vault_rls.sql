-- P0-02 Security Remediation: Prevent Free Users from Reading Paid Design Vault file_url Values
-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT USER APPROVAL
-- Reversible via 20261217_p0_design_vault_rls_rollback.sql

-- 1. Revoke table-wide SELECT on public.designs from client roles, then grant column-level SELECT excluding file_url.
-- Note: PostgREST requests from authenticated clients MUST select safe catalog columns explicitly (never '*' or 'file_url').
REVOKE SELECT ON public.designs FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
    safe_columns text;
BEGIN
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
    INTO safe_columns
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'designs'
      AND column_name <> 'file_url';

    IF safe_columns IS NOT NULL AND safe_columns <> '' THEN
        EXECUTE format('GRANT SELECT (%s) ON public.designs TO authenticated', safe_columns);
    END IF;
END
$$;

-- Ensure service_role retains full read/write access for /api/design-download & admin workflows.
GRANT SELECT ON public.designs TO service_role;

-- 2. Harden public.designs SELECT RLS policy to require explicit authenticated role via InitPlan syntax.
DROP POLICY IF EXISTS "Allow authenticated users to view designs" ON public.designs;
CREATE POLICY "Allow authenticated users to view design catalog"
ON public.designs
FOR SELECT
TO authenticated
USING ((select auth.uid()) IS NOT NULL);

-- 3. Align admin write policies with app_metadata.is_admin = true in addition to verified admin emails.
DROP POLICY IF EXISTS "Allow admins to insert designs" ON public.designs;
CREATE POLICY "Allow admins to insert designs"
ON public.designs
FOR INSERT
TO authenticated
WITH CHECK (
    COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true
    OR COALESCE(
        lower((select auth.jwt()) ->> 'email') = ANY (ARRAY[
            'admin@0machine.com',
            'anouarkharbache@gmail.com',
            'cooldelodxf@gmail.com',
            'jocasisto@gmail.com',
            'anwarreal120@gmail.com',
            'admin@cooldelo.com',
            'anouar@cooldelo.com',
            'anouar.kharbache@gmail.com'
        ]),
        false
    )
);

DROP POLICY IF EXISTS "Allow admins to update designs" ON public.designs;
CREATE POLICY "Allow admins to update designs"
ON public.designs
FOR UPDATE
TO authenticated
USING (
    COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true
    OR COALESCE(
        lower((select auth.jwt()) ->> 'email') = ANY (ARRAY[
            'admin@0machine.com',
            'anouarkharbache@gmail.com',
            'cooldelodxf@gmail.com',
            'jocasisto@gmail.com',
            'anwarreal120@gmail.com',
            'admin@cooldelo.com',
            'anouar@cooldelo.com',
            'anouar.kharbache@gmail.com'
        ]),
        false
    )
)
WITH CHECK (
    COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true
    OR COALESCE(
        lower((select auth.jwt()) ->> 'email') = ANY (ARRAY[
            'admin@0machine.com',
            'anouarkharbache@gmail.com',
            'cooldelodxf@gmail.com',
            'jocasisto@gmail.com',
            'anwarreal120@gmail.com',
            'admin@cooldelo.com',
            'anouar@cooldelo.com',
            'anouar.kharbache@gmail.com'
        ]),
        false
    )
);

DROP POLICY IF EXISTS "Allow admins to delete designs" ON public.designs;
CREATE POLICY "Allow admins to delete designs"
ON public.designs
FOR DELETE
TO authenticated
USING (
    COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true
    OR COALESCE(
        lower((select auth.jwt()) ->> 'email') = ANY (ARRAY[
            'admin@0machine.com',
            'anouarkharbache@gmail.com',
            'cooldelodxf@gmail.com',
            'jocasisto@gmail.com',
            'anwarreal120@gmail.com',
            'admin@cooldelo.com',
            'anouar@cooldelo.com',
            'anouar.kharbache@gmail.com'
        ]),
        false
    )
);

-- 4. Storage hardening DEFERRED:
-- Do NOT set storage.buckets.public = false for 'designs' in this migration, because AdminUploadScreen
-- may have saved public thumbnail paths into the same bucket. Audit live thumbnail_url values and
-- existing storage.objects policies first, then separate thumbnails before privatizing storage.
