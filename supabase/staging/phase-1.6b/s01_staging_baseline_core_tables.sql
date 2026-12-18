-- ============================================================================
-- STAGING ONLY — Target: 0machine-staging (aokqgkwlbnxclrnawtja)
-- S01 (Step 1): Preflight + Reconstructed Core Tables + 8-Privilege Revokes
--               + Non-Overlapping InitPlan RLS + handle_new_user() Trigger
-- ============================================================================

DO $$
DECLARE
  v_existing text;
BEGIN
  IF current_setting('server_version_num')::integer < 150000 THEN
    RAISE EXCEPTION 'Preflight failed: PostgreSQL 15+ required (found %).', current_setting('server_version');
  END IF;

  SELECT table_name INTO v_existing
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_name IN (
      'clients', 'projects', 'project_time_logs', 'materials',
      'machine_profiles', 'business_settings', 'user_settings',
      'invoices', 'blogs', 'contact_messages', 'analytics_events',
      'designs', 'ai_wallets', 'payment_gateways', 'stripe_webhook_events'
    )
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: unexpected existing table public.% in fresh staging schema.', v_existing;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- 1. clients
CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  phone text,
  notes text,
  created_at timestamptz DEFAULT now()
);
REVOKE ALL ON TABLE public.clients FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.clients TO authenticated, service_role;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clients_owner" ON public.clients;
CREATE POLICY "clients_owner" ON public.clients FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

-- 2. projects
CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'planned',
  image_uri text,
  photo_url text,
  machine text,
  material_id text,
  material_thickness numeric,
  material_cost_per_unit numeric,
  material_quantity numeric,
  selling_price numeric,
  time_elapsed numeric DEFAULT 0,
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  due_date text,
  is_template boolean DEFAULT false,
  template_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.projects FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.projects TO authenticated, service_role;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS set_projects_updated_at ON public.projects;
CREATE TRIGGER set_projects_updated_at BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP POLICY IF EXISTS "Users can view their own projects." ON public.projects;
DROP POLICY IF EXISTS "Users can insert their own projects." ON public.projects;
DROP POLICY IF EXISTS "Users can update their own projects." ON public.projects;
DROP POLICY IF EXISTS "Users can delete their own projects." ON public.projects;
CREATE POLICY "Users can view their own projects." ON public.projects FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Users can insert their own projects." ON public.projects FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can update their own projects." ON public.projects FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can delete their own projects." ON public.projects FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 3. project_time_logs
CREATE TABLE public.project_time_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  start_time timestamptz NOT NULL,
  end_time timestamptz,
  duration_seconds integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.project_time_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.project_time_logs TO authenticated, service_role;
ALTER TABLE public.project_time_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own project time logs." ON public.project_time_logs;
DROP POLICY IF EXISTS "Users can insert their own project time logs." ON public.project_time_logs;
DROP POLICY IF EXISTS "Users can update their own project time logs." ON public.project_time_logs;
DROP POLICY IF EXISTS "Users can delete their own project time logs." ON public.project_time_logs;
CREATE POLICY "Users can view their own project time logs." ON public.project_time_logs FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = project_time_logs.project_id AND projects.user_id = (select auth.uid())));
CREATE POLICY "Users can insert their own project time logs." ON public.project_time_logs FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = project_time_logs.project_id AND projects.user_id = (select auth.uid())));
CREATE POLICY "Users can update their own project time logs." ON public.project_time_logs FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = project_time_logs.project_id AND projects.user_id = (select auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = project_time_logs.project_id AND projects.user_id = (select auth.uid())));
CREATE POLICY "Users can delete their own project time logs." ON public.project_time_logs FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects WHERE projects.id = project_time_logs.project_id AND projects.user_id = (select auth.uid())));

-- 4. materials
CREATE TABLE public.materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL,
  thickness numeric NOT NULL,
  cost_per_unit numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.materials FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.materials TO authenticated, service_role;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS set_materials_updated_at ON public.materials;
CREATE TRIGGER set_materials_updated_at BEFORE UPDATE ON public.materials FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP POLICY IF EXISTS "Users can view their own materials." ON public.materials;
DROP POLICY IF EXISTS "Users can insert their own materials." ON public.materials;
DROP POLICY IF EXISTS "Users can update their own materials." ON public.materials;
DROP POLICY IF EXISTS "Users can delete their own materials." ON public.materials;
CREATE POLICY "Users can view their own materials." ON public.materials FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Users can insert their own materials." ON public.materials FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can update their own materials." ON public.materials FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can delete their own materials." ON public.materials FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 5. machine_profiles
CREATE TABLE public.machine_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text,
  power numeric,
  speed numeric,
  notes text,
  created_at timestamptz DEFAULT now()
);
REVOKE ALL ON TABLE public.machine_profiles FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.machine_profiles TO authenticated, service_role;
ALTER TABLE public.machine_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "machines_owner" ON public.machine_profiles;
CREATE POLICY "machines_owner" ON public.machine_profiles FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

-- 6. business_settings
CREATE TABLE public.business_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  phone text,
  address text,
  tax_id text,
  bank_details text,
  updated_at timestamptz DEFAULT now()
);
REVOKE ALL ON TABLE public.business_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.business_settings TO authenticated, service_role;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS set_business_settings_updated_at ON public.business_settings;
CREATE TRIGGER set_business_settings_updated_at BEFORE UPDATE ON public.business_settings FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP POLICY IF EXISTS "Users can view their own business settings" ON public.business_settings;
DROP POLICY IF EXISTS "Users can insert their own business settings" ON public.business_settings;
DROP POLICY IF EXISTS "Users can update their own business settings" ON public.business_settings;
DROP POLICY IF EXISTS "Users can delete their own business settings" ON public.business_settings;
CREATE POLICY "Users can view their own business settings" ON public.business_settings FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Users can insert their own business settings" ON public.business_settings FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can update their own business settings" ON public.business_settings FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can delete their own business settings" ON public.business_settings FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 7. user_settings (no DELETE grant for authenticated)
CREATE TABLE public.user_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  hourly_rate numeric NOT NULL DEFAULT 25,
  plan varchar(50) DEFAULT 'free',
  billing_cycle varchar(20) DEFAULT 'monthly',
  subscription_status varchar(50) NOT NULL DEFAULT 'free',
  stripe_customer_id varchar(255),
  stripe_subscription_id varchar(255),
  subscription_price_id varchar(255),
  current_period_end timestamptz,
  cancel_at_period_end boolean DEFAULT false,
  unbilled_invoices integer DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_settings_stripe_cust ON public.user_settings (stripe_customer_id);
CREATE INDEX IF NOT EXISTS idx_user_settings_stripe_sub ON public.user_settings (stripe_subscription_id);
REVOKE ALL ON TABLE public.user_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.user_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_settings TO service_role;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS set_user_settings_updated_at ON public.user_settings;
CREATE TRIGGER set_user_settings_updated_at BEFORE UPDATE ON public.user_settings FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP POLICY IF EXISTS "Users can view their own settings." ON public.user_settings;
DROP POLICY IF EXISTS "Users can insert their own settings." ON public.user_settings;
DROP POLICY IF EXISTS "Users can update their own settings." ON public.user_settings;
CREATE POLICY "Users can view their own settings." ON public.user_settings FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Users can insert their own settings." ON public.user_settings FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can update their own settings." ON public.user_settings FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

-- 8. invoices
CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  invoice_number text NOT NULL,
  client_name text NOT NULL,
  client_email text,
  client_address text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  tax_rate numeric DEFAULT 0,
  total numeric NOT NULL,
  status text DEFAULT 'draft',
  due_date text,
  billed boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);
REVOKE ALL ON TABLE public.invoices FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.invoices TO authenticated, service_role;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own invoices" ON public.invoices;
DROP POLICY IF EXISTS "Users can insert their own invoices" ON public.invoices;
DROP POLICY IF EXISTS "Users can update their own invoices" ON public.invoices;
DROP POLICY IF EXISTS "Users can delete their own invoices" ON public.invoices;
CREATE POLICY "Users can view their own invoices" ON public.invoices FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Users can insert their own invoices" ON public.invoices FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can update their own invoices" ON public.invoices FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can delete their own invoices" ON public.invoices FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 9. blogs (anon SELECT only; authenticated SELECT + non-overlapping admin INSERT/UPDATE/DELETE)
CREATE TABLE public.blogs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  excerpt text,
  content text NOT NULL,
  author text NOT NULL DEFAULT '0Machine Team',
  cover_image text,
  published_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.blogs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.blogs TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.blogs TO authenticated, service_role;
ALTER TABLE public.blogs ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS set_blogs_updated_at ON public.blogs;
CREATE TRIGGER set_blogs_updated_at BEFORE UPDATE ON public.blogs FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP POLICY IF EXISTS "Public can read blogs" ON public.blogs;
DROP POLICY IF EXISTS "Allow admin manage blogs" ON public.blogs;
DROP POLICY IF EXISTS "Allow admin insert blogs" ON public.blogs;
DROP POLICY IF EXISTS "Allow admin update blogs" ON public.blogs;
DROP POLICY IF EXISTS "Allow admin delete blogs" ON public.blogs;
CREATE POLICY "Public can read blogs" ON public.blogs FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow admin insert blogs" ON public.blogs FOR INSERT TO authenticated
  WITH CHECK (COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true);
CREATE POLICY "Allow admin update blogs" ON public.blogs FOR UPDATE TO authenticated
  USING (COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true)
  WITH CHECK (COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true);
CREATE POLICY "Allow admin delete blogs" ON public.blogs FOR DELETE TO authenticated
  USING (COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true);

-- 10. contact_messages (anon INSERT only; authenticated INSERT + non-overlapping admin SELECT/UPDATE/DELETE)
CREATE TABLE public.contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'unread',
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.contact_messages FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT ON TABLE public.contact_messages TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contact_messages TO authenticated, service_role;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public insert contact_messages" ON public.contact_messages;
DROP POLICY IF EXISTS "Allow admin read/write" ON public.contact_messages;
DROP POLICY IF EXISTS "Allow admin select contact_messages" ON public.contact_messages;
DROP POLICY IF EXISTS "Allow admin update contact_messages" ON public.contact_messages;
DROP POLICY IF EXISTS "Allow admin delete contact_messages" ON public.contact_messages;
CREATE POLICY "Allow public insert contact_messages" ON public.contact_messages FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow admin select contact_messages" ON public.contact_messages FOR SELECT TO authenticated
  USING (COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true);
CREATE POLICY "Allow admin update contact_messages" ON public.contact_messages FOR UPDATE TO authenticated
  USING (COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true)
  WITH CHECK (COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true);
CREATE POLICY "Allow admin delete contact_messages" ON public.contact_messages FOR DELETE TO authenticated
  USING (COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true);

-- 11. analytics_events (anon INSERT only; authenticated INSERT + admin SELECT)
CREATE TABLE public.analytics_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name text NOT NULL,
  page_path text,
  referrer text,
  session_id text,
  user_agent text,
  metadata jsonb,
  created_at timestamptz DEFAULT now()
);
REVOKE ALL ON TABLE public.analytics_events FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT ON TABLE public.analytics_events TO anon;
GRANT SELECT, INSERT ON TABLE public.analytics_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.analytics_events TO service_role;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public insert analytics_events" ON public.analytics_events;
DROP POLICY IF EXISTS "Allow admin select" ON public.analytics_events;
CREATE POLICY "Allow public insert analytics_events" ON public.analytics_events FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow admin select" ON public.analytics_events FOR SELECT TO authenticated
  USING (COALESCE(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false) = true);

-- 12. handle_new_user() trigger on auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_settings (user_id, hourly_rate, plan, subscription_status)
  VALUES (NEW.id, 25, 'free', 'free')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO postgres, service_role, supabase_auth_admin;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
