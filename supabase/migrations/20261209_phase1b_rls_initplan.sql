-- ============================================================================
-- 0Machine Phase 1B (Part 2 of 2): 32 RLS Policy InitPlan Optimizations
-- MIGRATION VERSION: 20261209005033 (name: 20261209_phase1b_rls_initplan)
-- STATUS: APPLIED ON 2026-12-09T00:50:33Z via Supabase MCP apply_migration
-- EXECUTION MODE: ATOMIC TRANSACTION (BEGIN ... COMMIT)
-- PURPOSE: Wrap bare auth.uid() and auth.jwt() calls in scalar subqueries
--          `(select auth.uid())` / `(select auth.jwt())` across all 32 policies
--          flagged by Supabase linter 0003_auth_rls_initplan so PostgreSQL
--          caches JWT claim evaluation once per query via an InitPlan instead
--          of re-evaluating per scanned row. Zero authorization semantics changed.
-- ROLLBACK FILE: 20261209_phase1b_rollback.sql (Part B)
-- ============================================================================

BEGIN;

-- 1. public.ai_credit_transactions (1 policy)
ALTER POLICY "Users can view own ai_credit_transactions"
  ON public.ai_credit_transactions
  USING (((select auth.uid()) = user_id));

-- 2. public.ai_generation_logs (1 policy)
ALTER POLICY "Users can view own ai_generation_logs"
  ON public.ai_generation_logs
  USING (((select auth.uid()) = user_id));

-- 3. public.ai_wallets (1 policy)
ALTER POLICY "Users can view own ai_wallet"
  ON public.ai_wallets
  USING (((select auth.uid()) = user_id));

-- 4. public.analytics_events (1 policy)
ALTER POLICY "Allow admin select"
  ON public.analytics_events
  USING ((((select auth.jwt()) ->> 'email'::text) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text])));

-- 5. public.blogs (1 policy — FOR ALL, polwithcheck IS NULL so USING governs both read & write)
ALTER POLICY "Allow admin manage blogs"
  ON public.blogs
  USING (COALESCE((((select auth.jwt()) ->> 'email'::text) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text])), false));

-- 6–8. public.business_settings (3 policies)
ALTER POLICY "Users can insert their own business settings"
  ON public.business_settings
  WITH CHECK (((select auth.uid()) = user_id));

ALTER POLICY "Users can update their own business settings"
  ON public.business_settings
  USING (((select auth.uid()) = user_id));

ALTER POLICY "Users can view their own business settings"
  ON public.business_settings
  USING (((select auth.uid()) = user_id));

-- 9. public.clients (1 policy — FOR ALL)
ALTER POLICY "clients_owner"
  ON public.clients
  USING (((select auth.uid()) = user_id));

-- 10. public.contact_messages (1 policy — FOR ALL)
ALTER POLICY "Allow admin read/write"
  ON public.contact_messages
  USING (COALESCE((((select auth.jwt()) ->> 'email'::text) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text])), false));

-- 11–13. public.designs (3 policies)
ALTER POLICY "Allow admins to delete designs"
  ON public.designs
  USING (COALESCE((lower(((select auth.jwt()) ->> 'email'::text)) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text, 'anouar@cooldelo.com'::text, 'anouar.kharbache@gmail.com'::text])), false));

ALTER POLICY "Allow admins to insert designs"
  ON public.designs
  WITH CHECK (COALESCE((lower(((select auth.jwt()) ->> 'email'::text)) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text, 'anouar@cooldelo.com'::text, 'anouar.kharbache@gmail.com'::text])), false));

ALTER POLICY "Allow admins to update designs"
  ON public.designs
  USING (COALESCE((lower(((select auth.jwt()) ->> 'email'::text)) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text, 'anouar@cooldelo.com'::text, 'anouar.kharbache@gmail.com'::text])), false))
  WITH CHECK (COALESCE((lower(((select auth.jwt()) ->> 'email'::text)) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text, 'anouar@cooldelo.com'::text, 'anouar.kharbache@gmail.com'::text])), false));

-- 14–17. public.invoices (4 policies)
ALTER POLICY "Users can delete their own invoices"
  ON public.invoices
  USING (((select auth.uid()) = user_id));

ALTER POLICY "Users can insert their own invoices"
  ON public.invoices
  WITH CHECK (((select auth.uid()) = user_id));

ALTER POLICY "Users can update their own invoices"
  ON public.invoices
  USING (((select auth.uid()) = user_id));

ALTER POLICY "Users can view their own invoices"
  ON public.invoices
  USING (((select auth.uid()) = user_id));

-- 18. public.machine_profiles (1 policy — FOR ALL)
ALTER POLICY "machines_owner"
  ON public.machine_profiles
  USING (((select auth.uid()) = user_id));

-- 19–22. public.materials (4 policies)
ALTER POLICY "Users can delete their own materials."
  ON public.materials
  USING (((select auth.uid()) = user_id));

ALTER POLICY "Users can insert their own materials."
  ON public.materials
  WITH CHECK (((select auth.uid()) = user_id));

ALTER POLICY "Users can update their own materials."
  ON public.materials
  USING (((select auth.uid()) = user_id));

ALTER POLICY "Users can view their own materials."
  ON public.materials
  USING (((select auth.uid()) = user_id));

-- 23–26. public.project_time_logs (4 policies)
ALTER POLICY "Users can delete their own project time logs."
  ON public.project_time_logs
  USING (EXISTS (
    SELECT 1
    FROM public.projects
    WHERE projects.id = project_time_logs.project_id
      AND projects.user_id = (select auth.uid())
  ));

ALTER POLICY "Users can insert their own project time logs."
  ON public.project_time_logs
  WITH CHECK (EXISTS (
    SELECT 1
    FROM public.projects
    WHERE projects.id = project_time_logs.project_id
      AND projects.user_id = (select auth.uid())
  ));

ALTER POLICY "Users can update their own project time logs."
  ON public.project_time_logs
  USING (EXISTS (
    SELECT 1
    FROM public.projects
    WHERE projects.id = project_time_logs.project_id
      AND projects.user_id = (select auth.uid())
  ));

ALTER POLICY "Users can view their own project time logs."
  ON public.project_time_logs
  USING (EXISTS (
    SELECT 1
    FROM public.projects
    WHERE projects.id = project_time_logs.project_id
      AND projects.user_id = (select auth.uid())
  ));

-- 27–30. public.projects (4 policies)
ALTER POLICY "Users can delete their own projects."
  ON public.projects
  USING (((select auth.uid()) = user_id));

ALTER POLICY "Users can insert their own projects."
  ON public.projects
  WITH CHECK (((select auth.uid()) = user_id));

ALTER POLICY "Users can update their own projects."
  ON public.projects
  USING (((select auth.uid()) = user_id));

ALTER POLICY "Users can view their own projects."
  ON public.projects
  USING (((select auth.uid()) = user_id));

-- 31–32. public.user_downloads (2 policies)
ALTER POLICY "Allow users to log downloads"
  ON public.user_downloads
  WITH CHECK (((select auth.uid()) = user_id));

ALTER POLICY "Allow users to view their own downloads"
  ON public.user_downloads
  USING (((select auth.uid()) = user_id));

COMMIT;
