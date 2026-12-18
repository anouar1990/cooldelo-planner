import { useState, useEffect } from 'react';
import { Platform } from 'react-native';
import { resolveBillingApiBaseUrl } from '../lib/runtimeEnv';

export type PaymentGatewayId = 'stripe' | 'paypal' | 'nowpayments' | 'razorpay';

export interface PublicPaymentGateway {
  id: PaymentGatewayId;
  display_name: string;
  subtitle: string;
  short_label: string;
  badge?: string | null;
  supports_subscriptions: boolean;
  supports_ai_credits: boolean;
}

const DEFAULT_STRIPE_GATEWAY: PublicPaymentGateway = {
  id: 'stripe',
  display_name: 'Stripe (Cards, Apple Pay, Google Pay)',
  subtitle: 'Dynamic checkout: Visa, Mastercard, Apple Pay, Google Pay & Link',
  short_label: 'Card / Apple Pay',
  badge: 'Instant',
  supports_subscriptions: true,
  supports_ai_credits: true,
};

const CLIENT_CACHE_TTL_MS = 60_000;

let cachedGateways: PublicPaymentGateway[] | null = null;
let cachedAtMs = 0;
let inflightGatewaysPromise: Promise<PublicPaymentGateway[] | null> | null = null;

export function getBillingApiBaseUrl(): string {
  const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
  return resolveBillingApiBaseUrl({
    configuredUrl: process.env.EXPO_PUBLIC_BILLING_API_URL,
    appEnv: process.env.EXPO_PUBLIC_APP_ENV,
    hostname: isWeb ? window.location.hostname : undefined,
    port: isWeb ? window.location.port : undefined,
    isWeb,
    localDefaultPort: '3199',
  });
}

function fetchPublicGatewaysCoalesced(): Promise<PublicPaymentGateway[] | null> {
  if (inflightGatewaysPromise) {
    return inflightGatewaysPromise;
  }

  const url = `${getBillingApiBaseUrl()}/api/payment-gateways`;
  inflightGatewaysPromise = fetch(url)
    .then((r) => (r.ok ? r.json() : null))
    .then((json) => {
      if (Array.isArray(json?.gateways) && json.gateways.length > 0) {
        cachedGateways = json.gateways;
        cachedAtMs = Date.now();
        return json.gateways as PublicPaymentGateway[];
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inflightGatewaysPromise = null;
    });

  return inflightGatewaysPromise;
}

export function usePaymentGateways() {
  const [gateways, setGateways] = useState<PublicPaymentGateway[]>(
    cachedGateways || [DEFAULT_STRIPE_GATEWAY]
  );
  const [selectedGateway, setSelectedGateway] = useState<PaymentGatewayId>(
    (cachedGateways?.[0]?.id as PaymentGatewayId) || 'stripe'
  );
  const [loadingGateways, setLoadingGateways] = useState(false);

  useEffect(() => {
    let mounted = true;
    const now = Date.now();
    if (cachedGateways && now - cachedAtMs < CLIENT_CACHE_TTL_MS) {
      return;
    }

    setLoadingGateways(true);
    fetchPublicGatewaysCoalesced()
      .then((list) => {
        if (!mounted || !list) return;
        setGateways(list);
        setSelectedGateway((prev) =>
          list.some((g: PublicPaymentGateway) => g.id === prev) ? prev : list[0].id
        );
      })
      .finally(() => {
        if (mounted) setLoadingGateways(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  return {
    gateways,
    selectedGateway,
    setSelectedGateway,
    loadingGateways,
  };
}
