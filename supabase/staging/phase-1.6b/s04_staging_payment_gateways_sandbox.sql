-- ============================================================================
-- STAGING ONLY — Target: 0machine-staging (aokqgkwlbnxclrnawtja)
-- S04 (Step 11): Payment Gateways & Webhook Events (Default-Deny Sandbox,
--                8-Privilege Least-Privilege Revokes, Zero Secrets)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payment_gateways (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT false,
  mode text NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('live', 'sandbox')),
  sort_order integer NOT NULL DEFAULT 0,
  supports_subscriptions boolean NOT NULL DEFAULT true,
  supports_ai_credits boolean NOT NULL DEFAULT true,
  public_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  encrypted_secrets text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.payment_gateways FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payment_gateways TO service_role;
ALTER TABLE public.payment_gateways ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS set_payment_gateways_updated_at ON public.payment_gateways;
CREATE TRIGGER set_payment_gateways_updated_at
  BEFORE UPDATE ON public.payment_gateways
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'processed',
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);
REVOKE ALL ON TABLE public.payment_webhook_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payment_webhook_events TO service_role;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_unexpected text;
BEGIN
  SELECT id INTO v_unexpected
  FROM public.payment_gateways
  WHERE id NOT IN ('stripe', 'paypal', 'nowpayments', 'razorpay')
  LIMIT 1;
  IF v_unexpected IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: unexpected gateway row "%" found in public.payment_gateways.', v_unexpected;
  END IF;
END $$;

INSERT INTO public.payment_gateways (
  id, display_name, subtitle, enabled, mode, sort_order,
  supports_subscriptions, supports_ai_credits, public_config, encrypted_secrets
)
VALUES
  ('stripe', 'Stripe', 'Credit / Debit Cards (Staging Sandbox)', false, 'sandbox', 1, true, true, '{}'::jsonb, NULL),
  ('paypal', 'PayPal', 'PayPal Sandbox', false, 'sandbox', 2, true, true, '{}'::jsonb, NULL),
  ('nowpayments', 'NOWPayments', 'Crypto Sandbox', false, 'sandbox', 3, false, true, '{}'::jsonb, NULL),
  ('razorpay', 'Razorpay', 'Razorpay Sandbox', false, 'sandbox', 4, true, true, '{}'::jsonb, NULL)
ON CONFLICT (id) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  subtitle = EXCLUDED.subtitle,
  enabled = false,
  mode = 'sandbox',
  sort_order = EXCLUDED.sort_order,
  supports_subscriptions = EXCLUDED.supports_subscriptions,
  supports_ai_credits = EXCLUDED.supports_ai_credits,
  public_config = '{}'::jsonb,
  encrypted_secrets = NULL,
  updated_at = now();

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT COUNT(*) INTO v_count FROM public.payment_gateways;
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'Postflight failed: expected exactly 4 payment_gateways rows, found %.', v_count;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.payment_gateways
    WHERE id NOT IN ('stripe', 'paypal', 'nowpayments', 'razorpay')
       OR enabled IS DISTINCT FROM false
       OR mode IS DISTINCT FROM 'sandbox'
       OR encrypted_secrets IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Postflight failed: staging payment_gateways violated default-deny sandbox invariant.';
  END IF;
END $$;
