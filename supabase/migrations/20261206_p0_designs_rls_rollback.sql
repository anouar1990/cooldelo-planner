-- Rollback for 20261206_p0_designs_rls.sql
DROP POLICY IF EXISTS "Allow admins to insert designs" ON public.designs;
DROP POLICY IF EXISTS "Allow admins to update designs" ON public.designs;
DROP POLICY IF EXISTS "Allow admins to delete designs" ON public.designs;

CREATE POLICY "Allow admins to insert designs" ON public.designs FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow admins to update designs" ON public.designs FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow admins to delete designs" ON public.designs FOR DELETE TO authenticated USING (true);
