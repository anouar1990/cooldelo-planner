-- P0 Security Remediation: Phase 2 — Restrict public.designs write policies to verified admins
-- Reversible via 20261206_p0_designs_rls_rollback.sql

DROP POLICY IF EXISTS "Allow admins to insert designs" ON public.designs;
DROP POLICY IF EXISTS "Allow admins to update designs" ON public.designs;
DROP POLICY IF EXISTS "Allow admins to delete designs" ON public.designs;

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
