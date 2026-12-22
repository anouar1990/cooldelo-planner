-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT USER APPROVAL
-- Target: COOLdelo planner (kfydsuuelaxaffntdjxh) — NOT EXECUTED BY ANTIGRAVITY
--
-- Purpose:
--   1. Replace spoofable public.is_email_verified() (which previously trusted user-writable
--      auth.jwt() -> 'user_metadata' ->> 'email_verified' and lacked SET search_path) with a
--      strict SECURITY DEFINER function checking immutable auth.users.email_confirmed_at.
--   2. Revoke direct EXECUTE on trigger-only SECURITY DEFINER functions
--      public.enforce_project_limit() and public.increment_unbilled_invoices() from
--      PUBLIC, anon, and authenticated (Postgres triggers still execute them internally).
--   3. Harden search_path on public.increment_download_count(uuid) while preserving
--      authenticated EXECUTE required by client download counting.
--
-- Note: Review existing parallel permissive policies on projects/materials/clients/
-- machine_profiles/invoices separately before enforcing email verification as RESTRICTIVE.

BEGIN;

CREATE OR REPLACE FUNCTION public.is_email_verified()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_email_verified() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_email_verified() TO authenticated, service_role;

DO $$
BEGIN
  IF to_regprocedure('public.enforce_project_limit()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.enforce_project_limit() FROM PUBLIC, anon, authenticated;
  END IF;

  IF to_regprocedure('public.increment_unbilled_invoices()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.increment_unbilled_invoices() FROM PUBLIC, anon, authenticated;
  END IF;

  IF to_regprocedure('public.increment_download_count(uuid)') IS NOT NULL THEN
    ALTER FUNCTION public.increment_download_count(uuid) SET search_path = '';
    REVOKE ALL ON FUNCTION public.increment_download_count(uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.increment_download_count(uuid) TO authenticated, service_role;
  END IF;
END;
$$;

COMMIT;
