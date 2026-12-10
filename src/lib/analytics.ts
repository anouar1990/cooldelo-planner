import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

// GA4 Measurement ID + Optional Direct Google Ads Conversion Target
export const GA_TRACKING_ID = process.env.EXPO_PUBLIC_GA_TRACKING_ID || 'G-8V921YKC8S';
export const GOOGLE_ADS_PURCHASE_SEND_TO =
    process.env.EXPO_PUBLIC_GOOGLE_ADS_PURCHASE_SEND_TO || '';

const IS_WEB = Platform.OS === 'web';

declare global {
    interface Window {
        gtag?: (...args: any[]) => void;
        dataLayer?: any[];
        fbq?: (...args: any[]) => void;
        _fbq?: any;
        _fbqScriptLoaded?: boolean;
        __0machineMetaPixelInited?: boolean;
        __0machineInitialFbPageViewSent?: boolean;
        __0machineInitialGaPageViewSent?: boolean;
        pintrk?: (...args: any[]) => void;
        ttq?: any;
        snaptr?: (...args: any[]) => void;
    }
}

let cachedSessionId: string | null = null;
let lastTrackedPageKey: string | null = null;
const firedEventsCache = new Set<string>();

const META_PII_KEYS = new Set([
    'email',
    'user_email',
    'phone',
    'name',
    'full_name',
    'first_name',
    'last_name',
    'password',
    'token',
    'access_token',
    'refresh_token',
    'secret',
]);

export function sanitizeMetaPayload(params: Record<string, any> = {}): Record<string, any> {
    const clean: Record<string, any> = {};
    Object.keys(params || {}).forEach((key) => {
        if (!META_PII_KEYS.has(key.toLowerCase()) && params[key] !== undefined) {
            clean[key] = params[key];
        }
    });
    return clean;
}

export function resetPageViewTrackingState() {
    lastTrackedPageKey = null;
}

export function consumeInitialPageViewFlags() {
    if (IS_WEB && typeof window !== 'undefined') {
        window.__0machineInitialFbPageViewSent = false;
        window.__0machineInitialGaPageViewSent = false;
    }
}

const ATTRIBUTION_KEYS = [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term',
    'fbclid',
    'gclid',
    'ttclid',
    'msclkid',
    'variant',
];

const PERSISTENT_DEDUPE_PREFIXES = ['purchase_', 'signup_completed_', 'trial_'];

function isPersistentDedupeKey(dedupeKey?: string): boolean {
    if (!dedupeKey) return false;
    return PERSISTENT_DEDUPE_PREFIXES.some((prefix) => dedupeKey.startsWith(prefix));
}

export function checkAndRecordConversionDedupe(dedupeKey?: string): boolean {
    if (!dedupeKey) return false;
    if (firedEventsCache.has(dedupeKey)) return true;
    firedEventsCache.add(dedupeKey);

    if (IS_WEB && typeof window !== 'undefined' && isPersistentDedupeKey(dedupeKey)) {
        try {
            const storageKey = `0machine_conv_${dedupeKey}`;
            if (localStorage.getItem(storageKey)) {
                return true;
            }
            localStorage.setItem(storageKey, String(Date.now()));
        } catch {
            // Ignore private-browsing storage restrictions
        }
    }
    return false;
}

function ensureWebPixelQueues() {
    if (!IS_WEB || typeof window === 'undefined') return;

    if (!window.dataLayer) {
        window.dataLayer = [];
    }
    if (!window.gtag) {
        window.gtag = function gtag() {
            window.dataLayer!.push(arguments);
        };
    }

    if (
        !window.fbq &&
        window.location.hostname !== 'localhost' &&
        window.location.hostname !== '127.0.0.1'
    ) {
        const n: any = function fbqStub() {
            if (n.callMethod) {
                n.callMethod.apply(n, arguments);
            } else {
                n.queue.push(arguments);
            }
        };
        if (!window._fbq) window._fbq = n;
        n.push = n;
        n.loaded = true;
        n.version = '2.0';
        n.queue = [];
        window.fbq = n;
    }
}

/**
 * Capture and store UTM parameters and ad click IDs (fbclid, gclid, ttclid, msclkid) in browser storage.
 */
export function captureUTMs() {
    if (!IS_WEB || typeof window === 'undefined') return;
    try {
        const urlParams = new URLSearchParams(window.location.search);
        const utms: Record<string, string> = {};
        ATTRIBUTION_KEYS.forEach((key) => {
            const val = urlParams.get(key);
            if (val) utms[key] = val.slice(0, 180);
        });

        const v = urlParams.get('variant')?.toUpperCase();
        if (v && ['A', 'B', 'C', 'D', 'E'].includes(v)) {
            utms.variant = v;
            localStorage.setItem('0machine_variant', v);
        }

        if (Object.keys(utms).length > 0) {
            const existing = getSavedUTMs();
            localStorage.setItem('0machine_utm', JSON.stringify({ ...existing, ...utms }));
        }
    } catch {
        // Ignore storage errors
    }
}

/**
 * Retrieve saved UTM parameters, click IDs, and experiment variant.
 */
export function getSavedUTMs(): Record<string, string> {
    if (!IS_WEB || typeof window === 'undefined') return {};
    try {
        const raw = localStorage.getItem('0machine_utm');
        const parsed = raw ? JSON.parse(raw) : {};
        if (!parsed.variant) {
            const v = localStorage.getItem('0machine_variant')?.toUpperCase();
            if (v && ['A', 'B', 'C', 'D', 'E'].includes(v)) {
                parsed.variant = v;
            }
        }
        return parsed;
    } catch {
        return {};
    }
}

/**
 * Gets or initializes an anonymous unique session ID for tracking.
 */
async function getSessionId(): Promise<string> {
    if (cachedSessionId) return cachedSessionId;

    if (Platform.OS === 'web') {
        try {
            let sid = localStorage.getItem('0machine_session_id');
            if (!sid) {
                sid = 'sess_app_' + Math.random().toString(36).substring(2, 15);
                localStorage.setItem('0machine_session_id', sid);
            }
            cachedSessionId = sid;
            return sid;
        } catch {}
    } else {
        try {
            let sid = await AsyncStorage.getItem('0machine_session_id');
            if (!sid) {
                sid = 'sess_app_' + Math.random().toString(36).substring(2, 15);
                await AsyncStorage.setItem('0machine_session_id', sid);
            }
            cachedSessionId = sid;
            return sid;
        } catch {}
    }

    const fallbackSid = 'sess_fallback_' + Math.random().toString(36).substring(2, 15);
    cachedSessionId = fallbackSid;
    return fallbackSid;
}

/**
 * Track a page view manually across GA4, Meta, Pinterest, TikTok, Snapchat & Supabase.
 * Deduplicates initial boot PageView against `public/index.html` while preserving
 * all subsequent genuine SPA route transitions.
 */
export const trackPageView = async (
    pageName: string,
    pagePath: string = '',
    options?: { isInitialMount?: boolean }
) => {
    captureUTMs();
    const path = pagePath || pageName;
    const isInitialMount = Boolean(options?.isInitialMount);

    if (!isInitialMount && lastTrackedPageKey === path) {
        return;
    }
    lastTrackedPageKey = path;

    let suppressInitialFb = false;
    let suppressInitialGa = false;
    if (IS_WEB && typeof window !== 'undefined' && isInitialMount) {
        if (window.__0machineInitialFbPageViewSent) {
            window.__0machineInitialFbPageViewSent = false;
            suppressInitialFb = true;
        }
        if (window.__0machineInitialGaPageViewSent) {
            window.__0machineInitialGaPageViewSent = false;
            suppressInitialGa = true;
        }
    }

    if (IS_WEB && typeof window !== 'undefined') {
        if (window.gtag && !suppressInitialGa) {
            window.gtag('event', 'page_view', { page_title: pageName, page_path: path });
        }
        if (window.fbq && !suppressInitialFb) {
            window.fbq('track', 'PageView');
        }
        if (window.pintrk && !isInitialMount) {
            window.pintrk('track', 'PageVisit');
        }
        if (window.ttq && typeof window.ttq.page === 'function' && !isInitialMount) {
            window.ttq.page();
        }
        if (window.snaptr && !isInitialMount) {
            window.snaptr('track', 'PAGE_VIEW');
        }
    }

    try {
        const sessionId = await getSessionId();
        const utms = getSavedUTMs();
        await supabase.from('analytics_events').insert({
            event_name: 'pageview',
            page_path: path,
            referrer:
                Platform.OS === 'web'
                    ? document.referrer || 'direct'
                    : `app_${Platform.OS}`,
            session_id: sessionId,
            user_agent:
                Platform.OS === 'web' ? navigator.userAgent : `App ${Platform.OS}`,
            metadata: { title: pageName, ...utms },
        });
    } catch (err) {
        console.warn('Failed to log pageview to Supabase analytics:', err);
    }
};

/**
 * Unified event tracker mapping internal funnel events to GA4, Google Ads, Meta, Pinterest, TikTok & Snapchat.
 */
export const trackEvent = async (
    action: string,
    params: Record<string, any> = {},
    dedupeKey?: string
) => {
    captureUTMs();
    if (checkAndRecordConversionDedupe(dedupeKey)) return;

    const utms = getSavedUTMs();
    const payload = { ...utms, ...params };
    const numericValue =
        typeof params.value === 'number'
            ? params.value
            : typeof params.amount === 'number'
            ? params.amount
            : 19;
    const currency = String(params.currency || 'USD').toUpperCase();
    const fbEventOptions = dedupeKey ? { eventID: dedupeKey } : undefined;

    if (IS_WEB && typeof window !== 'undefined') {
        ensureWebPixelQueues();

        const isPurchase =
            action === 'subscription_paid' || action === 'ai_credits_purchased';
        const isCheckout =
            action === 'checkout_started' || action === 'checkout_initiated';

        // 1. GA4 + Optional Direct Google Ads Conversion Mapping
        if (window.gtag) {
            if (isPurchase) {
                const txId = params.transaction_id || dedupeKey || `tx_${Date.now()}`;
                window.gtag('event', 'purchase', {
                    ...payload,
                    transaction_id: String(txId),
                    value: numericValue,
                    currency,
                    send_to: GA_TRACKING_ID,
                });
                if (GOOGLE_ADS_PURCHASE_SEND_TO) {
                    window.gtag('event', 'conversion', {
                        send_to: GOOGLE_ADS_PURCHASE_SEND_TO,
                        value: numericValue,
                        currency,
                        transaction_id: String(txId),
                    });
                }
            } else if (isCheckout) {
                window.gtag('event', 'begin_checkout', {
                    ...payload,
                    value: numericValue,
                    currency,
                    send_to: GA_TRACKING_ID,
                });
            } else if (action === 'signup_completed') {
                window.gtag('event', 'sign_up', {
                    ...payload,
                    method: params.method || 'email',
                    send_to: GA_TRACKING_ID,
                });
            } else {
                window.gtag('event', action, { ...payload, send_to: GA_TRACKING_ID });
            }
        }

        // 2. Meta Pixel Standard Event Mapping + eventID Deduplication + PII sanitization
        if (window.fbq) {
            const safeMetaPayload = sanitizeMetaPayload(payload);
            if (action === 'signup_completed') {
                window.fbq('track', 'CompleteRegistration', safeMetaPayload, fbEventOptions);
            } else if (action === 'signup_started') {
                window.fbq('track', 'Lead', safeMetaPayload, fbEventOptions);
            } else if (action === 'pro_feature_viewed') {
                window.fbq('track', 'ViewContent', {
                    content_name: params.feature || 'pro_feature',
                });
            } else if (isCheckout) {
                window.fbq(
                    'track',
                    'InitiateCheckout',
                    {
                        ...safeMetaPayload,
                        value: numericValue,
                        currency,
                    },
                    fbEventOptions
                );
            } else if (action === 'trial_started') {
                window.fbq(
                    'track',
                    'StartTrial',
                    {
                        value: 0,
                        currency,
                        predicted_ltv: 19,
                        content_name: params.plan || 'pro',
                    },
                    fbEventOptions
                );
            } else if (isPurchase) {
                window.fbq(
                    'track',
                    'Purchase',
                    {
                        value: numericValue,
                        currency,
                        content_name:
                            params.plan ||
                            params.packageId ||
                            '0machine_pro_subscription',
                        content_type: 'product',
                    },
                    fbEventOptions
                );
            } else {
                window.fbq('trackCustom', action, safeMetaPayload);
            }
        }

        // 3. Pinterest Tag Mapping
        if (window.pintrk) {
            if (action === 'signup_completed') {
                window.pintrk('track', 'Signup', payload);
            } else if (isCheckout) {
                window.pintrk('track', 'Checkout', payload);
            } else if (isPurchase) {
                window.pintrk('track', 'Purchase', { value: numericValue, currency });
            } else {
                window.pintrk('track', 'PageVisit', payload);
            }
        }

        // 4. TikTok Pixel Mapping
        if (window.ttq && typeof window.ttq.track === 'function') {
            if (action === 'signup_completed') {
                window.ttq.track('CompleteRegistration', payload);
            } else if (action === 'pro_feature_viewed') {
                window.ttq.track('ViewContent', {
                    content_name: params.feature || 'pro_feature',
                });
            } else if (isCheckout) {
                window.ttq.track('InitiateCheckout', payload);
            } else if (isPurchase) {
                window.ttq.track('CompletePayment', { value: numericValue, currency });
            }
        }

        // 5. Snapchat Pixel Mapping
        if (window.snaptr) {
            if (action === 'signup_completed') {
                window.snaptr('track', 'SIGN_UP', payload);
            } else if (action === 'pro_feature_viewed') {
                window.snaptr('track', 'VIEW_CONTENT', payload);
            } else if (isCheckout) {
                window.snaptr('track', 'START_CHECKOUT', payload);
            } else if (isPurchase) {
                window.snaptr('track', 'PURCHASE', { price: numericValue, currency });
            }
        }
    }

    // 6. Supabase Logging for Admin Conversion Funnel
    try {
        const sessionId = await getSessionId();
        await supabase.from('analytics_events').insert({
            event_name: action,
            page_path:
                Platform.OS === 'web'
                    ? window.location.pathname
                    : `app_${Platform.OS}`,
            referrer:
                Platform.OS === 'web'
                    ? document.referrer || 'direct'
                    : `app_${Platform.OS}`,
            session_id: sessionId,
            user_agent:
                Platform.OS === 'web' ? navigator.userAgent : `App ${Platform.OS}`,
            metadata: payload,
        });
    } catch (err) {
        console.warn(`Failed to log event ${action} to Supabase analytics:`, err);
    }
};
