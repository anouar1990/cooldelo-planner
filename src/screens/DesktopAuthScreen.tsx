// DesktopAuthScreen.tsx
import React, { useEffect, useState } from 'react';
import {
    View, Text, TextInput, TouchableOpacity,
    StyleSheet, SafeAreaView, Platform,
    ActivityIndicator, Alert, useWindowDimensions,
    Image, KeyboardAvoidingView, ScrollView
} from 'react-native';
import { useAuth } from '../hooks/useAuth';
import { trackEvent } from '../lib/analytics';
import { formatSafeAuthError, resolveInitialAuthContext } from '../lib/authHandoff';
import { Mail, Lock, Eye, EyeOff, LogIn, UserPlus, ShieldCheck, Zap, Layers } from 'lucide-react-native';
import { SocialAuthButtons } from '../components/SocialAuthButtons';
import { SignupSuccessTransition } from '../components/SignupSuccessTransition';

const C = {
    bg: '#111317', surface: '#1A1D21', surface2: '#23262C',
    border: 'rgba(255,255,255,0.08)', primary: '#FE7733',
    blue: '#3B82F6', amber: '#F59E0B', green: '#10B981',
    text: '#FFFFFF', sub: '#A3AEBF', dim: '#94A3B8',
    ctaInk: '#0E100F',
    error: '#F87171', success: '#10B981',
};

type Mode = 'signin' | 'signup';

export default function DesktopAuthScreen() {
    const { signIn, signUp, verifySignupOtp, resendConfirmation, resetPassword, completeSession } = useAuth();
    const [initialAuth] = useState(() => resolveInitialAuthContext());
    const [mode, setMode] = useState<Mode>(initialAuth.initialMode);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [emailError, setEmailError] = useState(initialAuth.callbackError);
    const [passwordError, setPasswordError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');
    const [showTransition, setShowTransition] = useState(false);
    const [pendingSessionData, setPendingSessionData] = useState<any>(null);
    const [awaitingVerification, setAwaitingVerification] = useState(false);
    const [otpCode, setOtpCode] = useState('');
    const [otpError, setOtpError] = useState('');
    const [resendCooldown, setResendCooldown] = useState(0);

    const { width, height } = useWindowDimensions();

    const [isEmailFocused, setIsEmailFocused] = useState(false);
    const [isPasswordFocused, setIsPasswordFocused] = useState(false);
    const [isConfirmPasswordFocused, setIsConfirmPasswordFocused] = useState(false);

    useEffect(() => {
        if (resendCooldown <= 0) return;
        const t = setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
        return () => clearTimeout(t);
    }, [resendCooldown]);

    const clearErrors = () => {
        setEmailError('');
        setPasswordError('');
        setOtpError('');
        setSuccessMessage('');
    };

    const validate = () => {
        clearErrors();
        let valid = true;
        if (!email.includes('@')) { setEmailError('Enter a valid email address.'); valid = false; }
        if (password.length < 6) { setPasswordError('Password must be at least 6 characters.'); valid = false; }
        if (mode === 'signup' && password !== confirmPassword) {
            setPasswordError("Passwords don't match.");
            valid = false;
        }
        return valid;
    };

    const handleSubmit = async () => {
        if (!validate()) return;
        setLoading(true);
        try {
            if (mode === 'signin') {
                const { error } = await signIn(email, password);
                if (error) setPasswordError(formatSafeAuthError(error.message));
                else trackEvent('login', { method: 'email' });
            } else {
                const { data, error, confirmationRequired } = await signUp(email, password, { deferSession: true });
                if (error) {
                    setEmailError(formatSafeAuthError(error.message));
                } else if (confirmationRequired || !data?.session) {
                    setAwaitingVerification(true);
                    setResendCooldown(60);
                    setSuccessMessage(`We sent a verification code & confirmation link to ${email.trim()}.`);
                } else {
                    const createdUserId = data?.user?.id || data?.session?.user?.id;
                    trackEvent(
                        'signup_completed',
                        { method: 'email', user_id: createdUserId || undefined },
                        createdUserId ? `signup_completed_${createdUserId}` : undefined
                    );
                    setPendingSessionData(data);
                    setShowTransition(true);
                }
            }
        } catch (err: any) {
            setEmailError(formatSafeAuthError(err?.message));
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async () => {
        const cleanOtp = otpCode.trim();
        if (cleanOtp.length < 6) {
            setOtpError('Enter the verification code from your email.');
            return;
        }
        setLoading(true);
        setOtpError('');
        try {
            const { data, error } = await verifySignupOtp(email, cleanOtp);
            if (error) {
                setOtpError(formatSafeAuthError(error.message));
            } else if (data?.session) {
                setAwaitingVerification(false);
                setPendingSessionData(data);
                setShowTransition(true);
            } else {
                setOtpError('Verification failed. Please request a new code.');
            }
        } catch (err: any) {
            setOtpError(formatSafeAuthError(err?.message));
        } finally {
            setLoading(false);
        }
    };

    const handleResendCode = async () => {
        if (resendCooldown > 0 || !email.includes('@')) return;
        setLoading(true);
        setOtpError('');
        const { error } = await resendConfirmation(email);
        setLoading(false);
        if (error) {
            setOtpError(formatSafeAuthError(error.message));
        } else {
            setResendCooldown(60);
            setSuccessMessage(`A fresh verification email has been sent to ${email.trim()}.`);
        }
    };

    if (awaitingVerification) {
        return (
            <SafeAreaView style={styles.safe}>
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
                    <View style={{ width: '100%', maxWidth: 440, backgroundColor: C.surface, borderRadius: 20, borderWidth: 1, borderColor: C.border, padding: 32 }}>
                        <Text style={{ fontSize: 26, fontWeight: '800', color: C.text, marginBottom: 8 }}>Confirm your email</Text>
                        <Text style={{ fontSize: 14, color: C.sub, lineHeight: 20, marginBottom: 20 }}>
                            Check your inbox at <Text style={{ color: C.text, fontWeight: '700' }}>{email.trim()}</Text> and click the confirmation link or enter the verification code below.
                        </Text>
                        {successMessage ? (
                            <View style={styles.successBanner}>
                                <Text style={styles.successBannerText}>{successMessage}</Text>
                            </View>
                        ) : null}
                        <Text style={styles.label}>VERIFICATION CODE</Text>
                        <View style={[styles.inputContainer, otpError ? styles.inputError : null]}>
                            <TextInput
                                nativeID="desktop-otp-code"
                                accessibilityLabel="Verification code"
                                style={styles.input}
                                placeholder="Enter 6-digit code"
                                placeholderTextColor={C.dim}
                                keyboardType="number-pad"
                                value={otpCode}
                                onChangeText={(t) => { setOtpCode(t); setOtpError(''); }}
                            />
                        </View>
                        {otpError ? <Text style={styles.errorText}>{otpError}</Text> : null}
                        <TouchableOpacity style={[styles.submitBtn, loading && styles.submitBtnLoading]} onPress={handleVerifyOtp} disabled={loading}>
                            {loading ? <ActivityIndicator color={C.ctaInk} /> : <Text style={styles.submitText}>Verify &amp; Continue</Text>}
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.forgotBtn} onPress={handleResendCode} disabled={resendCooldown > 0 || loading}>
                            <Text style={styles.forgotText}>
                                {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend confirmation email'}
                            </Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.forgotBtn} onPress={() => { setAwaitingVerification(false); setMode('signin'); clearErrors(); }}>
                            <Text style={styles.forgotText}>Back to Sign In</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </SafeAreaView>
        );
    }

    if (showTransition) {
        return (
            <SignupSuccessTransition
                email={email}
                onComplete={() => {
                    completeSession(pendingSessionData?.session);
                }}
            />
        );
    }

    const handleForgotPassword = async () => {
        if (!email.includes('@')) {
            setEmailError('Enter your email first, then tap Forgot Password.');
            return;
        }
        setLoading(true);
        const { error } = await resetPassword(email);
        setLoading(false);
        if (error) {
            Alert.alert('Error', error.message);
        } else {
            setSuccessMessage('Password reset link sent to your email.');
            Alert.alert('Password reset sent', 'Check your email for a reset link.');
        }
    };

    const isSmallDesktop = width < 1000;

    return (
        <SafeAreaView style={styles.safe}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
                <View style={[styles.container, { minHeight: height }]}>
                    
                    {!isSmallDesktop && (
                        <View style={styles.leftPanel}>
                            <View style={styles.leftContent}>
                                <Image 
                                    source={{ uri: '/logo.png' }} 
                                    style={{ width: 180, height: 46, marginBottom: 16 }} 
                                    resizeMode="contain" 
                                />
                                <Text style={styles.heroTitle}>Master your fabrication workflows.</Text>
                                <Text style={styles.heroSub}>
                                    The all-in-one planning toolkit specifically engineered for makers, laser-cutting professionals, and CNC shops.
                                </Text>
                                
                                <View style={styles.features}>
                                    <View style={styles.featureItem}>
                                        <Zap color={C.primary} size={20} />
                                        <Text style={styles.featureText}>Instant cost estimations via live material parsing</Text>
                                    </View>
                                    <View style={styles.featureItem}>
                                        <Layers color={C.primary} size={20} />
                                        <Text style={styles.featureText}>Client matching, machine templates, and time logs</Text>
                                    </View>
                                    <View style={styles.featureItem}>
                                        <ShieldCheck color={C.primary} size={20} />
                                        <Text style={styles.featureText}>Fully encrypted and cloud-synced automatically</Text>
                                    </View>
                                </View>
                            </View>

                            <View style={styles.decoCircle} />
                            <View style={styles.decoSquare} />
                        </View>
                    )}

                    <ScrollView 
                        contentContainerStyle={[styles.rightPanel, isSmallDesktop && { width: '100%' }]} 
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                    >
                        <View style={[styles.formWrapper, isSmallDesktop && { paddingHorizontal: 40 }]}>
                            {isSmallDesktop && (
                                <View style={styles.mobileBrand}>
                                    <Zap size={22} color={C.primary} />
                                    <Text style={styles.mobileBrandText}>0machine <Text style={styles.mobileBrandAccent}>Planner</Text></Text>
                                </View>
                            )}

                            <View style={styles.headerArea}>
                                <Text style={styles.formTitle}>
                                    {mode === 'signin' ? 'Welcome back' : 'Create an account'}
                                </Text>
                                <Text style={styles.formSub}>
                                    {mode === 'signin' 
                                        ? 'Enter your details to access your workspace.' 
                                        : 'Start organizing your laser cut projects today.'}
                                </Text>
                            </View>

                            <SocialAuthButtons onError={(msg) => setPasswordError(msg)} />

                            {successMessage ? (
                                <View style={styles.successBanner}>
                                    <Text style={styles.successBannerText}>{successMessage}</Text>
                                </View>
                            ) : null}

                            <View style={styles.tabRow}>
                                <TouchableOpacity
                                    style={[styles.tabBtn, mode === 'signin' && styles.tabBtnActive]}
                                    onPress={() => { setMode('signin'); clearErrors(); }}
                                    accessibilityRole="tab"
                                    accessibilityState={{ selected: mode === 'signin' }}
                                >
                                    <LogIn color={mode === 'signin' ? C.ctaInk : C.sub} size={16} />
                                    <Text style={[styles.tabText, mode === 'signin' && styles.tabTextActive]}>Sign In</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.tabBtn, mode === 'signup' && styles.tabBtnActive]}
                                    onPress={() => { setMode('signup'); clearErrors(); }}
                                    accessibilityRole="tab"
                                    accessibilityState={{ selected: mode === 'signup' }}
                                >
                                    <UserPlus color={mode === 'signup' ? C.ctaInk : C.sub} size={16} />
                                    <Text style={[styles.tabText, mode === 'signup' && styles.tabTextActive]}>Sign Up</Text>
                                </TouchableOpacity>
                            </View>

                            <View style={styles.form}>
                                <Text style={styles.label}>EMAIL ADDRESS</Text>
                                <View style={[styles.inputContainer, isEmailFocused && styles.inputFocused, emailError ? styles.inputError : null]}>
                                    <Mail color={isEmailFocused ? C.primary : C.sub} size={18} style={styles.inputIcon} />
                                    <TextInput
                                        nativeID="desktop-auth-email"
                                        accessibilityLabel="Email address"
                                        autoComplete="email"
                                        style={styles.input}
                                        placeholder="you@example.com"
                                        placeholderTextColor={C.dim}
                                        autoCapitalize="none"
                                        keyboardType="email-address"
                                        value={email}
                                        onChangeText={t => { setEmail(t); setEmailError(''); }}
                                        onFocus={() => setIsEmailFocused(true)}
                                        onBlur={() => setIsEmailFocused(false)}
                                    />
                                </View>
                                {emailError ? <Text style={styles.errorText}>{emailError}</Text> : null}

                                <Text style={[styles.label, { marginTop: 20 }]}>PASSWORD</Text>
                                <View style={[styles.inputContainer, isPasswordFocused && styles.inputFocused, passwordError ? styles.inputError : null]}>
                                    <Lock color={isPasswordFocused ? C.primary : C.sub} size={18} style={styles.inputIcon} />
                                    <TextInput
                                        nativeID="desktop-auth-password"
                                        accessibilityLabel="Password"
                                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                                        style={styles.input}
                                        placeholder="Min. 6 characters"
                                        placeholderTextColor={C.dim}
                                        secureTextEntry={!showPassword}
                                        value={password}
                                        onChangeText={t => { setPassword(t); setPasswordError(''); }}
                                        onFocus={() => setIsPasswordFocused(true)}
                                        onBlur={() => setIsPasswordFocused(false)}
                                        onSubmitEditing={mode === 'signin' ? handleSubmit : undefined}
                                        returnKeyType={mode === 'signin' ? 'done' : 'next'}
                                    />
                                    <TouchableOpacity
                                        onPress={() => setShowPassword(!showPassword)}
                                        style={styles.eyeBtn}
                                        accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                                    >
                                        {showPassword ? <EyeOff color={C.sub} size={18} /> : <Eye color={C.sub} size={18} />}
                                    </TouchableOpacity>
                                </View>

                                {mode === 'signup' && (
                                    <>
                                        <Text style={[styles.label, { marginTop: 20 }]}>CONFIRM PASSWORD</Text>
                                        <View style={[styles.inputContainer, isConfirmPasswordFocused && styles.inputFocused, passwordError && styles.inputError]}>
                                            <Lock color={isConfirmPasswordFocused ? C.primary : C.sub} size={18} style={styles.inputIcon} />
                                            <TextInput
                                                nativeID="desktop-auth-confirm-password"
                                                accessibilityLabel="Confirm password"
                                                autoComplete="new-password"
                                                style={styles.input}
                                                placeholder="Repeat password"
                                                placeholderTextColor={C.dim}
                                                secureTextEntry={!showPassword}
                                                value={confirmPassword}
                                                onChangeText={setConfirmPassword}
                                                onFocus={() => setIsConfirmPasswordFocused(true)}
                                                onBlur={() => setIsConfirmPasswordFocused(false)}
                                                onSubmitEditing={handleSubmit}
                                                returnKeyType="done"
                                            />
                                        </View>
                                    </>
                                )}
                                {passwordError ? <Text style={styles.errorText}>{passwordError}</Text> : null}

                                {mode === 'signin' && (
                                    <TouchableOpacity style={styles.forgotBtn} onPress={handleForgotPassword}>
                                        <Text style={styles.forgotText}>Forgot password?</Text>
                                    </TouchableOpacity>
                                )}

                                <TouchableOpacity 
                                    style={[styles.submitBtn, loading && styles.submitBtnLoading]} 
                                    onPress={handleSubmit} 
                                    disabled={loading}
                                    accessibilityRole="button"
                                >
                                    {loading ? (
                                        <ActivityIndicator color={C.ctaInk} />
                                    ) : (
                                        <Text style={styles.submitText}>
                                            {mode === 'signin' ? 'Sign In' : 'Create Account'}
                                        </Text>
                                    )}
                                </TouchableOpacity>
                            </View>

                        </View>
                        <Text style={styles.footerText}>Secured by Supabase Authentication</Text>
                    </ScrollView>

                </View>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.bg },
    flex: { flex: 1 },
    container: { flex: 1, flexDirection: 'row' },
    
    /* LEFT PANEL */
    leftPanel: {
        flex: 1.1,
        backgroundColor: '#151824',
        padding: 60,
        position: 'relative',
        justifyContent: 'center',
        overflow: 'hidden',
        borderRightWidth: 1,
        borderRightColor: C.border,
    },
    leftContent: {
        maxWidth: 500,
        zIndex: 10,
    },
    brandBadge: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '800',
        letterSpacing: 2,
        marginBottom: 24,
        textTransform: 'uppercase'
    },
    heroTitle: {
        fontSize: 48,
        fontWeight: '900',
        color: C.text,
        lineHeight: 56,
        marginBottom: 20,
    },
    heroSub: {
        fontSize: 18,
        color: C.sub,
        lineHeight: 28,
        marginBottom: 40,
        maxWidth: '90%',
    },
    features: {
        gap: 20,
    },
    featureItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    featureText: {
        fontSize: 15,
        color: '#D1D5DB',
        fontWeight: '500',
    },
    decoCircle: {
        position: 'absolute',
        top: -100,
        left: -100,
        width: 400,
        height: 400,
        borderRadius: 200,
        backgroundColor: C.primary,
        opacity: 0.03,
    },
    decoSquare: {
        position: 'absolute',
        bottom: -50,
        right: -50,
        width: 300,
        height: 300,
        transform: [{ rotate: '45deg' }],
        backgroundColor: C.blue,
        opacity: 0.03,
    },

    /* RIGHT PANEL */
    rightPanel: {
        flex: 1,
        minWidth: 400,
        backgroundColor: C.bg,
        justifyContent: 'center',
        paddingVertical: 60,
    },
    formWrapper: {
        maxWidth: 480,
        width: '100%',
        alignSelf: 'center',
        paddingHorizontal: 60,
    },
    mobileBrand: { alignItems: 'center', marginBottom: 30 },
    mobileBrandIcon: { fontSize: 48, marginBottom: 8 },
    mobileBrandText: { fontSize: 26, fontWeight: '900', color: C.text },
    mobileBrandAccent: { color: C.primary },
    headerArea: {
        marginBottom: 32,
    },
    formTitle: {
        fontSize: 32,
        fontWeight: '800',
        color: C.text,
        marginBottom: 8,
    },
    formSub: {
        fontSize: 15,
        color: C.sub,
        lineHeight: 22,
    },
    tabRow: {
        flexDirection: 'row',
        backgroundColor: C.surface,
        borderRadius: 14,
        padding: 5,
        marginBottom: 32,
        borderWidth: 1,
        borderColor: C.border,
    },
    tabBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 12,
        borderRadius: 10,
    },
    tabBtnActive: {
        backgroundColor: C.primary,
        shadowColor: C.primary,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.3,
        shadowRadius: 4,
    },
    tabText: {
        fontSize: 14,
        fontWeight: '700',
        color: C.sub,
    },
    tabTextActive: {
        color: C.ctaInk,
    },
    form: {
        gap: 4,
    },
    label: {
        fontSize: 11,
        fontWeight: '700',
        color: C.dim,
        letterSpacing: 1.5,
        marginBottom: 6,
    },
    inputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: C.surface,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: C.border,
        paddingHorizontal: 16,
        height: 54,
    },
    inputFocused: {
        borderColor: C.primary,
        borderWidth: 1.5,
        backgroundColor: 'rgba(255, 107, 53, 0.04)',
    },
    inputError: {
        borderColor: C.error,
        backgroundColor: 'rgba(239, 68, 68, 0.05)',
    },
    inputIcon: {
        marginRight: 10,
    },
    input: {
        flex: 1,
        color: C.text,
        fontSize: 15,
    },
    eyeBtn: {
        padding: 4,
    },
    errorText: {
        fontSize: 12,
        color: C.error,
        marginTop: 6,
        marginLeft: 4,
    },
    successBanner: {
        backgroundColor: 'rgba(16, 185, 129, 0.15)',
        borderWidth: 1,
        borderColor: 'rgba(16, 185, 129, 0.3)',
        borderRadius: 12,
        padding: 14,
        marginBottom: 20,
    },
    successBannerText: {
        color: '#10B981',
        fontSize: 13,
        fontWeight: '600',
        lineHeight: 18,
    },
    forgotBtn: {
        alignSelf: 'flex-start',
        marginTop: 16,
    },
    forgotText: {
        color: C.sub,
        fontSize: 13,
        fontWeight: '600',
    },
    submitBtn: {
        backgroundColor: C.primary,
        borderRadius: 12,
        height: 56,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 32,
        shadowColor: C.primary,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 10,
    },
    submitBtnLoading: {
        opacity: 0.7,
    },
    submitText: {
        fontSize: 16,
        fontWeight: '800',
        color: C.ctaInk,
        letterSpacing: 0.5,
    },
    footerText: {
        textAlign: 'center',
        color: C.dim,
        marginTop: 40,
        fontSize: 12,
    }
});
