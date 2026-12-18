-- ============================================================================
-- STAGING ONLY — Target: 0machine-staging (aokqgkwlbnxclrnawtja)
-- Step 0: Read-Only PG 17.12 Preflight (includes strict supabase_realtime_admin check
--         and non-blocking informational pg_default_acl inspection)
-- ============================================================================
SELECT
  current_database() AS db,
  current_setting('server_version') AS pg_version,
  current_setting('server_version_num')::integer >= 160000 AS is_pg16_plus,
  (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public') AS public_table_count,
  (SELECT count(*) FROM pg_sequences WHERE schemaname = 'public') AS public_sequence_count,
  (SELECT count(*) FROM storage.buckets) AS bucket_count,
  (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('storage.objects')) AS storage_objects_rls_enabled,
  (SELECT count(*) = 4 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator')) AS required_roles_present,
  CASE
    WHEN (SELECT count(*) = 4 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator')) THEN (
      NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('authenticator','supabase_storage_admin','supabase_realtime_admin') AND rolinherit)
      AND NOT pg_has_role('authenticator'::regrole, 'service_role'::regrole, 'USAGE')
      AND NOT pg_has_role('authenticator'::regrole, 'authenticated'::regrole, 'USAGE')
      AND pg_has_role('authenticator'::regrole, 'service_role'::regrole, 'MEMBER')
      AND pg_has_role('authenticator'::regrole, 'authenticated'::regrole, 'MEMBER')
      AND pg_has_role('authenticator'::regrole, 'service_role'::regrole, 'SET')
      AND pg_has_role('authenticator'::regrole, 'authenticated'::regrole, 'SET')
    )
    ELSE false
  END AS authenticator_config_ok,
  (SELECT array_agg(policyname) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects') AS existing_storage_policies,
  (SELECT array_agg(rolname) FROM pg_roles WHERE rolsuper AND rolname NOT IN ('postgres','supabase_admin')) AS unexpected_superusers,
  (SELECT array_agg(mr.rolname || '->' || tr.rolname || '(inh=' || m.inherit_option || ',adm=' || m.admin_option || ',set=' || m.set_option || ',by=' || gr.rolname || ')')
   FROM pg_auth_members m
   JOIN pg_roles mr ON mr.oid = m.member
   JOIN pg_roles tr ON tr.oid = m.roleid
   JOIN pg_roles gr ON gr.oid = m.grantor
   WHERE mr.rolname IN ('authenticator','supabase_storage_admin','supabase_realtime_admin')
     AND (m.inherit_option OR m.admin_option OR NOT m.set_option OR gr.rolname <> 'supabase_admin')) AS unsafe_pg16_memberships,
  (WITH RECURSIVE role_graph(member_oid, target_oid) AS (
     SELECT m.member, m.roleid FROM pg_auth_members m
     UNION
     SELECT g.member_oid, m.roleid FROM role_graph g JOIN pg_auth_members m ON m.member = g.target_oid
   )
   SELECT array_agg(DISTINCT mr.rolname || '->' || tr.rolname)
   FROM role_graph g
   JOIN pg_roles mr ON mr.oid = g.member_oid
   JOIN pg_roles tr ON tr.oid = g.target_oid
   WHERE tr.rolname IN ('service_role','authenticated','postgres','supabase_admin')
     AND (pg_has_role(mr.oid, tr.oid, 'MEMBER') OR pg_has_role(mr.oid, tr.oid, 'USAGE') OR pg_has_role(mr.oid, tr.oid, 'SET'))
     AND mr.rolname NOT IN ('postgres','supabase_admin')
     AND NOT (
       mr.rolname IN ('authenticator','supabase_storage_admin','supabase_realtime_admin')
       AND tr.rolname IN ('authenticated','service_role')
       AND pg_has_role(mr.oid, tr.oid, 'MEMBER')
       AND pg_has_role(mr.oid, tr.oid, 'SET')
       AND NOT pg_has_role(mr.oid, tr.oid, 'USAGE')
     )) AS unexpected_role_graph_edges,
  -- Informational ONLY (does NOT fail Step 0): future-object default ACLs in public schema
  (SELECT jsonb_agg(
     jsonb_build_object(
       'owner', pg_get_userbyid(d.defaclrole),
       'objtype', d.defaclobjtype,
       'grantee', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
       'privilege', a.privilege_type,
       'grantable', a.is_grantable
     )
   )
   FROM pg_default_acl d
   CROSS JOIN LATERAL aclexplode(d.defaclacl) a
   WHERE d.defaclnamespace = 'public'::regnamespace) AS informational_public_default_acls;
