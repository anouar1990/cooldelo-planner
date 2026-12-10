import React, {
    createContext,
    useContext,
    useState,
    useEffect,
    useRef,
    useCallback,
    useMemo,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { trackEvent } from '../lib/analytics';

export interface AuthContextValue {
    session: Session | null;
    user: User | null;
    loading: boolean;
    isEmailVerified: boolean;
    signUp: (
        email: string,
        password: string,
        options?: { deferSession?: boolean }
    ) => Promise<{ data: any; error: any; confirmationRequired?: boolean }>;
    signIn: (email: string, password: string) => Promise<{ error: any }>;
    verifySignupOtp: (
        email: string,
        token: string
    ) => Promise<{ data?: any; error: any }>;
    resendConfirmation: (email: string) => Promise<{ error: any }>;
    signOut: () => Promise<void>;
    resetPassword: (email: string) => Promise<{ error: any }>;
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
    const sessionRef = useRef<Session | null>(null);
    const ensuredUserIdsRef = useRef<Set<string>>(new Set());
    const inflightEnsureIdsRef = useRef<Set<string>>(new Set());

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
        (currentSession: Session | null) => {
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

                // Fire CompleteRegistration once for freshly created accounts (covers Google OAuth & email signups)
                if (currentUser.created_at) {
                    const createdMs = Date.parse(currentUser.created_at);
                    if (Number.isFinite(createdMs) && Date.now() - createdMs <= 5 * 60 * 1000) {
                        const authProvider =
                            currentUser.app_metadata?.provider ||
                            currentUser.identities?.[0]?.provider ||
                            'email';
                        trackEvent(
                            'signup_completed',
                            { method: authProvider, user_id: currentUser.id },
                            `signup_completed_${currentUser.id}`
                        );
                    }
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
                    handleAuthSession(existingSession);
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
                ensuredUserIdsRef.current.clear();
                inflightEnsureIdsRef.current.clear();
                sessionRef.current = null;
                setSession(null);
                setUser(null);
                setLoading(false);
            } else if (newSession) {
                handleAuthSession(newSession);
            }
        });

        return () => {
            isMounted = false;
            subscription.unsubscribe();
        };
    }, [handleAuthSession]);

    const completeSession = useCallback(
        (targetSession: Session | null) => {
            if (targetSession) {
                handleAuthSession(targetSession);
            }
        },
        [handleAuthSession]
    );

    const signUp = useCallback(
        async (email: string, password: string, options?: { deferSession?: boolean }) => {
            const cleanEmail = email.trim();
            const origin =
                typeof window !== 'undefined'
                    ? window.location.origin
                    : 'https://app.0machine.com';
            const { data, error } = await supabase.auth.signUp({
                email: cleanEmail,
                password,
                options: {
                    emailRedirectTo: `${origin}/auth/callback`,
                },
            });

            if (error) {
                return { data, error, confirmationRequired: false };
            }

            if (data?.session) {
                if (!options?.deferSession) {
                    handleAuthSession(data.session);
                }
                return { data, error: null, confirmationRequired: false };
            }

            // Supabase returns identities: [] if user ALREADY EXISTS in auth.users
            if (
                data?.user &&
                Array.isArray(data.user.identities) &&
                data.user.identities.length === 0
            ) {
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
                return { data, error: null, confirmationRequired: true };
            }

            return {
                data,
                error: new Error('Unable to complete registration right now. Please try again.'),
                confirmationRequired: false,
            };
        },
        [handleAuthSession]
    );

    const verifySignupOtp = useCallback(
        async (email: string, token: string) => {
            const { data, error } = await supabase.auth.verifyOtp({
                email: email.trim(),
                token: token.trim(),
                type: 'signup',
            });
            if (!error && data?.session) {
                handleAuthSession(data.session);
            }
            return { data, error };
        },
        [handleAuthSession]
    );

    const resendConfirmation = useCallback(async (email: string) => {
        const origin =
            typeof window !== 'undefined'
                ? window.location.origin
                : 'https://app.0machine.com';
        const { error } = await supabase.auth.resend({
            type: 'signup',
            email: email.trim(),
            options: {
                emailRedirectTo: `${origin}/auth/callback`,
            },
        });
        return { error };
    }, []);

    const signIn = useCallback(
        async (email: string, password: string) => {
            const { data, error } = await supabase.auth.signInWithPassword({ email, password });
            if (!error && data?.session) {
                handleAuthSession(data.session);
            }
            return { error };
        },
        [handleAuthSession]
    );

    const signOut = useCallback(async () => {
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                try {
                    localStorage.clear();
                } catch (e) {}
            }
            await supabase.auth.signOut();
        } catch (err) {
            console.warn('Error during sign out:', err);
        } finally {
            ensuredUserIdsRef.current.clear();
            inflightEnsureIdsRef.current.clear();
            sessionRef.current = null;
            setSession(null);
            setUser(null);
        }
    }, []);

    const resetPassword = useCallback(async (email: string) => {
        const origin =
            typeof window !== 'undefined' ? window.location.origin : 'https://app.0machine.com';
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${origin}/auth/callback`,
        });
        return { error };
    }, []);

    const signInWithGoogle = useCallback(async () => {
        trackEvent('signup_started', { method: 'google', source: 'app_oauth' });
        const origin =
            typeof window !== 'undefined' ? window.location.origin : 'https://app.0machine.com';
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: `${origin}/auth/callback`,
                queryParams: {
                    access_type: 'offline',
                    prompt: 'consent',
                },
            },
        });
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
            signUp,
            signIn,
            verifySignupOtp,
            resendConfirmation,
            signOut,
            resetPassword,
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
            signUp,
            signIn,
            verifySignupOtp,
            resendConfirmation,
            signOut,
            resetPassword,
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
