import React, { useEffect, useRef, useState } from 'react';
import {
    View, Text, TextInput, TouchableOpacity,
    StyleSheet, SafeAreaView, KeyboardAvoidingView,
    Platform, ActivityIndicator, Alert, ScrollView, Animated, Easing
} from 'react-native';
import { useAuth } from '../hooks/useAuth';
import { trackEvent } from '../lib/analytics';
import { formatSafeAuthError, resolveInitialAuthContext } from '../lib/authHandoff';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react-native';
import { SocialAuthButtons } from '../components/SocialAuthButtons';
import { SignupSuccessTransition } from '../components/SignupSuccessTransition';
import { AuthSplashOverlay, AuthWaveHeader, usePrefersReducedMotion } from '../components/AuthMotionChrome';

const C = {
    bg: '#09090B', surface: '#131316', surface2: '#18181D',
    border: 'rgba(255,255,255,0.1)', primary: '#FE7733',
    text: '#FFFFFF', sub: '#A3AEBF', dim: '#94A3B8',
    ctaInk: '#0E100F',
    error: '#F87171', success: '#10B981',
};

type Mode = 'signin' | 'signup';

export default function AuthScreen() {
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
    const [isEmailFocused, setIsEmailFocused] = useState(false);
    const [isPasswordFocused, setIsPasswordFocused] = useState(false);
    const [isConfirmFocused, setIsConfirmFocused] = useState(false);
    const reducedMotion = usePrefersReducedMotion();
    const sheetY = useRef(new Animated.Value(18)).current;
    const sheetOpacity = useRef(new Animated.Value(0.01)).current;
    const confirmAnim = useRef(new Animated.Value(initialAuth.initialMode === 'signup' ? 1 : 0)).current;

    useEffect(() => {
        if (reducedMotion) {
            sheetY.setValue(0);
            sheetOpacity.setValue(1);
            return;
        }
        Animated.parallel([
            Animated.timing(sheetY, {
                toValue: 0,
                duration: 440,
                delay: 620,
                easing: Easing.bezier(0.22, 1, 0.36, 1),
                useNativeDriver: Platform.OS !== 'web',
            }),
            Animated.timing(sheetOpacity, {
                toValue: 1,
                duration: 400,
                delay: 620,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: Platform.OS !== 'web',
            }),
        ]).start();
    }, [reducedMotion]);

    useEffect(() => {
        if (reducedMotion) {
            confirmAnim.setValue(mode === 'signup' ? 1 : 0);
            return;
        }
        Animated.timing(confirmAnim, {
            toValue: mode === 'signup' ? 1 : 0,
            duration: 300,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: Platform.OS !== 'web',
        }).start();
    }, [mode, reducedMotion]);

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
            const { data, error } = await verifySignupOtp(email, cleanOtp, { deferSession: true });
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
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
                    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                        <View style={{ width: '100%', maxWidth: 440, alignSelf: 'center', backgroundColor: C.surface, borderRadius: 20, borderWidth: 1, borderColor: C.border, padding: 24 }}>
                            <Text style={{ fontSize: 22, fontWeight: '600', color: C.text, marginBottom: 8 }}>Confirm your email</Text>
                            <Text style={{ fontSize: 14, color: C.sub, lineHeight: 20, marginBottom: 16 }}>
                                Check your inbox at <Text style={{ color: C.text, fontWeight: '600' }}>{email.trim()}</Text> and click the confirmation link or enter the verification code below.
                            </Text>
                            {successMessage ? (
                                <View style={styles.successBanner}>
                                    <Text style={styles.successBannerText}>{successMessage}</Text>
                                </View>
                            ) : null}
                            <Text style={styles.label}>Verification code</Text>
                            <View style={[styles.inputRow, otpError ? styles.inputError : null]}>
                                <TextInput
                                    nativeID="otp-code"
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
                    </ScrollView>
                </KeyboardAvoidingView>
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

    return (
        <SafeAreaView style={styles.safe}>
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={styles.flex}
            >
                <ScrollView
                    contentContainerStyle={styles.scroll}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <Animated.View
                        style={[
                            styles.authCard,
                            {
                                opacity: sheetOpacity,
                                transform: [{ translateY: sheetY }],
                            },
                        ]}
                    >
                        {/* Curved Obsidian + Laser Orange morphing wave header */}
                        <AuthWaveHeader
                            mode={mode}
                            onBackToSignIn={() => {
                                setMode('signin');
                                clearErrors();
                            }}
                        />

                        <View style={styles.cardBody}>
                            {successMessage ? (
                                <View style={styles.successBanner}>
                                    <Text style={styles.successBannerText}>{successMessage}</Text>
                                </View>
                            ) : null}

                            {/* Form */}
                            <View style={styles.form}>
                                {/* Email */}
                                <View
                                    style={[
                                        styles.inputRow,
                                        isEmailFocused && styles.inputRowFocused,
                                        emailError ? styles.inputError : null,
                                    ]}
                                >
                                    <Mail
                                        color={isEmailFocused ? '#C2410C' : '#71717A'}
                                        size={18}
                                        strokeWidth={1.75}
                                        style={styles.inputIcon}
                                    />
                                    <TextInput
                                        nativeID="auth-email"
                                        accessibilityLabel="Email address"
                                        autoComplete="email"
                                        style={styles.input}
                                        placeholder="Email"
                                        placeholderTextColor="#71717A"
                                        autoCapitalize="none"
                                        keyboardType="email-address"
                                        value={email}
                                        onChangeText={(t) => { setEmail(t); setEmailError(''); }}
                                        onFocus={() => setIsEmailFocused(true)}
                                        onBlur={() => setIsEmailFocused(false)}
                                    />
                                </View>
                                {emailError ? <Text style={styles.errorText}>{emailError}</Text> : null}

                                {/* Password */}
                                <View
                                    style={[
                                        styles.inputRow,
                                        { marginTop: 12 },
                                        isPasswordFocused && styles.inputRowFocused,
                                        passwordError ? styles.inputError : null,
                                    ]}
                                >
                                    <Lock
                                        color={isPasswordFocused ? '#C2410C' : '#71717A'}
                                        size={18}
                                        strokeWidth={1.75}
                                        style={styles.inputIcon}
                                    />
                                    <TextInput
                                        nativeID="auth-password"
                                        accessibilityLabel="Password"
                                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                                        style={styles.input}
                                        placeholder="Password"
                                        placeholderTextColor="#71717A"
                                        secureTextEntry={!showPassword}
                                        value={password}
                                        onChangeText={(t) => { setPassword(t); setPasswordError(''); }}
                                        onFocus={() => setIsPasswordFocused(true)}
                                        onBlur={() => setIsPasswordFocused(false)}
                                        onSubmitEditing={mode === 'signin' ? handleSubmit : undefined}
                                        returnKeyType={mode === 'signin' ? 'done' : 'next'}
                                    />
                                    <TouchableOpacity
                                        onPress={() => setShowPassword(!showPassword)}
                                        style={styles.eyeBtn}
                                        accessibilityRole="button"
                                        accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                                    >
                                        {showPassword ? (
                                            <EyeOff color="#71717A" size={18} strokeWidth={1.75} />
                                        ) : (
                                            <Eye color="#71717A" size={18} strokeWidth={1.75} />
                                        )}
                                    </TouchableOpacity>
                                </View>
                                {passwordError ? <Text style={styles.errorText}>{passwordError}</Text> : null}

                                {/* Confirm password (sign up only — smooth slide/fade reveal) */}
                                {mode === 'signup' && (
                                    <Animated.View
                                        style={{
                                            opacity: confirmAnim,
                                            transform: [
                                                {
                                                    translateY: confirmAnim.interpolate({
                                                        inputRange: [0, 1],
                                                        outputRange: [-8, 0],
                                                    }),
                                                },
                                            ],
                                        }}
                                    >
                                        <View
                                            style={[
                                                styles.inputRow,
                                                { marginTop: 12 },
                                                isConfirmFocused && styles.inputRowFocused,
                                                passwordError ? styles.inputError : null,
                                            ]}
                                        >
                                            <Lock
                                                color={isConfirmFocused ? '#C2410C' : '#71717A'}
                                                size={18}
                                                strokeWidth={1.75}
                                                style={styles.inputIcon}
                                            />
                                            <TextInput
                                                nativeID="auth-confirm-password"
                                                accessibilityLabel="Confirm password"
                                                autoComplete="new-password"
                                                style={styles.input}
                                                placeholder="Confirm password"
                                                placeholderTextColor="#71717A"
                                                secureTextEntry={!showPassword}
                                                value={confirmPassword}
                                                onChangeText={setConfirmPassword}
                                                onFocus={() => setIsConfirmFocused(true)}
                                                onBlur={() => setIsConfirmFocused(false)}
                                                onSubmitEditing={handleSubmit}
                                                returnKeyType="done"
                                            />
                                        </View>
                                    </Animated.View>
                                )}

                                {/* Forgot password */}
                                {mode === 'signin' && (
                                    <TouchableOpacity
                                        style={styles.forgotRightBtn}
                                        onPress={handleForgotPassword}
                                        accessibilityRole="button"
                                    >
                                        <Text style={styles.forgotText}>Forgot password?</Text>
                                    </TouchableOpacity>
                                )}

                                {/* Submit */}
                                <TouchableOpacity
                                    style={[styles.submitBtn, loading && styles.submitBtnLoading]}
                                    onPress={handleSubmit}
                                    disabled={loading}
                                    accessibilityRole="button"
                                    activeOpacity={0.88}
                                >
                                    {loading ? (
                                        <ActivityIndicator color="#FFFFFF" />
                                    ) : (
                                        <Text style={styles.submitText}>
                                            {mode === 'signin' ? 'Log in' : 'Create account'}
                                        </Text>
                                    )}
                                </TouchableOpacity>
                            </View>

                            {/* Real configured Social Auth only (light surface) */}
                            <View style={{ marginTop: 16 }}>
                                <SocialAuthButtons
                                    onError={(msg) => setPasswordError(msg)}
                                    dividerPosition="top"
                                    dividerLabel="or continue with"
                                    variant="light"
                                />
                            </View>

                            {/* Bottom morph switch link */}
                            <View style={styles.modeSwitchRow}>
                                <Text style={styles.modeSwitchMuted}>
                                    {mode === 'signin' ? 'New here? ' : 'Already have an account? '}
                                </Text>
                                <TouchableOpacity
                                    onPress={() => {
                                        setMode(mode === 'signin' ? 'signup' : 'signin');
                                        clearErrors();
                                    }}
                                    accessibilityRole="button"
                                >
                                    <Text style={styles.modeSwitchLink}>
                                        {mode === 'signin' ? 'Sign up' : 'Log in'}
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            <Text style={styles.footer}>
                                Secured by Supabase Authentication
                            </Text>
                        </View>
                    </Animated.View>
                </ScrollView>
            </KeyboardAvoidingView>

            {/* Snappy ~0.9s Obsidian brand splash reveal */}
            <AuthSplashOverlay />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.bg },
    flex: { flex: 1, backgroundColor: '#FFFFFF' },
    scroll: { flexGrow: 1, backgroundColor: '#FFFFFF', paddingHorizontal: 0, paddingVertical: 0 },
    authCard: {
        width: '100%',
        maxWidth: 460,
        alignSelf: 'center',
        backgroundColor: '#FFFFFF',
        overflow: 'hidden',
        flexGrow: 1,
    },
    cardBody: {
        flexGrow: 1,
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 24,
        paddingTop: 12,
        paddingBottom: 32,
    },
    form: { gap: 0 },
    label: { fontSize: 12, fontWeight: '500', color: '#52525B', letterSpacing: 0, marginBottom: 8 },
    inputRow: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: '#F8F9FB', borderRadius: 12,
        borderWidth: 1, borderColor: '#E4E4E7', paddingHorizontal: 16, height: 48,
    },
    inputRowFocused: {
        backgroundColor: '#FFFFFF',
        borderColor: C.primary,
        borderWidth: 1.5,
    },
    inputError: { borderColor: '#EF4444', backgroundColor: '#FEF2F2' },
    inputIcon: { marginRight: 12 },
    input: { flex: 1, color: '#18181B', fontSize: 15, fontWeight: '400' },
    eyeBtn: { padding: 4 },
    errorText: { fontSize: 12, color: '#DC2626', marginTop: 8, marginLeft: 4 },
    successBanner: {
        backgroundColor: 'rgba(16, 185, 129, 0.12)',
        borderWidth: 1,
        borderColor: 'rgba(16, 185, 129, 0.3)',
        borderRadius: 12,
        padding: 16,
        marginBottom: 16,
    },
    successBannerText: {
        color: '#047857',
        fontSize: 14,
        fontWeight: '500',
        lineHeight: 20,
    },
    submitBtn: {
        backgroundColor: '#09090B',
        borderRadius: 12,
        height: 48,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 20,
    },
    submitBtnLoading: { opacity: 0.72 },
    submitText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
    forgotBtn: { alignItems: 'center', marginTop: 16 },
    forgotRightBtn: { alignSelf: 'flex-end', marginTop: 12 },
    forgotText: { color: '#C2410C', fontSize: 14, fontWeight: '500' },
    modeSwitchRow: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 24,
    },
    modeSwitchMuted: { color: '#71717A', fontSize: 14, fontWeight: '400' },
    modeSwitchLink: { color: '#C2410C', fontSize: 14, fontWeight: '600' },
    footer: { textAlign: 'center', color: '#71717A', fontSize: 12, marginTop: 16, lineHeight: 16 },
});
