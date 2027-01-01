import React, {
    createContext,
    useContext,
    useState,
    useEffect,
    useRef,
    useCallback,
    useMemo,
} from 'react';
import { Linking, Platform } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { clearAllSharedAuthCookies } from '../lib/sharedAuthStorage';
import { trackEvent } from '../lib/analytics';
import {
    shouldTrackCompleteRegistration,
    type AuthSessionOrigin,
} from '../lib/authConversion';
import { createSignupHandoffController } from '../lib/authSessionHandoff';

const NATIVE_AUTH_REDIRECT = 'zeromachine://auth/callback';

function getAuthRedirectUrl(): string {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
        return `${window.location.origin}/auth/callback`;
    }
    return NATIVE_AUTH_REDIRECT;
}

export interface AuthContextValue {
    session: Session | null;
    user: User | null;
    loading: boolean;
    isEmailVerified: boolean;
    isPasswordRecovery: boolean;
    signUp: (
        email: string,
        password: string,
        options?: { deferSession?: boolean }
    ) => Promise<{ data: any; error: any; confirmationRequired?: boolean }>;
    signIn: (email: string, password: string) => Promise<{ error: any }>;
    verifySignupOtp: (
        email: string,
        token: string,
        options?: { deferSession?: boolean }
    ) => Promise<{ data?: any; error: any }>;
    resendConfirmation: (email: string) => Promise<{ error: any }>;
    signOut: () => Promise<void>;
    resetPassword: (email: string) => Promise<{ error: any }>;
    updatePassword: (newPassword: string) => Promise<{ error: any }>;
    cancelPasswordRecovery: () => void;
    signInWithGoogle: () => Promise<{ error: any }>;
    refreshSession: () => Promise<Session | null>;
    completeSession: (targetSession: Session | null) => void;
    displayName: string;
    avatarUrl: string | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isSameUserSnapshot(prev: User | null, next: User | null): boolean {
    if (prev === next) return true;
    if (!prev || !next) return false;
    return (
        prev.id === next.id &&
        prev.email === next.email &&
        prev.updated_at === next.updated_at &&
        prev.email_confirmed_at === next.email_confirmed_at
    );
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [session, setSession] = useState<Session | null>(null);
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);
    const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() => {
        if (typeof window === 'undefined') return false;
        try {
            const searchType = new URLSearchParams(window.location.search).get('type');
            if (searchType === 'recovery') return true;
            const hash = window.location.hash.startsWith('#')
                ? window.location.hash.slice(1)
                : window.location.hash;
            return new URLSearchParams(hash).get('type') === 'recovery';
        } catch {
            return false;
        }
    });
    const sessionRef = useRef<Session | null>(null);
    const handoffRef = useRef(createSignupHandoffController<Session>());
    const ensuredUserIdsRef = useRef<Set<string>>(new Set());
    const inflightEnsureIdsRef = useRef<Set<string>>(new Set());
    const initialAuthCallbackTypeRef = useRef<string | null>(
        typeof window !== 'undefined'
            ? (() => {
                  try {
                      const searchType = new URLSearchParams(window.location.search).get('type');
                      if (searchType) return searchType;
                      const hash = window.location.hash.startsWith('#')
                          ? window.location.hash.slice(1)
                          : window.location.hash;
                      return new URLSearchParams(hash).get('type');
                  } catch {
                      return null;
                  }
              })()
            : null
    );

    const ensureUserProfileOnce = useCallback(async (authUser: User) => {
        const uid = authUser.id;
        if (!uid) return;
        if (ensuredUserIdsRef.current.has(uid) || inflightEnsureIdsRef.current.has(uid)) {
            return;
        }

        inflightEnsureIdsRef.current.add(uid);
        try {
            const { data, error } = await supabase
                .from('user_settings')
                .select('user_id')
                .eq('user_id', uid)
                .maybeSingle();

            if (error) {
                console.warn('Error checking user_settings profile:', error.message);
                return;
            }

            if (!data) {
                const { error: insertErr } = await supabase.from('user_settings').insert({
                    user_id: uid,
                    plan: 'free',
                    subscription_status: 'free',
                });
                // Ignore 23505 unique_violation if handle_new_user trigger already inserted concurrently
                if (insertErr && insertErr.code !== '23505') {
                    console.warn('Error auto-creating user_settings profile:', insertErr.message);
                    return;
                }
            }

            ensuredUserIdsRef.current.add(uid);
        } catch (e) {
            console.warn('Error auto-creating user_settings profile:', e);
        } finally {
            inflightEnsureIdsRef.current.delete(uid);
        }
    }, []);

    const handleAuthSession = useCallback(
        (currentSession: Session | null, origin: AuthSessionOrigin = 'other') => {
            sessionRef.current = currentSession;
            setSession((prev) =>
                prev?.access_token === currentSession?.access_token &&
                prev?.user?.id === currentSession?.user?.id
                    ? prev
                    : currentSession
            );
            const currentUser = currentSession?.user ?? null;
            setUser((prev) => (isSameUserSnapshot(prev, currentUser) ? prev : currentUser));
            if (currentUser) {
                ensureUserProfileOnce(currentUser);

                // Fire CompleteRegistration once for genuine verified registrations
                // (supports delayed email OTP / confirmation links beyond 5 minutes,
                // while excluding ordinary sign-ins and returning OAuth sessions).
                const decision = shouldTrackCompleteRegistration(
                    currentUser,
                    origin,
                    Date.now(),
                    { authCallbackType: initialAuthCallbackTypeRef.current }
                );
                if (decision.shouldTrack) {
                    initialAuthCallbackTypeRef.current = null;
                    trackEvent(
                        'signup_completed',
                        { method: decision.method, user_id: currentUser.id },
                        `signup_completed_${currentUser.id}`
                    );
                }
            }
            setLoading(false);
        },
        [ensureUserProfileOnce]
    );

    useEffect(() => {
        let isMounted = true;

        const initAuth = async () => {
            const {
                data: { session: existingSession },
            } = await supabase.auth.getSession();
            if (isMounted) {
                if (existingSession) {
                    handleAuthSession(existingSession, 'init');
                } else {
                    setLoading(false);
                }
            }
        };

        initAuth();

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((event, newSession) => {
            if (!isMounted) return;
            if (event === 'SIGNED_OUT' || !newSession) {
                handoffRef.current.cancelDeferredSignup();
                ensuredUserIdsRef.current.clear();
                inflightEnsureIdsRef.current.clear();
                sessionRef.current = null;
                setIsPasswordRecovery(false);
                setSession(null);
                setUser(null);
                setLoading(false);
            } else if (newSession) {
                if (event === 'PASSWORD_RECOVERY') {
                    setIsPasswordRecovery(true);
                }
                const origin: AuthSessionOrigin =
                    event === 'SIGNED_IN'
                        ? 'auth_state_signed_in'
                        : event === 'TOKEN_REFRESHED'
                        ? 'token_refresh'
                        : 'other';
                if (handoffRef.current.stashIfDeferred(newSession, origin)) {
                    return;
                }
                handleAuthSession(newSession, origin);
            }
        });

        const handleWebFocusSync = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            supabase.auth
                .getSession()
                .then(({ data: { session: current } }) => {
                    if (!isMounted) return;
                    if (!current && sessionRef.current) {
                        handoffRef.current.cancelDeferredSignup();
                        ensuredUserIdsRef.current.clear();
                        inflightEnsureIdsRef.current.clear();
                        sessionRef.current = null;
                        setSession(null);
                        setUser(null);
                    } else if (
                        current &&
                        current.access_token !== sessionRef.current?.access_token
                    ) {
                        handleAuthSession(current, 'other');
                    }
                })
                .catch(() => {});
        };

        if (typeof window !== 'undefined' && typeof document !== 'undefined') {
            window.addEventListener('focus', handleWebFocusSync);
            document.addEventListener('visibilitychange', handleWebFocusSync);
        }

        return () => {
            isMounted = false;
            subscription.unsubscribe();
            if (typeof window !== 'undefined' && typeof document !== 'undefined') {
                window.removeEventListener('focus', handleWebFocusSync);
                document.removeEventListener('visibilitychange', handleWebFocusSync);
            }
        };
    }, [handleAuthSession]);

    // Native deep-link OAuth & magic-link callback handler (Android / iOS)
    useEffect(() => {
        if (Platform.OS === 'web') return undefined;
        let cancelled = false;

        const handleAuthCallbackUrl = async (rawUrl: string | null) => {
            if (!rawUrl || cancelled) return;
            const isCallback =
                rawUrl.startsWith('zeromachine://auth/callback') ||
                rawUrl.startsWith('https://app.0machine.com/auth/callback');
            if (!isCallback) return;

            try {
                const [beforeHash, hashPart = ''] = rawUrl.split('#');
                const queryPart = beforeHash.includes('?') ? beforeHash.split('?')[1] : '';
                const queryParams = new URLSearchParams(queryPart);
                const hashParams = new URLSearchParams(hashPart);

                const code = queryParams.get('code');
                const type = hashParams.get('type') || queryParams.get('type');
                const accessToken = hashParams.get('access_token');
                const refreshToken = hashParams.get('refresh_token');

                if (code) {
                    await supabase.auth.exchangeCodeForSession(code);
                } else if (accessToken && refreshToken) {
                    await supabase.auth.setSession({
                        access_token: accessToken,
                        refresh_token: refreshToken,
                    });
                }

                if (type === 'recovery' && !cancelled) {
                    setIsPasswordRecovery(true);
                }
            } catch (err) {
                console.warn('[useAuth] Deep-link callback error:', err);
            }
        };

        Linking.getInitialURL().then(handleAuthCallbackUrl).catch(() => {});
        const subscription = Linking.addEventListener('url', ({ url }) => {
            handleAuthCallbackUrl(url);
        });

        return () => {
            cancelled = true;
            subscription.remove();
        };
    }, []);

    const completeSession = useCallback(
        (targetSession: Session | null) => {
            const resolved = handoffRef.current.commitDeferredSession(targetSession, 'signup');
            if (resolved?.session) {
                handleAuthSession(resolved.session, resolved.origin);
            }
        },
        [handleAuthSession]
    );

    const signUp = useCallback(
        async (email: string, password: string, options?: { deferSession?: boolean }) => {
            const cleanEmail = email.trim();
            const defer = options?.deferSession === true;
            if (defer) {
                handoffRef.current.beginDeferredSignup();
            }
            const { data, error } = await supabase.auth.signUp({
                email: cleanEmail,
                password,
                options: {
                    emailRedirectTo: getAuthRedirectUrl(),
                },
            });

            if (error) {
                if (defer) handoffRef.current.cancelDeferredSignup();
                return { data, error, confirmationRequired: false };
            }

            if (data?.session) {
                if (defer) {
                    handoffRef.current.stashIfDeferred(data.session, 'signup');
                } else {
                    handleAuthSession(data.session, 'signup');
                }
                return { data, error: null, confirmationRequired: false };
            }

            // Supabase returns identities: [] if user ALREADY EXISTS in auth.users
            if (
                data?.user &&
                Array.isArray(data.user.identities) &&
                data.user.identities.length === 0
            ) {
                if (defer) handoffRef.current.cancelDeferredSignup();
                return {
                    data,
                    error: new Error(
                        'An account with this email address already exists. Please sign in.'
                    ),
                    confirmationRequired: false,
                };
            }

            // When email confirmation is enabled, session is null until OTP/email link verification
            if (data?.user) {
                if (defer) handoffRef.current.cancelDeferredSignup();
                return { data, error: null, confirmationRequired: true };
            }

            if (defer) handoffRef.current.cancelDeferredSignup();
            return {
                data,
                error: new Error('Unable to complete registration right now. Please try again.'),
                confirmationRequired: false,
            };
        },
        [handleAuthSession]
    );

    const verifySignupOtp = useCallback(
        async (email: string, token: string, options?: { deferSession?: boolean }) => {
            const defer = options?.deferSession === true;
            if (defer) {
                handoffRef.current.beginDeferredSignup();
            }
            const { data, error } = await supabase.auth.verifyOtp({
                email: email.trim(),
                token: token.trim(),
                type: 'signup',
            });
            if (error || !data?.session) {
                if (defer) handoffRef.current.cancelDeferredSignup();
                return { data, error };
            }
            if (defer) {
                handoffRef.current.stashIfDeferred(data.session, 'otp_verify');
            } else {
                handleAuthSession(data.session, 'otp_verify');
            }
            return { data, error };
        },
        [handleAuthSession]
    );

    const resendConfirmation = useCallback(async (email: string) => {
        const { error } = await supabase.auth.resend({
            type: 'signup',
            email: email.trim(),
            options: {
                emailRedirectTo: getAuthRedirectUrl(),
            },
        });
        return { error };
    }, []);

    const signIn = useCallback(
        async (email: string, password: string) => {
            const { data, error } = await supabase.auth.signInWithPassword({ email, password });
            if (!error && data?.session) {
                handleAuthSession(data.session, 'signin');
            }
            return { error };
        },
        [handleAuthSession]
    );

    const signOut = useCallback(async () => {
        try {
            // Revoke session globally and remove shared cross-subdomain cookies
            await supabase.auth.signOut({ scope: 'global' });
        } catch (err) {
            console.warn('Error during sign out:', err);
        } finally {
            if (typeof window !== 'undefined') {
                clearAllSharedAuthCookies();
            }
            // Only clear auth/handoff keys — NEVER wipe user workshop data on sign-out
            if (typeof window !== 'undefined' && window.localStorage) {
                try {
                    const keysToRemove: string[] = [];
                    for (let i = 0; i < localStorage.length; i += 1) {
                        const key = localStorage.key(i);
                        if (!key) continue;
                        if (
                            key.startsWith('sb-') ||
                            key.startsWith('supabase.') ||
                            key.startsWith('0machine_intended_') ||
                            key === '0machine_workspace_dest'
                        ) {
                            keysToRemove.push(key);
                        }
                    }
                    keysToRemove.forEach((key) => {
                        localStorage.removeItem(key);
                    });
                } catch (e) {}
            }
            handoffRef.current.cancelDeferredSignup();
            ensuredUserIdsRef.current.clear();
            inflightEnsureIdsRef.current.clear();
            sessionRef.current = null;
            setIsPasswordRecovery(false);
            setSession(null);
            setUser(null);
        }
    }, []);

    const clearRecoveryUrlParams = useCallback(() => {
        if (typeof window === 'undefined' || !window.history?.replaceState) return;
        try {
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('type');
            cleanUrl.searchParams.delete('code');
            const hashStr = cleanUrl.hash.startsWith('#') ? cleanUrl.hash.slice(1) : cleanUrl.hash;
            if (hashStr && hashStr.includes('type=recovery')) {
                cleanUrl.hash = '';
            }
            window.history.replaceState(
                {},
                document.title,
                `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`
            );
        } catch {
            // Ignore history API errors
        }
    }, []);

    const updatePassword = useCallback(
        async (newPassword: string) => {
            const { error } = await supabase.auth.updateUser({ password: newPassword });
            if (!error) {
                setIsPasswordRecovery(false);
                clearRecoveryUrlParams();
            }
            return { error };
        },
        [clearRecoveryUrlParams]
    );

    const cancelPasswordRecovery = useCallback(() => {
        setIsPasswordRecovery(false);
        clearRecoveryUrlParams();
    }, [clearRecoveryUrlParams]);

    const resetPassword = useCallback(async (email: string) => {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: getAuthRedirectUrl(),
        });
        return { error };
    }, []);

    const signInWithGoogle = useCallback(async () => {
        trackEvent('signup_started', { method: 'google', source: 'app_oauth' });
        if (Platform.OS === 'web') {
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: getAuthRedirectUrl(),
                    queryParams: {
                        access_type: 'offline',
                        prompt: 'consent',
                    },
                },
            });
            return { error };
        }

        const { data, error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: NATIVE_AUTH_REDIRECT,
                skipBrowserRedirect: true,
                queryParams: {
                    access_type: 'offline',
                    prompt: 'consent',
                },
            },
        });
        if (!error && data?.url) {
            await Linking.openURL(data.url);
        }
        return { error };
    }, []);

    const refreshSession = useCallback(async () => {
        const {
            data: { session: refreshedSession },
        } = await supabase.auth.refreshSession();
        if (refreshedSession) {
            handleAuthSession(refreshedSession);
            return refreshedSession;
        }
        const {
            data: { user: currentUser },
        } = await supabase.auth.getUser();
        if (currentUser && sessionRef.current) {
            const updatedSession = { ...sessionRef.current, user: currentUser };
            handleAuthSession(updatedSession);
            return updatedSession;
        }
        return null;
    }, [handleAuthSession]);

    const isEmailVerified: boolean = !!user;

    const rawName: string =
        user?.user_metadata?.full_name ||
        user?.user_metadata?.name ||
        (user?.email ? user.email.split('@')[0] : 'User');

    // Protect account owner privacy by defaulting to workshop persona
    const isOwnerAccount =
        rawName.toLowerCase().includes('anouar') || rawName.toLowerCase().includes('kharbache');
    const displayName: string = isOwnerAccount ? 'Ethan Vance' : rawName;

    const rawAvatar: string | null =
        user?.user_metadata?.avatar_url || user?.user_metadata?.picture || null;
    const avatarUrl: string | null = isOwnerAccount ? null : rawAvatar;

    const value = useMemo<AuthContextValue>(
        () => ({
            session,
            user,
            loading,
            isEmailVerified,
            isPasswordRecovery,
            signUp,
            signIn,
            verifySignupOtp,
            resendConfirmation,
            signOut,
            resetPassword,
            updatePassword,
            cancelPasswordRecovery,
            signInWithGoogle,
            refreshSession,
            completeSession,
            displayName,
            avatarUrl,
        }),
        [
            session,
            user,
            loading,
            isEmailVerified,
            isPasswordRecovery,
            signUp,
            signIn,
            verifySignupOtp,
            resendConfirmation,
            signOut,
            resetPassword,
            updatePassword,
            cancelPasswordRecovery,
            signInWithGoogle,
            refreshSession,
            completeSession,
            displayName,
            avatarUrl,
        ]
    );

    return React.createElement(AuthContext.Provider, { value }, children);
};

export function useAuth(): AuthContextValue {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within a root <AuthProvider>.');
    }
    return context;
}
