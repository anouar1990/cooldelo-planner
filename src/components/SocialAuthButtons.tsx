import React, { useState } from 'react';
import {
    View, Text, TouchableOpacity, StyleSheet, ActivityIndicator,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '../hooks/useAuth';

// ── Google "G" icon (official multicolor) ──────────────────────────────────
function GoogleIcon({ size = 20 }: { size?: number }) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            <Path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <Path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <Path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <Path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
        </Svg>
    );
}

// ── Component ──────────────────────────────────────────────────────────────

interface SocialAuthButtonsProps {
    /** Called when Google returns an error */
    onError?: (msg: string) => void;
    dividerPosition?: 'top' | 'bottom';
    dividerLabel?: string;
    variant?: 'light' | 'dark';
}

export function SocialAuthButtons({
    onError,
    dividerPosition = 'bottom',
    dividerLabel = 'or continue with email',
    variant = 'light',
}: SocialAuthButtonsProps) {
    const { signInWithGoogle } = useAuth();
    const [googleLoading, setGoogleLoading] = useState(false);

    const handleGoogle = async () => {
        setGoogleLoading(true);
        const { error } = await signInWithGoogle();
        setGoogleLoading(false);
        if (error) onError?.(error.message);
    };

    const isDark = variant === 'dark';

    const divider = (
        <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, !isDark && styles.dividerLineLight]} />
            <Text style={[styles.dividerText, !isDark && styles.dividerTextLight]}>{dividerLabel}</Text>
            <View style={[styles.dividerLine, !isDark && styles.dividerLineLight]} />
        </View>
    );

    return (
        <View style={styles.container}>
            {dividerPosition === 'top' && divider}

            <TouchableOpacity
                style={[styles.googleBtn, isDark && styles.googleBtnDark]}
                onPress={handleGoogle}
                disabled={googleLoading}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
            >
                {googleLoading ? (
                    <ActivityIndicator color={isDark ? '#FAFAFA' : '#444'} size="small" />
                ) : (
                    <>
                        <GoogleIcon size={18} />
                        <Text style={[styles.googleText, isDark && styles.googleTextDark]}>
                            Continue with Google
                        </Text>
                    </>
                )}
            </TouchableOpacity>

            {dividerPosition === 'bottom' && divider}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        gap: 12,
        marginBottom: 12,
    },
    googleBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        backgroundColor: '#FFFFFF',
        borderRadius: 12,
        height: 48,
        borderWidth: 1,
        borderColor: '#E4E4E7',
    },
    googleBtnDark: {
        backgroundColor: '#131316',
        borderColor: 'rgba(255,255,255,0.12)',
    },
    googleText: {
        fontSize: 14,
        fontWeight: '600',
        color: '#18181B',
    },
    googleTextDark: {
        color: '#FAFAFA',
    },
    dividerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginTop: 4,
    },
    dividerLine: {
        flex: 1,
        height: 1,
        backgroundColor: 'rgba(255,255,255,0.08)',
    },
    dividerLineLight: {
        backgroundColor: '#E4E4E7',
    },
    dividerText: {
        fontSize: 12,
        color: '#94A3B8',
        fontWeight: '500',
        letterSpacing: 0,
    },
    dividerTextLight: {
        color: '#71717A',
    },
});
