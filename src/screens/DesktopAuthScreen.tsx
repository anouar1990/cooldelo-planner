// DesktopAuthScreen.tsx
import React, { useState } from 'react';
import {
    View, Text, TextInput, TouchableOpacity,
    StyleSheet, SafeAreaView, Platform,
    ActivityIndicator, Alert, useWindowDimensions,
    Image, KeyboardAvoidingView, ScrollView
} from 'react-native';
import { useAuth } from '../hooks/useAuth';
import { trackEvent } from '../lib/analytics';
import { Mail, Lock, Eye, EyeOff, LogIn, UserPlus, ShieldCheck, Zap, Layers } from 'lucide-react-native';
import { SocialAuthButtons } from '../components/SocialAuthButtons';
import { SignupSuccessTransition } from '../components/SignupSuccessTransition';

const C = {
    bg: '#111317', surface: '#1A1D21', surface2: '#23262C',
    border: 'rgba(255,255,255,0.08)', primary: '#FE7733',
    blue: '#3B82F6', amber: '#F59E0B', green: '#10B981',
    text: '#FFFFFF', sub: '#8B95A8', dim: '#4B5568',
    error: '#EF4444', success: '#10B981',
};

type Mode = 'signin' | 'signup';

export default function DesktopAuthScreen() {
    const { signIn, signUp, resetPassword, completeSession } = useAuth();
    const [mode, setMode] = useState<Mode>('signin');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [emailError, setEmailError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');
    const [showTransition, setShowTransition] = useState(false);
    const [pendingSessionData, setPendingSessionData] = useState<any>(null);

    const { width, height } = useWindowDimensions();

    const [isEmailFocused, setIsEmailFocused] = useState(false);
    const [isPasswordFocused, setIsPasswordFocused] = useState(false);
    const [isConfirmPasswordFocused, setIsConfirmPasswordFocused] = useState(false);

    const clearErrors = () => { setEmailError(''); setPasswordError(''); setSuccessMessage(''); };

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
                if (error) setPasswordError(error.message || 'Invalid login credentials.');
                else trackEvent('login', { method: 'email' });
            } else {
                const { data, error } = await signUp(email, password, { deferSession: true });
                if (error) {
                    if (error.message?.toLowerCase().includes('already') || error.message?.toLowerCase().includes('registered')) {
                        setEmailError('An account with this email address already exists. Please sign in.');
                    } else {
                        setEmailError(error.message || 'Signup failed. Please try again.');
                    }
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
            setEmailError(err.message || 'An unexpected error occurred during registration.');
        } finally {
            setLoading(false);
        }
    };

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
                                <TouchableOpacity style={[styles.tabBtn, mode === 'signin' && styles.tabBtnActive]} onPress={() => { setMode('signin'); clearErrors(); }}>
                                    <LogIn color={mode === 'signin' ? '#fff' : C.sub} size={16} />
                                    <Text style={[styles.tabText, mode === 'signin' && styles.tabTextActive]}>Sign In</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={[styles.tabBtn, mode === 'signup' && styles.tabBtnActive]} onPress={() => { setMode('signup'); clearErrors(); }}>
                                    <UserPlus color={mode === 'signup' ? '#fff' : C.sub} size={16} />
                                    <Text style={[styles.tabText, mode === 'signup' && styles.tabTextActive]}>Sign Up</Text>
                                </TouchableOpacity>
                            </View>

                            <View style={styles.form}>
                                <Text style={styles.label}>EMAIL ADDRESS</Text>
                                <View style={[styles.inputContainer, isEmailFocused && styles.inputFocused, emailError ? styles.inputError : null]}>
                                    <Mail color={isEmailFocused ? C.primary : C.sub} size={18} style={styles.inputIcon} />
                                    <TextInput
                                        style={[styles.input, { outlineStyle: 'none' } as any]}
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
                                        style={[styles.input, { outlineStyle: 'none' } as any]}
                                        placeholder="Min. 6 characters"
                                        placeholderTextColor={C.dim}
                                        secureTextEntry={!showPassword}
                                        value={password}
                                        onChangeText={t => { setPassword(t); setPasswordError(''); }}
                                        onSubmitEditing={mode === 'signin' ? handleSubmit : undefined}
                                        returnKeyType={mode === 'signin' ? 'done' : 'next'}
                                    />
                                    <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeBtn}>
                                        {showPassword ? <EyeOff color={C.sub} size={18} /> : <Eye color={C.sub} size={18} />}
                                    </TouchableOpacity>
                                </View>

                                {mode === 'signup' && (
                                    <>
                                        <Text style={[styles.label, { marginTop: 20 }]}>CONFIRM PASSWORD</Text>
                                        <View style={[styles.inputContainer, passwordError && styles.inputError]}>
                                            <Lock color={C.sub} size={18} style={styles.inputIcon} />
                                            <TextInput
                                                style={styles.input}
                                                placeholder="Repeat password"
                                                placeholderTextColor={C.dim}
                                                secureTextEntry={!showPassword}
                                                value={confirmPassword}
                                                onChangeText={setConfirmPassword}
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
                                >
                                    {loading ? (
                                        <ActivityIndicator color="#fff" />
                                    ) : (
                                        <Text style={styles.submitText}>
                                            {mode === 'signin' ? 'Sign In' : 'Create Account'}
                                        </Text>
                                    )}
                                </TouchableOpacity>

                                {typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && (
                                    <TouchableOpacity
                                        style={{
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: 6,
                                            marginTop: 10,
                                            paddingVertical: 10,
                                            paddingHorizontal: 12,
                                            backgroundColor: 'rgba(177, 250, 99, 0.1)',
                                            borderRadius: 10,
                                            borderWidth: 1,
                                            borderColor: 'rgba(177, 250, 99, 0.3)',
                                        }}
                                        onPress={() => {
                                            setMode('signin');
                                            setEmail('cooldelodxf@gmail.com');
                                            setPassword('cooldelo2026!');
                                        }}
                                    >
                                        <Zap size={13} color="#B1FA63" />
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#B1FA63' }}>
                                            Fill Owner Login (cooldelodxf@gmail.com)
                                        </Text>
                                    </TouchableOpacity>
                                )}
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
        color: '#fff',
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
        color: '#fff',
        letterSpacing: 0.5,
    },
    footerText: {
        textAlign: 'center',
        color: C.dim,
        marginTop: 40,
        fontSize: 12,
    }
});
