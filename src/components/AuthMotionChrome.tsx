import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    Animated,
    Easing,
    Platform,
    TouchableOpacity,
    AccessibilityInfo,
} from 'react-native';
import Svg, { Path, Line, Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { ArrowLeft } from 'lucide-react-native';
import { AnimatedLogo } from './AnimatedLogo';

const C = {
    bg: '#09090B',
    surface: '#0E0E11',
    orange: '#FE7733',
    orangeLight: '#FF925C',
    orangeDark: '#E85F20',
    lime: '#B1FA63',
    text: '#FFFFFF',
    white: '#FFFFFF',
};

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

// Ensures the splash animation plays only once on initial authentication page load
let hasPlayedAuthSplash = false;

export function usePrefersReducedMotion(): boolean {
    const [reduced, setReduced] = useState(false);

    useEffect(() => {
        let mounted = true;
        if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
            setReduced(mq.matches);
            const listener = (e: MediaQueryListEvent) => {
                if (mounted) setReduced(e.matches);
            };
            if (typeof mq.addEventListener === 'function') {
                mq.addEventListener('change', listener);
                return () => {
                    mounted = false;
                    mq.removeEventListener('change', listener);
                };
            }
            return () => {
                mounted = false;
            };
        }
        AccessibilityInfo.isReduceMotionEnabled()
            .then((v) => {
                if (mounted) setReduced(Boolean(v));
            })
            .catch(() => {});
        const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => {
            if (mounted) setReduced(Boolean(v));
        });
        return () => {
            mounted = false;
            sub.remove();
        };
    }, []);

    return reduced;
}

/**
 * Geometric 0Machine mark with signature 45-degree laser orange beam slash.
 */
export function ZeroMachineMark({ size = 34 }: { size?: number }) {
    return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
            <Circle
                cx="20"
                cy="20"
                r="14"
                stroke="#FAFAFA"
                strokeWidth="3.6"
                fill="none"
            />
            <Line
                x1="8"
                y1="32"
                x2="32"
                y2="8"
                stroke={C.orange}
                strokeWidth="3.6"
                strokeLinecap="round"
            />
        </Svg>
    );
}

/**
 * Snappy ~1.0s brand splash reveal shown only once when the auth page first loads:
 * Centered 0Machine logo scales/fades in over curved #FE7733 + #B1FA63 silk waves,
 * holds briefly, then glides upward and fades smoothly into the login screen.
 */
export function AuthSplashOverlay({ onDone }: { onDone?: () => void }) {
    const reducedMotion = usePrefersReducedMotion();
    const [visible, setVisible] = useState(() => !hasPlayedAuthSplash);

    const logoScale = useRef(new Animated.Value(0.84)).current;
    const logoOpacity = useRef(new Animated.Value(0)).current;
    const overlayOpacity = useRef(new Animated.Value(1)).current;
    const brandGlideY = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (hasPlayedAuthSplash || reducedMotion) {
            hasPlayedAuthSplash = true;
            setVisible(false);
            onDone?.();
            return;
        }

        hasPlayedAuthSplash = true;

        const anim = Animated.sequence([
            Animated.parallel([
                Animated.timing(logoScale, {
                    toValue: 1,
                    duration: 340,
                    easing: Easing.bezier(0.22, 1, 0.36, 1),
                    useNativeDriver: USE_NATIVE_DRIVER,
                }),
                Animated.timing(logoOpacity, {
                    toValue: 1,
                    duration: 340,
                    easing: Easing.out(Easing.cubic),
                    useNativeDriver: USE_NATIVE_DRIVER,
                }),
            ]),
            Animated.delay(300),
            Animated.parallel([
                Animated.timing(brandGlideY, {
                    toValue: -140,
                    duration: 360,
                    easing: Easing.inOut(Easing.cubic),
                    useNativeDriver: USE_NATIVE_DRIVER,
                }),
                Animated.timing(overlayOpacity, {
                    toValue: 0,
                    duration: 360,
                    easing: Easing.inOut(Easing.cubic),
                    useNativeDriver: USE_NATIVE_DRIVER,
                }),
            ]),
        ]);

        anim.start(({ finished }) => {
            if (finished) {
                setVisible(false);
                onDone?.();
            }
        });

        return () => anim.stop();
    }, [reducedMotion]);

    if (!visible) return null;

    return (
        <Animated.View
            pointerEvents="none"
            style={[
                styles.splashOverlay,
                { opacity: overlayOpacity },
            ]}
        >
            {/* Clean #FE7733 silk wave + crisp 45° laser line on Obsidian backdrop */}
            <Svg
                width="100%"
                height="100%"
                viewBox="0 0 430 932"
                preserveAspectRatio="xMidYMid slice"
                style={StyleSheet.absoluteFillObject}
            >
                <Defs>
                    <LinearGradient id="splashWaveOrange" x1="0" y1="0" x2="1" y2="1">
                        <Stop offset="0" stopColor={C.orangeLight} stopOpacity="0.34" />
                        <Stop offset="0.55" stopColor={C.orange} stopOpacity="0.20" />
                        <Stop offset="1" stopColor={C.orangeDark} stopOpacity="0" />
                    </LinearGradient>
                </Defs>
                <Path
                    d="M -60 660 C 120 490, 290 610, 490 420 L 490 960 L -60 960 Z"
                    fill="url(#splashWaveOrange)"
                />
                <Path
                    d="M -30 620 L 460 170"
                    stroke={C.orange}
                    strokeWidth="1.2"
                    strokeOpacity="0.32"
                />
            </Svg>

            <Animated.View
                style={[
                    styles.splashBrandRow,
                    {
                        opacity: logoOpacity,
                        transform: [{ translateY: brandGlideY }, { scale: logoScale }],
                    },
                ]}
            >
                <AnimatedLogo size={54} playOnMount />
            </Animated.View>
        </Animated.View>
    );
}

/**
 * Prominent animated layered silk wave header inspired by the reference video,
 * crafted strictly in 0Machine colors (#09090B dark, #FE7733/#FF925C/#E85F20 orange,
 * and refined #B1FA63 lime crest) with a smooth white S-curve cutout into the form.
 */
export function AuthWaveHeader({
    mode,
    onBackToSignIn,
    compact = false,
}: {
    mode: 'signin' | 'signup';
    onBackToSignIn?: () => void;
    compact?: boolean;
}) {
    const reducedMotion = usePrefersReducedMotion();
    const progress = useRef(new Animated.Value(mode === 'signup' ? 1 : 0)).current;

    useEffect(() => {
        const toValue = mode === 'signup' ? 1 : 0;
        if (reducedMotion) {
            progress.setValue(toValue);
            return;
        }
        Animated.timing(progress, {
            toValue,
            duration: 420,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
    }, [mode, reducedMotion]);

    const headerHeight = compact ? 224 : 264;

    const primaryWaveTranslateX = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [-16, 20],
    });
    const primaryWaveTranslateY = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -14],
    });
    const primaryWaveRotate = progress.interpolate({
        inputRange: [0, 1],
        outputRange: ['-4deg', '7deg'],
    });

    const accentWaveTranslateX = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [18, -18],
    });
    const accentWaveTranslateY = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [8, -20],
    });
    const accentWaveScale = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 1.08],
    });

    const limeWaveTranslateX = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -14],
    });
    const limeWaveTranslateY = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, 12],
    });

    const signInOpacity = progress.interpolate({
        inputRange: [0, 0.45, 1],
        outputRange: [1, 0, 0],
    });
    const signInY = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -10],
    });

    const signUpOpacity = progress.interpolate({
        inputRange: [0, 0.55, 1],
        outputRange: [0, 0, 1],
    });
    const signUpY = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [10, 0],
    });

    const backBtnOpacity = progress.interpolate({
        inputRange: [0, 0.4, 1],
        outputRange: [0, 0, 1],
    });

    return (
        <View style={[styles.waveWrap, { height: headerHeight }]}>
            {/* Dark Obsidian base ambient wash */}
            <Svg
                width="100%"
                height="100%"
                viewBox="0 0 440 280"
                preserveAspectRatio="none"
                style={StyleSheet.absoluteFillObject}
                pointerEvents="none"
            >
                <Defs>
                    <LinearGradient id="headerDarkBase" x1="0" y1="0" x2="1" y2="1">
                        <Stop offset="0" stopColor="#09090B" stopOpacity="1" />
                        <Stop offset="0.55" stopColor="#141112" stopOpacity="1" />
                        <Stop offset="1" stopColor="#1E1410" stopOpacity="1" />
                    </LinearGradient>
                </Defs>
                <Path d="M 0 0 H 440 V 280 H 0 Z" fill="url(#headerDarkBase)" />
            </Svg>

            {/* Layer 1: Sculpted #FE7733 -> #E85F20 primary orange wave */}
            <Animated.View
                pointerEvents="none"
                style={[
                    styles.waveLayer,
                    {
                        transform: [
                            { translateX: primaryWaveTranslateX },
                            { translateY: primaryWaveTranslateY },
                            { rotate: primaryWaveRotate },
                        ],
                    },
                ]}
            >
                <Svg width="100%" height="100%" viewBox="0 0 540 320" preserveAspectRatio="none">
                    <Defs>
                        <LinearGradient id="omSilkOrangeA" x1="0" y1="0.2" x2="1" y2="0.8">
                            <Stop offset="0" stopColor={C.orangeLight} stopOpacity="0.96" />
                            <Stop offset="0.48" stopColor={C.orange} stopOpacity="0.94" />
                            <Stop offset="1" stopColor={C.orangeDark} stopOpacity="0.88" />
                        </LinearGradient>
                    </Defs>
                    <Path
                        d="M -20 132 C 95 40, 220 220, 360 112 C 430 58, 490 48, 560 76 L 560 330 L -20 330 Z"
                        fill="url(#omSilkOrangeA)"
                    />
                </Svg>
            </Animated.View>

            {/* Layer 2: Opposing luminous warm #FF925C -> #FE7733 counter-curve */}
            <Animated.View
                pointerEvents="none"
                style={[
                    styles.waveLayer,
                    {
                        transform: [
                            { translateX: accentWaveTranslateX },
                            { translateY: accentWaveTranslateY },
                            { scale: accentWaveScale },
                        ],
                    },
                ]}
            >
                <Svg width="100%" height="100%" viewBox="0 0 540 320" preserveAspectRatio="none">
                    <Defs>
                        <LinearGradient id="omSilkOrangeB" x1="1" y1="0" x2="0" y2="1">
                            <Stop offset="0" stopColor="#FFB082" stopOpacity="0.72" />
                            <Stop offset="0.52" stopColor={C.orange} stopOpacity="0.68" />
                            <Stop offset="1" stopColor={C.orangeDark} stopOpacity="0.22" />
                        </LinearGradient>
                    </Defs>
                    <Path
                        d="M -20 176 C 120 236, 250 74, 410 156 C 470 186, 515 162, 560 132 L 560 330 L -20 330 Z"
                        fill="url(#omSilkOrangeB)"
                    />
                </Svg>
            </Animated.View>

            {/* Layer 3: Single crisp #B1FA63 lime hairline strictly over dark top ridge (no muddy overlap) */}
            <Animated.View
                pointerEvents="none"
                style={[
                    styles.waveLayer,
                    {
                        transform: [
                            { translateX: limeWaveTranslateX },
                            { translateY: limeWaveTranslateY },
                        ],
                    },
                ]}
            >
                <Svg width="100%" height="100%" viewBox="0 0 540 320" preserveAspectRatio="none">
                    <Path
                        d="M -10 108 C 120 32, 260 176, 405 66 C 458 26, 505 20, 560 38"
                        stroke={C.lime}
                        strokeWidth="1.2"
                        strokeOpacity="0.55"
                        fill="none"
                    />
                </Svg>
            </Animated.View>

            {/* Subtle soft legibility vignette under the headline */}
            <Svg
                width="100%"
                height="100%"
                viewBox="0 0 440 280"
                preserveAspectRatio="none"
                style={StyleSheet.absoluteFillObject}
                pointerEvents="none"
            >
                <Defs>
                    <LinearGradient id="omHeadlineShade" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#09090B" stopOpacity="0.48" />
                        <Stop offset="0.55" stopColor="#09090B" stopOpacity="0.22" />
                        <Stop offset="1" stopColor="#09090B" stopOpacity="0.06" />
                    </LinearGradient>
                </Defs>
                <Path d="M 0 0 H 440 V 280 H 0 Z" fill="url(#omHeadlineShade)" />
            </Svg>

            {/* Top bar: Sign In logo on left; Sign Up back arrow on left + logo on right */}
            <View style={[styles.headerTopRow, compact && { paddingTop: 20 }]}>
                {mode === 'signup' && onBackToSignIn ? (
                    <Animated.View style={{ opacity: backBtnOpacity }}>
                        <TouchableOpacity
                            onPress={onBackToSignIn}
                            style={styles.backBtn}
                            activeOpacity={0.78}
                            accessibilityRole="button"
                            accessibilityLabel="Back to Sign In"
                        >
                            <ArrowLeft size={18} color={C.white} strokeWidth={1.75} />
                        </TouchableOpacity>
                    </Animated.View>
                ) : (
                    <AnimatedLogo size={compact ? 26 : 30} />
                )}

                {mode === 'signup' && (
                    <AnimatedLogo size={24} />
                )}
            </View>

            {/* Animated dual headline stack (inactive hidden from accessibility tree) */}
            <View style={[styles.headlineStage, compact ? { bottom: 52 } : { bottom: 60 }]}>
                <Animated.View
                    pointerEvents={mode === 'signin' ? 'auto' : 'none'}
                    accessibilityElementsHidden={mode !== 'signin'}
                    importantForAccessibility={mode === 'signin' ? 'yes' : 'no-hide-descendants'}
                    {...({ 'aria-hidden': mode !== 'signin' } as any)}
                    style={[
                        styles.headlineBlock,
                        {
                            opacity: signInOpacity,
                            transform: [{ translateY: signInY }],
                        },
                    ]}
                >
                    <Text style={[styles.headline, compact && styles.headlineCompact]}>
                        Sign in to 0Machine
                    </Text>
                    <Text style={styles.subHeadline}>
                        Open your laser workspace and quotes
                    </Text>
                </Animated.View>

                <Animated.View
                    pointerEvents={mode === 'signup' ? 'auto' : 'none'}
                    accessibilityElementsHidden={mode !== 'signup'}
                    importantForAccessibility={mode === 'signup' ? 'yes' : 'no-hide-descendants'}
                    {...({ 'aria-hidden': mode !== 'signup' } as any)}
                    style={[
                        styles.headlineBlock,
                        {
                            opacity: signUpOpacity,
                            transform: [{ translateY: signUpY }],
                        },
                    ]}
                >
                    <Text style={[styles.headline, compact && styles.headlineCompact]}>
                        Create your workspace
                    </Text>
                    <Text style={styles.subHeadline}>
                        Design, nest, and quote laser jobs for free
                    </Text>
                </Animated.View>
            </View>

            {/* Iconic white S-curve cutout seamlessly joining waves into white form */}
            <View pointerEvents="none" style={styles.bottomCutout}>
                <Svg width="100%" height={44} viewBox="0 0 400 44" preserveAspectRatio="none">
                    <Path
                        d="M 0 32 C 110 4, 240 46, 400 10 L 400 44 L 0 44 Z"
                        fill={C.white}
                    />
                </Svg>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    splashOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: C.bg,
        zIndex: 50,
        alignItems: 'center',
        justifyContent: 'center',
    },
    splashBrandRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    waveWrap: {
        width: '100%',
        backgroundColor: C.bg,
        overflow: 'hidden',
        position: 'relative',
    },
    waveLayer: {
        position: 'absolute',
        top: -28,
        left: '-14%',
        width: '128%',
        height: '132%',
    },
    headerTopRow: {
        position: 'relative',
        zIndex: 3,
        paddingTop: 24,
        paddingHorizontal: 24,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    backBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: 'rgba(9, 9, 11, 0.44)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.28)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headlineStage: {
        position: 'absolute',
        left: 24,
        right: 24,
        height: 72,
        zIndex: 3,
        justifyContent: 'flex-end',
    },
    headlineBlock: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
    },
    headline: {
        fontSize: 28,
        fontWeight: '600',
        color: C.white,
        letterSpacing: -0.4,
        ...Platform.select({
            web: {
                fontFamily: "'Outfit', 'Inter', system-ui, sans-serif",
                textShadow: '0 2px 12px rgba(9, 9, 11, 0.36)',
            } as any,
        }),
    },
    headlineCompact: {
        fontSize: 26,
    },
    subHeadline: {
        fontSize: 14,
        color: 'rgba(255, 255, 255, 0.88)',
        marginTop: 4,
        fontWeight: '400',
        ...Platform.select({
            web: {
                textShadow: '0 1px 8px rgba(9, 9, 11, 0.34)',
            } as any,
        }),
    },
    bottomCutout: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: -1,
        height: 44,
        zIndex: 4,
    },
});
