-- ============================================================================
-- STAGING ONLY — Target: 0machine-staging (aokqgkwlbnxclrnawtja)
-- S03 (Step 10): Security Advisors Hardening, Least-Privilege 8-Priv Revokes,
--                InitPlan RLS Upgrades (MUST run AFTER Step 9 Gate 1!)
-- ============================================================================
DO $$
BEGIN
  IF to_regclass('public.ai_generation_logs') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: Gate 1 (ai_generation_logs) MUST run BEFORE S03.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = to_regclass('public.user_settings')
      AND tgname = 'trg_protect_user_billing_fields' AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = to_regclass('public.user_settings')
      AND tgname = 'trg_protect_user_billing_insert' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Preflight failed: Step 6 billing protection triggers missing on public.user_settings.';
  END IF;
END $$;

-- 1. Harden billing protection triggers (SECURITY INVOKER, pinned search_path, fail-closed, includes billing_cycle)
CREATE OR REPLACE FUNCTION public.protect_user_billing_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
     AND session_user NOT IN ('postgres', 'supabase_admin') THEN
    IF (NEW.plan IS DISTINCT FROM OLD.plan) OR
       (NEW.billing_cycle IS DISTINCT FROM OLD.billing_cycle) OR
       (NEW.subscription_status IS DISTINCT FROM OLD.subscription_status) OR
       (NEW.stripe_subscription_id IS DISTINCT FROM OLD.stripe_subscription_id) OR
       (NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id) OR
       (NEW.current_period_end IS DISTINCT FROM OLD.current_period_end) OR
       (NEW.cancel_at_period_end IS DISTINCT FROM OLD.cancel_at_period_end) OR
       (NEW.subscription_price_id IS DISTINCT FROM OLD.subscription_price_id) THEN
      RAISE EXCEPTION 'Unauthorized: Subscription and billing entitlement fields can only be modified by the verified billing service.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_user_billing_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
     AND session_user NOT IN ('postgres', 'supabase_admin') THEN
    NEW.plan := 'free';
    NEW.billing_cycle := 'monthly';
    NEW.subscription_status := 'free';
    NEW.stripe_subscription_id := NULL;
    NEW.stripe_customer_id := NULL;
    NEW.subscription_price_id := NULL;
    NEW.current_period_end := NULL;
    NEW.cancel_at_period_end := false;
  END IF;
  RETURN NEW;
END;
$$;

-- 2. Pin search_path on update_ai_conversation_timestamp() from Step 4
DO $$
BEGIN
  IF to_regprocedure('public.update_ai_conversation_timestamp()') IS NOT NULL THEN
    ALTER FUNCTION public.update_ai_conversation_timestamp() SET search_path = public;
    REVOKE ALL ON FUNCTION public.update_ai_conversation_timestamp() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.update_ai_conversation_timestamp() TO authenticated, service_role;
  END IF;
END $$;

-- 3. Restrict SECURITY DEFINER RPCs to service_role (zero authenticated callers verified in both repos)
REVOKE ALL ON FUNCTION public.get_db_size() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_db_size() TO service_role;

REVOKE ALL ON FUNCTION public.get_or_create_ai_wallet(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_ai_wallet(uuid) TO service_role;

-- 4. Least-privilege table GRANTs (revokes TRUNCATE/REFERENCES/TRIGGER/MAINTAIN from PUBLIC, anon, authenticated, service_role)
REVOKE ALL ON TABLE public.stripe_webhook_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.stripe_webhook_events TO service_role;

REVOKE ALL ON TABLE public.ai_wallets FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.ai_wallets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_wallets TO service_role;

REVOKE ALL ON TABLE public.ai_credit_transactions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.ai_credit_transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_credit_transactions TO service_role;

REVOKE ALL ON TABLE public.user_downloads FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.user_downloads TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_downloads TO service_role;

DO $$
BEGIN
  IF to_regclass('public.ai_conversations') IS NOT NULL THEN
    REVOKE ALL ON TABLE public.ai_conversations FROM PUBLIC, anon, authenticated, service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_conversations TO authenticated, service_role;
    REVOKE ALL ON TABLE public.ai_messages FROM PUBLIC, anon, authenticated, service_role;
    GRANT SELECT, INSERT, DELETE ON TABLE public.ai_messages TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_messages TO service_role;
    REVOKE ALL ON TABLE public.ai_usage FROM PUBLIC, anon, authenticated, service_role;
    GRANT SELECT ON TABLE public.ai_usage TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_usage TO service_role;
  END IF;
END $$;

-- 5. Upgrade RLS policies from Steps 2/4/5/9 to InitPlan (select auth.uid()) + WITH CHECK
ALTER POLICY "Users can view own ai_wallet" ON public.ai_wallets USING ((select auth.uid()) = user_id);
ALTER POLICY "Users can view own ai_credit_transactions" ON public.ai_credit_transactions USING ((select auth.uid()) = user_id);
ALTER POLICY "Users can view own ai_generation_logs" ON public.ai_generation_logs USING ((select auth.uid()) = user_id);
ALTER POLICY "Allow users to view their own downloads" ON public.user_downloads USING ((select auth.uid()) = user_id);
ALTER POLICY "Allow users to log downloads" ON public.user_downloads WITH CHECK ((select auth.uid()) = user_id);

DO $$
BEGIN
  IF to_regclass('public.ai_conversations') IS NOT NULL THEN
    ALTER POLICY "Users can read own conversations" ON public.ai_conversations USING ((select auth.uid()) = user_id);
    ALTER POLICY "Users can insert own conversations" ON public.ai_conversations WITH CHECK ((select auth.uid()) = user_id);
    ALTER POLICY "Users can update own conversations" ON public.ai_conversations USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
    ALTER POLICY "Users can delete own conversations" ON public.ai_conversations USING ((select auth.uid()) = user_id);
    ALTER POLICY "Users can read own messages" ON public.ai_messages USING ((select auth.uid()) = user_id);
    ALTER POLICY "Users can insert own messages" ON public.ai_messages WITH CHECK ((select auth.uid()) = user_id);
    ALTER POLICY "Users can delete own messages" ON public.ai_messages USING ((select auth.uid()) = user_id);
    ALTER POLICY "Users can read own usage" ON public.ai_usage USING ((select auth.uid()) = user_id);
  END IF;
END $$;
