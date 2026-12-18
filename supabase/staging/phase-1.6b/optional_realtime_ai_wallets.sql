-- OPTIONAL — DO NOT INCLUDE IN MANDATORY 15-STEP SEQUENCE WITHOUT EXPLICIT APPROVAL
-- Enables postgres_changes realtime balance pushes for lasercut-planner/src/hooks/useAiWallet.ts
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE 'Publication supabase_realtime does not exist; skipping.';
    RETURN;
  END IF;

  IF to_regclass('public.ai_wallets') IS NULL THEN
    RAISE EXCEPTION 'Table public.ai_wallets does not exist; cannot add to supabase_realtime.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'ai_wallets'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.ai_wallets';
  END IF;
END $$;
