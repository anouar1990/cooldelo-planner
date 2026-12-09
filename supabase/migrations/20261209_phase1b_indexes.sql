-- ============================================================================
-- 0Machine Phase 1B (Part 1 of 2 — Applied via Supabase MCP apply_migration)
-- MIGRATION VERSION: 20261209004929 (name: 20261209_phase1b_indexes)
-- STATUS: APPLIED ON 2026-12-09T00:49:29Z (Approved transactional execution via
--         Supabase MCP on 0-row FK target tables and 6–11 row duplicate-drop tables;
--         see 20261209_phase1b_indexes_concurrently.sql for non-transactional reference
--         and 20261209_phase1b_rollback.sql for rollback).
-- ============================================================================

SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';

-- A. CREATE 10 MISSING FOREIGN-KEY & TENANT SORT INDEXES
CREATE INDEX IF NOT EXISTS idx_projects_user_id_updated_at
  ON public.projects USING btree (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_client_id
  ON public.projects USING btree (client_id);

CREATE INDEX IF NOT EXISTS idx_project_time_logs_project_id_created_at
  ON public.project_time_logs USING btree (project_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_materials_user_id_name
  ON public.materials USING btree (user_id, name ASC);

CREATE INDEX IF NOT EXISTS idx_clients_user_id_name
  ON public.clients USING btree (user_id, name ASC);

CREATE INDEX IF NOT EXISTS idx_machine_profiles_user_id_name
  ON public.machine_profiles USING btree (user_id, name ASC);

CREATE INDEX IF NOT EXISTS idx_invoices_user_id_created_at
  ON public.invoices USING btree (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_downloads_user_id_downloaded_at
  ON public.user_downloads USING btree (user_id, downloaded_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_downloads_design_id
  ON public.user_downloads USING btree (design_id);

CREATE INDEX IF NOT EXISTS idx_ai_generation_logs_user_id_created_at
  ON public.ai_generation_logs USING btree (user_id, created_at DESC);

-- B. DROP 3 VERIFIED REDUNDANT DUPLICATE INDEXES
DROP INDEX IF EXISTS public.idx_user_settings_user_id;
DROP INDEX IF EXISTS public.idx_ai_wallets_user_id;
DROP INDEX IF EXISTS public.idx_user_settings_stripe_customer;
