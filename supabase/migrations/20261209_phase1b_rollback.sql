-- ============================================================================
-- 0Machine Phase 1B Complete Rollback Script (Parts A & B)
-- STATUS: STANDBY ROLLBACK SCRIPT — Restores exact pre-Phase-1B production state
--         (Note: If executing Part A rollback via Supabase MCP apply_migration /
--         execute_sql inside a transaction on low-row tables, omit CONCURRENTLY
--         and prepend `SET LOCAL lock_timeout = '2s';`).
-- ============================================================================

-- ============================================================================
-- PART A — NON-TRANSACTIONAL INDEX ROLLBACK (Run OUTSIDE BEGIN/COMMIT)
-- Restores the 3 dropped duplicate indexes first, then drops the 10 added indexes.
-- ============================================================================

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_settings_user_id
  ON public.user_settings USING btree (user_id);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ai_wallets_user_id
  ON public.ai_wallets USING btree (user_id);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_settings_stripe_customer
  ON public.user_settings USING btree (stripe_customer_id)
  WHERE (stripe_customer_id IS NOT NULL);

DROP INDEX CONCURRENTLY IF EXISTS public.idx_projects_user_id_updated_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_projects_client_id;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_project_time_logs_project_id_created_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_materials_user_id_name;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_clients_user_id_name;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_machine_profiles_user_id_name;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_invoices_user_id_created_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_user_downloads_user_id_downloaded_at;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_user_downloads_design_id;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_ai_generation_logs_user_id_created_at;


-- ============================================================================
-- PART B — TRANSACTIONAL RLS ROLLBACK (Run as an atomic BEGIN ... COMMIT block)
-- Restores all 32 RLS policies verbatim to their exact pre-Phase-1B pg_policies state.
-- ============================================================================

BEGIN;

ALTER POLICY "Users can view own ai_credit_transactions"
  ON public.ai_credit_transactions
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can view own ai_generation_logs"
  ON public.ai_generation_logs
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can view own ai_wallet"
  ON public.ai_wallets
  USING ((auth.uid() = user_id));

ALTER POLICY "Allow admin select"
  ON public.analytics_events
  USING (((auth.jwt() ->> 'email'::text) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text])));

ALTER POLICY "Allow admin manage blogs"
  ON public.blogs
  USING (COALESCE(((auth.jwt() ->> 'email'::text) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text])), false));

ALTER POLICY "Users can insert their own business settings"
  ON public.business_settings
  WITH CHECK ((auth.uid() = user_id));

ALTER POLICY "Users can update their own business settings"
  ON public.business_settings
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can view their own business settings"
  ON public.business_settings
  USING ((auth.uid() = user_id));

ALTER POLICY "clients_owner"
  ON public.clients
  USING ((auth.uid() = user_id));

ALTER POLICY "Allow admin read/write"
  ON public.contact_messages
  USING (COALESCE(((auth.jwt() ->> 'email'::text) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text])), false));

ALTER POLICY "Allow admins to delete designs"
  ON public.designs
  USING (COALESCE((lower((auth.jwt() ->> 'email'::text)) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text, 'anouar@cooldelo.com'::text, 'anouar.kharbache@gmail.com'::text])), false));

ALTER POLICY "Allow admins to insert designs"
  ON public.designs
  WITH CHECK (COALESCE((lower((auth.jwt() ->> 'email'::text)) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text, 'anouar@cooldelo.com'::text, 'anouar.kharbache@gmail.com'::text])), false));

ALTER POLICY "Allow admins to update designs"
  ON public.designs
  USING (COALESCE((lower((auth.jwt() ->> 'email'::text)) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text, 'anouar@cooldelo.com'::text, 'anouar.kharbache@gmail.com'::text])), false))
  WITH CHECK (COALESCE((lower((auth.jwt() ->> 'email'::text)) = ANY (ARRAY['admin@cooldelo.com'::text, 'anouarkharbache@gmail.com'::text, 'anouar@cooldelo.com'::text, 'anouar.kharbache@gmail.com'::text])), false));

ALTER POLICY "Users can delete their own invoices"
  ON public.invoices
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can insert their own invoices"
  ON public.invoices
  WITH CHECK ((auth.uid() = user_id));

ALTER POLICY "Users can update their own invoices"
  ON public.invoices
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can view their own invoices"
  ON public.invoices
  USING ((auth.uid() = user_id));

ALTER POLICY "machines_owner"
  ON public.machine_profiles
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can delete their own materials."
  ON public.materials
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can insert their own materials."
  ON public.materials
  WITH CHECK ((auth.uid() = user_id));

ALTER POLICY "Users can update their own materials."
  ON public.materials
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can view their own materials."
  ON public.materials
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can delete their own project time logs."
  ON public.project_time_logs
  USING (EXISTS (
    SELECT 1
    FROM public.projects
    WHERE projects.id = project_time_logs.project_id
      AND projects.user_id = auth.uid()
  ));

ALTER POLICY "Users can insert their own project time logs."
  ON public.project_time_logs
  WITH CHECK (EXISTS (
    SELECT 1
    FROM public.projects
    WHERE projects.id = project_time_logs.project_id
      AND projects.user_id = auth.uid()
  ));

ALTER POLICY "Users can update their own project time logs."
  ON public.project_time_logs
  USING (EXISTS (
    SELECT 1
    FROM public.projects
    WHERE projects.id = project_time_logs.project_id
      AND projects.user_id = auth.uid()
  ));

ALTER POLICY "Users can view their own project time logs."
  ON public.project_time_logs
  USING (EXISTS (
    SELECT 1
    FROM public.projects
    WHERE projects.id = project_time_logs.project_id
      AND projects.user_id = auth.uid()
  ));

ALTER POLICY "Users can delete their own projects."
  ON public.projects
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can insert their own projects."
  ON public.projects
  WITH CHECK ((auth.uid() = user_id));

ALTER POLICY "Users can update their own projects."
  ON public.projects
  USING ((auth.uid() = user_id));

ALTER POLICY "Users can view their own projects."
  ON public.projects
  USING ((auth.uid() = user_id));

ALTER POLICY "Allow users to log downloads"
  ON public.user_downloads
  WITH CHECK ((auth.uid() = user_id));

ALTER POLICY "Allow users to view their own downloads"
  ON public.user_downloads
  USING ((auth.uid() = user_id));

COMMIT;
