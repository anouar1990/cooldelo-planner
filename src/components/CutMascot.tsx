import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, Platform, StyleSheet, View } from 'react-native';

export type CutMood = 'normal' | 'happy' | 'thinking' | 'sad' | 'coffee' | 'full';

export interface CutMascotProps {
    mood?: CutMood;
    size?: number;
    animated?: boolean;
    framed?: boolean;
}

const CUT_ASSETS: Record<CutMood, number> = {
    normal: require('../../assets/mascot/cut-normal.png'),
    happy: require('../../assets/mascot/cut-happy.png'),
    thinking: require('../../assets/mascot/cut-thinking.png'),
    sad: require('../../assets/mascot/cut-sad.png'),
    coffee: require('../../assets/mascot/cut-coffee.png'),
    full: require('../../assets/mascot/cut-full.png'),
};

function usePrefersReducedMotion(): boolean {
    const [reduced, setReduced] = useState(false);

    useEffect(() => {
        let mounted = true;
        if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
            setReduced(Boolean(mq.matches));
            const handler = (event: MediaQueryListEvent) => {
                if (mounted) setReduced(Boolean(event.matches));
            };
            mq.addEventListener?.('change', handler);
            return () => {
                mounted = false;
                mq.removeEventListener?.('change', handler);
            };
        }

        AccessibilityInfo.isReduceMotionEnabled()
            .then((enabled) => {
                if (mounted) setReduced(Boolean(enabled));
            })
            .catch(() => {});

        const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
            if (mounted) setReduced(Boolean(enabled));
        });
        return () => {
            mounted = false;
            sub?.remove?.();
        };
    }, []);

    return reduced;
}

export function CutMascot({
    mood = 'normal',
    size = 36,
    animated = true,
    framed = true,
}: CutMascotProps) {
    const reducedMotion = usePrefersReducedMotion();
    const shouldAnimate = animated && !reducedMotion;
    const useNative = Platform.OS !== 'web';

    const translateY = useRef(new Animated.Value(0)).current;
    const translateX = useRef(new Animated.Value(0)).current;
    const scale = useRef(new Animated.Value(1)).current;
    const rotate = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        translateY.stopAnimation();
        translateX.stopAnimation();
        scale.stopAnimation();
        rotate.stopAnimation();

        translateY.setValue(0);
        translateX.setValue(0);
        scale.setValue(1);
        rotate.setValue(0);

        if (!shouldAnimate) return;

        let anim: Animated.CompositeAnimation | null = null;

        if (mood === 'thinking') {
            anim = Animated.loop(
                Animated.sequence([
                    Animated.timing(rotate, { toValue: -1, duration: 900, useNativeDriver: useNative }),
                    Animated.timing(rotate, { toValue: 1, duration: 1800, useNativeDriver: useNative }),
                    Animated.timing(rotate, { toValue: 0, duration: 900, useNativeDriver: useNative }),
                ])
            );
        } else if (mood === 'happy') {
            anim = Animated.sequence([
                Animated.parallel([
                    Animated.timing(scale, { toValue: 1.07, duration: 150, useNativeDriver: useNative }),
                    Animated.timing(translateY, { toValue: -3, duration: 150, useNativeDriver: useNative }),
                ]),
                Animated.parallel([
                    Animated.timing(scale, { toValue: 1, duration: 180, useNativeDriver: useNative }),
                    Animated.timing(translateY, { toValue: 0, duration: 180, useNativeDriver: useNative }),
                ]),
            ]);
        } else if (mood === 'sad') {
            anim = Animated.sequence([
                Animated.timing(translateX, { toValue: -2.5, duration: 65, useNativeDriver: useNative }),
                Animated.timing(translateX, { toValue: 2.5, duration: 110, useNativeDriver: useNative }),
                Animated.timing(translateX, { toValue: -1.5, duration: 85, useNativeDriver: useNative }),
                Animated.timing(translateX, { toValue: 0, duration: 75, useNativeDriver: useNative }),
            ]);
        } else {
            anim = Animated.loop(
                Animated.sequence([
                    Animated.timing(translateY, { toValue: -1.5, duration: 1400, useNativeDriver: useNative }),
                    Animated.timing(translateY, { toValue: 0, duration: 1400, useNativeDriver: useNative }),
                ])
            );
        }

        anim.start();
        return () => {
            anim?.stop();
        };
    }, [mood, shouldAnimate, useNative, translateY, translateX, scale, rotate]);

    const rotateInterpolate = rotate.interpolate({
        inputRange: [-1, 1],
        outputRange: ['-4deg', '4deg'],
    });

    const isFull = mood === 'full';
    const imgWidth = isFull ? Math.round(size * (218 / 360)) : size;
    const imgHeight = size;
    const borderColor =
        mood === 'happy' || mood === 'thinking'
            ? 'rgba(254, 119, 51, 0.55)'
            : mood === 'sad'
              ? 'rgba(254, 119, 51, 0.35)'
              : 'rgba(255, 255, 255, 0.12)';

    const imageEl = (
        <Animated.View
            style={[
                styles.imgWrap,
                {
                    width: imgWidth,
                    height: imgHeight,
                    transform: [
                        { translateY },
                        { translateX },
                        { scale },
                        { rotate: rotateInterpolate },
                    ],
                },
            ]}
        >
            <Image
                source={CUT_ASSETS[mood]}
                style={styles.image}
                resizeMode="contain"
                accessibilityLabel={`Cut the Beaver (${mood})`}
            />
        </Animated.View>
    );

    if (!framed || isFull) {
        return imageEl;
    }

    const innerScale = 0.96;
    const innerSize = Math.round(size * innerScale);

    return (
        <View
            style={[
                styles.frame,
                {
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    borderColor,
                },
            ]}
        >
            <Animated.View
                style={[
                    styles.imgWrap,
                    {
                        width: innerSize,
                        height: innerSize,
                        marginTop: Math.max(1, Math.round(size * 0.04)),
                        transform: [
                            { translateY },
                            { translateX },
                            { scale },
                            { rotate: rotateInterpolate },
                        ],
                    },
                ]}
            >
                <Image
                    source={CUT_ASSETS[mood]}
                    style={styles.image}
                    resizeMode="contain"
                    accessibilityLabel={`Cut the Beaver (${mood})`}
                />
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    frame: {
        backgroundColor: '#18181B',
        borderWidth: 1,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'flex-end',
    },
    imgWrap: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    image: {
        width: '100%',
        height: '100%',
    },
});
