-- ============================================================================
-- 0Machine AI Credit Idempotency — Gate 1 Migration (V27 Verified)
-- Reversible via 20261206_ai_credit_idempotency_gate1_rollback.sql
-- ============================================================================

-- 0. Definition-Exact Preflight
DO $$
DECLARE
    v_bad TEXT;
    v_pg_ver INTEGER := current_setting('server_version_num')::integer;
BEGIN
    -- A. Core tables: exact columns, types, lengths, nullability, defaults (no unexpected extra columns)
    SELECT req.tbl || '.' || req.col INTO v_bad
    FROM (VALUES
        ('ai_wallets', 'user_id', 'uuid', NULL::integer, 'NO', NULL::text),
        ('ai_wallets', 'balance', 'integer', NULL::integer, 'NO', '0'),
        ('ai_wallets', 'lifetime_purchased', 'integer', NULL::integer, 'NO', '0'),
        ('ai_wallets', 'lifetime_used', 'integer', NULL::integer, 'NO', '0'),
        ('ai_wallets', 'updated_at', 'timestamp with time zone', NULL::integer, 'NO', 'now()'),
        ('ai_credit_transactions', 'id', 'uuid', NULL::integer, 'NO', 'gen_random_uuid()'),
        ('ai_credit_transactions', 'user_id', 'uuid', NULL::integer, 'NO', NULL::text),
        ('ai_credit_transactions', 'amount', 'integer', NULL::integer, 'NO', NULL::text),
        ('ai_credit_transactions', 'balance_after', 'integer', NULL::integer, 'NO', NULL::text),
        ('ai_credit_transactions', 'type', 'character varying', 50, 'NO', NULL::text),
        ('ai_credit_transactions', 'description', 'text', NULL::integer, 'YES', NULL::text),
        ('ai_credit_transactions', 'reference_id', 'character varying', 255, 'YES', NULL::text),
        ('ai_credit_transactions', 'created_at', 'timestamp with time zone', NULL::integer, 'NO', 'now()')
    ) AS req(tbl, col, dt, maxlen, nul, def)
    LEFT JOIN information_schema.columns c
      ON c.table_schema = 'public' AND c.table_name = req.tbl
     AND c.column_name = req.col AND c.data_type = req.dt AND c.is_nullable = req.nul
     AND (req.maxlen IS NULL OR c.character_maximum_length = req.maxlen)
     AND (req.def IS NULL OR c.column_default = req.def)
    WHERE c.column_name IS NULL
    LIMIT 1;
    IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'Preflight failed: incompatible core column %.', v_bad; END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = 'ai_wallets'
          AND c.column_name NOT IN ('user_id', 'balance', 'lifetime_purchased', 'lifetime_used', 'updated_at')
    ) OR EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = 'ai_credit_transactions'
          AND c.column_name NOT IN ('id', 'user_id', 'amount', 'balance_after', 'type', 'description', 'reference_id', 'created_at')
    ) THEN
        RAISE EXCEPTION 'Preflight failed: unexpected extra column in core wallet tables.';
    END IF;

    -- B. Core PK, FK, required & unexpected CHECK constraints, RLS & indexes
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.ai_wallets'::regclass AND contype = 'p' AND pg_get_constraintdef(oid) = 'PRIMARY KEY (user_id)')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.ai_wallets'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) = 'CHECK ((balance >= 0))')
       OR EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.ai_wallets'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) <> 'CHECK ((balance >= 0))')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.ai_wallets'::regclass AND contype = 'f' AND pg_get_constraintdef(oid) = 'FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.ai_credit_transactions'::regclass AND contype = 'p' AND pg_get_constraintdef(oid) = 'PRIMARY KEY (id)')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.ai_credit_transactions'::regclass AND contype = 'f' AND pg_get_constraintdef(oid) = 'FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE')
       OR EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.ai_credit_transactions'::regclass AND contype = 'c')
       OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_wallets'::regclass)
       OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_credit_transactions'::regclass) THEN
        RAISE EXCEPTION 'Preflight failed: core PK/FK/CHECK/RLS mismatch.';
    END IF;

    IF to_regclass('public.idx_ai_credit_tx_ref') IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_index i
            WHERE i.indexrelid = 'public.idx_ai_credit_tx_ref'::regclass AND NOT i.indisunique AND i.indisvalid
              AND pg_get_indexdef(i.indexrelid) = 'CREATE INDEX idx_ai_credit_tx_ref ON public.ai_credit_transactions USING btree (reference_id)'
        ) THEN
            RAISE EXCEPTION 'Preflight failed: existing idx_ai_credit_tx_ref incompatible.';
        END IF;
    END IF;

    IF to_regclass('public.idx_ai_credit_tx_ref_unique') IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_index i
            WHERE i.indexrelid = 'public.idx_ai_credit_tx_ref_unique'::regclass AND i.indisunique AND i.indisvalid
              AND pg_get_indexdef(i.indexrelid) = 'CREATE UNIQUE INDEX idx_ai_credit_tx_ref_unique ON public.ai_credit_transactions USING btree (reference_id) WHERE (reference_id IS NOT NULL)'
        ) THEN
            RAISE EXCEPTION 'Preflight failed: existing idx_ai_credit_tx_ref_unique incompatible.';
        END IF;
    END IF;

    IF EXISTS (SELECT 1 FROM public.ai_credit_transactions WHERE reference_id IS NOT NULL GROUP BY reference_id HAVING COUNT(*) > 1) THEN
        RAISE EXCEPTION 'Preflight failed: duplicate non-null reference_id values exist.';
    END IF;

    -- C. Complete Cycle-Safe Role-Membership Graph, Authenticator Inheritance & Unified 9-RPC Registry Preflight
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
       OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
       OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role')
       OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
        RAISE EXCEPTION 'Preflight failed: required Supabase roles missing.';
    END IF;

    SELECT rolname INTO v_bad
    FROM pg_roles
    WHERE rolsuper AND rolname NOT IN ('postgres', 'supabase_admin')
    LIMIT 1;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'Preflight failed: unexpected superuser role %.', v_bad;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('authenticator', 'supabase_storage_admin', 'supabase_realtime_admin') AND rolinherit)
       OR pg_has_role('authenticator'::regrole, 'service_role'::regrole, 'USAGE')
       OR pg_has_role('authenticator'::regrole, 'authenticated'::regrole, 'USAGE')
       OR NOT pg_has_role('authenticator'::regrole, 'service_role'::regrole, 'MEMBER')
       OR NOT pg_has_role('authenticator'::regrole, 'authenticated'::regrole, 'MEMBER') THEN
        RAISE EXCEPTION 'Preflight failed: authenticator/storage_admin inheritance or SET ROLE configuration unsafe.';
    END IF;

    IF v_pg_ver >= 160000 THEN
        EXECUTE $chk$
            SELECT mr.rolname || '->' || tr.rolname
            FROM pg_auth_members m
            JOIN pg_roles mr ON mr.oid = m.member
            JOIN pg_roles tr ON tr.oid = m.roleid
            JOIN pg_roles gr ON gr.oid = m.grantor
            WHERE mr.rolname IN ('authenticator', 'supabase_storage_admin', 'supabase_realtime_admin')
              AND (m.inherit_option OR m.admin_option OR NOT m.set_option OR gr.rolname <> 'supabase_admin')
            LIMIT 1
        $chk$ INTO v_bad;
        IF v_bad IS NOT NULL THEN
            RAISE EXCEPTION 'Preflight failed: PG16+ membership options unsafe (%).', v_bad;
        END IF;
    END IF;

    WITH RECURSIVE role_graph(member_oid, target_oid) AS (
        SELECT m.member, m.roleid
        FROM pg_auth_members m
        UNION
        SELECT g.member_oid, m.roleid
        FROM role_graph g
        JOIN pg_auth_members m ON m.member = g.target_oid
    )
    SELECT mr.rolname || '->' || tr.rolname INTO v_bad
    FROM role_graph g
    JOIN pg_roles mr ON mr.oid = g.member_oid
    JOIN pg_roles tr ON tr.oid = g.target_oid
    WHERE tr.rolname IN ('service_role', 'authenticated', 'postgres', 'supabase_admin')
      AND (pg_has_role(mr.oid, tr.oid, 'MEMBER') OR pg_has_role(mr.oid, tr.oid, 'USAGE'))
      AND mr.rolname NOT IN ('postgres', 'supabase_admin')
      AND NOT (
          mr.rolname IN ('authenticator', 'supabase_storage_admin', 'supabase_realtime_admin')
          AND tr.rolname IN ('authenticated', 'service_role')
          AND pg_has_role(mr.oid, tr.oid, 'MEMBER')
          AND NOT pg_has_role(mr.oid, tr.oid, 'USAGE')
      )
    LIMIT 1;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'Preflight failed: unexpected direct/transitive role membership (%).', v_bad;
    END IF;

    WITH expected_rpcs(fn, nargs, arg_types, arg_names, must_exist, required_roles, allowed_roles) AS (
        VALUES
            ('add_ai_credits', 4::smallint,
             ARRAY['uuid'::regtype,'integer'::regtype,'text'::regtype,'text'::regtype]::oid[],
             ARRAY['p_user_id','p_credits','p_reference_id','p_description']::text[],
             true, ARRAY['service_role']::text[], ARRAY['service_role']::text[]),
            ('deduct_ai_credits', 4::smallint,
             ARRAY['uuid'::regtype,'integer'::regtype,'text'::regtype,'text'::regtype]::oid[],
             ARRAY['p_user_id','p_credits','p_reference_id','p_description']::text[],
             true, ARRAY['service_role']::text[], ARRAY['authenticated','service_role']::text[]),
            ('get_or_create_ai_wallet', 1::smallint,
             ARRAY['uuid'::regtype]::oid[],
             ARRAY['p_user_id']::text[],
             true, ARRAY['authenticated','service_role']::text[], ARRAY['authenticated','service_role']::text[]),
            ('start_ai_generation', 6::smallint,
             ARRAY['uuid'::regtype,'integer'::regtype,'text'::regtype,'text'::regtype,'text'::regtype,'integer'::regtype]::oid[],
             ARRAY['p_user_id','p_credits','p_reference_id','p_request_hash','p_description','p_lease_seconds']::text[],
             false, ARRAY['service_role']::text[], ARRAY['service_role']::text[]),
            ('mark_ai_generation_failure', 7::smallint,
             ARRAY['uuid'::regtype,'text'::regtype,'uuid'::regtype,'text'::regtype,'text'::regtype,'integer'::regtype,'text'::regtype]::oid[],
             ARRAY['p_user_id','p_reference_id','p_execution_token','p_evidence_code','p_provider_name','p_http_status','p_provider_error']::text[],
             false, ARRAY['service_role']::text[], ARRAY['service_role']::text[]),
            ('renew_ai_generation_lease', 4::smallint,
             ARRAY['uuid'::regtype,'text'::regtype,'uuid'::regtype,'integer'::regtype]::oid[],
             ARRAY['p_user_id','p_reference_id','p_execution_token','p_extend_seconds']::text[],
             false, ARRAY['service_role']::text[], ARRAY['service_role']::text[]),
            ('complete_ai_generation', 6::smallint,
             ARRAY['uuid'::regtype,'text'::regtype,'uuid'::regtype,'text'::regtype,'text'::regtype,'text'::regtype]::oid[],
             ARRAY['p_user_id','p_reference_id','p_execution_token','p_result_svg','p_result_image_url','p_result_hash']::text[],
             false, ARRAY['service_role']::text[], ARRAY['service_role']::text[]),
            ('claim_stale_ai_generations', 5::smallint,
             ARRAY['text'::regtype,'integer'::regtype,'integer'::regtype,'timestamptz'::regtype,'text'::regtype]::oid[],
             ARRAY['p_worker_id','p_limit','p_max_attempts','p_after_lease_until','p_after_reference_id']::text[],
             false, ARRAY['service_role']::text[], ARRAY['service_role']::text[]),
            ('refund_ai_credits', 7::smallint,
             ARRAY['uuid'::regtype,'text'::regtype,'text'::regtype,'text'::regtype,'bigint'::regtype,'uuid'::regtype,'text'::regtype]::oid[],
             ARRAY['p_user_id','p_original_reference_id','p_refund_mode','p_worker_id','p_claim_generation','p_claim_token','p_description']::text[],
             false, ARRAY['service_role']::text[], ARRAY['service_role']::text[])
    )
    SELECT COALESCE(
        (SELECT 'missing_required_rpc:' || r.fn
         FROM expected_rpcs r
         WHERE r.must_exist
           AND NOT EXISTS (
               SELECT 1 FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid
               WHERE n.nspname = 'public' AND p.proname = r.fn AND p.prokind = 'f'
                 AND p.pronargs = r.nargs
                 AND (SELECT array_agg(t.oid ORDER BY t.ord) FROM unnest(p.proargtypes::oid[]) WITH ORDINALITY AS t(oid, ord)) = r.arg_types
                 AND p.proargnames IS NOT DISTINCT FROM r.arg_names
                 AND p.proargmodes IS NULL
           )
         LIMIT 1),
        (SELECT 'unexpected_overload_or_signature:' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
         FROM pg_proc p
         JOIN pg_namespace n ON p.pronamespace = n.oid
         JOIN expected_rpcs r ON r.fn = p.proname
         WHERE n.nspname = 'public'
           AND (
               p.prokind <> 'f'
               OR p.pronargs <> r.nargs
               OR (SELECT array_agg(t.oid ORDER BY t.ord) FROM unnest(p.proargtypes::oid[]) WITH ORDINALITY AS t(oid, ord)) IS DISTINCT FROM r.arg_types
               OR p.proargnames IS DISTINCT FROM r.arg_names
               OR p.proargmodes IS NOT NULL
           )
         LIMIT 1),
        (SELECT 'unsafe_existing_rpc:' || p.proname
         FROM pg_proc p
         JOIN pg_namespace n ON p.pronamespace = n.oid
         JOIN expected_rpcs r ON r.fn = p.proname
           AND p.prokind = 'f' AND p.pronargs = r.nargs
           AND (SELECT array_agg(t.oid ORDER BY t.ord) FROM unnest(p.proargtypes::oid[]) WITH ORDINALITY AS t(oid, ord)) = r.arg_types
           AND p.proargnames IS NOT DISTINCT FROM r.arg_names
           AND p.proargmodes IS NULL
         WHERE n.nspname = 'public'
           AND (
               NOT p.prosecdef
               OR pg_get_userbyid(p.proowner) NOT IN ('postgres', 'supabase_admin')
               OR NOT ('search_path=public' = ANY (COALESCE(p.proconfig, ARRAY[]::text[])))
               OR p.proacl IS NULL
               OR EXISTS (
                   SELECT 1 FROM aclexplode(p.proacl) a
                   LEFT JOIN pg_roles rl ON rl.oid = a.grantee
                   WHERE a.privilege_type = 'EXECUTE'
                     AND (
                         a.is_grantable
                         OR a.grantee = 0
                         OR rl.rolname IS NULL
                         OR rl.rolname = 'anon'
                         OR (a.grantee <> p.proowner AND NOT (rl.rolname = ANY (r.allowed_roles)))
                     )
               )
               OR EXISTS (
                   SELECT 1 FROM unnest(r.required_roles) AS req(rol)
                   WHERE NOT EXISTS (
                       SELECT 1 FROM aclexplode(p.proacl) a
                       JOIN pg_roles rl ON rl.oid = a.grantee
                       WHERE rl.rolname = req.rol AND a.privilege_type = 'EXECUTE' AND NOT a.is_grantable
                   )
               )
           )
         LIMIT 1)
    ) INTO v_bad;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'Preflight failed: %.', v_bad;
    END IF;

    -- Preserve dedicated get_or_create_ai_wallet body validation & grant requirements
    IF NOT EXISTS (
        SELECT 1 FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' AND p.proname = 'get_or_create_ai_wallet' AND p.prokind = 'f'
          AND EXISTS (SELECT 1 FROM aclexplode(p.proacl) a JOIN pg_roles r ON r.oid = a.grantee WHERE r.rolname = 'authenticated' AND a.privilege_type = 'EXECUTE' AND NOT a.is_grantable)
          AND EXISTS (SELECT 1 FROM aclexplode(p.proacl) a JOIN pg_roles r ON r.oid = a.grantee WHERE r.rolname = 'service_role' AND a.privilege_type = 'EXECUTE' AND NOT a.is_grantable)
          AND pg_get_functiondef(p.oid) LIKE '%auth.uid() IS DISTINCT FROM p_user_id%'
          AND pg_get_functiondef(p.oid) LIKE '%INSERT INTO public.ai_wallets%'
    ) THEN
        RAISE EXCEPTION 'Preflight failed: get_or_create_ai_wallet definition or grants incompatible.';
    END IF;

    -- D. If ai_generation_logs exists, validate exact columns, PK/FK, exact & no-unexpected CHECKs, index, FORCE RLS, policies & exact CRUD ACLs
    IF to_regclass('public.ai_generation_logs') IS NOT NULL THEN
        SELECT req.col INTO v_bad
        FROM (VALUES
            ('reference_id', 'character varying', 248, 'NO', NULL::text),
            ('user_id', 'uuid', NULL::integer, 'NO', NULL::text),
            ('request_hash', 'character varying', 64, 'NO', NULL::text),
            ('execution_token', 'uuid', NULL::integer, 'NO', NULL::text),
            ('status', 'character varying', 20, 'NO', NULL::text),
            ('failure_mode', 'character varying', 32, 'YES', NULL::text),
            ('failure_evidence_code', 'character varying', 64, 'YES', NULL::text),
            ('provider_name', 'character varying', 32, 'YES', NULL::text),
            ('provider_http_status', 'integer', NULL::integer, 'YES', NULL::text),
            ('provider_error', 'text', NULL::integer, 'YES', NULL::text),
            ('provider_attempt_count', 'integer', NULL::integer, 'NO', '1'),
            ('credits_debited', 'integer', NULL::integer, 'NO', NULL::text),
            ('lease_until', 'timestamp with time zone', NULL::integer, 'NO', NULL::text),
            ('recovery_claimed_until', 'timestamp with time zone', NULL::integer, 'YES', NULL::text),
            ('recovery_worker_id', 'character varying', 128, 'YES', NULL::text),
            ('recovery_claim_generation', 'bigint', NULL::integer, 'NO', '0'),
            ('recovery_claim_token', 'uuid', NULL::integer, 'YES', NULL::text),
            ('recovery_attempts', 'integer', NULL::integer, 'NO', '0'),
            ('last_recovery_error', 'text', NULL::integer, 'YES', NULL::text),
            ('escalated_at', 'timestamp with time zone', NULL::integer, 'YES', NULL::text),
            ('result_svg', 'text', NULL::integer, 'YES', NULL::text),
            ('result_image_url', 'text', NULL::integer, 'YES', NULL::text),
            ('result_hash', 'character varying', 64, 'YES', NULL::text),
            ('completed_at', 'timestamp with time zone', NULL::integer, 'YES', NULL::text),
            ('created_at', 'timestamp with time zone', NULL::integer, 'NO', 'now()'),
            ('updated_at', 'timestamp with time zone', NULL::integer, 'NO', 'now()')
        ) AS req(col, dt, maxlen, nul, def)
        LEFT JOIN information_schema.columns c
          ON c.table_schema = 'public' AND c.table_name = 'ai_generation_logs'
         AND c.column_name = req.col AND c.data_type = req.dt AND c.is_nullable = req.nul
         AND (req.maxlen IS NULL OR c.character_maximum_length = req.maxlen)
         AND (req.def IS NULL OR c.column_default = req.def)
        WHERE c.column_name IS NULL
        LIMIT 1;
        IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'Preflight failed: ai_generation_logs.% incompatible.', v_bad; END IF;

        IF EXISTS (
            SELECT 1 FROM information_schema.columns c
            WHERE c.table_schema = 'public' AND c.table_name = 'ai_generation_logs'
              AND c.column_name NOT IN (
                  'reference_id','user_id','request_hash','execution_token','status','failure_mode',
                  'failure_evidence_code','provider_name','provider_http_status','provider_error',
                  'provider_attempt_count','credits_debited','lease_until','recovery_claimed_until',
                  'recovery_worker_id','recovery_claim_generation','recovery_claim_token','recovery_attempts',
                  'last_recovery_error','escalated_at','result_svg','result_image_url','result_hash',
                  'completed_at','created_at','updated_at'
              )
        ) THEN
            RAISE EXCEPTION 'Preflight failed: unexpected extra column in ai_generation_logs.';
        END IF;

        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.ai_generation_logs'::regclass AND contype = 'p' AND pg_get_constraintdef(oid) = 'PRIMARY KEY (reference_id)')
           OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.ai_generation_logs'::regclass AND contype = 'f' AND pg_get_constraintdef(oid) = 'FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE')
           OR NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.ai_generation_logs'::regclass) THEN
            RAISE EXCEPTION 'Preflight failed: ai_generation_logs PK/FK/FORCE RLS incompatible.';
        END IF;

        IF EXISTS (
            SELECT 1 FROM (VALUES
                ('CHECK (((request_hash)::text ~ ''^[0-9a-f]{64}$''::text))'),
                ('CHECK (((status)::text = ANY ((ARRAY[''debited''::character varying, ''completed''::character varying, ''refunded''::character varying, ''manual_review''::character varying])::text[])))'),
                ('CHECK (((failure_mode IS NULL) OR ((failure_mode)::text = ANY ((ARRAY[''confirmed_terminal''::character varying, ''ambiguous_timeout''::character varying, ''process_interrupted''::character varying])::text[]))))'),
                ('CHECK ((provider_attempt_count = 1))'),
                ('CHECK (((credits_debited > 0) AND (credits_debited <= 1000000)))'),
                ('CHECK ((recovery_claim_generation >= 0))'),
                ('CHECK ((recovery_attempts >= 0))'),
                ('CHECK (((result_image_url IS NULL) OR ((char_length(result_image_url) <= 2048) AND (result_image_url ~ ''^https?://''::text))))'),
                ('CHECK (((result_hash IS NULL) OR ((result_hash)::text ~ ''^[0-9a-f]{64}$''::text)))')
            ) AS req_chk(exact_def)
            WHERE NOT EXISTS (
                SELECT 1 FROM pg_constraint con
                WHERE con.conrelid = 'public.ai_generation_logs'::regclass AND con.contype = 'c'
                  AND pg_get_constraintdef(con.oid) = req_chk.exact_def
            )
        ) OR EXISTS (
            SELECT 1 FROM pg_constraint con
            WHERE con.conrelid = 'public.ai_generation_logs'::regclass AND con.contype = 'c'
              AND pg_get_constraintdef(con.oid) NOT IN (
                'CHECK (((request_hash)::text ~ ''^[0-9a-f]{64}$''::text))',
                'CHECK (((status)::text = ANY ((ARRAY[''debited''::character varying, ''completed''::character varying, ''refunded''::character varying, ''manual_review''::character varying])::text[])))',
                'CHECK (((failure_mode IS NULL) OR ((failure_mode)::text = ANY ((ARRAY[''confirmed_terminal''::character varying, ''ambiguous_timeout''::character varying, ''process_interrupted''::character varying])::text[]))))',
                'CHECK ((provider_attempt_count = 1))',
                'CHECK (((credits_debited > 0) AND (credits_debited <= 1000000)))',
                'CHECK ((recovery_claim_generation >= 0))',
                'CHECK ((recovery_attempts >= 0))',
                'CHECK (((result_image_url IS NULL) OR ((char_length(result_image_url) <= 2048) AND (result_image_url ~ ''^https?://''::text))))',
                'CHECK (((result_hash IS NULL) OR ((result_hash)::text ~ ''^[0-9a-f]{64}$''::text)))'
              )
        ) THEN
            RAISE EXCEPTION 'Preflight failed: missing or unexpected CHECK constraint on ai_generation_logs.';
        END IF;

        IF to_regclass('public.idx_ai_gen_logs_claimable') IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1 FROM pg_index i
                WHERE i.indexrelid = 'public.idx_ai_gen_logs_claimable'::regclass AND i.indisvalid
                  AND pg_get_indexdef(i.indexrelid) = 'CREATE INDEX idx_ai_gen_logs_claimable ON public.ai_generation_logs USING btree (lease_until, reference_id) WHERE ((status)::text = ''debited''::text)'
            ) THEN
                RAISE EXCEPTION 'Preflight failed: existing idx_ai_gen_logs_claimable incompatible.';
            END IF;
        END IF;

        IF EXISTS (
            SELECT 1 FROM pg_policies pol
            WHERE pol.schemaname = 'public' AND pol.tablename = 'ai_generation_logs'
              AND pol.policyname NOT IN (
                  'Users can view own ai_generation_logs',
                  'No client insert to ai_generation_logs',
                  'No client update to ai_generation_logs',
                  'No client delete to ai_generation_logs'
              )
        ) OR EXISTS (
            SELECT 1 FROM (VALUES
                ('Users can view own ai_generation_logs', 'SELECT', '{authenticated}', '(auth.uid() = user_id)', NULL::text),
                ('No client insert to ai_generation_logs', 'INSERT', '{anon,authenticated}', NULL::text, 'false'),
                ('No client update to ai_generation_logs', 'UPDATE', '{anon,authenticated}', 'false', NULL::text),
                ('No client delete to ai_generation_logs', 'DELETE', '{anon,authenticated}', 'false', NULL::text)
            ) AS req(pname, pcmd, proles, pqual, pcheck)
            LEFT JOIN pg_policies pol
              ON pol.schemaname = 'public' AND pol.tablename = 'ai_generation_logs'
             AND pol.policyname = req.pname AND pol.cmd = req.pcmd AND pol.roles::text = req.proles
             AND COALESCE(pol.qual, '') = COALESCE(req.pqual, '')
             AND COALESCE(pol.with_check, '') = COALESCE(req.pcheck, '')
            WHERE pol.policyname IS NULL
        ) THEN
            RAISE EXCEPTION 'Preflight failed: ai_generation_logs RLS policy expression mismatch.';
        END IF;

        IF EXISTS (
            SELECT 1 FROM pg_class c
            WHERE c.oid = 'public.ai_generation_logs'::regclass
              AND (
                  pg_get_userbyid(c.relowner) NOT IN ('postgres', 'supabase_admin')
                  OR c.relacl IS NULL
                  OR EXISTS (
                      SELECT 1 FROM aclexplode(c.relacl) a
                      LEFT JOIN pg_roles r ON r.oid = a.grantee
                      WHERE a.is_grantable
                         OR a.grantee = 0
                         OR r.rolname IS NULL
                         OR r.rolname = 'anon'
                         OR (a.grantee <> c.relowner AND r.rolname NOT IN ('authenticated', 'service_role'))
                         OR (r.rolname = 'authenticated' AND a.privilege_type <> 'SELECT')
                         OR (r.rolname = 'service_role' AND a.privilege_type NOT IN ('SELECT','INSERT','UPDATE','DELETE'))
                  )
                  OR NOT EXISTS (SELECT 1 FROM aclexplode(c.relacl) a JOIN pg_roles r ON r.oid = a.grantee WHERE r.rolname = 'authenticated' AND a.privilege_type = 'SELECT' AND NOT a.is_grantable)
                  OR (SELECT COUNT(DISTINCT a.privilege_type) FROM aclexplode(c.relacl) a JOIN pg_roles r ON r.oid = a.grantee WHERE r.rolname = 'service_role' AND a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE') AND NOT a.is_grantable) <> 4
              )
        ) THEN
            RAISE EXCEPTION 'Preflight failed: ai_generation_logs table owner or ACL incompatible.';
        END IF;
    END IF;
END $$;

-- 1. Unique reference index (created BEFORE dropping verified idx_ai_credit_tx_ref)
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_credit_tx_ref_unique
ON public.ai_credit_transactions (reference_id)
WHERE reference_id IS NOT NULL;

DROP INDEX IF EXISTS public.idx_ai_credit_tx_ref;

-- 2. Generation logs table (exact CRUD ACLs)
CREATE TABLE IF NOT EXISTS public.ai_generation_logs (
    reference_id VARCHAR(248) PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    request_hash VARCHAR(64) NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
    execution_token UUID NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN ('debited', 'completed', 'refunded', 'manual_review')),
    failure_mode VARCHAR(32) CHECK (failure_mode IS NULL OR failure_mode IN ('confirmed_terminal', 'ambiguous_timeout', 'process_interrupted')),
    failure_evidence_code VARCHAR(64),
    provider_name VARCHAR(32),
    provider_http_status INTEGER,
    provider_error TEXT,
    provider_attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (provider_attempt_count = 1),
    credits_debited INTEGER NOT NULL CHECK (credits_debited > 0 AND credits_debited <= 1000000),
    lease_until TIMESTAMPTZ NOT NULL,
    recovery_claimed_until TIMESTAMPTZ,
    recovery_worker_id VARCHAR(128),
    recovery_claim_generation BIGINT NOT NULL DEFAULT 0 CHECK (recovery_claim_generation >= 0),
    recovery_claim_token UUID,
    recovery_attempts INTEGER NOT NULL DEFAULT 0 CHECK (recovery_attempts >= 0),
    last_recovery_error TEXT,
    escalated_at TIMESTAMPTZ,
    result_svg TEXT,
    result_image_url TEXT CHECK (result_image_url IS NULL OR (char_length(result_image_url) <= 2048 AND result_image_url ~ '^https?://')),
    result_hash VARCHAR(64) CHECK (result_hash IS NULL OR result_hash ~ '^[0-9a-f]{64}$'),
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_gen_logs_claimable
ON public.ai_generation_logs (lease_until, reference_id)
WHERE status = 'debited';

REVOKE ALL ON TABLE public.ai_generation_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.ai_generation_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_generation_logs TO service_role;

ALTER TABLE public.ai_generation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_generation_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own ai_generation_logs" ON public.ai_generation_logs;
CREATE POLICY "Users can view own ai_generation_logs"
ON public.ai_generation_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "No client insert to ai_generation_logs" ON public.ai_generation_logs;
CREATE POLICY "No client insert to ai_generation_logs"
ON public.ai_generation_logs FOR INSERT TO anon, authenticated WITH CHECK (false);

DROP POLICY IF EXISTS "No client update to ai_generation_logs" ON public.ai_generation_logs;
CREATE POLICY "No client update to ai_generation_logs"
ON public.ai_generation_logs FOR UPDATE TO anon, authenticated USING (false);

DROP POLICY IF EXISTS "No client delete to ai_generation_logs" ON public.ai_generation_logs;
CREATE POLICY "No client delete to ai_generation_logs"
ON public.ai_generation_logs FOR DELETE TO anon, authenticated USING (false);

-- 3. add_ai_credits (strict negative debit check + strengthened duplicate invariants)
CREATE OR REPLACE FUNCTION public.add_ai_credits(
    p_user_id uuid, p_credits integer, p_reference_id text DEFAULT NULL::text, p_description text DEFAULT NULL::text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
    v_ref TEXT; v_orig_ref TEXT; v_tx_type TEXT := 'recharge';
    v_curr_balance INTEGER; v_curr_purchased INTEGER; v_curr_used INTEGER;
    v_new_balance_big BIGINT; v_new_purchased_big BIGINT; v_tx_id UUID;
    v_existing RECORD; v_orig RECORD;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required.';
    END IF;
    IF p_user_id IS NULL THEN RAISE EXCEPTION 'p_user_id is required.'; END IF;
    IF p_credits IS NULL OR p_credits <= 0 OR p_credits > 1000000 THEN RAISE EXCEPTION 'p_credits must be 1..1000000.'; END IF;
    v_ref := NULLIF(btrim(p_reference_id), '');
    IF v_ref IS NULL OR char_length(v_ref) > 248 THEN RAISE EXCEPTION 'Valid reference_id (1-248 chars) is required.'; END IF;

    IF v_ref LIKE 'refund\_%' ESCAPE '\' THEN
        v_orig_ref := substring(v_ref FROM 8);
        v_tx_type := 'refund';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('ai_credit_ref:' || COALESCE(v_orig_ref, v_ref)));

    IF v_tx_type = 'refund' THEN
        IF EXISTS (SELECT 1 FROM public.ai_generation_logs WHERE reference_id = v_orig_ref) THEN
            RAISE EXCEPTION 'Reserved reference_id prefix (refund_) for tracked generation; use refund_ai_credits.';
        END IF;
        SELECT id, user_id, type, amount INTO v_orig FROM public.ai_credit_transactions WHERE reference_id = v_orig_ref LIMIT 1;
        IF NOT FOUND OR v_orig.user_id IS DISTINCT FROM p_user_id
           OR v_orig.type IS DISTINCT FROM 'generation_usage'
           OR v_orig.amount IS NULL
           OR v_orig.amount >= 0
           OR v_orig.amount::bigint <> -(p_credits::bigint) THEN
            RAISE EXCEPTION 'Invalid legacy refund reference %.', v_ref;
        END IF;
    END IF;

    SELECT id, user_id, type, amount, balance_after INTO v_existing FROM public.ai_credit_transactions WHERE reference_id = v_ref LIMIT 1;
    IF FOUND THEN
        IF v_existing.user_id IS DISTINCT FROM p_user_id OR v_existing.type IS DISTINCT FROM v_tx_type
           OR v_existing.amount IS DISTINCT FROM p_credits OR v_existing.balance_after < p_credits THEN
            RAISE EXCEPTION 'Reference/accounting conflict on %.', v_ref;
        END IF;
        SELECT balance, lifetime_purchased, lifetime_used INTO v_curr_balance, v_curr_purchased, v_curr_used FROM public.ai_wallets WHERE user_id = p_user_id;
        IF NOT FOUND OR v_curr_balance < 0 OR v_curr_purchased < 0 OR v_curr_used < 0
           OR (v_tx_type = 'recharge' AND v_curr_purchased < p_credits) THEN
            RAISE EXCEPTION 'Accounting inconsistency: wallet missing or invalid counters for user %.', p_user_id;
        END IF;
        RETURN jsonb_build_object('success', true, 'duplicate', true, 'balance', v_curr_balance, 'added', 0);
    END IF;

    INSERT INTO public.ai_wallets (user_id, balance, lifetime_purchased, lifetime_used, updated_at)
    VALUES (p_user_id, 0, 0, 0, NOW()) ON CONFLICT (user_id) DO NOTHING;

    SELECT balance, lifetime_purchased, lifetime_used INTO v_curr_balance, v_curr_purchased, v_curr_used
    FROM public.ai_wallets WHERE user_id = p_user_id FOR UPDATE;

    IF v_tx_type = 'refund' AND v_curr_used < p_credits THEN
        RAISE EXCEPTION 'Accounting inconsistency: lifetime_used (%) < legacy refund (%) for user %.', v_curr_used, p_credits, p_user_id;
    END IF;

    v_new_balance_big := v_curr_balance::bigint + p_credits::bigint;
    v_new_purchased_big := v_curr_purchased::bigint + (CASE WHEN v_tx_type = 'recharge' THEN p_credits::bigint ELSE 0 END);
    IF v_new_balance_big > 2147483647 OR v_new_purchased_big > 2147483647 THEN RAISE EXCEPTION 'Integer overflow.'; END IF;

    INSERT INTO public.ai_credit_transactions (user_id, amount, balance_after, type, description, reference_id)
    VALUES (p_user_id, p_credits, v_new_balance_big::integer, v_tx_type, COALESCE(p_description, 'AI Credit Recharge'), v_ref)
    ON CONFLICT (reference_id) WHERE reference_id IS NOT NULL DO NOTHING RETURNING id INTO v_tx_id;

    IF v_tx_id IS NULL THEN
        SELECT id, user_id, type, amount, balance_after INTO v_existing FROM public.ai_credit_transactions WHERE reference_id = v_ref LIMIT 1;
        IF NOT FOUND OR v_existing.user_id IS DISTINCT FROM p_user_id OR v_existing.type IS DISTINCT FROM v_tx_type
           OR v_existing.amount IS DISTINCT FROM p_credits OR v_existing.balance_after < p_credits
           OR (v_tx_type = 'recharge' AND v_curr_purchased < p_credits) THEN
            RAISE EXCEPTION 'Reference/accounting conflict on %.', v_ref;
        END IF;
        RETURN jsonb_build_object('success', true, 'duplicate', true, 'balance', v_curr_balance, 'added', 0);
    END IF;

    UPDATE public.ai_wallets
    SET balance = v_new_balance_big::integer,
        lifetime_purchased = v_new_purchased_big::integer,
        lifetime_used = CASE WHEN v_tx_type = 'refund' THEN lifetime_used - p_credits ELSE lifetime_used END,
        updated_at = NOW()
    WHERE user_id = p_user_id;
    RETURN jsonb_build_object('success', true, 'duplicate', false, 'balance', v_new_balance_big::integer, 'added', p_credits);
END;
$function$;

-- 4. deduct_ai_credits (Gate 1 transition only; revoked at Gate 2B)
CREATE OR REPLACE FUNCTION public.deduct_ai_credits(
    p_user_id uuid, p_credits integer, p_reference_id text DEFAULT NULL::text, p_description text DEFAULT NULL::text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
    v_ref TEXT; v_curr_balance INTEGER; v_curr_used INTEGER; v_new_balance INTEGER;
    v_new_used_big BIGINT; v_tx_id UUID; v_existing RECORD; v_refund_exists BOOLEAN;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required (use start_ai_generation).';
    END IF;
    IF p_user_id IS NULL THEN RAISE EXCEPTION 'p_user_id is required.'; END IF;
    IF p_credits IS NULL OR p_credits <= 0 OR p_credits > 1000000 THEN RAISE EXCEPTION 'p_credits must be 1..1000000.'; END IF;
    v_ref := NULLIF(btrim(p_reference_id), '');
    IF v_ref IS NULL OR char_length(v_ref) > 248 THEN RAISE EXCEPTION 'Valid reference_id (1-248 chars) is required.'; END IF;
    IF v_ref LIKE 'refund\_%' ESCAPE '\' THEN RAISE EXCEPTION 'Reserved reference_id prefix (refund_).'; END IF;

    PERFORM pg_advisory_xact_lock(hashtext('ai_credit_ref:' || v_ref));

    SELECT id, user_id, type, amount, balance_after INTO v_existing FROM public.ai_credit_transactions WHERE reference_id = v_ref LIMIT 1;
    IF FOUND THEN
        IF v_existing.user_id IS DISTINCT FROM p_user_id OR v_existing.type IS DISTINCT FROM 'generation_usage'
           OR v_existing.amount IS DISTINCT FROM (-p_credits) OR v_existing.balance_after < 0 THEN
            RAISE EXCEPTION 'Reference/accounting conflict on %.', v_ref;
        END IF;
        SELECT balance, lifetime_used INTO v_curr_balance, v_curr_used FROM public.ai_wallets WHERE user_id = p_user_id;
        SELECT EXISTS (SELECT 1 FROM public.ai_credit_transactions WHERE reference_id = ('refund_' || v_ref) AND user_id = p_user_id AND type = 'refund' AND amount = p_credits) INTO v_refund_exists;
        IF NOT FOUND OR v_curr_balance < 0 OR v_curr_used < 0 OR (NOT v_refund_exists AND v_curr_used < p_credits) THEN
            RAISE EXCEPTION 'Accounting inconsistency: debit tx % exists with invalid wallet.', v_ref;
        END IF;
        RETURN jsonb_build_object('success', true, 'duplicate', true, 'balance', v_curr_balance, 'deducted', 0);
    END IF;

    INSERT INTO public.ai_wallets (user_id, balance, lifetime_purchased, lifetime_used, updated_at)
    VALUES (p_user_id, 0, 0, 0, NOW()) ON CONFLICT (user_id) DO NOTHING;

    SELECT balance, lifetime_used INTO v_curr_balance, v_curr_used FROM public.ai_wallets WHERE user_id = p_user_id FOR UPDATE;
    IF v_curr_balance < p_credits THEN
        RETURN jsonb_build_object('success', false, 'error', 'Insufficient AI credits', 'code', 'INSUFFICIENT_CREDITS', 'balance', v_curr_balance, 'required', p_credits);
    END IF;

    v_new_used_big := v_curr_used::bigint + p_credits::bigint;
    IF v_new_used_big > 2147483647 THEN RAISE EXCEPTION 'Integer overflow on lifetime_used.'; END IF;
    v_new_balance := v_curr_balance - p_credits;

    INSERT INTO public.ai_credit_transactions (user_id, amount, balance_after, type, description, reference_id)
    VALUES (p_user_id, -p_credits, v_new_balance, 'generation_usage', COALESCE(p_description, 'AI Generation'), v_ref)
    ON CONFLICT (reference_id) WHERE reference_id IS NOT NULL DO NOTHING RETURNING id INTO v_tx_id;

    IF v_tx_id IS NULL THEN
        SELECT id, user_id, type, amount, balance_after INTO v_existing FROM public.ai_credit_transactions WHERE reference_id = v_ref LIMIT 1;
        IF NOT FOUND OR v_existing.user_id IS DISTINCT FROM p_user_id OR v_existing.type IS DISTINCT FROM 'generation_usage'
           OR v_existing.amount IS DISTINCT FROM (-p_credits) OR v_existing.balance_after < 0 THEN
            RAISE EXCEPTION 'Reference/accounting conflict on %.', v_ref;
        END IF;
        RETURN jsonb_build_object('success', true, 'duplicate', true, 'balance', v_curr_balance, 'deducted', 0);
    END IF;

    UPDATE public.ai_wallets SET balance = v_new_balance, lifetime_used = v_new_used_big::integer, updated_at = NOW() WHERE user_id = p_user_id;
    RETURN jsonb_build_object('success', true, 'duplicate', false, 'balance', v_new_balance, 'deducted', p_credits);
END;
$function$;

-- 5. start_ai_generation
CREATE OR REPLACE FUNCTION public.start_ai_generation(
    p_user_id uuid, p_credits integer, p_reference_id text, p_request_hash text,
    p_description text DEFAULT NULL::text, p_lease_seconds integer DEFAULT 90
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
    v_ref TEXT; v_req_hash TEXT; v_curr_balance INTEGER; v_curr_used INTEGER;
    v_new_balance INTEGER; v_new_used_big BIGINT; v_tx_id UUID; v_exec_token UUID;
    v_existing_log RECORD; v_existing_tx RECORD; v_refund_tx RECORD;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required.';
    END IF;
    IF p_user_id IS NULL THEN RAISE EXCEPTION 'p_user_id is required.'; END IF;
    v_ref := NULLIF(btrim(p_reference_id), '');
    v_req_hash := NULLIF(btrim(p_request_hash), '');
    IF v_ref IS NULL OR char_length(v_ref) > 248 OR v_ref LIKE 'refund\_%' ESCAPE '\' THEN
        RAISE EXCEPTION 'Valid non-reserved reference_id (1-248 chars) is required.';
    END IF;
    IF v_req_hash IS NULL OR v_req_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'request_hash must be 64 lowercase hex chars.'; END IF;
    IF p_credits IS NULL OR p_credits <= 0 OR p_credits > 1000000 THEN RAISE EXCEPTION 'p_credits must be 1..1000000.'; END IF;
    IF p_lease_seconds IS NULL OR p_lease_seconds < 30 OR p_lease_seconds > 300 THEN RAISE EXCEPTION 'p_lease_seconds must be 30..300.'; END IF;

    PERFORM pg_advisory_xact_lock(hashtext('ai_credit_ref:' || v_ref));

    SELECT * INTO v_existing_log FROM public.ai_generation_logs WHERE reference_id = v_ref;
    IF FOUND THEN
        IF v_existing_log.user_id IS DISTINCT FROM p_user_id OR v_existing_log.credits_debited IS DISTINCT FROM p_credits OR v_existing_log.request_hash IS DISTINCT FROM v_req_hash THEN
            RAISE EXCEPTION 'Reference conflict on % (user/credits/request_hash mismatch).', v_ref;
        END IF;
        SELECT id, user_id, type, amount, balance_after INTO v_existing_tx FROM public.ai_credit_transactions WHERE reference_id = v_ref LIMIT 1;
        IF NOT FOUND OR v_existing_tx.user_id IS DISTINCT FROM p_user_id OR v_existing_tx.type IS DISTINCT FROM 'generation_usage'
           OR v_existing_tx.amount IS DISTINCT FROM (-p_credits) OR v_existing_tx.balance_after < 0 THEN
            RAISE EXCEPTION 'Ledger/log inconsistency on %.', v_ref;
        END IF;
        SELECT balance, lifetime_used INTO v_curr_balance, v_curr_used FROM public.ai_wallets WHERE user_id = p_user_id;
        IF NOT FOUND OR v_curr_balance < 0 OR v_curr_used < 0 THEN
            RAISE EXCEPTION 'Accounting inconsistency: generation log % exists with invalid wallet.', v_ref;
        END IF;
        SELECT id, user_id, type, amount, balance_after INTO v_refund_tx FROM public.ai_credit_transactions WHERE reference_id = ('refund_' || v_ref) LIMIT 1;
        IF v_existing_log.status = 'refunded' THEN
            IF NOT FOUND OR v_refund_tx.user_id IS DISTINCT FROM p_user_id OR v_refund_tx.type IS DISTINCT FROM 'refund'
               OR v_refund_tx.amount IS DISTINCT FROM p_credits OR v_refund_tx.balance_after < p_credits THEN
                RAISE EXCEPTION 'Accounting inconsistency: refunded log % missing valid refund ledger row.', v_ref;
            END IF;
        ELSE
            IF FOUND OR v_curr_used < p_credits THEN
                RAISE EXCEPTION 'Accounting inconsistency: active/completed log % has conflicting refund or lifetime_used.', v_ref;
            END IF;
            IF v_existing_log.status = 'completed' AND (
                NULLIF(btrim(v_existing_log.result_svg), '') IS NULL
                OR v_existing_log.result_hash IS DISTINCT FROM encode(sha256(convert_to(v_existing_log.result_svg, 'UTF8')), 'hex')
            ) THEN
                RAISE EXCEPTION 'Completed log % has missing or mismatched result_hash.', v_ref;
            END IF;
        END IF;
        RETURN jsonb_build_object(
            'success', true, 'duplicate', true, 'status', v_existing_log.status,
            'execution_token', NULL, 'lease_until', v_existing_log.lease_until,
            'result_svg', v_existing_log.result_svg, 'result_image_url', v_existing_log.result_image_url,
            'balance', v_curr_balance
        );
    END IF;

    SELECT id INTO v_existing_tx FROM public.ai_credit_transactions WHERE reference_id = v_ref LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'Inconsistent state: transaction % exists without generation log.', v_ref; END IF;

    INSERT INTO public.ai_wallets (user_id, balance, lifetime_purchased, lifetime_used, updated_at)
    VALUES (p_user_id, 0, 0, 0, NOW()) ON CONFLICT (user_id) DO NOTHING;

    SELECT balance, lifetime_used INTO v_curr_balance, v_curr_used FROM public.ai_wallets WHERE user_id = p_user_id FOR UPDATE;
    IF v_curr_balance < p_credits THEN
        RETURN jsonb_build_object('success', false, 'error', 'Insufficient AI credits', 'code', 'INSUFFICIENT_CREDITS', 'balance', v_curr_balance, 'required', p_credits);
    END IF;

    v_new_used_big := v_curr_used::bigint + p_credits::bigint;
    IF v_new_used_big > 2147483647 THEN RAISE EXCEPTION 'Integer overflow on lifetime_used.'; END IF;
    v_new_balance := v_curr_balance - p_credits;

    INSERT INTO public.ai_credit_transactions (user_id, amount, balance_after, type, description, reference_id)
    VALUES (p_user_id, -p_credits, v_new_balance, 'generation_usage', COALESCE(p_description, 'LaserAI CAD Generation'), v_ref)
    ON CONFLICT (reference_id) WHERE reference_id IS NOT NULL DO NOTHING RETURNING id INTO v_tx_id;
    IF v_tx_id IS NULL THEN RAISE EXCEPTION 'Concurrent reference conflict on %.', v_ref; END IF;

    UPDATE public.ai_wallets SET balance = v_new_balance, lifetime_used = v_new_used_big::integer, updated_at = NOW() WHERE user_id = p_user_id;

    v_exec_token := gen_random_uuid();
    INSERT INTO public.ai_generation_logs (reference_id, user_id, request_hash, execution_token, status, credits_debited, lease_until)
    VALUES (v_ref, p_user_id, v_req_hash, v_exec_token, 'debited', p_credits, NOW() + make_interval(secs => p_lease_seconds));

    RETURN jsonb_build_object('success', true, 'duplicate', false, 'status', 'debited', 'execution_token', v_exec_token, 'balance', v_new_balance);
END;
$function$;

-- 6. mark_ai_generation_failure, 7. renew_ai_generation_lease, 8. complete_ai_generation
CREATE OR REPLACE FUNCTION public.mark_ai_generation_failure(
    p_user_id uuid, p_reference_id text, p_execution_token uuid,
    p_evidence_code text, p_provider_name text DEFAULT NULL::text,
    p_http_status integer DEFAULT NULL::integer, p_provider_error text DEFAULT NULL::text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE v_ref TEXT; v_mode TEXT; v_log RECORD;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required.';
    END IF;
    IF p_user_id IS NULL OR p_execution_token IS NULL THEN RAISE EXCEPTION 'p_user_id and p_execution_token are required.'; END IF;
    v_ref := NULLIF(btrim(p_reference_id), '');
    IF v_ref IS NULL OR char_length(v_ref) > 248 THEN RAISE EXCEPTION 'Valid reference_id is required.'; END IF;

    IF p_evidence_code = 'pre_provider_validation_failed' AND p_http_status IS NULL THEN
        v_mode := 'confirmed_terminal';
    ELSIF p_evidence_code = 'provider_http_4xx_rejected' AND p_provider_name IN ('recraft', 'openrouter') AND p_http_status IN (400, 401, 403, 422) THEN
        v_mode := 'confirmed_terminal';
    ELSIF p_evidence_code = 'provider_ambiguous_error' THEN
        v_mode := 'ambiguous_timeout';
    ELSIF p_evidence_code = 'process_interrupted' THEN
        v_mode := 'process_interrupted';
    ELSE
        RAISE EXCEPTION 'Invalid failure evidence combination.';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('ai_credit_ref:' || v_ref));
    SELECT * INTO v_log FROM public.ai_generation_logs WHERE reference_id = v_ref FOR UPDATE;
    IF NOT FOUND OR v_log.user_id IS DISTINCT FROM p_user_id OR v_log.execution_token IS DISTINCT FROM p_execution_token THEN
        RAISE EXCEPTION 'Unauthorized or unknown generation execution for %.', v_ref;
    END IF;
    IF v_log.status <> 'debited' THEN RAISE EXCEPTION 'Cannot mark failure on terminal status %.', v_log.status; END IF;
    IF v_log.recovery_claim_generation > 0 OR v_log.recovery_worker_id IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot mark failure after recovery claim on %.', v_ref;
    END IF;
    IF v_log.failure_mode IS NOT NULL THEN
        IF v_log.failure_mode = v_mode AND v_log.failure_evidence_code = p_evidence_code THEN
            RETURN jsonb_build_object('success', true, 'duplicate', true, 'failure_mode', v_mode);
        END IF;
        RAISE EXCEPTION 'failure_mode is immutable on %.', v_ref;
    END IF;

    UPDATE public.ai_generation_logs
    SET failure_mode = v_mode, failure_evidence_code = p_evidence_code,
        provider_name = left(p_provider_name, 32), provider_http_status = p_http_status,
        provider_error = left(p_provider_error, 500), updated_at = NOW()
    WHERE reference_id = v_ref;
    RETURN jsonb_build_object('success', true, 'duplicate', false, 'failure_mode', v_mode);
END;
$function$;

CREATE OR REPLACE FUNCTION public.renew_ai_generation_lease(
    p_user_id uuid, p_reference_id text, p_execution_token uuid, p_extend_seconds integer DEFAULT 60
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE v_ref TEXT; v_log RECORD;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required.';
    END IF;
    IF p_user_id IS NULL OR p_execution_token IS NULL THEN RAISE EXCEPTION 'p_user_id and p_execution_token are required.'; END IF;
    v_ref := NULLIF(btrim(p_reference_id), '');
    IF v_ref IS NULL OR char_length(v_ref) > 248 THEN RAISE EXCEPTION 'Valid reference_id is required.'; END IF;
    IF p_extend_seconds IS NULL OR p_extend_seconds < 15 OR p_extend_seconds > 180 THEN
        RAISE EXCEPTION 'p_extend_seconds must be between 15 and 180.';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('ai_credit_ref:' || v_ref));
    SELECT * INTO v_log FROM public.ai_generation_logs WHERE reference_id = v_ref FOR UPDATE;
    IF NOT FOUND OR v_log.user_id IS DISTINCT FROM p_user_id OR v_log.execution_token IS DISTINCT FROM p_execution_token
       OR v_log.status <> 'debited' OR v_log.failure_mode IS NOT NULL
       OR v_log.recovery_claim_generation > 0 OR v_log.recovery_worker_id IS NOT NULL
       OR NOW() > v_log.lease_until THEN
        RETURN jsonb_build_object('success', false, 'renewed', false);
    END IF;
    UPDATE public.ai_generation_logs
    SET lease_until = GREATEST(lease_until, NOW() + make_interval(secs => p_extend_seconds)), updated_at = NOW()
    WHERE reference_id = v_ref;
    RETURN jsonb_build_object('success', true, 'renewed', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_ai_generation(
    p_user_id uuid, p_reference_id text, p_execution_token uuid, p_result_svg text,
    p_result_image_url text DEFAULT NULL::text, p_result_hash text DEFAULT NULL::text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE v_ref TEXT; v_img TEXT; v_computed_hash TEXT; v_res_hash TEXT; v_log RECORD;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required.';
    END IF;
    IF p_user_id IS NULL OR p_execution_token IS NULL THEN RAISE EXCEPTION 'p_user_id and p_execution_token are required.'; END IF;
    v_ref := NULLIF(btrim(p_reference_id), '');
    IF v_ref IS NULL OR char_length(v_ref) > 248 THEN RAISE EXCEPTION 'Valid reference_id is required.'; END IF;
    IF NULLIF(btrim(p_result_svg), '') IS NULL OR octet_length(p_result_svg) > 1048576 THEN
        RAISE EXCEPTION 'Invalid p_result_svg (empty or exceeds 1 MB).';
    END IF;
    v_img := NULLIF(btrim(p_result_image_url), '');
    IF v_img IS NOT NULL AND (char_length(v_img) > 2048 OR v_img !~ '^https?://') THEN RAISE EXCEPTION 'Invalid p_result_image_url.'; END IF;

    v_computed_hash := encode(sha256(convert_to(p_result_svg, 'UTF8')), 'hex');
    v_res_hash := NULLIF(btrim(p_result_hash), '');
    IF v_res_hash IS NOT NULL AND v_res_hash IS DISTINCT FROM v_computed_hash THEN
        RAISE EXCEPTION 'p_result_hash mismatch against stored SVG.';
    END IF;
    v_res_hash := v_computed_hash;

    PERFORM pg_advisory_xact_lock(hashtext('ai_credit_ref:' || v_ref));
    SELECT * INTO v_log FROM public.ai_generation_logs WHERE reference_id = v_ref FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Generation log not found for %.', v_ref; END IF;
    IF v_log.user_id IS DISTINCT FROM p_user_id OR v_log.execution_token IS DISTINCT FROM p_execution_token THEN
        RAISE EXCEPTION 'Unauthorized execution_token or user mismatch for %.', v_ref;
    END IF;
    IF v_log.status IN ('refunded', 'manual_review') THEN
        RAISE EXCEPTION 'Cannot complete generation % in terminal status %.', v_ref, v_log.status;
    END IF;
    IF v_log.status = 'completed' THEN
        IF v_log.result_hash IS DISTINCT FROM v_res_hash OR v_log.result_svg IS DISTINCT FROM p_result_svg OR v_log.result_image_url IS DISTINCT FROM v_img THEN
            RAISE EXCEPTION 'Conflicting completion result for %.', v_ref;
        END IF;
        RETURN jsonb_build_object('success', true, 'duplicate', true, 'status', 'completed', 'result_hash', v_res_hash);
    END IF;
    IF v_log.failure_mode IS NOT NULL OR v_log.recovery_claim_generation > 0 OR v_log.recovery_worker_id IS NOT NULL OR NOW() > v_log.lease_until THEN
        RAISE EXCEPTION 'Cannot complete generation % (failure/recovery/lease check failed).', v_ref;
    END IF;

    UPDATE public.ai_generation_logs
    SET status = 'completed', result_svg = p_result_svg, result_image_url = v_img,
        result_hash = v_res_hash, completed_at = NOW(), updated_at = NOW()
    WHERE reference_id = v_ref;
    RETURN jsonb_build_object('success', true, 'duplicate', false, 'status', 'completed', 'result_hash', v_res_hash);
END;
$function$;

-- 9. claim_stale_ai_generations
CREATE OR REPLACE FUNCTION public.claim_stale_ai_generations(
    p_worker_id text, p_limit integer DEFAULT 25, p_max_attempts integer DEFAULT 5,
    p_after_lease_until timestamptz DEFAULT NULL::timestamptz, p_after_reference_id text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
    v_worker TEXT; v_cand RECORD; v_log RECORD; v_count INTEGER := 0; v_scanned INTEGER := 0;
    v_token UUID; v_scan_limit INTEGER; v_had_skipped BOOLEAN := false;
    v_last_lease TIMESTAMPTZ := NULL; v_last_ref VARCHAR(248) := NULL;
    v_items JSONB := '[]'::jsonb;
    v_next_cursor JSONB := NULL;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required.';
    END IF;
    v_worker := NULLIF(btrim(p_worker_id), '');
    IF v_worker IS NULL OR char_length(v_worker) > 128 THEN RAISE EXCEPTION 'p_worker_id must be 1-128 characters.'; END IF;
    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN RAISE EXCEPTION 'p_limit must be 1..100.'; END IF;
    IF p_max_attempts IS NULL OR p_max_attempts < 1 OR p_max_attempts > 20 THEN RAISE EXCEPTION 'p_max_attempts must be 1..20.'; END IF;

    v_scan_limit := LEAST(p_limit * 4, 400);

    FOR v_cand IN
        SELECT g.reference_id, g.lease_until
        FROM public.ai_generation_logs AS g
        WHERE g.status = 'debited'
          AND g.lease_until < (NOW() - INTERVAL '30 seconds')
          AND (g.recovery_claimed_until IS NULL OR g.recovery_claimed_until < NOW())
          AND (
              p_after_lease_until IS NULL
              OR (g.lease_until, g.reference_id) > (p_after_lease_until, COALESCE(p_after_reference_id, ''))
          )
        ORDER BY g.lease_until ASC, g.reference_id ASC
        LIMIT v_scan_limit
    LOOP
        EXIT WHEN v_count >= p_limit;
        v_scanned := v_scanned + 1;

        IF NOT pg_try_advisory_xact_lock(hashtext('ai_credit_ref:' || v_cand.reference_id)) THEN
            v_had_skipped := true;
            CONTINUE;
        END IF;

        SELECT g.* INTO v_log FROM public.ai_generation_logs AS g WHERE g.reference_id = v_cand.reference_id FOR UPDATE;
        IF NOT FOUND OR v_log.status <> 'debited'
           OR v_log.lease_until >= (NOW() - INTERVAL '30 seconds')
           OR (v_log.recovery_claimed_until IS NOT NULL AND v_log.recovery_claimed_until >= NOW()) THEN
            CONTINUE;
        END IF;

        IF v_log.failure_mode IS DISTINCT FROM 'confirmed_terminal' OR v_log.recovery_attempts >= p_max_attempts THEN
            UPDATE public.ai_generation_logs AS g
            SET status = 'manual_review', escalated_at = NOW(), recovery_claimed_until = NULL,
                recovery_worker_id = NULL, recovery_claim_token = NULL,
                last_recovery_error = CASE
                    WHEN v_log.failure_mode IS DISTINCT FROM 'confirmed_terminal' THEN 'Ambiguous/unknown provider outcome; manual review required'
                    ELSE 'Exceeded max recovery attempts'
                END,
                updated_at = NOW()
            WHERE g.reference_id = v_log.reference_id;

            v_items := v_items || jsonb_build_array(jsonb_build_object(
                'reference_id', v_log.reference_id,
                'user_id', v_log.user_id,
                'credits_debited', v_log.credits_debited,
                'recovery_attempts', v_log.recovery_attempts,
                'claim_generation', v_log.recovery_claim_generation,
                'claim_token', NULL,
                'action', 'escalated_manual_review'
            ));
        ELSE
            v_token := gen_random_uuid();
            UPDATE public.ai_generation_logs AS g
            SET recovery_claimed_until = NOW() + INTERVAL '60 seconds', recovery_worker_id = v_worker,
                recovery_claim_generation = v_log.recovery_claim_generation + 1, recovery_claim_token = v_token,
                recovery_attempts = v_log.recovery_attempts + 1, updated_at = NOW()
            WHERE g.reference_id = v_log.reference_id;

            v_items := v_items || jsonb_build_array(jsonb_build_object(
                'reference_id', v_log.reference_id,
                'user_id', v_log.user_id,
                'credits_debited', v_log.credits_debited,
                'recovery_attempts', v_log.recovery_attempts + 1,
                'claim_generation', v_log.recovery_claim_generation + 1,
                'claim_token', v_token,
                'action', 'claimed'
            ));
        END IF;

        v_last_lease := v_cand.lease_until;
        v_last_ref := v_cand.reference_id;
        v_count := v_count + 1;
    END LOOP;

    IF v_count > 0 AND NOT v_had_skipped AND (v_count = p_limit OR v_scanned = v_scan_limit) THEN
        v_next_cursor := jsonb_build_object(
            'lease_until', v_last_lease,
            'reference_id', v_last_ref
        );
    END IF;

    RETURN jsonb_build_object(
        'items', v_items,
        'count', v_count,
        'scanned', v_scanned,
        'had_skipped', v_had_skipped,
        'next_cursor', v_next_cursor
    );
END;
$function$;

-- 10. refund_ai_credits
CREATE OR REPLACE FUNCTION public.refund_ai_credits(
    p_user_id uuid, p_original_reference_id text, p_refund_mode text DEFAULT 'direct'::text,
    p_worker_id text DEFAULT NULL::text, p_claim_generation bigint DEFAULT NULL::bigint,
    p_claim_token uuid DEFAULT NULL::uuid, p_description text DEFAULT NULL::text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
    v_orig_ref TEXT; v_refund_ref TEXT; v_worker TEXT; v_orig RECORD; v_log RECORD; v_existing RECORD;
    v_curr_balance INTEGER; v_curr_used INTEGER; v_new_balance_big BIGINT; v_refund_big BIGINT;
    v_refund_credits INTEGER; v_tx_id UUID;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required.';
    END IF;
    IF p_user_id IS NULL THEN RAISE EXCEPTION 'p_user_id is required.'; END IF;
    v_orig_ref := NULLIF(btrim(p_original_reference_id), '');
    IF v_orig_ref IS NULL OR char_length(v_orig_ref) > 248 OR v_orig_ref LIKE 'refund\_%' ESCAPE '\' THEN
        RAISE EXCEPTION 'Valid non-reserved original reference_id (1-248 chars) is required.';
    END IF;
    IF p_refund_mode IS NULL OR p_refund_mode NOT IN ('direct', 'recovery') THEN
        RAISE EXCEPTION 'p_refund_mode must be direct or recovery.';
    END IF;
    v_worker := NULLIF(btrim(p_worker_id), '');
    IF v_worker IS NOT NULL AND char_length(v_worker) > 128 THEN RAISE EXCEPTION 'p_worker_id exceeds 128 characters.'; END IF;
    v_refund_ref := 'refund_' || v_orig_ref;

    PERFORM pg_advisory_xact_lock(hashtext('ai_credit_ref:' || v_orig_ref));
    SELECT balance, lifetime_used INTO v_curr_balance, v_curr_used FROM public.ai_wallets WHERE user_id = p_user_id FOR UPDATE;
    IF NOT FOUND OR v_curr_balance < 0 OR v_curr_used < 0 THEN
        RAISE EXCEPTION 'Wallet missing or invalid counters for user %.', p_user_id;
    END IF;

    SELECT id, user_id, type, amount, balance_after INTO v_orig FROM public.ai_credit_transactions WHERE reference_id = v_orig_ref LIMIT 1;
    IF NOT FOUND OR v_orig.user_id IS DISTINCT FROM p_user_id OR v_orig.type IS DISTINCT FROM 'generation_usage' OR v_orig.amount >= 0 THEN
        RAISE EXCEPTION 'Invalid or missing original debit for refund on %.', v_orig_ref;
    END IF;
    v_refund_big := ABS(v_orig.amount::bigint);
    IF v_refund_big <= 0 OR v_refund_big > 1000000 THEN RAISE EXCEPTION 'Invalid refund amount (%) on %.', v_refund_big, v_orig_ref; END IF;
    v_refund_credits := v_refund_big::integer;

    SELECT * INTO v_log FROM public.ai_generation_logs WHERE reference_id = v_orig_ref FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Generation log not found for %; legacy debits require manual admin review.', v_orig_ref; END IF;
    IF v_log.user_id IS DISTINCT FROM p_user_id OR v_log.credits_debited IS DISTINCT FROM v_refund_credits THEN
        RAISE EXCEPTION 'Generation log mismatch for %.', v_orig_ref;
    END IF;

    SELECT id, user_id, type, amount, balance_after INTO v_existing FROM public.ai_credit_transactions WHERE reference_id = v_refund_ref LIMIT 1;
    IF FOUND THEN
        IF v_existing.user_id IS DISTINCT FROM p_user_id OR v_existing.type IS DISTINCT FROM 'refund'
           OR v_existing.amount IS DISTINCT FROM v_refund_credits
           OR v_existing.balance_after < v_refund_credits
           OR v_log.status IS DISTINCT FROM 'refunded'
           OR v_log.failure_mode IS DISTINCT FROM 'confirmed_terminal' THEN
            RAISE EXCEPTION 'Inconsistent refund state on % (ledger/log/balance_after mismatch).', v_refund_ref;
        END IF;
        RETURN jsonb_build_object('success', true, 'duplicate', true, 'balance', v_curr_balance, 'refunded', 0);
    END IF;

    IF v_log.status IN ('completed', 'manual_review') THEN RAISE EXCEPTION 'Cannot refund generation % in status %.', v_orig_ref, v_log.status; END IF;
    IF v_log.status IS DISTINCT FROM 'debited' THEN RAISE EXCEPTION 'Inconsistent state: log status is % without refund ledger row.', v_log.status; END IF;
    IF v_log.failure_mode IS DISTINCT FROM 'confirmed_terminal' THEN
        RAISE EXCEPTION 'Refund denied: failure_mode (%) is not confirmed_terminal for %.', v_log.failure_mode, v_orig_ref;
    END IF;

    IF p_refund_mode = 'direct' THEN
        IF v_log.recovery_claim_generation > 0 OR v_log.recovery_worker_id IS NOT NULL THEN
            RETURN jsonb_build_object('success', false, 'code', 'RECOVERY_OWNED', 'refunded', 0);
        END IF;
        IF NOW() > v_log.lease_until THEN
            RETURN jsonb_build_object('success', false, 'code', 'LEASE_EXPIRED_USE_RECOVERY', 'refunded', 0);
        END IF;
    ELSE
        IF v_worker IS NULL OR p_claim_generation IS NULL OR p_claim_token IS NULL
           OR v_log.recovery_claim_generation = 0
           OR v_log.recovery_worker_id IS DISTINCT FROM v_worker
           OR v_log.recovery_claim_generation IS DISTINCT FROM p_claim_generation
           OR v_log.recovery_claim_token IS DISTINCT FROM p_claim_token
           OR v_log.recovery_claimed_until IS NULL OR v_log.recovery_claimed_until < NOW() THEN
            RAISE EXCEPTION 'Fencing token / recovery claim expired or superseded for %.', v_orig_ref;
        END IF;
    END IF;

    IF v_curr_used < v_refund_credits THEN
        RAISE EXCEPTION 'Accounting inconsistency: lifetime_used (%) < refund (%) for user %.', v_curr_used, v_refund_credits, p_user_id;
    END IF;
    v_new_balance_big := v_curr_balance::bigint + v_refund_big;
    IF v_new_balance_big > 2147483647 THEN RAISE EXCEPTION 'Integer overflow on wallet balance.'; END IF;

    INSERT INTO public.ai_credit_transactions (user_id, amount, balance_after, type, description, reference_id)
    VALUES (p_user_id, v_refund_credits, v_new_balance_big::integer, 'refund', COALESCE(p_description, 'Refund for failed generation (' || v_orig_ref || ')'), v_refund_ref)
    ON CONFLICT (reference_id) WHERE reference_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_tx_id;

    IF v_tx_id IS NULL THEN
        SELECT id, user_id, type, amount, balance_after INTO v_existing FROM public.ai_credit_transactions WHERE reference_id = v_refund_ref LIMIT 1;
        SELECT * INTO v_log FROM public.ai_generation_logs WHERE reference_id = v_orig_ref FOR UPDATE;
        IF NOT FOUND OR v_existing.user_id IS DISTINCT FROM p_user_id OR v_existing.type IS DISTINCT FROM 'refund'
           OR v_existing.amount IS DISTINCT FROM v_refund_credits
           OR v_existing.balance_after < v_refund_credits
           OR v_log.status IS DISTINCT FROM 'refunded'
           OR v_log.failure_mode IS DISTINCT FROM 'confirmed_terminal' THEN
            RAISE EXCEPTION 'Inconsistent refund state on % (ledger/log mismatch).', v_refund_ref;
        END IF;
        RETURN jsonb_build_object('success', true, 'duplicate', true, 'balance', v_curr_balance, 'refunded', 0);
    END IF;

    UPDATE public.ai_wallets SET balance = v_new_balance_big::integer, lifetime_used = lifetime_used - v_refund_credits, updated_at = NOW() WHERE user_id = p_user_id;
    UPDATE public.ai_generation_logs SET status = 'refunded', recovery_claimed_until = NULL, recovery_claim_token = NULL, updated_at = NOW() WHERE reference_id = v_orig_ref;
    RETURN jsonb_build_object('success', true, 'duplicate', false, 'balance', v_new_balance_big::integer, 'refunded', v_refund_credits);
END;
$function$;

-- 11. Explicit function privileges (NO GRANT OPTION)
REVOKE ALL ON FUNCTION public.add_ai_credits(uuid, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_ai_credits(uuid, integer, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.deduct_ai_credits(uuid, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deduct_ai_credits(uuid, integer, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.start_ai_generation(uuid, integer, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_ai_generation(uuid, integer, text, text, text, integer) TO service_role;
REVOKE ALL ON FUNCTION public.mark_ai_generation_failure(uuid, text, uuid, text, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_ai_generation_failure(uuid, text, uuid, text, text, integer, text) TO service_role;
REVOKE ALL ON FUNCTION public.renew_ai_generation_lease(uuid, text, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.renew_ai_generation_lease(uuid, text, uuid, integer) TO service_role;
REVOKE ALL ON FUNCTION public.complete_ai_generation(uuid, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_ai_generation(uuid, text, uuid, text, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.claim_stale_ai_generations(text, integer, integer, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_stale_ai_generations(text, integer, integer, timestamptz, text) TO service_role;
REVOKE ALL ON FUNCTION public.refund_ai_credits(uuid, text, text, text, bigint, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_ai_credits(uuid, text, text, text, bigint, uuid, text) TO service_role;

-- 12. Post-Creation Complete Role-Graph, Table ACL & RPC Verification (same transaction; fails closed)
DO $$
DECLARE
    v_bad TEXT;
    v_pg_ver INTEGER := current_setting('server_version_num')::integer;
BEGIN
    SELECT rolname INTO v_bad
    FROM pg_roles
    WHERE rolsuper AND rolname NOT IN ('postgres', 'supabase_admin')
    LIMIT 1;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'Post-creation check failed: unexpected superuser role %.', v_bad;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('authenticator', 'supabase_storage_admin', 'supabase_realtime_admin') AND rolinherit)
       OR pg_has_role('authenticator'::regrole, 'service_role'::regrole, 'USAGE')
       OR pg_has_role('authenticator'::regrole, 'authenticated'::regrole, 'USAGE')
       OR NOT pg_has_role('authenticator'::regrole, 'service_role'::regrole, 'MEMBER')
       OR NOT pg_has_role('authenticator'::regrole, 'authenticated'::regrole, 'MEMBER') THEN
        RAISE EXCEPTION 'Post-creation check failed: authenticator/storage_admin inheritance or SET ROLE configuration unsafe.';
    END IF;

    IF v_pg_ver >= 160000 THEN
        EXECUTE $chk$
            SELECT mr.rolname || '->' || tr.rolname
            FROM pg_auth_members m
            JOIN pg_roles mr ON mr.oid = m.member
            JOIN pg_roles tr ON tr.oid = m.roleid
            JOIN pg_roles gr ON gr.oid = m.grantor
            WHERE mr.rolname IN ('authenticator', 'supabase_storage_admin', 'supabase_realtime_admin')
              AND (m.inherit_option OR m.admin_option OR NOT m.set_option OR gr.rolname <> 'supabase_admin')
            LIMIT 1
        $chk$ INTO v_bad;
        IF v_bad IS NOT NULL THEN
            RAISE EXCEPTION 'Post-creation check failed: PG16+ membership options unsafe (%).', v_bad;
        END IF;
    END IF;

    WITH RECURSIVE role_graph(member_oid, target_oid) AS (
        SELECT m.member, m.roleid
        FROM pg_auth_members m
        UNION
        SELECT g.member_oid, m.roleid
        FROM role_graph g
        JOIN pg_auth_members m ON m.member = g.target_oid
    )
    SELECT mr.rolname || '->' || tr.rolname INTO v_bad
    FROM role_graph g
    JOIN pg_roles mr ON mr.oid = g.member_oid
    JOIN pg_roles tr ON tr.oid = g.target_oid
    WHERE tr.rolname IN ('service_role', 'authenticated', 'postgres', 'supabase_admin')
      AND (pg_has_role(mr.oid, tr.oid, 'MEMBER') OR pg_has_role(mr.oid, tr.oid, 'USAGE'))
      AND mr.rolname NOT IN ('postgres', 'supabase_admin')
      AND NOT (
          mr.rolname IN ('authenticator', 'supabase_storage_admin', 'supabase_realtime_admin')
          AND tr.rolname IN ('authenticated', 'service_role')
          AND pg_has_role(mr.oid, tr.oid, 'MEMBER')
          AND NOT pg_has_role(mr.oid, tr.oid, 'USAGE')
      )
    LIMIT 1;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'Post-creation check failed: unexpected direct/transitive role membership (%).', v_bad;
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_class c
        WHERE c.oid = 'public.ai_generation_logs'::regclass
          AND (
              pg_get_userbyid(c.relowner) NOT IN ('postgres', 'supabase_admin')
              OR c.relacl IS NULL
              OR EXISTS (
                  SELECT 1 FROM aclexplode(c.relacl) a
                  LEFT JOIN pg_roles r ON r.oid = a.grantee
                  WHERE a.is_grantable
                     OR a.grantee = 0
                     OR r.rolname IS NULL
                     OR r.rolname = 'anon'
                     OR (a.grantee <> c.relowner AND r.rolname NOT IN ('authenticated', 'service_role'))
                     OR (r.rolname = 'authenticated' AND a.privilege_type <> 'SELECT')
                     OR (r.rolname = 'service_role' AND a.privilege_type NOT IN ('SELECT','INSERT','UPDATE','DELETE'))
              )
              OR NOT EXISTS (SELECT 1 FROM aclexplode(c.relacl) a JOIN pg_roles r ON r.oid = a.grantee WHERE r.rolname = 'authenticated' AND a.privilege_type = 'SELECT' AND NOT a.is_grantable)
              OR (SELECT COUNT(DISTINCT a.privilege_type) FROM aclexplode(c.relacl) a JOIN pg_roles r ON r.oid = a.grantee WHERE r.rolname = 'service_role' AND a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE') AND NOT a.is_grantable) <> 4
          )
    ) THEN
        RAISE EXCEPTION 'Post-creation check failed: ai_generation_logs table owner or ACL incompatible.';
    END IF;

    WITH expected_post_rpcs(fn, nargs, arg_types, arg_names, expected_roles) AS (
        VALUES
            ('add_ai_credits', 4::smallint,
             ARRAY['uuid'::regtype,'integer'::regtype,'text'::regtype,'text'::regtype]::oid[],
             ARRAY['p_user_id','p_credits','p_reference_id','p_description']::text[],
             ARRAY['service_role']::text[]),
            ('deduct_ai_credits', 4::smallint,
             ARRAY['uuid'::regtype,'integer'::regtype,'text'::regtype,'text'::regtype]::oid[],
             ARRAY['p_user_id','p_credits','p_reference_id','p_description']::text[],
             ARRAY['service_role']::text[]),
            ('get_or_create_ai_wallet', 1::smallint,
             ARRAY['uuid'::regtype]::oid[],
             ARRAY['p_user_id']::text[],
             ARRAY['authenticated','service_role']::text[]),
            ('start_ai_generation', 6::smallint,
             ARRAY['uuid'::regtype,'integer'::regtype,'text'::regtype,'text'::regtype,'text'::regtype,'integer'::regtype]::oid[],
             ARRAY['p_user_id','p_credits','p_reference_id','p_request_hash','p_description','p_lease_seconds']::text[],
             ARRAY['service_role']::text[]),
            ('mark_ai_generation_failure', 7::smallint,
             ARRAY['uuid'::regtype,'text'::regtype,'uuid'::regtype,'text'::regtype,'text'::regtype,'integer'::regtype,'text'::regtype]::oid[],
             ARRAY['p_user_id','p_reference_id','p_execution_token','p_evidence_code','p_provider_name','p_http_status','p_provider_error']::text[],
             ARRAY['service_role']::text[]),
            ('renew_ai_generation_lease', 4::smallint,
             ARRAY['uuid'::regtype,'text'::regtype,'uuid'::regtype,'integer'::regtype]::oid[],
             ARRAY['p_user_id','p_reference_id','p_execution_token','p_extend_seconds']::text[],
             ARRAY['service_role']::text[]),
            ('complete_ai_generation', 6::smallint,
             ARRAY['uuid'::regtype,'text'::regtype,'uuid'::regtype,'text'::regtype,'text'::regtype,'text'::regtype]::oid[],
             ARRAY['p_user_id','p_reference_id','p_execution_token','p_result_svg','p_result_image_url','p_result_hash']::text[],
             ARRAY['service_role']::text[]),
            ('claim_stale_ai_generations', 5::smallint,
             ARRAY['text'::regtype,'integer'::regtype,'integer'::regtype,'timestamptz'::regtype,'text'::regtype]::oid[],
             ARRAY['p_worker_id','p_limit','p_max_attempts','p_after_lease_until','p_after_reference_id']::text[],
             ARRAY['service_role']::text[]),
            ('refund_ai_credits', 7::smallint,
             ARRAY['uuid'::regtype,'text'::regtype,'text'::regtype,'text'::regtype,'bigint'::regtype,'uuid'::regtype,'text'::regtype]::oid[],
             ARRAY['p_user_id','p_original_reference_id','p_refund_mode','p_worker_id','p_claim_generation','p_claim_token','p_description']::text[],
             ARRAY['service_role']::text[])
    )
    SELECT COALESCE(
        (SELECT 'post_missing_rpc:' || r.fn
         FROM expected_post_rpcs r
         WHERE NOT EXISTS (
             SELECT 1 FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid
             WHERE n.nspname = 'public' AND p.proname = r.fn AND p.prokind = 'f'
               AND p.pronargs = r.nargs
               AND (SELECT array_agg(t.oid ORDER BY t.ord) FROM unnest(p.proargtypes::oid[]) WITH ORDINALITY AS t(oid, ord)) = r.arg_types
               AND p.proargnames IS NOT DISTINCT FROM r.arg_names
               AND p.proargmodes IS NULL
         )
         LIMIT 1),
        (SELECT 'post_unexpected_overload_or_signature:' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
         FROM pg_proc p
         JOIN pg_namespace n ON p.pronamespace = n.oid
         JOIN expected_post_rpcs r ON r.fn = p.proname
         WHERE n.nspname = 'public'
           AND (
               p.prokind <> 'f'
               OR p.pronargs <> r.nargs
               OR (SELECT array_agg(t.oid ORDER BY t.ord) FROM unnest(p.proargtypes::oid[]) WITH ORDINALITY AS t(oid, ord)) IS DISTINCT FROM r.arg_types
               OR p.proargnames IS DISTINCT FROM r.arg_names
               OR p.proargmodes IS NOT NULL
           )
         LIMIT 1),
        (SELECT 'post_unsafe_rpc:' || p.proname
         FROM pg_proc p
         JOIN pg_namespace n ON p.pronamespace = n.oid
         JOIN expected_post_rpcs r ON r.fn = p.proname
           AND p.prokind = 'f' AND p.pronargs = r.nargs
           AND (SELECT array_agg(t.oid ORDER BY t.ord) FROM unnest(p.proargtypes::oid[]) WITH ORDINALITY AS t(oid, ord)) = r.arg_types
           AND p.proargnames IS NOT DISTINCT FROM r.arg_names
           AND p.proargmodes IS NULL
         WHERE n.nspname = 'public'
           AND (
               NOT p.prosecdef
               OR pg_get_userbyid(p.proowner) NOT IN ('postgres', 'supabase_admin')
               OR NOT ('search_path=public' = ANY (COALESCE(p.proconfig, ARRAY[]::text[])))
               OR p.proacl IS NULL
               OR EXISTS (
                   SELECT 1 FROM aclexplode(p.proacl) a
                   LEFT JOIN pg_roles rl ON rl.oid = a.grantee
                   WHERE a.privilege_type = 'EXECUTE'
                     AND (
                         a.is_grantable
                         OR a.grantee = 0
                         OR rl.rolname IS NULL
                         OR rl.rolname = 'anon'
                         OR (a.grantee <> p.proowner AND NOT (rl.rolname = ANY (r.expected_roles)))
                     )
               )
               OR EXISTS (
                   SELECT 1 FROM unnest(r.expected_roles) AS req(rol)
                   WHERE NOT EXISTS (
                       SELECT 1 FROM aclexplode(p.proacl) a
                       JOIN pg_roles rl ON rl.oid = a.grantee
                       WHERE rl.rolname = req.rol AND a.privilege_type = 'EXECUTE' AND NOT a.is_grantable
                   )
               )
           )
         LIMIT 1)
    ) INTO v_bad;

    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'Post-creation RPC verification failed: %.', v_bad;
    END IF;
END $$;
