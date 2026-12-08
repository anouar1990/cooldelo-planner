-- Supabase Security Advisors Hardening & 3 Free Commercial Design Samples Seed

-- 1. Drop obsolete SECURITY DEFINER view exposing auth.users (replaced by /api/admin/console)
DROP VIEW IF EXISTS public.admin_user_subscriptions;

-- 2. Pin immutable search_path on public trigger functions
ALTER FUNCTION public.handle_updated_at() SET search_path = public;
ALTER FUNCTION public.handle_new_user() SET search_path = public;
ALTER FUNCTION public.increment_unbilled_invoices() SET search_path = public;
ALTER FUNCTION public.enforce_project_limit() SET search_path = public;

-- 3. Convert billing column guard triggers to SECURITY INVOKER with immutable search_path
CREATE OR REPLACE FUNCTION public.protect_user_billing_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND session_user NOT IN ('postgres', 'supabase_admin') THEN
        IF (NEW.plan IS DISTINCT FROM OLD.plan) OR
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
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND session_user NOT IN ('postgres', 'supabase_admin') THEN
        NEW.plan := 'free';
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

-- 4. Restrict EXECUTE on remaining SECURITY DEFINER functions
REVOKE EXECUTE ON FUNCTION public.get_db_size() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_db_size() TO service_role;

REVOKE EXECUTE ON FUNCTION public.get_or_create_ai_wallet(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_ai_wallet(uuid) TO service_role;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO postgres, service_role, supabase_auth_admin;

REVOKE EXECUTE ON FUNCTION public.enforce_project_limit() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enforce_project_limit() TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.increment_unbilled_invoices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_unbilled_invoices() TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.increment_download_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_download_count(uuid) TO authenticated, service_role;

-- 5. Harden user_settings RLS policies (TO authenticated + WITH CHECK on UPDATE)
DROP POLICY IF EXISTS "Users can view their own settings." ON public.user_settings;
CREATE POLICY "Users can view their own settings."
  ON public.user_settings
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert their own settings." ON public.user_settings;
CREATE POLICY "Users can insert their own settings."
  ON public.user_settings
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update their own settings." ON public.user_settings;
CREATE POLICY "Users can update their own settings."
  ON public.user_settings
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- 6. Seed 3 diverse commercial design packs as FREE SAMPLES ('free' tag)
UPDATE public.designs
SET tags = array_append(array_remove(COALESCE(tags, '{}'::text[]), 'free'), 'free'),
    updated_at = now()
WHERE id IN (
  '63ea7009-ea51-4a3c-8256-1c1b9ed8cdf9',
  '2b6a260d-e6a3-4684-9c72-ab7a87ef0ccb',
  '2ffe9134-a939-4439-a542-34c2e493a0fb'
);
