-- Multi-Gateway Payment Configuration & Webhook Idempotency Ledger
-- Strictly restricted to service_role (RLS enabled + zero anon/authenticated grants)

CREATE TABLE IF NOT EXISTS public.payment_gateways (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT false,
  mode text NOT NULL DEFAULT 'live' CHECK (mode IN ('live', 'sandbox')),
  sort_order integer NOT NULL DEFAULT 0,
  supports_subscriptions boolean NOT NULL DEFAULT true,
  supports_ai_credits boolean NOT NULL DEFAULT true,
  public_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  encrypted_secrets text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_gateways ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_gateways FROM anon, authenticated;

INSERT INTO public.payment_gateways (
  id, display_name, subtitle, enabled, mode, sort_order, supports_subscriptions, supports_ai_credits, public_config
) VALUES
  (
    'stripe',
    'Stripe (Cards, Apple Pay, Google Pay)',
    'Dynamic checkout: Visa, Mastercard, Apple Pay, Google Pay & Link',
    true,
    'live',
    1,
    true,
    true,
    '{"badge":"Instant","short_label":"Card / Apple Pay"}'::jsonb
  ),
  (
    'paypal',
    'PayPal',
    'Pay with PayPal balance, bank account, or PayPal Credit',
    false,
    'live',
    2,
    true,
    true,
    '{"badge":"PayPal","short_label":"PayPal"}'::jsonb
  ),
  (
    'nowpayments',
    'Crypto (BTC, USDT, ETH — NOWPayments)',
    '300+ cryptocurrencies · Instant 30-Day / Annual Pro Pass & AI Credits',
    false,
    'live',
    3,
    true,
    true,
    '{"badge":"BTC / USDT","short_label":"Crypto (BTC/USDT)"}'::jsonb
  ),
  (
    'razorpay',
    'Razorpay',
    'International Cards, UPI, Netbanking & Wallets',
    false,
    'live',
    4,
    true,
    true,
    '{"badge":"Global / UPI","short_label":"Razorpay"}'::jsonb
  )
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'processed',
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_webhook_events FROM anon, authenticated;
