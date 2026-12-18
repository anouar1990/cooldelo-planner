-- ============================================================================
-- STAGING ONLY — Target: 0machine-staging (aokqgkwlbnxclrnawtja)
-- Consolidated Read-Only Security Postflight (PG 17.12, 8-Privilege Matrix)
-- ============================================================================
DO $$
DECLARE
  v_bad text;
  v_designs_oid oid;
  v_user_settings_oid oid;
  v_auth_users_oid oid;
  v_storage_objects_oid oid;
  v_fn_handle_new_user oid;
  v_fn_billing_ins oid;
  v_fn_billing_upd oid;
  v_fn_conv_ts oid;
BEGIN
  SET LOCAL search_path = public;

  -- 1. Exact 22 public tables + RLS ON + FORCE RLS on ai_generation_logs + 0 sequences
  WITH expected_tables(tbl, req_force) AS (
    VALUES
      ('clients',false),('projects',false),('project_time_logs',false),('materials',false),
      ('machine_profiles',false),('business_settings',false),('user_settings',false),('invoices',false),
      ('blogs',false),('contact_messages',false),('analytics_events',false),('designs',false),
      ('user_downloads',false),('ai_conversations',false),('ai_messages',false),('ai_usage',false),
      ('ai_wallets',false),('ai_credit_transactions',false),('stripe_webhook_events',false),
      ('ai_generation_logs',true),('payment_gateways',false),('payment_webhook_events',false)
  )
  SELECT COALESCE(
    (SELECT 'missing_or_rls:' || e.tbl FROM expected_tables e
     LEFT JOIN pg_class c ON c.relname = e.tbl AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
     WHERE c.oid IS NULL OR NOT c.relrowsecurity OR (c.relforcerowsecurity IS DISTINCT FROM e.req_force) LIMIT 1),
    (SELECT 'unexpected_table:' || t.tablename FROM pg_tables t
     WHERE t.schemaname = 'public' AND NOT EXISTS (SELECT 1 FROM expected_tables e WHERE e.tbl = t.tablename) LIMIT 1),
    (SELECT 'unexpected_sequence:' || s.sequencename FROM pg_sequences s WHERE s.schemaname = 'public' LIMIT 1)
  ) INTO v_bad;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'POSTFLIGHT FAIL [1]: %', v_bad; END IF;

  -- Safe OID resolution AFTER table existence check
  v_designs_oid := to_regclass('public.designs');
  v_user_settings_oid := to_regclass('public.user_settings');
  v_auth_users_oid := to_regclass('auth.users');
  v_storage_objects_oid := to_regclass('storage.objects');
  IF v_designs_oid IS NULL OR v_user_settings_oid IS NULL OR v_auth_users_oid IS NULL OR v_storage_objects_oid IS NULL THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [1-oid]: required relation OID missing';
  END IF;

  -- 2a. Base & explicit table ACLs via acldefault('r', relowner) + zero non-designs attacl
  SELECT COALESCE(
    (SELECT 'public_or_grantable_base_acl:' || c.relname
     FROM pg_class c
     CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
       AND (a.grantee = 0 OR (a.grantee <> c.relowner AND a.is_grantable))
     LIMIT 1),
    (SELECT 'unexpected_default_null_relacl:' || c.relname
     FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relacl IS NULL
     LIMIT 1),
    (SELECT 'unexpected_attacl:' || c.relname || '.' || att.attname
     FROM pg_class c
     JOIN pg_attribute att ON att.attrelid = c.oid AND att.attnum > 0 AND NOT att.attisdropped
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
       AND c.oid <> v_designs_oid AND att.attacl IS NOT NULL
     LIMIT 1)
  ) INTO v_bad;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'POSTFLIGHT FAIL [2a-acl]: %', v_bad; END IF;

  -- 2b. Effective privileges across ALL 8 PostgreSQL 17 table privileges (incl. MAINTAIN)
  WITH expected_privs(tbl, anon_p, auth_p, svc_p) AS (
    VALUES
      ('clients',                ARRAY[]::text[], ARRAY['SELECT','INSERT','UPDATE','DELETE'], ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('projects',               ARRAY[]::text[], ARRAY['SELECT','INSERT','UPDATE','DELETE'], ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('project_time_logs',      ARRAY[]::text[], ARRAY['SELECT','INSERT','UPDATE','DELETE'], ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('materials',              ARRAY[]::text[], ARRAY['SELECT','INSERT','UPDATE','DELETE'], ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('machine_profiles',       ARRAY[]::text[], ARRAY['SELECT','INSERT','UPDATE','DELETE'], ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('business_settings',      ARRAY[]::text[], ARRAY['SELECT','INSERT','UPDATE','DELETE'], ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('invoices',               ARRAY[]::text[], ARRAY['SELECT','INSERT','UPDATE','DELETE'], ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('user_settings',          ARRAY[]::text[], ARRAY['SELECT','INSERT','UPDATE'],          ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('designs',                ARRAY[]::text[], ARRAY['INSERT','UPDATE','DELETE'],          ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('user_downloads',         ARRAY[]::text[], ARRAY['SELECT','INSERT'],                   ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('ai_wallets',             ARRAY[]::text[], ARRAY['SELECT'],                            ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('ai_credit_transactions', ARRAY[]::text[], ARRAY['SELECT'],                            ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('ai_generation_logs',     ARRAY[]::text[], ARRAY['SELECT'],                            ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('stripe_webhook_events',  ARRAY[]::text[], ARRAY[]::text[],                            ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('payment_gateways',       ARRAY[]::text[], ARRAY[]::text[],                            ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('payment_webhook_events', ARRAY[]::text[], ARRAY[]::text[],                            ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('blogs',                  ARRAY['SELECT'], ARRAY['SELECT','INSERT','UPDATE','DELETE'], ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('contact_messages',       ARRAY['INSERT'], ARRAY['SELECT','INSERT','UPDATE','DELETE'], ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('analytics_events',       ARRAY['INSERT'], ARRAY['SELECT','INSERT'],                   ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('ai_conversations',       ARRAY[]::text[], ARRAY['SELECT','INSERT','UPDATE','DELETE'], ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('ai_messages',            ARRAY[]::text[], ARRAY['SELECT','INSERT','DELETE'],          ARRAY['SELECT','INSERT','UPDATE','DELETE']),
      ('ai_usage',               ARRAY[]::text[], ARRAY['SELECT'],                            ARRAY['SELECT','INSERT','UPDATE','DELETE'])
  ),
  all_privs(p) AS (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN'))
  SELECT e.tbl || ':' || ap.p INTO v_bad
  FROM expected_privs e
  JOIN pg_class c ON c.relnamespace = 'public'::regnamespace AND c.relname = e.tbl AND c.relkind = 'r'
  CROSS JOIN all_privs ap
  WHERE (has_table_privilege('anon'::regrole, c.oid, ap.p) IS DISTINCT FROM (ap.p = ANY(e.anon_p)))
     OR (has_table_privilege('authenticated'::regrole, c.oid, ap.p) IS DISTINCT FROM (ap.p = ANY(e.auth_p)))
     OR (has_table_privilege('service_role'::regrole, c.oid, ap.p) IS DISTINCT FROM (ap.p = ANY(e.svc_p)))
  LIMIT 1;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'POSTFLIGHT FAIL [2b-effective-priv]: %', v_bad; END IF;

  -- 2c. public.designs exact 13-column schema + attacl + all 4 column privilege types
  IF (SELECT count(*) FROM pg_attribute WHERE attrelid = v_designs_oid AND attnum > 0 AND NOT attisdropped) <> 13
     OR (SELECT count(*) FROM pg_attribute WHERE attrelid = v_designs_oid AND attnum > 0 AND NOT attisdropped
         AND attname IN ('id','title','description','category','tags','thumbnail_url','file_url',
                         'file_type','file_id','file_size','downloads_count','created_at','updated_at')) <> 13 THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [2c-schema]: public.designs 13-column schema mismatch';
  END IF;

  SELECT att.attname INTO v_bad
  FROM pg_attribute att
  WHERE att.attrelid = v_designs_oid AND att.attnum > 0 AND NOT att.attisdropped
    AND (
      (att.attname = 'file_url' AND att.attacl IS NOT NULL)
      OR (att.attname <> 'file_url' AND (
           att.attacl IS NULL
           OR (SELECT count(*) FROM aclexplode(att.attacl)) <> 1
           OR NOT EXISTS (
                SELECT 1 FROM aclexplode(att.attacl) a
                WHERE a.grantee = 'authenticated'::regrole AND a.privilege_type = 'SELECT' AND NOT a.is_grantable
              )
         ))
      OR has_column_privilege('anon'::regrole, v_designs_oid, att.attnum, 'SELECT')
      OR has_column_privilege('anon'::regrole, v_designs_oid, att.attnum, 'INSERT')
      OR has_column_privilege('anon'::regrole, v_designs_oid, att.attnum, 'UPDATE')
      OR has_column_privilege('anon'::regrole, v_designs_oid, att.attnum, 'REFERENCES')
      OR (has_column_privilege('authenticated'::regrole, v_designs_oid, att.attnum, 'SELECT') IS DISTINCT FROM (att.attname <> 'file_url'))
      OR NOT has_column_privilege('authenticated'::regrole, v_designs_oid, att.attnum, 'INSERT')
      OR NOT has_column_privilege('authenticated'::regrole, v_designs_oid, att.attnum, 'UPDATE')
      OR has_column_privilege('authenticated'::regrole, v_designs_oid, att.attnum, 'REFERENCES')
      OR NOT has_column_privilege('service_role'::regrole, v_designs_oid, att.attnum, 'SELECT')
      OR NOT has_column_privilege('service_role'::regrole, v_designs_oid, att.attnum, 'INSERT')
      OR NOT has_column_privilege('service_role'::regrole, v_designs_oid, att.attnum, 'UPDATE')
      OR has_column_privilege('service_role'::regrole, v_designs_oid, att.attnum, 'REFERENCES')
    )
  LIMIT 1;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'POSTFLIGHT FAIL [2c-designs-col-acl]: %', v_bad; END IF;

  -- 3. All 59 public RLS policies (zero TO PUBLIC, zero permissive overlap, P10-2 fixed proj_rx)
  SELECT pol.schemaname || '.' || pol.tablename || ':' || pol.policyname INTO v_bad
  FROM pg_policies pol WHERE pol.schemaname IN ('public','storage') AND 'public'::name = ANY(pol.roles) LIMIT 1;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'POSTFLIGHT FAIL [3a-public-policy]: %', v_bad; END IF;

  WITH expanded AS (
    SELECT pol.tablename, c_exp AS cmd_eff, r_exp AS role_eff
    FROM pg_policies pol,
         LATERAL unnest(CASE WHEN pol.cmd = 'ALL' THEN ARRAY['SELECT','INSERT','UPDATE','DELETE'] ELSE ARRAY[pol.cmd] END) AS c_exp,
         LATERAL unnest(CASE WHEN 'public'::name = ANY(pol.roles) THEN ARRAY['anon','authenticated']::name[] ELSE pol.roles END) AS r_exp
    WHERE pol.schemaname = 'public' AND pol.permissive = 'PERMISSIVE'
  )
  SELECT tablename || ':' || cmd_eff || ':' || role_eff INTO v_bad
  FROM expanded GROUP BY tablename, cmd_eff, role_eff HAVING count(*) > 1 LIMIT 1;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'POSTFLIGHT FAIL [3b-overlap]: %', v_bad; END IF;

  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') <> 59 THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [3c-count]: expected 59 policies in public, found %',
      (SELECT count(*) FROM pg_policies WHERE schemaname = 'public');
  END IF;

  WITH rx AS (
    SELECT
      '^\(\( SELECT auth\.uid\(\)( AS uid)?\) = user_id\)$' AS owner_rx,
      '^\(\( SELECT auth\.uid\(\)( AS uid)?\) IS NOT NULL\)$' AS uid_nn_rx,
      '^\(?EXISTS \( SELECT 1 FROM (public\.)?projects WHERE \(\(projects\.id = project_time_logs\.project_id\) AND \(projects\.user_id = \( SELECT auth\.uid\(\)( AS uid)?\)\)\)\)\)?$' AS proj_rx,
      '^\(COALESCE\(\(+\( SELECT auth\.jwt\(\)( AS jwt)?\) -> ''app_metadata''::text\) ->> ''is_admin''::text\)+::boolean, false\) = true\)$' AS admin_rx,
      '^\(\(COALESCE\(\(+\( SELECT auth\.jwt\(\)( AS jwt)?\) -> ''app_metadata''::text\) ->> ''is_admin''::text\)+::boolean, false\) = true\) OR COALESCE\(\(lower\(\(+\( SELECT auth\.jwt\(\)( AS jwt)?\) ->> ''email''::text\)+?\) = ANY \(ARRAY\[''admin@0machine\.com''::text, ''anouarkharbache@gmail\.com''::text, ''cooldelodxf@gmail\.com''::text, ''jocasisto@gmail\.com''::text, ''anwarreal120@gmail\.com''::text, ''admin@cooldelo\.com''::text, ''anouar@cooldelo\.com''::text, ''anouar\.kharbache@gmail\.com''::text\]\)\), false\)\)$' AS designs_admin_rx
  ),
  expected_pub_pols(tbl, pname, pcmd, proles, q_kind, c_kind) AS (
    VALUES
      ('clients','clients_owner','ALL',ARRAY['authenticated']::name[],'owner','owner'),
      ('projects','Users can view their own projects.','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('projects','Users can insert their own projects.','INSERT',ARRAY['authenticated']::name[],'none','owner'),
      ('projects','Users can update their own projects.','UPDATE',ARRAY['authenticated']::name[],'owner','owner'),
      ('projects','Users can delete their own projects.','DELETE',ARRAY['authenticated']::name[],'owner','none'),
      ('project_time_logs','Users can view their own project time logs.','SELECT',ARRAY['authenticated']::name[],'proj_exists','none'),
      ('project_time_logs','Users can insert their own project time logs.','INSERT',ARRAY['authenticated']::name[],'none','proj_exists'),
      ('project_time_logs','Users can update their own project time logs.','UPDATE',ARRAY['authenticated']::name[],'proj_exists','proj_exists'),
      ('project_time_logs','Users can delete their own project time logs.','DELETE',ARRAY['authenticated']::name[],'proj_exists','none'),
      ('materials','Users can view their own materials.','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('materials','Users can insert their own materials.','INSERT',ARRAY['authenticated']::name[],'none','owner'),
      ('materials','Users can update their own materials.','UPDATE',ARRAY['authenticated']::name[],'owner','owner'),
      ('materials','Users can delete their own materials.','DELETE',ARRAY['authenticated']::name[],'owner','none'),
      ('machine_profiles','machines_owner','ALL',ARRAY['authenticated']::name[],'owner','owner'),
      ('business_settings','Users can view their own business settings','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('business_settings','Users can insert their own business settings','INSERT',ARRAY['authenticated']::name[],'none','owner'),
      ('business_settings','Users can update their own business settings','UPDATE',ARRAY['authenticated']::name[],'owner','owner'),
      ('business_settings','Users can delete their own business settings','DELETE',ARRAY['authenticated']::name[],'owner','none'),
      ('invoices','Users can view their own invoices','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('invoices','Users can insert their own invoices','INSERT',ARRAY['authenticated']::name[],'none','owner'),
      ('invoices','Users can update their own invoices','UPDATE',ARRAY['authenticated']::name[],'owner','owner'),
      ('invoices','Users can delete their own invoices','DELETE',ARRAY['authenticated']::name[],'owner','none'),
      ('user_settings','Users can view their own settings.','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('user_settings','Users can insert their own settings.','INSERT',ARRAY['authenticated']::name[],'none','owner'),
      ('user_settings','Users can update their own settings.','UPDATE',ARRAY['authenticated']::name[],'owner','owner'),
      ('designs','Allow authenticated users to view design catalog','SELECT',ARRAY['authenticated']::name[],'uid_not_null','none'),
      ('designs','Allow admins to insert designs','INSERT',ARRAY['authenticated']::name[],'none','designs_admin'),
      ('designs','Allow admins to update designs','UPDATE',ARRAY['authenticated']::name[],'designs_admin','designs_admin'),
      ('designs','Allow admins to delete designs','DELETE',ARRAY['authenticated']::name[],'designs_admin','none'),
      ('user_downloads','Allow users to view their own downloads','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('user_downloads','Allow users to log downloads','INSERT',ARRAY['authenticated']::name[],'none','owner'),
      ('ai_wallets','Users can view own ai_wallet','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('ai_wallets','No client direct insert to ai_wallets','INSERT',ARRAY['anon','authenticated']::name[],'none','false'),
      ('ai_wallets','No client direct update to ai_wallets','UPDATE',ARRAY['anon','authenticated']::name[],'false','none'),
      ('ai_credit_transactions','Users can view own ai_credit_transactions','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('ai_credit_transactions','No client direct insert to ai_credit_transactions','INSERT',ARRAY['anon','authenticated']::name[],'none','false'),
      ('ai_generation_logs','Users can view own ai_generation_logs','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('ai_generation_logs','No client insert to ai_generation_logs','INSERT',ARRAY['anon','authenticated']::name[],'none','false'),
      ('ai_generation_logs','No client update to ai_generation_logs','UPDATE',ARRAY['anon','authenticated']::name[],'false','none'),
      ('ai_generation_logs','No client delete to ai_generation_logs','DELETE',ARRAY['anon','authenticated']::name[],'false','none'),
      ('stripe_webhook_events','No client access to stripe_webhook_events','ALL',ARRAY['anon','authenticated']::name[],'false','none'),
      ('blogs','Public can read blogs','SELECT',ARRAY['anon','authenticated']::name[],'true','none'),
      ('blogs','Allow admin insert blogs','INSERT',ARRAY['authenticated']::name[],'none','admin_meta'),
      ('blogs','Allow admin update blogs','UPDATE',ARRAY['authenticated']::name[],'admin_meta','admin_meta'),
      ('blogs','Allow admin delete blogs','DELETE',ARRAY['authenticated']::name[],'admin_meta','none'),
      ('contact_messages','Allow public insert contact_messages','INSERT',ARRAY['anon','authenticated']::name[],'none','true'),
      ('contact_messages','Allow admin select contact_messages','SELECT',ARRAY['authenticated']::name[],'admin_meta','none'),
      ('contact_messages','Allow admin update contact_messages','UPDATE',ARRAY['authenticated']::name[],'admin_meta','admin_meta'),
      ('contact_messages','Allow admin delete contact_messages','DELETE',ARRAY['authenticated']::name[],'admin_meta','none'),
      ('analytics_events','Allow public insert analytics_events','INSERT',ARRAY['anon','authenticated']::name[],'none','true'),
      ('analytics_events','Allow admin select','SELECT',ARRAY['authenticated']::name[],'admin_meta','none'),
      ('ai_conversations','Users can read own conversations','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('ai_conversations','Users can insert own conversations','INSERT',ARRAY['authenticated']::name[],'none','owner'),
      ('ai_conversations','Users can update own conversations','UPDATE',ARRAY['authenticated']::name[],'owner','owner'),
      ('ai_conversations','Users can delete own conversations','DELETE',ARRAY['authenticated']::name[],'owner','none'),
      ('ai_messages','Users can read own messages','SELECT',ARRAY['authenticated']::name[],'owner','none'),
      ('ai_messages','Users can insert own messages','INSERT',ARRAY['authenticated']::name[],'none','owner'),
      ('ai_messages','Users can delete own messages','DELETE',ARRAY['authenticated']::name[],'owner','none'),
      ('ai_usage','Users can read own usage','SELECT',ARRAY['authenticated']::name[],'owner','none')
  ),
  checked AS (
    SELECT e.tbl, e.pname,
      CASE
        WHEN pol.policyname IS NULL THEN 'missing'
        WHEN pol.cmd IS DISTINCT FROM e.pcmd THEN 'cmd'
        WHEN pol.permissive IS DISTINCT FROM 'PERMISSIVE' THEN 'permissive'
        WHEN NOT (pol.roles @> e.proles AND pol.roles <@ e.proles AND cardinality(pol.roles) = cardinality(e.proles)) THEN 'roles'
        WHEN e.q_kind = 'none' AND pol.qual IS NOT NULL THEN 'unexpected_qual'
        WHEN e.q_kind = 'true' AND pol.qual IS DISTINCT FROM 'true' THEN 'qual_true'
        WHEN e.q_kind = 'false' AND pol.qual IS DISTINCT FROM 'false' THEN 'qual_false'
        WHEN e.q_kind = 'owner' AND regexp_replace(COALESCE(pol.qual,''), '\s+', ' ', 'g') !~ rx.owner_rx THEN 'qual_owner'
        WHEN e.q_kind = 'uid_not_null' AND regexp_replace(COALESCE(pol.qual,''), '\s+', ' ', 'g') !~ rx.uid_nn_rx THEN 'qual_uid_nn'
        WHEN e.q_kind = 'proj_exists' AND regexp_replace(COALESCE(pol.qual,''), '\s+', ' ', 'g') !~ rx.proj_rx THEN 'qual_proj'
        WHEN e.q_kind = 'admin_meta' AND regexp_replace(COALESCE(pol.qual,''), '\s+', ' ', 'g') !~ rx.admin_rx THEN 'qual_admin'
        WHEN e.q_kind = 'designs_admin' AND regexp_replace(COALESCE(pol.qual,''), '\s+', ' ', 'g') !~ rx.designs_admin_rx THEN 'qual_designs_admin'
        WHEN e.c_kind = 'none' AND pol.with_check IS NOT NULL THEN 'unexpected_check'
        WHEN e.c_kind = 'true' AND pol.with_check IS DISTINCT FROM 'true' THEN 'check_true'
        WHEN e.c_kind = 'false' AND pol.with_check IS DISTINCT FROM 'false' THEN 'check_false'
        WHEN e.c_kind = 'owner' AND regexp_replace(COALESCE(pol.with_check,''), '\s+', ' ', 'g') !~ rx.owner_rx THEN 'check_owner'
        WHEN e.c_kind = 'proj_exists' AND regexp_replace(COALESCE(pol.with_check,''), '\s+', ' ', 'g') !~ rx.proj_rx THEN 'check_proj'
        WHEN e.c_kind = 'admin_meta' AND regexp_replace(COALESCE(pol.with_check,''), '\s+', ' ', 'g') !~ rx.admin_rx THEN 'check_admin'
        WHEN e.c_kind = 'designs_admin' AND regexp_replace(COALESCE(pol.with_check,''), '\s+', ' ', 'g') !~ rx.designs_admin_rx THEN 'check_designs_admin'
        ELSE NULL
      END AS err
    FROM expected_pub_pols e CROSS JOIN rx
    LEFT JOIN pg_policies pol ON pol.schemaname = 'public' AND pol.tablename = e.tbl AND pol.policyname = e.pname
  )
  SELECT tbl || '.' || pname || ':' || err INTO v_bad FROM checked WHERE err IS NOT NULL LIMIT 1;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'POSTFLIGHT FAIL [3d-policy]: %', v_bad; END IF;

  -- 4. All 13 RPCs (exact signatures, defaults, return type, acldefault('f', owner), effective EXECUTE)
  WITH expected_rpcs(fn, id_args, full_args, n_defaults, exp_result, allow_auth, exp_path) AS (
    VALUES
      ('add_ai_credits','p_user_id uuid, p_credits integer, p_reference_id text, p_description text',
       'p_user_id uuid, p_credits integer, p_reference_id text DEFAULT NULL::text, p_description text DEFAULT NULL::text',
       2::smallint,'jsonb',false,'search_path=public'),
      ('deduct_ai_credits','p_user_id uuid, p_credits integer, p_reference_id text, p_description text',
       'p_user_id uuid, p_credits integer, p_reference_id text DEFAULT NULL::text, p_description text DEFAULT NULL::text',
       2::smallint,'jsonb',false,'search_path=public'),
      ('get_or_create_ai_wallet','p_user_id uuid','p_user_id uuid',
       0::smallint,'jsonb',false,'search_path=public'),
      ('start_ai_generation','p_user_id uuid, p_credits integer, p_reference_id text, p_request_hash text, p_description text, p_lease_seconds integer',
       'p_user_id uuid, p_credits integer, p_reference_id text, p_request_hash text, p_description text DEFAULT NULL::text, p_lease_seconds integer DEFAULT 90',
       2::smallint,'jsonb',false,'search_path=public'),
      ('mark_ai_generation_failure','p_user_id uuid, p_reference_id text, p_execution_token uuid, p_evidence_code text, p_provider_name text, p_http_status integer, p_provider_error text',
       'p_user_id uuid, p_reference_id text, p_execution_token uuid, p_evidence_code text, p_provider_name text DEFAULT NULL::text, p_http_status integer DEFAULT NULL::integer, p_provider_error text DEFAULT NULL::text',
       3::smallint,'jsonb',false,'search_path=public'),
      ('renew_ai_generation_lease','p_user_id uuid, p_reference_id text, p_execution_token uuid, p_extend_seconds integer',
       'p_user_id uuid, p_reference_id text, p_execution_token uuid, p_extend_seconds integer DEFAULT 60',
       1::smallint,'jsonb',false,'search_path=public'),
      ('complete_ai_generation','p_user_id uuid, p_reference_id text, p_execution_token uuid, p_result_svg text, p_result_image_url text, p_result_hash text',
       'p_user_id uuid, p_reference_id text, p_execution_token uuid, p_result_svg text, p_result_image_url text DEFAULT NULL::text, p_result_hash text DEFAULT NULL::text',
       2::smallint,'jsonb',false,'search_path=public'),
      ('claim_stale_ai_generations','p_worker_id text, p_limit integer, p_max_attempts integer, p_after_lease_until timestamp with time zone, p_after_reference_id text',
       'p_worker_id text, p_limit integer DEFAULT 25, p_max_attempts integer DEFAULT 5, p_after_lease_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_after_reference_id text DEFAULT NULL::text',
       4::smallint,'jsonb',false,'search_path=public'),
      ('refund_ai_credits','p_user_id uuid, p_original_reference_id text, p_refund_mode text, p_worker_id text, p_claim_generation bigint, p_claim_token uuid, p_description text',
       'p_user_id uuid, p_original_reference_id text, p_refund_mode text DEFAULT ''direct''::text, p_worker_id text DEFAULT NULL::text, p_claim_generation bigint DEFAULT NULL::bigint, p_claim_token uuid DEFAULT NULL::uuid, p_description text DEFAULT NULL::text',
       5::smallint,'jsonb',false,'search_path=public'),
      ('get_db_size','','',0::smallint,'TABLE(db_size_bytes bigint, table_sizes jsonb)',false,'search_path=public'),
      ('increment_download_count','target_design_id uuid','target_design_id uuid',0::smallint,'void',true,'search_path=public'),
      ('resolve_auth_user_id_by_email','p_email text','p_email text',0::smallint,'uuid',false,'search_path=public, auth'),
      ('get_admin_ai_wallet_summary','','',0::smallint,'jsonb',false,'search_path=public')
  )
  SELECT e.fn INTO v_bad
  FROM expected_rpcs e
  LEFT JOIN pg_proc p ON p.proname = e.fn AND p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
  WHERE p.oid IS NULL
     OR pg_get_function_identity_arguments(p.oid) IS DISTINCT FROM e.id_args
     OR pg_get_function_arguments(p.oid) IS DISTINCT FROM e.full_args
     OR p.pronargdefaults IS DISTINCT FROM e.n_defaults
     OR pg_get_function_result(p.oid) IS DISTINCT FROM e.exp_result
     OR NOT p.prosecdef
     OR pg_get_userbyid(p.proowner) NOT IN ('postgres','supabase_admin')
     OR NOT (e.exp_path = ANY(COALESCE(p.proconfig, ARRAY[]::text[])))
     OR p.proacl IS NULL
     OR EXISTS (
       SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
       WHERE a.privilege_type = 'EXECUTE'
         AND (a.grantee = 0 OR (a.grantee <> p.proowner AND a.is_grantable))
     )
     OR has_function_privilege('anon'::regrole, p.oid, 'EXECUTE')
     OR (has_function_privilege('authenticated'::regrole, p.oid, 'EXECUTE') IS DISTINCT FROM e.allow_auth)
     OR NOT has_function_privilege('service_role'::regrole, p.oid, 'EXECUTE')
  LIMIT 1;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'POSTFLIGHT FAIL [4a-rpc]: public.%', v_bad; END IF;

  IF (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prokind = 'f'
      AND proname IN ('add_ai_credits','deduct_ai_credits','get_or_create_ai_wallet','start_ai_generation',
        'mark_ai_generation_failure','renew_ai_generation_lease','complete_ai_generation',
        'claim_stale_ai_generations','refund_ai_credits','get_db_size','increment_download_count',
        'resolve_auth_user_id_by_email','get_admin_ai_wallet_summary')) <> 13 THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [4b]: unexpected RPC overload count';
  END IF;

  -- 5. Exact Trigger Verification (safe to_regprocedure lookups)
  v_fn_handle_new_user := to_regprocedure('public.handle_new_user()');
  v_fn_billing_ins     := to_regprocedure('public.protect_user_billing_insert()');
  v_fn_billing_upd     := to_regprocedure('public.protect_user_billing_fields()');
  v_fn_conv_ts         := to_regprocedure('public.update_ai_conversation_timestamp()');
  IF v_fn_handle_new_user IS NULL OR v_fn_billing_ins IS NULL OR v_fn_billing_upd IS NULL OR v_fn_conv_ts IS NULL THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [5-fn-missing]: required trigger function missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE t.tgrelid = v_auth_users_oid AND t.tgname = 'on_auth_user_created'
      AND t.tgfoid = v_fn_handle_new_user
      AND NOT t.tgisinternal AND t.tgenabled = 'O'
      AND t.tgtype = 5 AND t.tgqual IS NULL AND t.tgattr = ''::int2vector
      AND p.prosecdef AND pg_get_userbyid(p.proowner) IN ('postgres','supabase_admin')
      AND 'search_path=public' = ANY(COALESCE(p.proconfig, ARRAY[]::text[]))
      AND p.proacl IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
        WHERE a.privilege_type = 'EXECUTE' AND (a.grantee = 0 OR (a.grantee <> p.proowner AND a.is_grantable))
      )
      AND has_function_privilege('supabase_auth_admin'::regrole, p.oid, 'EXECUTE')
      AND has_function_privilege('service_role'::regrole, p.oid, 'EXECUTE')
      AND NOT has_function_privilege('anon'::regrole, p.oid, 'EXECUTE')
      AND NOT has_function_privilege('authenticated'::regrole, p.oid, 'EXECUTE')
      AND pg_get_functiondef(p.oid) LIKE '%INSERT INTO public.user_settings (user_id, hourly_rate, plan, subscription_status)%'
      AND pg_get_functiondef(p.oid) LIKE '%VALUES (NEW.id, 25, ''free'', ''free'')%'
      AND pg_get_functiondef(p.oid) LIKE '%ON CONFLICT (user_id) DO NOTHING%'
      AND pg_get_functiondef(p.oid) !~* '\mEXECUTE\M|raw_user_meta_data|raw_app_meta_data'
  ) THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [5a]: auth.users signup trigger or handle_new_user() invalid';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE t.tgrelid = v_user_settings_oid AND t.tgname = 'trg_protect_user_billing_insert'
      AND t.tgfoid = v_fn_billing_ins AND NOT t.tgisinternal AND t.tgenabled = 'O'
      AND t.tgtype = 7 AND t.tgqual IS NULL AND t.tgattr = ''::int2vector
      AND NOT p.prosecdef AND pg_get_userbyid(p.proowner) IN ('postgres','supabase_admin')
      AND 'search_path=public' = ANY(COALESCE(p.proconfig, ARRAY[]::text[]))
      AND has_function_privilege('authenticated'::regrole, p.oid, 'EXECUTE')
      AND has_function_privilege('service_role'::regrole, p.oid, 'EXECUTE')
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE t.tgrelid = v_user_settings_oid AND t.tgname = 'trg_protect_user_billing_fields'
      AND t.tgfoid = v_fn_billing_upd AND NOT t.tgisinternal AND t.tgenabled = 'O'
      AND t.tgtype = 19 AND t.tgqual IS NULL AND t.tgattr = ''::int2vector
      AND NOT p.prosecdef AND pg_get_userbyid(p.proowner) IN ('postgres','supabase_admin')
      AND 'search_path=public' = ANY(COALESCE(p.proconfig, ARRAY[]::text[]))
      AND has_function_privilege('authenticated'::regrole, p.oid, 'EXECUTE')
      AND has_function_privilege('service_role'::regrole, p.oid, 'EXECUTE')
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_proc p WHERE p.oid = v_fn_conv_ts
      AND 'search_path=public' = ANY(COALESCE(p.proconfig, ARRAY[]::text[]))
  ) THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [5b]: billing or conversation trigger integrity invalid';
  END IF;

  -- 6. Payment gateways: exact 4 disabled sandbox rows, NULL secrets
  IF (SELECT count(*) FROM public.payment_gateways) <> 4 OR EXISTS (
    SELECT 1 FROM public.payment_gateways
    WHERE id NOT IN ('stripe','paypal','nowpayments','razorpay')
       OR enabled IS DISTINCT FROM false OR mode IS DISTINCT FROM 'sandbox' OR encrypted_secrets IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [6]: payment_gateways default-deny invariant violated';
  END IF;

  -- 7. Storage buckets + exact 5 storage.objects policies + Stage 1 DB fixture rows
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = v_storage_objects_oid)
     OR NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'designs' AND public = false AND file_size_limit = 52428800
        AND allowed_mime_types = ARRAY['image/svg+xml','application/dxf','image/png','image/jpeg','image/webp','application/zip'])
     OR NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'project-photos' AND public = false AND file_size_limit = 10485760
        AND allowed_mime_types = ARRAY['image/png','image/jpeg','image/webp']) THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [7a]: storage bucket invariants violated';
  END IF;

  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects') <> 5 THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [7b-count]: expected 5 policies on storage.objects';
  END IF;

  WITH expected_storage_pols(pname, pcmd, req_qual, req_check, kind) AS (
    VALUES
      ('project_photos_owner_select','SELECT',true, false,'owner_photo'),
      ('project_photos_owner_insert','INSERT',false,true, 'owner_photo'),
      ('project_photos_owner_update','UPDATE',true, true, 'owner_photo'),
      ('project_photos_owner_delete','DELETE',true, false,'owner_photo'),
      ('designs_admin_all',          'ALL',   true, true, 'admin_designs')
  ),
  rx AS (
    SELECT
      '^\(\(bucket_id = ''project-photos''::text\) AND \(\(storage\.foldername\(name\)\)\[1\] = \(+ SELECT auth\.uid\(\)( AS uid)?\)+::text\)\)$' AS photo_rx,
      '^\(\(bucket_id = ''designs''::text\) AND \(COALESCE\(\(+\( SELECT auth\.jwt\(\)( AS jwt)?\) -> ''app_metadata''::text\) ->> ''is_admin''::text\)+::boolean, false\) = true\)\)$' AS designs_rx
  )
  SELECT e.pname INTO v_bad
  FROM expected_storage_pols e CROSS JOIN rx
  LEFT JOIN pg_policies pol ON pol.schemaname = 'storage' AND pol.tablename = 'objects' AND pol.policyname = e.pname
  WHERE pol.policyname IS NULL
     OR pol.cmd IS DISTINCT FROM e.pcmd
     OR pol.permissive IS DISTINCT FROM 'PERMISSIVE'
     OR NOT (pol.roles @> ARRAY['authenticated']::name[] AND pol.roles <@ ARRAY['authenticated']::name[] AND cardinality(pol.roles) = 1)
     OR ((pol.qual IS NOT NULL) IS DISTINCT FROM e.req_qual)
     OR (e.req_qual AND (
          (e.kind = 'owner_photo'   AND regexp_replace(pol.qual, '\s+', ' ', 'g') !~ rx.photo_rx)
          OR (e.kind = 'admin_designs' AND regexp_replace(pol.qual, '\s+', ' ', 'g') !~ rx.designs_rx)
        ))
     OR ((pol.with_check IS NOT NULL) IS DISTINCT FROM e.req_check)
     OR (e.req_check AND (
          (e.kind = 'owner_photo'   AND regexp_replace(pol.with_check, '\s+', ' ', 'g') !~ rx.photo_rx)
          OR (e.kind = 'admin_designs' AND regexp_replace(pol.with_check, '\s+', ' ', 'g') !~ rx.designs_rx)
        ))
  LIMIT 1;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'POSTFLIGHT FAIL [7b-storage-policy]: %', v_bad; END IF;

  IF (SELECT count(*) FROM public.designs WHERE
      (id = '11111111-1111-4111-8111-111111111111' AND file_url = 'fixtures/fixture-a-free-coaster.svg' AND file_type = 'svg' AND file_size = 257 AND 'free' = ANY(tags))
   OR (id = '22222222-2222-4222-8222-222222222222' AND file_url = 'fixtures/fixture-b-paid-panel.svg' AND file_type = 'svg' AND file_size = 511 AND NOT ('free' = ANY(tags)))) <> 2 THEN
    RAISE EXCEPTION 'POSTFLIGHT FAIL [7c]: Stage 1 synthetic fixture rows missing or mismatched';
  END IF;
END $$;
