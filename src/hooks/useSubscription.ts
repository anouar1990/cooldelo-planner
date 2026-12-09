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

export type PlanType = 'free' | 'starter' | 'pro';
export type BillingCycle = 'monthly' | 'annual';

export type SubscriptionFeature =
  | 'inventory'
  | 'design_downloads'
  | 'pdf_invoices'
  | 'nesting'
  | 'csv_export'
  | 'whatsapp'
  | 'analytics'
  | 'team';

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
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.localStorage?.getItem('0machine_dev_pro') === 'true');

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
        const finalPlan = isAdminOwner
          ? 'pro'
          : rawStatus === 'active' || rawStatus === 'trialing'
          ? rawPlan === 'free'
            ? 'pro'
            : rawPlan
          : 'free';

        setSubscription({
          plan: finalPlan,
          billingCycle: (data?.billing_cycle as BillingCycle) ?? 'monthly',
          status: isAdminOwner ? 'active' : rawStatus,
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

  const canAccessFeature = useCallback(
    (feature: SubscriptionFeature): boolean => {
      // Exclude design_downloads during 3-day trial period to prevent file scraping
      if (feature === 'design_downloads' && isTrial) {
        return false;
      }

      if (isPro) return true;
      if (isStarter) {
        return (
          feature === 'inventory' ||
          feature === 'design_downloads' ||
          feature === 'pdf_invoices'
        );
      }
      return false;
    },
    [isPro, isStarter, isTrial]
  );

  const openUrlSafe = useCallback((url: string) => {
    if (typeof window !== 'undefined' && window.location) {
      window.location.href = url;
    } else {
      Linking.openURL(url);
    }
  }, []);

  const createCheckoutSession = useCallback(
    async (
      targetPlan: 'starter' | 'pro',
      cycle: BillingCycle = 'monthly',
      provider: PaymentGatewayId = 'stripe'
    ) => {
      try {
        setCheckoutLoading(true);
        const expectedValue =
          targetPlan === 'starter'
            ? cycle === 'annual'
              ? 79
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

        let fallbackBaseUrl = STRIPE_PAYMENT_LINKS.STARTER_MONTHLY;
        let priceId = STRIPE_PRICES.STARTER_MONTHLY;

        if (targetPlan === 'starter' && cycle === 'monthly') {
          fallbackBaseUrl = STRIPE_PAYMENT_LINKS.STARTER_MONTHLY;
          priceId = STRIPE_PRICES.STARTER_MONTHLY;
        } else if (targetPlan === 'starter' && cycle === 'annual') {
          fallbackBaseUrl = STRIPE_PAYMENT_LINKS.STARTER_ANNUAL;
          priceId = STRIPE_PRICES.STARTER_ANNUAL;
        } else if (targetPlan === 'pro' && cycle === 'monthly') {
          fallbackBaseUrl = STRIPE_PAYMENT_LINKS.PRO_MONTHLY;
          priceId = STRIPE_PRICES.PRO_MONTHLY;
        } else if (targetPlan === 'pro' && cycle === 'annual') {
          fallbackBaseUrl = STRIPE_PAYMENT_LINKS.PRO_ANNUAL;
          priceId = STRIPE_PRICES.PRO_ANNUAL;
        }

        const emailParam = userEmail ? `?prefilled_email=${encodeURIComponent(userEmail)}` : '';
        const directFallbackUrl = `${fallbackBaseUrl}${emailParam}`;

        if (!userId) {
          if (provider !== 'stripe') {
            Alert.alert(
              'Sign In Required',
              'Please sign in to your 0Machine account first to pay with this method.'
            );
            return;
          }
          openUrlSafe(directFallbackUrl);
          return;
        }

        try {
          const checkoutApiUrl = `${getBillingApiBaseUrl()}/api/checkout-session`;

          const res = await fetch(checkoutApiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider,
              priceId,
              userId,
              userEmail,
              plan: targetPlan,
              cycle,
              redirectOrigin:
                Platform.OS === 'web' && typeof window !== 'undefined'
                  ? window.location.origin
                  : undefined,
            }),
          });

          const data = await res.json();
          if (res.ok && data?.url) {
            openUrlSafe(data.url);
            return;
          }

          if (provider !== 'stripe') {
            Alert.alert(
              'Payment Gateway Error',
              data?.error || `Could not open ${provider.toUpperCase()} checkout.`
            );
            return;
          }

          // Fallback to Supabase edge function if local route unreached (Stripe only)
          const { data: fnData, error: fnError } = await supabase.functions.invoke(
            'create-checkout-session',
            {
              body: {
                priceId,
                userId,
                userEmail,
                plan: targetPlan,
                cycle,
                trialPeriodDays: 3,
              },
            }
          );

          if (!fnError && fnData?.url) {
            openUrlSafe(fnData.url);
          } else {
            openUrlSafe(directFallbackUrl);
          }
        } catch (invokeErr: any) {
          if (provider !== 'stripe') {
            Alert.alert(
              'Checkout Error',
              invokeErr?.message || `Unable to connect to ${provider.toUpperCase()} checkout.`
            );
            return;
          }
          console.warn('Checkout API fallback to direct Stripe link:', invokeErr);
          openUrlSafe(directFallbackUrl);
        }
      } catch (err: any) {
        console.error('Checkout error:', err);
        const fallbackUrl =
          targetPlan === 'pro'
            ? cycle === 'annual'
              ? STRIPE_PAYMENT_LINKS.PRO_ANNUAL
              : STRIPE_PAYMENT_LINKS.PRO_MONTHLY
            : cycle === 'annual'
            ? STRIPE_PAYMENT_LINKS.STARTER_ANNUAL
            : STRIPE_PAYMENT_LINKS.STARTER_MONTHLY;
        openUrlSafe(fallbackUrl);
      } finally {
        setCheckoutLoading(false);
      }
    },
    [userId, userEmail, openUrlSafe]
  );

  const openCustomerPortal = useCallback(async () => {
    if (!userId) return;
    try {
      setCheckoutLoading(true);

      const portalApiUrl = `${getBillingApiBaseUrl()}/api/customer-portal`;

      const res = await fetch(portalApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          userEmail,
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
  }, [userId, userEmail, subscription.stripeCustomerId, openUrlSafe]);

  const applyPromoCode = useCallback(
    async (code: string): Promise<{ success: boolean; message: string }> => {
      const cleanCode = code.trim().toUpperCase();
      const validCodes = [
        '3DAYSFREE',
        'FREE3',
        'TRIAL3',
        '1MONTHFREE',
        'FREE30',
        'VIP30',
        'MAKER30',
        '0MACHINE100',
        'STARTER9',
        'PRO19',
      ];

      if (!validCodes.includes(cleanCode)) {
        return { success: false, message: 'Invalid promo code. Try "3DAYSFREE" or "FREE3".' };
      }

      if (!userId) {
        return { success: false, message: 'Please sign in to redeem your coupon code.' };
      }

      try {
        setCheckoutLoading(true);
        const threeDaysFromNow = new Date();
        threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);
        const targetPlan: PlanType = cleanCode === 'STARTER9' ? 'starter' : 'pro';

        const { error: updateError } = await supabase.from('user_settings').upsert(
          {
            user_id: userId,
            subscription_status: 'trialing',
            plan: targetPlan,
            current_period_end: threeDaysFromNow.toISOString(),
          },
          { onConflict: 'user_id' }
        );

        if (updateError) throw updateError;

        await fetchSubscription();
        trackEvent('promo_code_applied', { code: cleanCode, plan: targetPlan });

        return {
          success: true,
          message: `Promo Code "${cleanCode}" Applied. 3-Day Free Trial activated (Design Library downloads excluded until paid).`,
        };
      } catch (err: any) {
        console.error('Apply promo code error:', err);
        return {
          success: false,
          message: err.message || 'Failed to apply promo code. Please try again.',
        };
      } finally {
        setCheckoutLoading(false);
      }
    },
    [userId, fetchSubscription]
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
