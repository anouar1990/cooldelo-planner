import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from 'react';
import { Linking, Alert, Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { useAuth } from './useAuth';
import { trackEvent } from '../lib/analytics';
import { getBillingApiBaseUrl, type PaymentGatewayId } from './usePaymentGateways';
import { isAndroidCompanionMode } from '../lib/platformBilling';
import {
  canPlanAccessFeature,
  getNestingPartLimit,
  STARTER_NESTING_MAX_PARTS,
  type BillingCycle,
  type PlanType,
  type SubscriptionFeature,
} from '../lib/entitlements';

export { STARTER_NESTING_MAX_PARTS, type BillingCycle, type PlanType, type SubscriptionFeature };

export const STRIPE_PRICES = {
  STARTER_MONTHLY: process.env.EXPO_PUBLIC_STRIPE_STARTER_MONTHLY_PRICE_ID ?? 'price_1TAtn4GNkz6GTxuMwTn9DjU3',
  STARTER_ANNUAL: process.env.EXPO_PUBLIC_STRIPE_STARTER_ANNUAL_PRICE_ID ?? 'price_1U0sHpGNkz6GTxuMMsaB6NUp',
  PRO_MONTHLY: process.env.EXPO_PUBLIC_STRIPE_PRO_MONTHLY_PRICE_ID ?? 'price_1TuaQPGNkz6GTxuMEEjO6kny', // 0Machine Pro Workshop $19/mo
  PRO_ANNUAL: process.env.EXPO_PUBLIC_STRIPE_PRO_ANNUAL_PRICE_ID ?? 'price_1U0sHkGNkz6GTxuMW2LnYzpW',
};

export const STRIPE_PAYMENT_LINKS = {
  STARTER_MONTHLY: 'https://buy.stripe.com/14A3cv0Jp8aL47b1I7eUU01',
  STARTER_ANNUAL: 'https://buy.stripe.com/8x28wPcs776HavzdqPeUU03',
  PRO_MONTHLY: 'https://buy.stripe.com/8x2cN5gIndv5dHL86veUU00',
  PRO_ANNUAL: 'https://buy.stripe.com/dRm4gz9fV62DdHLcmLeUU02',
};

export interface SubscriptionInfo {
  plan: PlanType;
  billingCycle: BillingCycle;
  status: 'free' | 'active' | 'past_due' | 'cancelled' | 'trialing';
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface SubscriptionContextValue {
  subscription: SubscriptionInfo;
  loading: boolean;
  checkoutLoading: boolean;
  isFree: boolean;
  isStarter: boolean;
  isPro: boolean;
  isTrial: boolean;
  canAccessFeature: (feature: SubscriptionFeature) => boolean;
  nestingMaxParts: number | null;
  createCheckoutSession: (
    targetPlan: 'starter' | 'pro',
    cycle?: BillingCycle,
    provider?: PaymentGatewayId
  ) => Promise<void>;
  openCustomerPortal: () => Promise<void>;
  applyPromoCode: (code: string) => Promise<{ success: boolean; message: string }>;
  refetch: () => Promise<void>;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

export const SubscriptionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const userEmail = user?.email ?? null;

  const [subscription, setSubscription] = useState<SubscriptionInfo>({
    plan: 'free',
    billingCycle: 'monthly',
    status: 'free',
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  });
  const [loading, setLoading] = useState(true);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const inflightFetchRef = useRef<Promise<void> | null>(null);

  const fetchSubscription = useCallback(async () => {
    const isLocalDev =
      typeof __DEV__ !== 'undefined' &&
      __DEV__ &&
      typeof window !== 'undefined' &&
      typeof window.location !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1');

    if (!userId) {
      if (isLocalDev) {
        setSubscription({
          plan: 'pro',
          billingCycle: 'annual',
          status: 'active',
          stripeCustomerId: null,
          stripeSubscriptionId: null,
          currentPeriodEnd: '2099-12-31',
          cancelAtPeriodEnd: false,
        });
        setLoading(false);
        return;
      }
      setSubscription({
        plan: 'free',
        billingCycle: 'monthly',
        status: 'free',
        stripeCustomerId: null,
        stripeSubscriptionId: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      });
      setLoading(false);
      return;
    }

    if (inflightFetchRef.current) {
      return inflightFetchRef.current;
    }

    const runFetch = (async () => {
      try {
        setLoading(true);
        const { data, error: fetchError } = await supabase
          .from('user_settings')
          .select(
            'subscription_status, plan, billing_cycle, stripe_customer_id, stripe_subscription_id, current_period_end, cancel_at_period_end'
          )
          .eq('user_id', userId)
          .single();

        if (fetchError && fetchError.code !== 'PGRST116') throw fetchError;

        const normalizedEmail = userEmail?.toLowerCase() || '';
        const isAdminOwner =
          normalizedEmail.endsWith('@0machine.com') ||
          normalizedEmail.endsWith('@cooldelo.com') ||
          normalizedEmail === 'anouarkharbache@gmail.com' ||
          normalizedEmail === 'cooldelodxf@gmail.com' ||
          normalizedEmail === 'jocasisto@gmail.com' ||
          normalizedEmail === 'anwarreal120@gmail.com' ||
          isLocalDev;

        const rawPlan =
          (data?.plan as PlanType) ?? (data?.subscription_status === 'active' ? 'pro' : 'free');
        const rawStatus = data?.subscription_status ?? (isAdminOwner ? 'active' : 'free');
        const periodEndMs = data?.current_period_end ? Date.parse(data.current_period_end) : NaN;
        const isExpired = Number.isFinite(periodEndMs) && periodEndMs <= Date.now();
        const isEntitledStatus =
          (rawStatus === 'active' || rawStatus === 'trialing') && !isExpired;
        const finalPlan = isAdminOwner
          ? 'pro'
          : isEntitledStatus
          ? rawPlan === 'free'
            ? 'pro'
            : rawPlan
          : 'free';
        const finalStatus = isAdminOwner
          ? 'active'
          : isExpired && (rawStatus === 'active' || rawStatus === 'trialing')
          ? 'cancelled'
          : rawStatus;

        setSubscription({
          plan: finalPlan,
          billingCycle: (data?.billing_cycle as BillingCycle) ?? 'monthly',
          status: finalStatus,
          stripeCustomerId: data?.stripe_customer_id ?? null,
          stripeSubscriptionId: data?.stripe_subscription_id ?? null,
          currentPeriodEnd: data?.current_period_end ?? null,
          cancelAtPeriodEnd: data?.cancel_at_period_end ?? false,
        });
      } catch (err) {
        console.error('Subscription fetch error:', err);
      } finally {
        setLoading(false);
        inflightFetchRef.current = null;
      }
    })();

    inflightFetchRef.current = runFetch;
    return runFetch;
  }, [userId, userEmail]);

  useEffect(() => {
    fetchSubscription();

    if (userId) {
      const channel = supabase
        .channel(`user-subscription-sync-${userId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'user_settings',
            filter: `user_id=eq.${userId}`,
          },
          () => {
            console.log('[REALTIME SUBSCRIPTION SYNC] user_settings updated for user:', userId);
            fetchSubscription();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [userId, fetchSubscription]);

  const isFree = subscription.plan === 'free';
  const isStarter = subscription.plan === 'starter' || subscription.plan === 'pro';
  const isPro = subscription.plan === 'pro';
  const isTrial = subscription.status === 'trialing';

  const nestingMaxParts = useMemo(
    () => getNestingPartLimit(subscription.plan),
    [subscription.plan]
  );

  const canAccessFeature = useCallback(
    (feature: SubscriptionFeature): boolean => {
      return canPlanAccessFeature(subscription.plan, subscription.status, feature);
    },
    [subscription.plan, subscription.status]
  );

  const openUrlSafe = useCallback((url: string) => {
    if (typeof window !== 'undefined' && window.location) {
      window.location.href = url;
    } else {
      Linking.openURL(url);
    }
  }, []);

  const showCheckoutNotice = useCallback((title: string, message: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(`${title}: ${message}`);
    } else {
      Alert.alert(title, message);
    }
  }, []);

  const createCheckoutSession = useCallback(
    async (
      targetPlan: 'starter' | 'pro',
      cycle: BillingCycle = 'monthly',
      provider: PaymentGatewayId = 'stripe'
    ) => {
      if (isAndroidCompanionMode()) {
        await fetchSubscription();
        return;
      }

      try {
        setCheckoutLoading(true);
        const expectedValue =
          targetPlan === 'starter'
            ? cycle === 'annual'
              ? 59
              : 9
            : cycle === 'annual'
            ? 149
            : 19;
        trackEvent('checkout_started', {
          plan: targetPlan,
          cycle,
          provider,
          value: expectedValue,
          amount: expectedValue,
          currency: 'USD',
        });

        let priceId = STRIPE_PRICES.STARTER_MONTHLY;

        if (targetPlan === 'starter' && cycle === 'monthly') {
          priceId = STRIPE_PRICES.STARTER_MONTHLY;
        } else if (targetPlan === 'starter' && cycle === 'annual') {
          priceId = STRIPE_PRICES.STARTER_ANNUAL;
        } else if (targetPlan === 'pro' && cycle === 'monthly') {
          priceId = STRIPE_PRICES.PRO_MONTHLY;
        } else if (targetPlan === 'pro' && cycle === 'annual') {
          priceId = STRIPE_PRICES.PRO_ANNUAL;
        }

        if (!userId) {
          showCheckoutNotice(
            'Sign In Required',
            'Please sign in to your 0Machine account to upgrade your subscription.'
          );
          return;
        }

        const checkoutApiUrl = `${getBillingApiBaseUrl()}/api/checkout-session`;
        const requestBody = JSON.stringify({
          provider,
          priceId,
          plan: targetPlan,
          cycle,
          redirectOrigin:
            Platform.OS === 'web' && typeof window !== 'undefined'
              ? window.location.origin
              : undefined,
        });

        let accessToken: string | undefined;
        const { data: sessionData } = await supabase.auth.getSession();
        accessToken = sessionData?.session?.access_token;

        if (!accessToken) {
          const { data: refreshed } = await supabase.auth.refreshSession();
          accessToken = refreshed?.session?.access_token;
        }

        if (!accessToken) {
          showCheckoutNotice(
            'Session Expired',
            'Please sign in again to continue to secure checkout.'
          );
          return;
        }

        const callCheckoutApi = async (token: string) => {
          const res = await fetch(checkoutApiUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: requestBody,
          });
          const data = await res.json().catch(() => ({}));
          return { res, data };
        };

        let { res, data } = await callCheckoutApi(accessToken);

        // Retry once with a freshly refreshed session if JWT expired
        if (res.status === 401) {
          const { data: refreshed } = await supabase.auth.refreshSession();
          const refreshedToken = refreshed?.session?.access_token;
          if (refreshedToken) {
            ({ res, data } = await callCheckoutApi(refreshedToken));
          }
        }

        if (res.ok && data?.url) {
          openUrlSafe(data.url);
          return;
        }

        if (res.status === 401) {
          showCheckoutNotice(
            'Session Expired',
            'Your session has expired. Please sign in again to continue to checkout.'
          );
          return;
        }

        showCheckoutNotice(
          'Checkout Error',
          data?.error || `Could not open ${provider.toUpperCase()} checkout. Please try again.`
        );
      } catch (err: any) {
        console.error('Checkout error:', err);
        showCheckoutNotice(
          'Checkout Error',
          err?.message || 'Unable to connect to secure checkout. Please try again.'
        );
      } finally {
        setCheckoutLoading(false);
      }
    },
    [userId, openUrlSafe, showCheckoutNotice]
  );

  const openCustomerPortal = useCallback(async () => {
    if (isAndroidCompanionMode()) {
      await fetchSubscription();
      return;
    }
    if (!userId) return;
    try {
      setCheckoutLoading(true);

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        Alert.alert(
          'Authentication Required',
          'Please sign in again to manage your billing.'
        );
        return;
      }

      const portalApiUrl = `${getBillingApiBaseUrl()}/api/customer-portal`;

      const res = await fetch(portalApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          returnUrl:
            Platform.OS === 'web' && typeof window !== 'undefined'
              ? window.location.origin
              : undefined,
        }),
      });

      const data = await res.json();
      if (res.ok && data?.url) {
        openUrlSafe(data.url);
      } else {
        // Fallback to edge function if route unavailable
        const { data: fnData, error: fnError } = await supabase.functions.invoke(
          'create-portal-session',
          {
            body: { customerId: subscription.stripeCustomerId, userId },
          }
        );

        if (!fnError && fnData?.url) {
          openUrlSafe(fnData.url);
        } else {
          Alert.alert(
            'Billing Portal',
            data?.error || 'Please contact support to update your billing preferences.'
          );
        }
      }
    } catch (err: any) {
      Alert.alert('Portal Error', err.message || 'Unable to load Stripe Customer Portal.');
    } finally {
      setCheckoutLoading(false);
    }
  }, [userId, subscription.stripeCustomerId, openUrlSafe]);

  const applyPromoCode = useCallback(
    async (_code: string): Promise<{ success: boolean; message: string }> => {
      return {
        success: false,
        message: 'Promo and coupon codes are redeemed directly at Stripe Checkout.',
      };
    },
    []
  );

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      subscription,
      loading,
      checkoutLoading,
      isFree,
      isStarter,
      isPro,
      isTrial,
      canAccessFeature,
      nestingMaxParts,
      createCheckoutSession,
      openCustomerPortal,
      applyPromoCode,
      refetch: fetchSubscription,
    }),
    [
      subscription,
      loading,
      checkoutLoading,
      isFree,
      isStarter,
      isPro,
      isTrial,
      canAccessFeature,
      nestingMaxParts,
      createCheckoutSession,
      openCustomerPortal,
      applyPromoCode,
      fetchSubscription,
    ]
  );

  return React.createElement(SubscriptionContext.Provider, { value }, children);
};

export function useSubscription(): SubscriptionContextValue {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useSubscription must be used within a root <SubscriptionProvider>.');
  }
  return context;
}
