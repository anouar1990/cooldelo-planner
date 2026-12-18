-- Rollback for 20261217_p0_design_vault_rls.sql
-- Precondition: Before executing the forward migration, snapshot any live ad-hoc policies
-- or grants on public.designs in Supabase that differ from 20261206_p0_designs_rls.sql.

GRANT SELECT ON public.designs TO authenticated;

DROP POLICY IF EXISTS "Allow authenticated users to view design catalog" ON public.designs;
CREATE POLICY "Allow authenticated users to view designs"
ON public.designs
FOR SELECT
TO authenticated
USING (true);

-- Restore prior admin write policies defined in 20261206_p0_designs_rls.sql
DROP POLICY IF EXISTS "Allow admins to insert designs" ON public.designs;
CREATE POLICY "Allow admins to insert designs"
ON public.designs
FOR INSERT
TO authenticated
WITH CHECK (
  COALESCE(
    lower(auth.jwt() ->> 'email') = ANY (ARRAY[
      'admin@cooldelo.com',
      'anouarkharbache@gmail.com',
      'anouar@cooldelo.com',
      'anouar.kharbache@gmail.com'
    ]),
    false
  )
);

DROP POLICY IF EXISTS "Allow admins to update designs" ON public.designs;
CREATE POLICY "Allow admins to update designs"
ON public.designs
FOR UPDATE
TO authenticated
USING (
  COALESCE(
    lower(auth.jwt() ->> 'email') = ANY (ARRAY[
      'admin@cooldelo.com',
      'anouarkharbache@gmail.com',
      'anouar@cooldelo.com',
      'anouar.kharbache@gmail.com'
    ]),
    false
  )
)
WITH CHECK (
  COALESCE(
    lower(auth.jwt() ->> 'email') = ANY (ARRAY[
      'admin@cooldelo.com',
      'anouarkharbache@gmail.com',
      'anouar@cooldelo.com',
      'anouar.kharbache@gmail.com'
    ]),
    false
  )
);

DROP POLICY IF EXISTS "Allow admins to delete designs" ON public.designs;
CREATE POLICY "Allow admins to delete designs"
ON public.designs
FOR DELETE
TO authenticated
USING (
  COALESCE(
    lower(auth.jwt() ->> 'email') = ANY (ARRAY[
      'admin@cooldelo.com',
      'anouarkharbache@gmail.com',
      'anouar@cooldelo.com',
      'anouar.kharbache@gmail.com'
    ]),
    false
  )
);
