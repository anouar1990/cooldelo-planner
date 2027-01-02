import React, { useEffect, useRef, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import {
  captureUTMs,
  consumeInitialPageViewFlags,
  trackEvent,
  trackPageView,
} from './src/lib/analytics';
import {
  classifyVerifySessionResponse,
  STRIPE_SESSION_ID_REGEX,
  type CheckoutVerificationState,
} from './src/lib/checkoutVerification';
import {
  captureWorkspaceDestination,
  consumeWorkspaceDestination,
  peekIntendedPlanSelection,
} from './src/lib/authHandoff';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar, View, StyleSheet, ActivityIndicator, Text, TouchableOpacity, useWindowDimensions, Platform } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import DashboardScreen from './src/screens/DashboardScreen';
import ProjectsListScreen from './src/screens/ProjectsListScreen';
import AddProjectScreen from './src/screens/AddProjectScreen';
import ProjectDetailsScreen from './src/screens/ProjectDetailsScreen';
import StatsScreen from './src/screens/StatsScreen';
import CostCalculatorScreen from './src/screens/CostCalculatorScreen';
import MaterialsScreen from './src/screens/MaterialsScreen';
import OrdersScreen from './src/screens/OrdersScreen';
import ProductionScreen from './src/screens/ProductionScreen';
import LaserPresetsScreen from './src/screens/LaserPresetsScreen';
import QuoteGeneratorScreen from './src/screens/QuoteGeneratorScreen';
import InvoiceGeneratorScreen from './src/screens/InvoiceGeneratorScreen';
import NestingEstimatorScreen from './src/screens/NestingEstimatorScreen';
import LaserAiScreen from './src/screens/LaserAiScreen';
import LaserExpertScreen from './src/screens/LaserExpertScreen';
import FreeToolsScreen from './src/screens/FreeToolsScreen';
import BetaLabScreen from './src/screens/BetaLabScreen';
import AuthScreen from './src/screens/AuthScreen';
import DesktopAuthScreen from './src/screens/DesktopAuthScreen';
import ResetPasswordScreen from './src/screens/ResetPasswordScreen';
import PaywallScreen from './src/screens/PaywallScreen';
import MachineProfilesScreen from './src/screens/MachineProfilesScreen';
import TemplatesScreen from './src/screens/TemplatesScreen';
import DesignLibraryScreen from './src/screens/DesignLibraryScreen';
import AdminUploadScreen from './src/screens/AdminUploadScreen';
import ClientsScreen from './src/screens/ClientsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { AuthProvider, useAuth } from './src/hooks/useAuth';
import { SubscriptionProvider, useSubscription } from './src/hooks/useSubscription';
import { getBillingApiBaseUrl } from './src/hooks/usePaymentGateways';
import { ResponsiveTabBar } from './src/components/ResponsiveTabBar';
import { LaserExpertBubble } from './src/components/LaserExpertBubble';
import { IosInstallBanner } from './src/components/IosInstallBanner';
import { ThemeProvider } from './src/context/ThemeContext';
import { LanguageProvider } from './src/context/LanguageContext';
import { WorkshopProvider } from './src/context/WorkshopContext';
import { VerificationProvider } from './src/context/VerificationContext';
import { SidebarProvider, useSidebar } from './src/context/SidebarContext';

const Tab = createBottomTabNavigator();
const DashStack = createNativeStackNavigator();
const ProjectStack = createNativeStackNavigator();

const COLORS = {
  bg: '#09090B',
  surface: '#131316',
  border: 'rgba(255,255,255,0.08)',
  primary: '#FE7733',
  textSub: '#A1A1AA',
};

function DashboardNavigator() {
  return (
    <DashStack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: COLORS.bg } }}>
      <DashStack.Screen name="DashboardMain" component={DashboardScreen} />
      <DashStack.Screen name="ProjectDetails" component={ProjectDetailsScreen} />
      <DashStack.Screen name="Settings" component={SettingsScreen} />
      <DashStack.Screen name="Paywall" component={PaywallScreen} options={{ presentation: 'modal' }} />
    </DashStack.Navigator>
  );
}

function ProjectsNavigator() {
  return (
    <ProjectStack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: COLORS.bg } }}>
      <ProjectStack.Screen name="ProjectsList" component={ProjectsListScreen} />
      <ProjectStack.Screen name="AddProject" component={AddProjectScreen} options={{ presentation: 'modal' }} />
      <ProjectStack.Screen name="ProjectDetails" component={ProjectDetailsScreen} />
      <ProjectStack.Screen name="Paywall" component={PaywallScreen} options={{ presentation: 'modal' }} />
      <ProjectStack.Screen name="MachineProfiles" component={MachineProfilesScreen} />
      <ProjectStack.Screen name="Clients" component={ClientsScreen} />
      <ProjectStack.Screen name="Templates" component={TemplatesScreen} />
      <ProjectStack.Screen name="AdminUpload" component={AdminUploadScreen} />
      <ProjectStack.Screen name="Stats" component={StatsScreen} />
      <ProjectStack.Screen name="Settings" component={SettingsScreen} />
    </ProjectStack.Navigator>
  );
}

function MainAppContent() {
  const { isCollapsed } = useSidebar();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isDesktop = width > 768;

  // In desktop mode: 68px when in compact icon rail, 260px when pinned open
  const marginLeft = isDesktop ? (isCollapsed ? 68 : 260) : 0;
  const mobileBottomClearance = isDesktop ? 0 : 90 + Math.max(insets.bottom, 12);

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <Tab.Navigator
        initialRouteName="Dashboard"
        tabBar={(props) => <ResponsiveTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: {
            backgroundColor: COLORS.bg,
            marginLeft,
            paddingBottom: mobileBottomClearance,
            flex: 1,
            ...Platform.select({
              web: {
                transition: 'margin-left 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
              } as any,
            }),
          }
        }}
      >
        {/* OVERVIEW */}
        <Tab.Screen name="Dashboard" component={DashboardNavigator} />

        {/* STUDIO & TOOLS */}
        <Tab.Screen name="LaserAI Studio" component={LaserAiScreen} />
        <Tab.Screen name="Design Library" component={DesignLibraryScreen} />
        <Tab.Screen name="Nesting Estimator" component={NestingEstimatorScreen} />
        <Tab.Screen name="Free Tools" component={FreeToolsScreen} />
        <Tab.Screen name="Beta Lab" component={BetaLabScreen} />
        <Tab.Screen name="Laser Presets" component={LaserPresetsScreen} />
        <Tab.Screen name="Laser Expert" component={LaserExpertScreen} />

        {/* WORKSHOP */}
        <Tab.Screen name="Orders" component={OrdersScreen} />
        <Tab.Screen name="Production" component={ProductionScreen} />
        <Tab.Screen name="Materials" component={MaterialsScreen} />

        {/* SALES & PRICING */}
        <Tab.Screen name="Cost Calculator" component={CostCalculatorScreen} />
        <Tab.Screen name="Quote Generator" component={QuoteGeneratorScreen} />
        <Tab.Screen name="Invoice Generator" component={InvoiceGeneratorScreen} />
      </Tab.Navigator>
    </View>
  );
}

function AppShell() {
  const { session, loading, isPasswordRecovery } = useAuth();
  const { refetch: refreshSubscription, isPro, isStarter, loading: subLoading } = useSubscription();
  const { width } = useWindowDimensions();
  const isDesktop = width > 768;
  const navigationRef = useRef<any>(null);
  const routeNameRef = useRef<string | undefined>(undefined);
  const verifiedCheckoutSessionRef = useRef<string | null>(null);
  const renderedAuthScreenRef = useRef<boolean>(false);
  const [checkoutState, setCheckoutState] = useState<CheckoutVerificationState>({ status: 'idle' });
  const [isNavReady, setIsNavReady] = useState(false);
  const [activeRouteName, setActiveRouteName] = useState<string | undefined>(undefined);

  // Capture allowlisted ?dest= early (before auth gate) so destination survives login/OAuth
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    captureWorkspaceDestination();
  }, []);

  // Reset navigation readiness when signed out so next sign-in waits for fresh mount
  useEffect(() => {
    if (!session) setIsNavReady(false);
  }, [session]);

  // Route authenticated user straight to their preserved allowlisted destination or intended paid plan
  useEffect(() => {
    if (!session || !isNavReady || subLoading || !navigationRef.current || isPasswordRecovery) return;
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const pendingDest = consumeWorkspaceDestination();
    if (pendingDest) {
      if (pendingDest === 'account' || pendingDest === 'settings') {
        navigationRef.current.navigate('Dashboard', { screen: 'Settings' });
      } else if (pendingDest === 'billing') {
        navigationRef.current.navigate('Dashboard', {
          screen: isPro || isStarter ? 'Settings' : 'Paywall',
        });
      } else if (pendingDest === 'credits') {
        navigationRef.current.navigate('LaserAI Studio');
      }
    } else if (!isPro && !isStarter) {
      const intended = peekIntendedPlanSelection();
      if (intended.plan === 'starter' || intended.plan === 'pro') {
        navigationRef.current.navigate('Dashboard', { screen: 'Paywall' });
      }
    } else {
      return;
    }

    try {
      const cleanUrl = new URL(window.location.href);
      if (cleanUrl.searchParams.has('dest') || cleanUrl.searchParams.has('mode')) {
        cleanUrl.searchParams.delete('dest');
        cleanUrl.searchParams.delete('mode');
        window.history.replaceState(
          {},
          document.title,
          `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`
        );
      }
    } catch {
      // Ignore history API errors in restricted modes
    }
  }, [session, isNavReady, subLoading, isPro, isStarter, isPasswordRecovery]);

  const cleanSuccessUrl = () => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const cleanUrl = new URL(window.location.href);
    ['session_id', 'ai_recharge', 'credits', 'plan', 'provider'].forEach((k) =>
      cleanUrl.searchParams.delete(k)
    );
    const nextPath = cleanUrl.pathname === '/success' ? '/' : cleanUrl.pathname;
    window.history.replaceState(
      {},
      document.title,
      `${nextPath}${cleanUrl.search}${cleanUrl.hash}`
    );
  };

  // Capture ad attribution params (UTMs, fbclid, gclid) & verify post-Stripe Purchase conversions on return
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    captureUTMs();

    const isSuccessRoute = window.location.pathname === '/success';
    const params = new URLSearchParams(window.location.search);
    const hasSessionParam = params.has('session_id');
    const csId = (params.get('session_id') || '').trim();

    if (!isSuccessRoute && !hasSessionParam) return;

    if (!csId) {
      if (isSuccessRoute) {
        const provider = (params.get('provider') || '').trim().toLowerCase();
        if (provider === 'paypal' || provider === 'razorpay' || provider === 'nowpayments') {
          const providerLabel =
            provider === 'paypal'
              ? 'PayPal'
              : provider === 'razorpay'
              ? 'Razorpay'
              : 'NOWPayments';
          setCheckoutState({
            status: 'activated',
            message: `Payment received via ${providerLabel} — syncing your account now. If your plan does not update within a minute, open Settings to refresh your status.`,
          });
          refreshSubscription().catch(() => {});
          cleanSuccessUrl();
          return;
        }
        setCheckoutState({
          status: 'missing',
          message: 'No Stripe checkout session was provided in this URL. If you already paid, check Settings to restore your subscription.',
        });
        cleanSuccessUrl();
      }
      return;
    }

    if (!STRIPE_SESSION_ID_REGEX.test(csId)) {
      setCheckoutState({
        status: 'invalid',
        message: 'This Stripe checkout session link is invalid or incomplete. No charge or conversion was recorded.',
      });
      cleanSuccessUrl();
      return;
    }

    if (verifiedCheckoutSessionRef.current === csId) return;
    verifiedCheckoutSessionRef.current = csId;

    let cancelled = false;
    let dismissTimer: ReturnType<typeof setTimeout> | null = null;
    if (isSuccessRoute) {
      setCheckoutState({
        status: 'verifying',
        message: 'Confirming your payment securely with Stripe...',
      });
    }

    (async () => {
      try {
        const apiBase = getBillingApiBaseUrl();
        let resolvedTerminal = false;

        for (let attempt = 0; attempt < 6 && !cancelled; attempt += 1) {
          let httpStatus = 0;
          let data: any = null;
          try {
            const res = await fetch(
              `${apiBase}/api/verify-session?session_id=${encodeURIComponent(csId)}&purpose=conversion`
            );
            httpStatus = res.status;
            data = await res.json().catch(() => null);
          } catch {
            // Network error; allow bounded retry
          }

          const outcome = classifyVerifySessionResponse(httpStatus, data);

          if (outcome === 'verified_ai_recharge') {
            const txId = String(data.transactionId || csId);
            await trackEvent(
              'ai_credits_purchased',
              {
                packageId: data.packageId || 'pack_100',
                credits: data.credits || 100,
                amount: data.amountUsd,
                value: data.amountUsd,
                currency: data.currency || 'USD',
                transaction_id: txId,
              },
              `purchase_${txId}`
            );
            resolvedTerminal = true;
            if (!cancelled && isSuccessRoute) {
              setCheckoutState({
                status: 'activated',
                planLabel: 'AI Credits Added',
                message: `${data.credits || 100} AI credits have been added to your wallet.`,
              });
              dismissTimer = setTimeout(() => {
                if (!cancelled) setCheckoutState({ status: 'idle' });
              }, 1800);
            }
            break;
          }

          if (outcome === 'verified_trial') {
            const txId = String(data.transactionId || csId);
            await refreshSubscription();
            await trackEvent(
              'trial_started',
              {
                plan: data.plan || 'pro',
                billing_cycle: data.cycle || 'monthly',
                value: 0,
                currency: data.currency || 'USD',
                transaction_id: txId,
              },
              `trial_${txId}`
            );
            resolvedTerminal = true;
            if (!cancelled && isSuccessRoute) {
              const label = data.plan === 'starter' ? '0Machine Starter Trial' : '0Machine Workshop Pro Trial';
              setCheckoutState({
                status: 'activated',
                isTrial: true,
                planLabel: label,
                message: `Your ${label} is now active. Entering your workshop...`,
              });
              dismissTimer = setTimeout(() => {
                if (!cancelled) setCheckoutState({ status: 'idle' });
              }, 1800);
            }
            break;
          }

          if (outcome === 'verified_purchase') {
            const txId = String(data.transactionId || csId);
            await refreshSubscription();
            await trackEvent(
              'subscription_paid',
              {
                plan: data.plan || 'pro',
                billing_cycle: data.cycle || 'monthly',
                amount: data.amountUsd,
                value: data.amountUsd,
                currency: data.currency || 'USD',
                transaction_id: txId,
              },
              `purchase_${txId}`
            );
            resolvedTerminal = true;
            if (!cancelled && isSuccessRoute) {
              const label = data.plan === 'starter' ? '0Machine Starter' : '0Machine Workshop Pro';
              setCheckoutState({
                status: 'activated',
                planLabel: label,
                message: `${label} is now active! Entering your workshop...`,
              });
              dismissTimer = setTimeout(() => {
                if (!cancelled) setCheckoutState({ status: 'idle' });
              }, 1800);
            }
            break;
          }

          if (outcome === 'terminal_cancelled') {
            resolvedTerminal = true;
            if (!cancelled && isSuccessRoute) {
              setCheckoutState({
                status: 'cancelled',
                message: `Your checkout session status is "${data?.status || 'cancelled'}". No subscription was activated.`,
              });
            }
            break;
          }

          if (outcome === 'terminal_invalid') {
            resolvedTerminal = true;
            if (!cancelled && isSuccessRoute) {
              setCheckoutState({
                status: 'invalid',
                message: data?.error || 'This Stripe session could not be found or is invalid.',
              });
            }
            break;
          }

          await new Promise((r) => setTimeout(r, 2000));
        }

        if (!cancelled && !resolvedTerminal && isSuccessRoute) {
          setCheckoutState({
            status: 'pending_timeout',
            message: 'Your payment is still finalizing with Stripe. Your plan will unlock automatically once confirmed.',
          });
        }

        if (!cancelled) {
          cleanSuccessUrl();
        }
      } catch (err) {
        console.warn('[PostCheckoutConversion] Verification warning:', err);
        if (!cancelled && isSuccessRoute) {
          setCheckoutState({
            status: 'pending_timeout',
            message: 'Unable to confirm Stripe status right now. Click below to continue to your dashboard.',
          });
          cleanSuccessUrl();
        }
      }
    })();

    return () => {
      cancelled = true;
      if (dismissTimer) clearTimeout(dismissTimer);
    };
  }, [refreshSubscription]);

  if (checkoutState.status !== 'idle') {
    const isBusy = checkoutState.status === 'verifying';
    const isSuccess = checkoutState.status === 'activated';
    const statusTitle =
      checkoutState.status === 'verifying'
        ? 'Confirming Payment...'
        : checkoutState.status === 'activated'
        ? `${checkoutState.planLabel || 'Subscription'} Activated!`
        : checkoutState.status === 'cancelled'
        ? 'Checkout Not Completed'
        : checkoutState.status === 'missing'
        ? 'No Session Found'
        : checkoutState.status === 'invalid'
        ? 'Invalid Checkout Session'
        : 'Verification Pending';

    return (
      <View style={styles.checkoutBackdrop}>
        <View style={styles.checkoutCard}>
          {isBusy ? (
            <ActivityIndicator color="#FE7733" size="large" style={{ marginBottom: 20 }} />
          ) : (
            <View
              style={[
                styles.checkoutBadge,
                { borderColor: isSuccess ? 'rgba(16,185,129,0.45)' : 'rgba(254,119,51,0.45)', backgroundColor: isSuccess ? 'rgba(16,185,129,0.12)' : 'rgba(254,119,51,0.12)' },
              ]}
            >
              <Text style={[styles.checkoutBadgeText, { color: isSuccess ? '#10B981' : '#FE7733' }]}>
                {isSuccess ? 'VERIFIED' : 'NOTICE'}
              </Text>
            </View>
          )}
          <Text style={styles.checkoutTitle}>{statusTitle}</Text>
          <Text style={styles.checkoutMessage}>{checkoutState.message}</Text>
          {!isBusy && (
            <TouchableOpacity
              style={styles.checkoutButton}
              onPress={() => setCheckoutState({ status: 'idle' })}
            >
              <Text style={styles.checkoutButtonText}>
                {session ? 'Go to Dashboard' : 'Continue to Sign In'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <Text style={styles.loadingBrand}>0MACHINE</Text>
        <ActivityIndicator color="#FE7733" size="large" style={{ marginTop: 24 }} />
      </View>
    );
  }

  if (!session) {
    renderedAuthScreenRef.current = true;
    consumeInitialPageViewFlags();
    return (
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
        {isDesktop ? <DesktopAuthScreen /> : <AuthScreen />}
      </SafeAreaProvider>
    );
  }

  if (session && isPasswordRecovery) {
    return (
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
        <ResetPasswordScreen />
      </SafeAreaProvider>
    );
  }

  return (
    <LanguageProvider>
      <ThemeProvider>
        <WorkshopProvider>
          <VerificationProvider>
            <SidebarProvider>
              <SafeAreaProvider>
                <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
                <NavigationContainer
                  ref={navigationRef}
                  linking={
                    {
                      prefixes: ['zeromachine://', 'https://app.0machine.com', 'http://localhost:8085'],
                      config: {
                        screens: {
                          Dashboard: {
                            screens: {
                              DashboardMain: '',
                              Settings: 'settings',
                              Paywall: 'paywall',
                            },
                          },
                        },
                      },
                    } as any
                  }
                  onReady={() => {
                    setIsNavReady(true);
                    routeNameRef.current = navigationRef.current?.getCurrentRoute()?.name;
                    const currentRouteName = routeNameRef.current;
                    setActiveRouteName(currentRouteName);
                    if (currentRouteName) {
                      trackPageView(currentRouteName, '', {
                        isInitialMount: !renderedAuthScreenRef.current,
                      });
                    }
                  }}
                  onStateChange={async () => {
                    const previousRouteName = routeNameRef.current;
                    const currentRouteName = navigationRef.current?.getCurrentRoute()?.name;
                    
                    if (previousRouteName !== currentRouteName && currentRouteName) {
                      trackPageView(currentRouteName);
                    }
                    routeNameRef.current = currentRouteName;
                    setActiveRouteName(currentRouteName);
                  }}
                  theme={{
                    dark: true,
                    colors: {
                      primary: COLORS.primary,
                      background: COLORS.bg,
                      card: COLORS.surface,
                      text: '#FFFFFF',
                      border: COLORS.border,
                      notification: COLORS.primary,
                    },
                    fonts: {
                      regular: { fontFamily: 'System', fontWeight: '400' as const },
                      medium: { fontFamily: 'System', fontWeight: '500' as const },
                      bold: { fontFamily: 'System', fontWeight: '700' as const },
                      heavy: { fontFamily: 'System', fontWeight: '900' as const },
                    },
                  }}
                >
                  <MainAppContent />
                  <LaserExpertBubble
                    hidden={
                      activeRouteName === 'Laser Expert' ||
                      activeRouteName === 'Nesting Estimator' ||
                      activeRouteName === 'LaserAI Studio' ||
                      activeRouteName === 'Paywall'
                    }
                    onOpenFullScreen={() => navigationRef.current?.navigate('Laser Expert')}
                  />
                  <IosInstallBanner
                    userId={session.user.id}
                    hidden={activeRouteName === 'Paywall'}
                  />
                </NavigationContainer>
              </SafeAreaProvider>
            </SidebarProvider>
          </VerificationProvider>
        </WorkshopProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <SubscriptionProvider>
        <AppShell />
      </SubscriptionProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1, backgroundColor: '#09090B',
    justifyContent: 'center', alignItems: 'center',
  },
  loadingBrand: {
    fontSize: 28, fontWeight: '900', color: '#FFFFFF', letterSpacing: 2,
  },
  checkoutBackdrop: {
    flex: 1,
    backgroundColor: '#09090B',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  checkoutCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#13161E',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: 28,
    alignItems: 'center',
  },
  checkoutBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 14,
  },
  checkoutBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  checkoutTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 10,
  },
  checkoutMessage: {
    fontSize: 14,
    lineHeight: 21,
    color: '#94A3B8',
    textAlign: 'center',
    marginBottom: 22,
  },
  checkoutButton: {
    backgroundColor: '#FE7733',
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 12,
  },
  checkoutButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
});
