-- ============================================================================
-- STAGING ONLY — Target: 0machine-staging (aokqgkwlbnxclrnawtja)
-- S02 (Step 3): Add Production-Parity Columns to public.designs Before Step 14
-- ============================================================================
DO $$
BEGIN
  IF to_regclass('public.designs') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: public.designs must exist before S02.';
  END IF;
END $$;

ALTER TABLE public.designs
  ADD COLUMN IF NOT EXISTS file_id text,
  ADD COLUMN IF NOT EXISTS file_size bigint;

DROP TRIGGER IF EXISTS set_designs_updated_at ON public.designs;
CREATE TRIGGER set_designs_updated_at
  BEFORE UPDATE ON public.designs
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
