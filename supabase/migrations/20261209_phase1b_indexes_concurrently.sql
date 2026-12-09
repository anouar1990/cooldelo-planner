-- ============================================================================
-- 0Machine Phase 1B (Part 1 of 2): Foreign-Key & Duplicate Index Optimization
-- STATUS: REFERENCE NON-TRANSACTIONAL (CONCURRENTLY) SCRIPT — Production applied
--         on 2026-12-09T00:49:29Z via Supabase MCP migration 20261209004929
--         (see 20261209_phase1b_indexes.sql).
-- EXECUTION MODE: NON-TRANSACTIONAL (Run outside BEGIN/COMMIT because PostgreSQL
--                 forbids CREATE/DROP INDEX CONCURRENTLY inside transactions).
-- ROLLBACK FILE: 20261209_phase1b_rollback.sql (Part A)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- A. CREATE 10 MISSING FOREIGN-KEY & TENANT SORT INDEXES (CONCURRENTLY)
--    Each index places the FK column first so PostgreSQL uses it for BOTH:
--      (1) Referential integrity checks (ON DELETE CASCADE / SET NULL) & linter 0001
--      (2) Live multi-tenant application WHERE + ORDER BY queries without a Sort node
-- ----------------------------------------------------------------------------

-- 1. projects_user_id_fkey + useProjects() (.eq('user_id').order('updated_at', desc)) + enforce_project_limit() trigger
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_projects_user_id_updated_at
  ON public.projects USING btree (user_id, updated_at DESC);

-- 2. projects_client_id_fkey (ON DELETE SET NULL on public.clients)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_projects_client_id
  ON public.projects USING btree (client_id);

-- 3. project_time_logs_project_id_fkey (ON DELETE CASCADE) + getProjectTimeLogs() + RLS EXISTS subquery
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_project_time_logs_project_id_created_at
  ON public.project_time_logs USING btree (project_id, created_at ASC);

-- 4. materials_user_id_fkey + useMaterials() (.eq('user_id').order('name', asc))
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_materials_user_id_name
  ON public.materials USING btree (user_id, name ASC);

-- 5. clients_user_id_fkey + useClients() (.eq('user_id').order('name', asc))
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_clients_user_id_name
  ON public.clients USING btree (user_id, name ASC);

-- 6. machine_profiles_user_id_fkey + useMachineProfiles() (.eq('user_id').order('name', asc))
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_machine_profiles_user_id_name
  ON public.machine_profiles USING btree (user_id, name ASC);

-- 7. invoices_user_id_fkey + user invoice listing
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_invoices_user_id_created_at
  ON public.invoices USING btree (user_id, created_at DESC);

-- 8. user_downloads_user_id_fkey (verified column: downloaded_at)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_downloads_user_id_downloaded_at
  ON public.user_downloads USING btree (user_id, downloaded_at DESC);

-- 9. user_downloads_design_id_fkey (ON DELETE CASCADE when deleting a design asset)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_downloads_design_id
  ON public.user_downloads USING btree (design_id);

-- 10. ai_generation_logs_user_id_fkey + RLS "Users can view own ai_generation_logs"
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ai_generation_logs_user_id_created_at
  ON public.ai_generation_logs USING btree (user_id, created_at DESC);


-- ----------------------------------------------------------------------------
-- B. DROP 3 VERIFIED REDUNDANT DUPLICATE INDEXES (CONCURRENTLY)
--    Verified against pg_stat_user_indexes, pg_constraint, and PostgREST generic plans:
--    1. idx_user_settings_user_id: 100% covered by UNIQUE PRIMARY KEY user_settings_pkey (user_id).
--    2. idx_ai_wallets_user_id:    100% covered by UNIQUE PRIMARY KEY ai_wallets_pkey (user_id).
--    3. idx_user_settings_stripe_customer (partial WHERE stripe_customer_id IS NOT NULL):
--       DROPPED in favor of KEEPING full index idx_user_settings_stripe_cust (stripe_customer_id),
--       because PostgREST emits parameterized `WHERE stripe_customer_id = $1` without an explicit
--       `IS NOT NULL` predicate, which PostgreSQL predtest.c cannot prove matches a partial
--       `IS NOT NULL` index in cached generic prepared plans.
--    NOTE: idx_user_settings_stripe_sub and designs_tags_idx (GIN) are INTENTIONALLY RETAINED
--          because active code queries stripe_subscription_id and tags @> ARRAY['free'].
-- ----------------------------------------------------------------------------

DROP INDEX CONCURRENTLY IF EXISTS public.idx_user_settings_user_id;

DROP INDEX CONCURRENTLY IF EXISTS public.idx_ai_wallets_user_id;

DROP INDEX CONCURRENTLY IF EXISTS public.idx_user_settings_stripe_customer;
