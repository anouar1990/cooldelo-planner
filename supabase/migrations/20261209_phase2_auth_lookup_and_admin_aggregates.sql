-- ============================================================================
-- 0Machine Phase 2 (Step 2A): O(1) Auth Email Lookup & Exact AI Wallet Summary
-- APPLIED ON SUPABASE (`kfydsuuelaxaffntdjxh`) VIA `apply_migration`
-- ROLLBACK FILE: 20261209_phase2_auth_lookup_and_admin_aggregates_rollback.sql
-- NOTES:
--   1. Does NOT modify any AI Credit Gate 1 RPC or table contract, nor auth DDL.
--   2. Strictly restricted to `service_role` (REVOKE ALL FROM PUBLIC, anon, authenticated).
--   3. Leverages native GoTrue `users_email_partial_key` & `users_instance_id_email_idx`
--      B-tree indexes for true O(1) index scans even at 100,000+ users.
-- ============================================================================

BEGIN;

-- 1. O(1) Case-Insensitive User UUID Resolution by Email in auth.users
CREATE OR REPLACE FUNCTION public.resolve_auth_user_id_by_email(p_email text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
    v_clean_email text;
    v_user_id uuid;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required.';
    END IF;

    v_clean_email := lower(NULLIF(btrim(p_email), ''));
    IF v_clean_email IS NULL THEN
        RETURN NULL;
    END IF;

    -- Fast O(1) Unique Index scan via GoTrue's `users_email_partial_key`
    SELECT u.id
    INTO v_user_id
    FROM auth.users AS u
    WHERE u.email = v_clean_email
      AND u.is_sso_user = false
      AND u.deleted_at IS NULL
    LIMIT 1;

    -- Secondary O(1) Index scan via GoTrue's `users_instance_id_email_idx` (SSO / mixed-case)
    IF v_user_id IS NULL THEN
        SELECT u.id
        INTO v_user_id
        FROM auth.users AS u
        WHERE u.instance_id = '00000000-0000-0000-0000-000000000000'::uuid
          AND lower(u.email::text) = v_clean_email
          AND u.deleted_at IS NULL
        ORDER BY u.created_at ASC
        LIMIT 1;
    END IF;

    -- Ultimate fallback if a non-default instance_id ever exists
    IF v_user_id IS NULL THEN
        SELECT u.id
        INTO v_user_id
        FROM auth.users AS u
        WHERE lower(u.email::text) = v_clean_email
          AND u.deleted_at IS NULL
        ORDER BY u.created_at ASC
        LIMIT 1;
    END IF;

    RETURN v_user_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.resolve_auth_user_id_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_auth_user_id_by_email(text) TO service_role;


-- 2. Exact Aggregate AI Wallet Summary for Admin Console (Bypasses 1,000-row PostgREST cap)
CREATE OR REPLACE FUNCTION public.get_admin_ai_wallet_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    v_total_balance bigint;
    v_total_purchased bigint;
    v_total_used bigint;
    v_active_wallets bigint;
    v_manual_review_count bigint;
    v_inflight_debited_count bigint;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required.';
    END IF;

    SELECT
        COALESCE(SUM(w.balance), 0),
        COALESCE(SUM(w.lifetime_purchased), 0),
        COALESCE(SUM(w.lifetime_used), 0),
        COUNT(*)
    INTO
        v_total_balance,
        v_total_purchased,
        v_total_used,
        v_active_wallets
    FROM public.ai_wallets AS w;

    SELECT
        COUNT(*) FILTER (WHERE g.status = 'manual_review'),
        COUNT(*) FILTER (WHERE g.status = 'debited')
    INTO
        v_manual_review_count,
        v_inflight_debited_count
    FROM public.ai_generation_logs AS g;

    RETURN jsonb_build_object(
        'totalBalance', v_total_balance,
        'totalPurchased', v_total_purchased,
        'totalUsed', v_total_used,
        'activeWallets', v_active_wallets,
        'manualReviewCount', COALESCE(v_manual_review_count, 0),
        'inflightDebitedCount', COALESCE(v_inflight_debited_count, 0)
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_admin_ai_wallet_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_ai_wallet_summary() TO service_role;

COMMIT;
