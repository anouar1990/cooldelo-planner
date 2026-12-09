-- ============================================================================
-- 0Machine Phase 2 (Step 2A) Rollback Script
-- Restores exact pre-Phase-2 database function state without touching any tables.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.get_admin_ai_wallet_summary();
DROP FUNCTION IF EXISTS public.resolve_auth_user_id_by_email(text);

COMMIT;
