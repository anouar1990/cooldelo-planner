import React, { useState, useRef, useEffect } from 'react';
import { AccessibilityInfo, View, Text, StyleSheet, TouchableOpacity, TextInput,
    ScrollView, Animated, Platform, useWindowDimensions,
    ActivityIndicator, KeyboardAvoidingView, PanResponder,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, Send, Maximize2, RotateCcw, Copy, Check } from 'lucide-react-native';
import { useLaserExpert } from '../hooks/useLaserExpert';
import { CutMascot, CutMood } from './CutMascot';
import { getCutTimeGreeting } from '../lib/cutGreeting';

const GREET_STORAGE_KEY = '0machine_cut_greeted_v1';

const C = {
    bg: '#09090B',
    surface: '#111113',
    elevated: '#18181B',
    hover: '#202024',
    border: 'rgba(255, 255, 255, 0.08)',
    borderStrong: 'rgba(255, 255, 255, 0.14)',
    primary: '#FE7733',
    primaryHover: '#E86522',
    lime: '#B1FA63',
    text: '#FAFAFA',
    textSub: '#A1A1AA',
    muted: '#8E8E98',
};

const QUICK_PROMPTS = [
    '6mm birch plywood cut settings',
    'Fix edge scorching or dark engraving',
    'Estimate laser job cost & markup',
    'Cast acrylic engraving speed & power',
];

const TROUBLESHOOT_RE = /\b(scorch|scorching|burn|burning|char|charred|not cutting|won'?t cut|can'?t cut|broken|error|fail|failed|issue|problem|fix|stuck|misalign|misaligned|blur|blurry|smoke|dark|uneven|gap|loose|wobble|skip|skipping)\b/i;
const MOOD_CYCLE: CutMood[] = ['normal', 'happy', 'thinking', 'coffee', 'sad'];

interface LaserExpertBubbleProps {
    onOpenFullScreen?: () => void;
    hidden?: boolean;
}

function renderInlineMarkdown(text: string): React.ReactNode {
    const parts: React.ReactNode[] = [];
    const regex = /(\*\*(.+?)\*\*)|(`([^`]+?)`)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
        if (match.index > lastIndex) {
            parts.push(text.slice(lastIndex, match.index));
        }
        if (match[2]) {
            parts.push(
                <Text key={`b-${match.index}`} style={mdStyles.bold}>
                    {match[2]}
                </Text>
            );
        } else if (match[4]) {
            parts.push(
                <Text key={`c-${match.index}`} style={mdStyles.inlineCode}>
                    {match[4]}
                </Text>
            );
        }
        lastIndex = match.index + match[0].length;
    }

    if (lastIndex < text.length) {
        parts.push(text.slice(lastIndex));
    }
    return parts.length > 0 ? parts : text;
}

function renderBubbleMarkdown(content: string): React.ReactNode {
    const lines = String(content || '').split('\n');
    const nodes: React.ReactNode[] = [];
    let inCode = false;
    let codeBuf: string[] = [];

    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const trimmed = raw.trim();

        if (trimmed.startsWith('```')) {
            if (inCode) {
                nodes.push(
                    <View key={`code-${i}`} style={mdStyles.codeBlock}>
                        <Text style={mdStyles.codeText}>{codeBuf.join('\n')}</Text>
                    </View>
                );
                inCode = false;
                codeBuf = [];
            } else {
                inCode = true;
            }
            continue;
        }

        if (inCode) {
            codeBuf.push(raw);
            continue;
        }

        if (!trimmed) {
            nodes.push(<View key={`sp-${i}`} style={mdStyles.spacer} />);
            continue;
        }

        if (trimmed.startsWith('### ') || trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
            const heading = trimmed.replace(/^#{1,3}\s+/, '');
            nodes.push(
                <Text key={`h-${i}`} style={mdStyles.heading}>
                    {renderInlineMarkdown(heading)}
                </Text>
            );
            continue;
        }

        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
            nodes.push(
                <View key={`li-${i}`} style={mdStyles.listRow}>
                    <Text style={mdStyles.bullet}>·</Text>
                    <Text style={mdStyles.listText}>{renderInlineMarkdown(trimmed.slice(2))}</Text>
                </View>
            );
            continue;
        }

        const numMatch = trimmed.match(/^(\d+)\.\s+(.+)/);
        if (numMatch) {
            nodes.push(
                <View key={`ol-${i}`} style={mdStyles.listRow}>
                    <Text style={mdStyles.numBullet}>{numMatch[1]}.</Text>
                    <Text style={mdStyles.listText}>{renderInlineMarkdown(numMatch[2])}</Text>
                </View>
            );
            continue;
        }

        nodes.push(
            <Text key={`p-${i}`} style={mdStyles.paragraph}>
                {renderInlineMarkdown(trimmed)}
            </Text>
        );
    }

    if (inCode && codeBuf.length > 0) {
        nodes.push(
            <View key="code-end" style={mdStyles.codeBlock}>
                <Text style={mdStyles.codeText}>{codeBuf.join('\n')}</Text>
            </View>
        );
    }

    return nodes;
}

const mdStyles = StyleSheet.create({
    heading: { color: C.text, fontSize: 13.5, fontWeight: '600', marginTop: 4, marginBottom: 2 },
    paragraph: { color: C.text, fontSize: 13, lineHeight: 19 },
    spacer: { height: 6 },
    listRow: { flexDirection: 'row', alignItems: 'flex-start', paddingRight: 4, marginVertical: 1 },
    bullet: { color: C.primary, fontSize: 14, fontWeight: '600', width: 12, lineHeight: 19 },
    numBullet: { color: C.primary, fontSize: 12.5, fontWeight: '600', minWidth: 18, lineHeight: 19, fontVariant: ['tabular-nums'] },
    listText: { color: C.text, fontSize: 13, lineHeight: 19, flex: 1 },
    bold: { fontWeight: '600', color: C.text },
    inlineCode: {
        fontFamily: Platform.OS === 'web' ? '"JetBrains Mono", Menlo, monospace' : 'monospace',
        fontSize: 11.5,
        backgroundColor: C.bg,
        color: C.primary,
        paddingHorizontal: 4,
        borderRadius: 4,
    },
    codeBlock: {
        backgroundColor: C.bg,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 6,
        padding: 10,
        marginVertical: 4,
    },
    codeText: {
        fontFamily: Platform.OS === 'web' ? '"JetBrains Mono", Menlo, monospace' : 'monospace',
        fontSize: 11.5,
        lineHeight: 17,
        color: C.text,
    },
});

function CopyMsgButton({ content, onCopied }: { content: string; onCopied?: () => void }) {
    const [copied, setCopied] = useState(false);

    const handleCopy = () => {
        if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
            navigator.clipboard.writeText(content).catch(() => {});
        }
        setCopied(true);
        onCopied?.();
        setTimeout(() => setCopied(false), 1600);
    };

    return (
        <TouchableOpacity
            onPress={handleCopy}
            activeOpacity={0.75}
            style={styles.copyBtn}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel="Copy response"
            {...(Platform.OS === 'web' ? ({ title: 'Copy response' } as any) : {})}
        >
            {copied ? (
                <Check color={C.lime} size={12} strokeWidth={2} />
            ) : (
                <Copy color={C.muted} size={12} strokeWidth={1.6} />
            )}
            <Text style={[styles.copyBtnText, copied && { color: C.lime }]}>
                {copied ? 'Copied' : 'Copy'}
            </Text>
        </TouchableOpacity>
    );
}

export function LaserExpertBubble({ onOpenFullScreen, hidden = false }: LaserExpertBubbleProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [inputText, setInputText] = useState('');
    const [isDismissed, setIsDismissed] = useState(() => {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
            try {
                return sessionStorage.getItem('0machine_expert_bubble_dismissed') === 'true';
            } catch {
                return false;
            }
        }
        return false;
    });
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const isMobile = width <= 768;

    const handleDismiss = () => {
        dismissGreeting(true);
        setIsDismissed(true);
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
            try {
                sessionStorage.setItem('0machine_expert_bubble_dismissed', 'true');
            } catch {
                // Ignore storage errors in private browsing
            }
        }
    };

    const {
        messages,
        sending,
        error,
        sendMessage,
        newConversation,
    } = useLaserExpert();

    const [moodOverride, setMoodOverride] = useState<CutMood | null>(null);
    const [flashHappy, setFlashHappy] = useState(false);
    const [showGreeting, setShowGreeting] = useState(false);
    const [greetingInfo, setGreetingInfo] = useState(() => getCutTimeGreeting());
    const [reducedMotion, setReducedMotion] = useState(false);
    const happyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const greetShowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const greetHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const greetAnim = useRef(new Animated.Value(0)).current;
    const useNative = Platform.OS !== 'web';
    const prevMsgCountRef = useRef(0);
    const prevIsOpenRef = useRef(false);

    useEffect(() => {
        let mounted = true;
        if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
            setReducedMotion(Boolean(mq.matches));
            const handler = (event: MediaQueryListEvent) => {
                if (mounted) setReducedMotion(Boolean(event.matches));
            };
            mq.addEventListener?.('change', handler);
            return () => {
                mounted = false;
                mq.removeEventListener?.('change', handler);
            };
        }
        AccessibilityInfo.isReduceMotionEnabled()
            .then((enabled) => {
                if (mounted) setReducedMotion(Boolean(enabled));
            })
            .catch(() => {});
        const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
            if (mounted) setReducedMotion(Boolean(enabled));
        });
        return () => {
            mounted = false;
            sub?.remove?.();
        };
    }, []);

    const markGreetingSeen = () => {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
            try {
                sessionStorage.setItem(GREET_STORAGE_KEY, '1');
            } catch {
                // Ignore storage errors in private browsing
            }
        }
    };

    const dismissGreeting = (markSeen = true) => {
        if (greetShowTimerRef.current) {
            clearTimeout(greetShowTimerRef.current);
            greetShowTimerRef.current = null;
        }
        if (greetHideTimerRef.current) {
            clearTimeout(greetHideTimerRef.current);
            greetHideTimerRef.current = null;
        }
        if (markSeen) markGreetingSeen();
        Animated.timing(greetAnim, {
            toValue: 0,
            duration: reducedMotion ? 120 : 240,
            useNativeDriver: useNative,
        }).start(() => {
            setShowGreeting(false);
        });
    };

    const triggerHappy = (durationMs = 4200) => {
        setMoodOverride(null);
        setFlashHappy(true);
        if (happyTimerRef.current) clearTimeout(happyTimerRef.current);
        happyTimerRef.current = setTimeout(() => {
            setFlashHappy(false);
        }, durationMs);
    };

    useEffect(() => {
        return () => {
            if (happyTimerRef.current) clearTimeout(happyTimerRef.current);
            if (greetShowTimerRef.current) clearTimeout(greetShowTimerRef.current);
            if (greetHideTimerRef.current) clearTimeout(greetHideTimerRef.current);
        };
    }, []);

    // First-contact pop-out greeting once per session
    useEffect(() => {
        if (isDismissed || hidden || isOpen) return;
        let alreadyGreeted = false;
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
            try {
                alreadyGreeted = sessionStorage.getItem(GREET_STORAGE_KEY) === '1';
            } catch {
                alreadyGreeted = false;
            }
        }
        if (alreadyGreeted) return;

        greetShowTimerRef.current = setTimeout(() => {
            setGreetingInfo(getCutTimeGreeting());
            setShowGreeting(true);
            greetAnim.setValue(0);
            if (reducedMotion) {
                Animated.timing(greetAnim, {
                    toValue: 1,
                    duration: 180,
                    useNativeDriver: useNative,
                }).start();
            } else {
                Animated.spring(greetAnim, {
                    toValue: 1,
                    friction: 7,
                    tension: 75,
                    useNativeDriver: useNative,
                }).start();
            }

            greetHideTimerRef.current = setTimeout(() => {
                dismissGreeting(true);
            }, 8500);
        }, 900);

        return () => {
            if (greetShowTimerRef.current) {
                clearTimeout(greetShowTimerRef.current);
                greetShowTimerRef.current = null;
            }
            if (greetHideTimerRef.current) {
                clearTimeout(greetHideTimerRef.current);
                greetHideTimerRef.current = null;
            }
        };
    }, [isDismissed, hidden, isOpen, reducedMotion]);

    // Smile briefly when opening cleanly with no error
    useEffect(() => {
        if (isOpen && !prevIsOpenRef.current && !error) {
            triggerHappy(3000);
        }
        prevIsOpenRef.current = isOpen;
    }, [isOpen, error]);

    // Smile briefly when a new assistant reply arrives
    useEffect(() => {
        if (messages.length > prevMsgCountRef.current) {
            const last = messages[messages.length - 1];
            if (last?.role === 'assistant' && !error) {
                triggerHappy(4200);
            }
        }
        prevMsgCountRef.current = messages.length;
    }, [messages, error]);

    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
    const isTroubleshooting = Boolean(lastUserMsg && TROUBLESHOOT_RE.test(lastUserMsg.content));
    const autoMood: CutMood = sending
        ? 'thinking'
        : error
          ? 'sad'
          : flashHappy
            ? 'happy'
            : isTroubleshooting
              ? 'sad'
              : 'normal';
    const cutMood: CutMood = moodOverride ?? autoMood;

    const cycleMood = () => {
        if (happyTimerRef.current) {
            clearTimeout(happyTimerRef.current);
            happyTimerRef.current = null;
        }
        setFlashHappy(false);
        const currentIdx = MOOD_CYCLE.indexOf(cutMood);
        const nextMood = MOOD_CYCLE[(currentIdx + 1) % MOOD_CYCLE.length];
        setMoodOverride(nextMood);
    };

    const scrollViewRef = useRef<ScrollView>(null);
    const pan = useRef(new Animated.ValueXY()).current;
    const isDraggingRef = useRef(false);

    // Draggable PanResponder preserving clean tap-to-open gestures
    const panResponder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => false,
            onStartShouldSetPanResponderCapture: () => false,
            onMoveShouldSetPanResponder: (_, gestureState) => {
                return Math.abs(gestureState.dx) > 8 || Math.abs(gestureState.dy) > 8;
            },
            onPanResponderGrant: () => {
                isDraggingRef.current = false;
                pan.extractOffset();
            },
            onPanResponderMove: (e, gestureState) => {
                if (Math.abs(gestureState.dx) > 8 || Math.abs(gestureState.dy) > 8) {
                    isDraggingRef.current = true;
                }
                Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false })(e, gestureState);
            },
            onPanResponderRelease: (_, gestureState) => {
                pan.flattenOffset();
                if (!isDraggingRef.current && Math.abs(gestureState.dx) < 8 && Math.abs(gestureState.dy) < 8) {
                    setIsOpen(true);
                }
            },
            onPanResponderTerminate: () => {
                pan.flattenOffset();
                isDraggingRef.current = false;
            },
        })
    ).current;

    useEffect(() => {
        if (isOpen && messages.length > 0) {
            setTimeout(() => {
                scrollViewRef.current?.scrollToEnd({ animated: true });
            }, 80);
        }
    }, [messages, isOpen]);

    const handleSend = async (textToSend?: string) => {
        const content = textToSend ?? inputText;
        if (!content.trim() || sending) return;
        setMoodOverride(null);
        setInputText('');
        await sendMessage(content);
    };

    if (isDismissed || hidden) return null;

    return (
        <>
            {/* Minimalist Floating Circular Bubble + First-Contact Pop-Out Greeting */}
            {!isOpen && (
                <Animated.View
                    {...panResponder.panHandlers}
                    style={[
                        styles.bubblePositioner,
                        isMobile && [styles.bubblePositionerMobile, { bottom: 92 + Math.max(insets.bottom, 12) }],
                        { transform: pan.getTranslateTransform() },
                    ]}
                >
                    <View style={styles.greetingRow}>
                        {showGreeting && (
                            <Animated.View
                                style={[
                                    styles.greetingCardWrap,
                                    { maxWidth: isMobile ? Math.min(244, width - 92) : 264 },
                                    {
                                        opacity: greetAnim,
                                        transform: [
                                            {
                                                translateX: greetAnim.interpolate({
                                                    inputRange: [0, 1],
                                                    outputRange: [12, 0],
                                                }),
                                            },
                                            {
                                                scale: greetAnim.interpolate({
                                                    inputRange: [0, 1],
                                                    outputRange: [0.95, 1],
                                                }),
                                            },
                                        ],
                                    },
                                ]}
                            >
                                <TouchableOpacity
                                    activeOpacity={0.9}
                                    onPress={() => {
                                        dismissGreeting(true);
                                        setIsOpen(true);
                                    }}
                                    style={styles.greetingCard}
                                    accessibilityLabel={`${greetingInfo.headline} ${greetingInfo.body}`}
                                >
                                    <View style={styles.greetingHeader}>
                                        <Text style={styles.greetingHeadline}>{greetingInfo.headline}</Text>
                                        <TouchableOpacity
                                            activeOpacity={0.75}
                                            onPress={(e: any) => {
                                                e?.stopPropagation?.();
                                                dismissGreeting(true);
                                            }}
                                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                            style={styles.greetingCloseBtn}
                                            accessibilityLabel="Close greeting"
                                        >
                                            <X color={C.muted} size={13} strokeWidth={1.8} />
                                        </TouchableOpacity>
                                    </View>
                                    <Text style={styles.greetingBody}>{greetingInfo.body}</Text>
                                    <Text style={styles.greetingCta}>Ask Cut →</Text>
                                </TouchableOpacity>
                            </Animated.View>
                        )}

                        <View style={styles.bubbleCircleWrap}>
                            {showGreeting && (
                                <Animated.View
                                    pointerEvents="none"
                                    style={[
                                        styles.popOutWrap,
                                        isMobile ? styles.popOutWrapMobile : styles.popOutWrapDesktop,
                                        {
                                            opacity: greetAnim.interpolate({
                                                inputRange: [0, 0.25, 1],
                                                outputRange: [0, 1, 1],
                                            }),
                                            transform: [
                                                {
                                                    translateY: greetAnim.interpolate({
                                                        inputRange: [0, 1],
                                                        outputRange: [18, -6],
                                                    }),
                                                },
                                                {
                                                    scale: greetAnim.interpolate({
                                                        inputRange: [0, 1],
                                                        outputRange: [0.7, 1],
                                                    }),
                                                },
                                            ],
                                        },
                                    ]}
                                >
                                    <CutMascot
                                        mood={greetingInfo.mood}
                                        size={isMobile ? 64 : 76}
                                        framed={false}
                                        animated={false}
                                    />
                                </Animated.View>
                            )}

                            <TouchableOpacity
                                activeOpacity={0.85}
                                onPress={() => {
                                    if (!isDraggingRef.current) {
                                        dismissGreeting(true);
                                        setIsOpen(true);
                                    }
                                }}
                                style={[
                                    styles.triggerCircle,
                                    isMobile && styles.triggerCircleMobile,
                                    showGreeting && styles.triggerCircleActive,
                                ]}
                                accessibilityLabel="Ask Cut — 0Machine Expert"
                                {...(Platform.OS === 'web'
                                    ? ({ title: 'Ask Cut — 0Machine Expert' } as any)
                                    : {})}
                            >
                                <Animated.View
                                    style={{
                                        opacity: showGreeting
                                            ? greetAnim.interpolate({
                                                  inputRange: [0, 0.35, 1],
                                                  outputRange: [1, 0, 0],
                                                  extrapolate: 'clamp',
                                              })
                                            : 1,
                                    }}
                                >
                                    <CutMascot mood={cutMood} size={isMobile ? 48 : 56} />
                                </Animated.View>
                                <View style={styles.statusDotCorner} />
                            </TouchableOpacity>

                            <TouchableOpacity
                                activeOpacity={0.75}
                                onPress={(e: any) => {
                                    e?.stopPropagation?.();
                                    handleDismiss();
                                }}
                                style={styles.dismissBtn}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                accessibilityLabel="Dismiss Ask Cut button"
                            >
                                <X color={C.muted} size={11} strokeWidth={1.8} />
                            </TouchableOpacity>
                        </View>
                    </View>
                </Animated.View>
            )}

            {/* Floating Chat Panel */}
            {isOpen && (
                <View style={[styles.chatOverlay, isMobile && styles.chatOverlayMobile]}>
                    <View style={[styles.chatCard, isMobile && styles.chatCardMobile]}>
                        {/* Header */}
                        <View style={[styles.header, isMobile && { paddingTop: Math.max(insets.top, 12) }]}>
                            <View style={styles.headerLeft}>
                                <TouchableOpacity
                                    activeOpacity={0.8}
                                    onPress={cycleMood}
                                    style={styles.headerAvatarBtn}
                                    accessibilityLabel={`Cut the Beaver (${cutMood}), tap to cycle mood`}
                                    {...(Platform.OS === 'web'
                                        ? ({ title: `Mood: ${cutMood} — tap Cut to cycle` } as any)
                                        : {})}
                                >
                                    <CutMascot mood={cutMood} size={36} />
                                </TouchableOpacity>
                                <View>
                                    <Text style={styles.headerTitle}>Cut · 0Machine Expert</Text>
                                    <Text style={styles.headerSubtitle}>Plan it. Cut it. Profit.</Text>
                                </View>
                            </View>

                            <View style={styles.headerRight}>
                                {onOpenFullScreen && (
                                    <TouchableOpacity
                                        onPress={() => {
                                            setIsOpen(false);
                                            onOpenFullScreen();
                                        }}
                                        style={styles.headerIconBtn}
                                        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                                        accessibilityRole="button"
                                        accessibilityLabel="Open full screen"
                                        {...(Platform.OS === 'web' ? ({ title: 'Open full screen' } as any) : {})}
                                    >
                                        <Maximize2 color={C.textSub} size={15} strokeWidth={1.6} />
                                    </TouchableOpacity>
                                )}
                                <TouchableOpacity
                                    onPress={() => {
                                        setMoodOverride(null);
                                        setFlashHappy(false);
                                        newConversation();
                                    }}
                                    style={styles.headerIconBtn}
                                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                                    accessibilityRole="button"
                                    accessibilityLabel="New conversation"
                                    {...(Platform.OS === 'web' ? ({ title: 'New conversation' } as any) : {})}
                                >
                                    <RotateCcw color={C.textSub} size={15} strokeWidth={1.6} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={() => setIsOpen(false)}
                                    style={styles.headerIconBtn}
                                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                                    accessibilityRole="button"
                                    accessibilityLabel="Close chat"
                                    {...(Platform.OS === 'web' ? ({ title: 'Close' } as any) : {})}
                                >
                                    <X color={C.textSub} size={16} strokeWidth={1.6} />
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* Messages / Empty State */}
                        <ScrollView
                            ref={scrollViewRef}
                            style={styles.messagesList}
                            contentContainerStyle={styles.messagesContent}
                            showsVerticalScrollIndicator={true}
                        >
                            {messages.length === 0 ? (
                                <View style={styles.emptyState}>
                                    <View style={styles.emptyHeroRow}>
                                        <TouchableOpacity
                                            activeOpacity={0.82}
                                            onPress={cycleMood}
                                            style={styles.emptyAvatarWrap}
                                            accessibilityLabel={`Cut the Beaver (${cutMood}), tap to cycle mood`}
                                            {...(Platform.OS === 'web'
                                                ? ({ title: `Mood: ${cutMood} — tap Cut to cycle` } as any)
                                                : {})}
                                        >
                                            <CutMascot mood={moodOverride ?? (sending ? 'thinking' : error ? 'sad' : flashHappy ? 'happy' : 'coffee')} size={58} />
                                        </TouchableOpacity>
                                        <View style={styles.emptyMeta}>
                                            <Text style={styles.emptyTitle}>Hey, I&apos;m Cut — your shop expert</Text>
                                            <Text style={styles.emptySub}>
                                                Cut speeds, kerf fixes, pricing, or laser troubleshooting.
                                            </Text>
                                            <Text style={styles.moodHintText}>
                                                State: <Text style={styles.moodHintAccent}>{cutMood}</Text> · tap Cut to cycle
                                            </Text>
                                        </View>
                                    </View>

                                    <View style={styles.promptsList}>
                                        {QUICK_PROMPTS.map((prompt) => (
                                            <TouchableOpacity
                                                key={prompt}
                                                style={styles.promptRow}
                                                activeOpacity={0.78}
                                                onPress={() => handleSend(prompt)}
                                            >
                                                <Text style={styles.promptText}>{prompt}</Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </View>
                            ) : (
                                messages.map((msg) => {
                                    const isUser = msg.role === 'user';
                                    return (
                                        <View
                                            key={msg.id}
                                            style={[
                                                styles.messageRow,
                                                isUser ? styles.userRow : styles.assistantRow,
                                            ]}
                                        >
                                            {isUser ? (
                                                <View style={styles.userBubble}>
                                                    <Text style={styles.userMessageText}>{msg.content}</Text>
                                                </View>
                                            ) : (
                                                <View style={styles.assistantWrap}>
                                                    <View style={styles.assistantBubble}>
                                                        {renderBubbleMarkdown(msg.content)}
                                                    </View>
                                                    <CopyMsgButton
                                                        content={msg.content}
                                                        onCopied={() => triggerHappy(3200)}
                                                    />
                                                </View>
                                            )}
                                        </View>
                                    );
                                })
                            )}

                            {sending && (
                                <View style={[styles.messageRow, styles.assistantRow]}>
                                    <View style={[styles.assistantBubble, styles.loadingRow]}>
                                        <CutMascot mood="thinking" size={24} />
                                        <Text style={styles.loadingText}>Cut is thinking...</Text>
                                    </View>
                                </View>
                            )}
                        </ScrollView>

                        {/* Input Bar */}
                        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                            <View style={[styles.inputBar, isMobile && { paddingBottom: Math.max(insets.bottom, 10) }]}>
                                <TextInput
                                    style={styles.input}
                                    placeholder="Ask Cut about speeds, kerf, pricing..."
                                    placeholderTextColor={C.muted}
                                    value={inputText}
                                    onChangeText={setInputText}
                                    onSubmitEditing={() => handleSend()}
                                    editable={!sending}
                                    multiline={false}
                                />
                                <TouchableOpacity
                                    style={[
                                        styles.sendBtn,
                                        (!inputText.trim() || sending) && styles.sendBtnDisabled,
                                    ]}
                                    onPress={() => handleSend()}
                                    disabled={!inputText.trim() || sending}
                                    hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}
                                    accessibilityRole="button"
                                    accessibilityLabel="Send message"
                                >
                                    <Send color="#09090B" size={15} strokeWidth={2} />
                                </TouchableOpacity>
                            </View>
                            <Text style={styles.disclaimerText}>
                                Cut · Official 0Machine Laser &amp; CNC Assistant
                            </Text>
                        </KeyboardAvoidingView>
                    </View>
                </View>
            )}
        </>
    );
}

const styles = StyleSheet.create({
    /* Trigger Pill */
    bubblePositioner: {
        position: Platform.OS === 'web' ? ('fixed' as any) : 'absolute',
        bottom: 20,
        right: 20,
        zIndex: 9999,
    },
    bubblePositionerMobile: {
        right: 12,
    },
    greetingRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: 12,
    },
    greetingCardWrap: {
        zIndex: 2,
    },
    greetingCard: {
        backgroundColor: C.surface,
        borderWidth: 1,
        borderColor: 'rgba(254, 119, 51, 0.34)',
        borderRadius: 14,
        paddingHorizontal: 13,
        paddingVertical: 11,
        ...Platform.select({
            web: {
                boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
                cursor: 'pointer',
            } as any,
            default: {
                elevation: 10,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 8 },
                shadowOpacity: 0.5,
                shadowRadius: 16,
            },
        }),
    },
    greetingHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 3,
    },
    greetingHeadline: {
        color: C.text,
        fontSize: 13.5,
        fontWeight: '600',
    },
    greetingCloseBtn: {
        padding: 2,
    },
    greetingBody: {
        color: C.textSub,
        fontSize: 12.5,
        lineHeight: 17.5,
        marginBottom: 6,
    },
    greetingCta: {
        color: C.primary,
        fontSize: 12,
        fontWeight: '600',
    },
    bubbleCircleWrap: {
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
    },
    popOutWrap: {
        position: 'absolute',
        zIndex: 3,
        alignItems: 'center',
        justifyContent: 'center',
    },
    popOutWrapDesktop: {
        bottom: -2,
        left: -10,
        width: 76,
        height: 76,
    },
    popOutWrapMobile: {
        bottom: -2,
        left: -8,
        width: 64,
        height: 64,
    },
    triggerCircle: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: C.elevated,
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        ...Platform.select({
            web: {
                boxShadow: '0 10px 28px rgba(0, 0, 0, 0.55)',
                cursor: 'grab',
                userSelect: 'none',
                touchAction: 'none',
            } as any,
            default: {
                elevation: 8,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 8 },
                shadowOpacity: 0.5,
                shadowRadius: 14,
            },
        }),
    },
    triggerCircleActive: {
        borderWidth: 1.5,
        borderColor: 'rgba(254, 119, 51, 0.55)',
    },
    triggerCircleMobile: {
        width: 48,
        height: 48,
        borderRadius: 24,
    },
    statusDotCorner: {
        position: 'absolute',
        right: 1,
        bottom: 1,
        width: 11,
        height: 11,
        borderRadius: 5.5,
        backgroundColor: C.lime,
        borderWidth: 2,
        borderColor: C.bg,
    },
    dismissBtn: {
        position: 'absolute',
        top: -4,
        right: -4,
        zIndex: 2,
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: C.surface,
        borderWidth: 1,
        borderColor: C.borderStrong,
        justifyContent: 'center',
        alignItems: 'center',
        ...Platform.select({
            web: {
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.45)',
                cursor: 'pointer',
            } as any,
            default: {
                elevation: 4,
            },
        }),
    },

    /* Chat Popup */
    chatOverlay: {
        position: Platform.OS === 'web' ? ('fixed' as any) : 'absolute',
        bottom: 20,
        right: 20,
        width: 392,
        height: 560,
        maxHeight: '84%',
        zIndex: 10000,
    },
    chatOverlayMobile: {
        bottom: 0,
        right: 0,
        left: 0,
        top: 0,
        width: '100%',
        height: '100%',
        maxHeight: '100%',
    },
    chatCard: {
        flex: 1,
        backgroundColor: C.bg,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: C.borderStrong,
        overflow: 'hidden',
        ...Platform.select({
            web: {
                boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
            } as any,
            default: {
                elevation: 18,
            },
        }),
    },
    chatCardMobile: {
        borderRadius: 0,
        borderWidth: 0,
    },

    /* Header */
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingVertical: 12,
        backgroundColor: C.surface,
        borderBottomWidth: 1,
        borderBottomColor: C.border,
    },
    headerLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    headerAvatarBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        ...Platform.select({
            web: { cursor: 'pointer' } as any,
            default: {},
        }),
    },
    headerTitle: {
        color: C.text,
        fontSize: 13.5,
        fontWeight: '600',
    },
    headerSubtitle: {
        color: C.muted,
        fontSize: 11,
        marginTop: 1,
    },
    headerRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    headerIconBtn: {
        width: 36,
        height: 36,
        borderRadius: 8,
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
    },

    /* Messages */
    messagesList: {
        flex: 1,
        paddingHorizontal: 14,
    },
    messagesContent: {
        paddingVertical: 14,
        gap: 10,
    },
    emptyState: {
        alignItems: 'flex-start',
        paddingVertical: 20,
        paddingHorizontal: 4,
    },
    emptyHeroRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 16,
        width: '100%',
    },
    emptyAvatarWrap: {
        width: 58,
        height: 58,
        borderRadius: 29,
        alignItems: 'center',
        justifyContent: 'center',
        ...Platform.select({
            web: { cursor: 'pointer' } as any,
            default: {},
        }),
    },
    emptyMeta: {
        flex: 1,
    },
    emptyTitle: {
        color: C.text,
        fontSize: 15,
        fontWeight: '600',
        marginBottom: 3,
    },
    emptySub: {
        color: C.textSub,
        fontSize: 12.5,
        lineHeight: 17,
    },
    moodHintText: {
        color: C.muted,
        fontSize: 10.5,
        marginTop: 5,
    },
    moodHintAccent: {
        color: C.primary,
        fontWeight: '600',
    },
    promptsList: {
        width: '100%',
        gap: 6,
    },
    promptRow: {
        backgroundColor: C.surface,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 8,
        paddingVertical: 10,
        paddingHorizontal: 12,
    },
    promptText: {
        color: C.textSub,
        fontSize: 12.5,
        fontWeight: '500',
    },

    messageRow: {
        flexDirection: 'row',
        marginVertical: 2,
    },
    userRow: {
        justifyContent: 'flex-end',
    },
    assistantRow: {
        justifyContent: 'flex-start',
    },
    userBubble: {
        maxWidth: '82%',
        backgroundColor: C.primary,
        borderRadius: 10,
        borderBottomRightRadius: 3,
        paddingVertical: 8,
        paddingHorizontal: 12,
    },
    userMessageText: {
        color: '#09090B',
        fontSize: 13,
        fontWeight: '500',
        lineHeight: 18,
    },
    assistantWrap: {
        maxWidth: '94%',
        alignItems: 'flex-start',
        gap: 4,
    },
    assistantBubble: {
        backgroundColor: C.elevated,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 10,
        borderBottomLeftRadius: 3,
        paddingVertical: 10,
        paddingHorizontal: 12,
        gap: 2,
    },
    copyBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 4,
    },
    copyBtnText: {
        color: C.muted,
        fontSize: 10.5,
        fontWeight: '500',
    },
    loadingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    loadingText: {
        color: C.textSub,
        fontSize: 12,
    },

    /* Input Bar */
    inputBar: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingTop: 10,
        paddingBottom: 6,
        backgroundColor: C.surface,
        borderTopWidth: 1,
        borderTopColor: C.border,
        gap: 8,
    },
    input: {
        flex: 1,
        height: 36,
        backgroundColor: C.elevated,
        color: C.text,
        fontSize: 13,
        paddingHorizontal: 12,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: C.border,
    },
    sendBtn: {
        width: 40,
        height: 40,
        borderRadius: 8,
        backgroundColor: C.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sendBtnDisabled: {
        opacity: 0.4,
    },
    disclaimerText: {
        color: C.muted,
        fontSize: 10.5,
        textAlign: 'center',
        paddingBottom: 8,
        paddingTop: 2,
        backgroundColor: C.surface,
    },
});
