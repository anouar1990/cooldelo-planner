import React, { useState, useEffect } from 'react';
import {
    View, Text, StyleSheet, SafeAreaView, TouchableOpacity,
    Platform, Linking, useWindowDimensions
} from 'react-native';
import { Sparkles, Lock, ExternalLink, Zap, ArrowRight, ShieldCheck, Coins } from 'lucide-react-native';
import { useSubscription } from '../hooks/useSubscription';
import { useAiWallet } from '../hooks/useAiWallet';
import { usePaymentGateways } from '../hooks/usePaymentGateways';
import { PaymentGatewaySelector } from '../components/PaymentGatewaySelector';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { ProUpgradeModal } from '../components/ProUpgradeModal';
import { DesktopRecommendedView } from '../components/DesktopRecommendedView';
import { ResponsiveContainer } from '../components/ResponsiveContainer';
import { isAndroidCompanionMode, COMPANION_COPY } from '../lib/platformBilling';

const STUDIO_URL = '/nest/index.html?tool=laserai';
const EXTERNAL_STUDIO_URL = 'https://app.0machine.com/nest?tool=laserai';

export default function LaserAiScreen({ route }: any) {
    const { isPro, isStarter, refetch: refetchSubscription } = useSubscription();
    const { balance, startRecharge, rechargeLoading, refreshWallet } = useAiWallet();
    const [refreshingStatus, setRefreshingStatus] = useState(false);
    const { gateways, selectedGateway, setSelectedGateway } = usePaymentGateways();
    const { colors } = useTheme();
    const { t } = useLanguage();
    const { width } = useWindowDimensions();
    const [showProModal, setShowProModal] = useState(false);
    const [bypassDesktopNotice, setBypassDesktopNotice] = useState(false);
    const [studioPrompt, setStudioPrompt] = useState('');
    const [promptNonce, setPromptNonce] = useState<number | null>(null);
    const isMobile = width < 768;

    useEffect(() => {
        let incoming = typeof route?.params?.initialPrompt === 'string' ? route.params.initialPrompt.trim() : '';
        if (!incoming && Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
            try {
                const stored = window.sessionStorage.getItem('0machine_pending_ai_prompt');
                if (stored) incoming = stored.trim();
            } catch {
                // ignore storage errors
            }
        }
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
            try {
                window.sessionStorage.removeItem('0machine_pending_ai_prompt');
            } catch {
                // ignore storage errors
            }
        }
        if (incoming) {
            setStudioPrompt(incoming);
            setPromptNonce(typeof route?.params?.promptNonce === 'number' ? route.params.promptNonce : Date.now());
        }
    }, [route?.params?.initialPrompt, route?.params?.promptNonce]);

    const activeStudioUrl = studioPrompt
        ? `${STUDIO_URL}&prompt=${encodeURIComponent(studioPrompt)}${promptNonce ? `&t=${promptNonce}` : ''}`
        : STUDIO_URL;

    // Access granted strictly to Pro subscribers or users with positive AI credits (local __DEV__ only on localhost)
    const isLocalOrDev =
        typeof __DEV__ !== 'undefined' &&
        __DEV__ &&
        typeof window !== 'undefined' &&
        typeof window.location !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const hasAccess = isPro || balance > 0 || isLocalOrDev;

    // Free User with 0 Credits Access Guard
    if (!hasAccess) {
        return (
            <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
                <View style={styles.lockedContainer}>
                    <View style={[styles.lockedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <View style={styles.iconCircle}>
                            <Sparkles size={28} color="#FE7733" />
                        </View>
                        <View style={styles.proBadge}>
                            <Zap size={11} color="#09090B" fill="#09090B" />
                            <Text style={styles.proBadgeText}>PRO</Text>
                        </View>
                        <Text style={[styles.lockedTitle, { color: colors.text }]}>
                            LaserAI Studio
                        </Text>
                        <Text style={[styles.lockedDesc, { color: colors.sub }]}>
                            Instant text &amp; sketch to laser-ready closed vector DXF/SVG contours.
                        </Text>

                        <View style={styles.featureList}>
                            <View style={styles.featureItem}>
                                <ShieldCheck size={14} color="#10B981" />
                                <Text style={[styles.featureText, { color: colors.text }]}>Closed cut paths (Zero duplicate lines)</Text>
                            </View>
                            <View style={styles.featureItem}>
                                <ShieldCheck size={14} color="#10B981" />
                                <Text style={[styles.featureText, { color: colors.text }]}>Photo-to-CAD tracer with bridge tabs</Text>
                            </View>
                            <View style={styles.featureItem}>
                                <ShieldCheck size={14} color="#10B981" />
                                <Text style={[styles.featureText, { color: colors.text }]}>LightBurn layers: Cut (Red), Score (Blue), Engrave (Black)</Text>
                            </View>
                            <View style={styles.featureItem}>
                                <ShieldCheck size={14} color="#10B981" />
                                <Text style={[styles.featureText, { color: colors.text }]}>1-Click Nesting Sheet export</Text>
                            </View>
                        </View>

                        {isAndroidCompanionMode() ? (
                            <View style={{ width: '100%', gap: 12, marginTop: 6 }}>
                                <Text style={{ color: colors.sub, fontSize: 13, lineHeight: 19, textAlign: 'center' }}>
                                    {COMPANION_COPY.laserAiNote}
                                </Text>
                                <TouchableOpacity
                                    style={styles.upgradeBtn}
                                    onPress={async () => {
                                        try {
                                            setRefreshingStatus(true);
                                            await Promise.all([refetchSubscription(), refreshWallet()]);
                                        } finally {
                                            setRefreshingStatus(false);
                                        }
                                    }}
                                    activeOpacity={0.85}
                                    disabled={refreshingStatus}
                                    accessibilityRole="button"
                                    accessibilityLabel={COMPANION_COPY.refreshLabel}
                                >
                                    <Text style={styles.upgradeBtnText}>
                                        {refreshingStatus ? 'Refreshing...' : COMPANION_COPY.refreshLabel}
                                    </Text>
                                    <ArrowRight size={16} color="#09090B" />
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <>
                                <PaymentGatewaySelector
                                    gateways={gateways}
                                    selectedGateway={selectedGateway}
                                    onSelect={setSelectedGateway}
                                />

                                <View style={{ width: '100%', gap: 10, marginTop: 4 }}>
                                    <TouchableOpacity 
                                        style={styles.upgradeBtn} 
                                        onPress={() => setShowProModal(true)}
                                        activeOpacity={0.85}
                                    >
                                        <Zap size={16} color="#09090B" fill="#09090B" />
                                        <Text style={styles.upgradeBtnText}>Upgrade to Pro ($19/mo)</Text>
                                        <ArrowRight size={16} color="#09090B" />
                                    </TouchableOpacity>

                                    <TouchableOpacity 
                                        style={[styles.upgradeBtn, { backgroundColor: '#B1FA63' }]} 
                                        onPress={() => startRecharge('pack_100', selectedGateway)}
                                        activeOpacity={0.85}
                                        disabled={rechargeLoading}
                                    >
                                        <Coins size={16} color="#09090B" />
                                        <Text style={[styles.upgradeBtnText, { color: '#09090B' }]}>
                                            {rechargeLoading ? 'Opening Checkout...' : 'Or Recharge Credits (from $10)'}
                                        </Text>
                                        <ArrowRight size={16} color="#09090B" />
                                    </TouchableOpacity>
                                </View>
                            </>
                        )}
                    </View>
                </View>
                <ProUpgradeModal visible={showProModal} onClose={() => setShowProModal(false)} />
            </SafeAreaView>
        );
    }

    // Mobile Desktop-First Guard (CAD Vector Studio)
    if (isMobile && !bypassDesktopNotice) {
        return (
            <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
                <DesktopRecommendedView
                    toolName="LaserAI Studio (Vector CAD)"
                    category="AI CAD / CAM CONTOUR ENGINE"
                    description="Closed-contour AI vector synthesis, photo-to-CAD tracing, and multi-layer LightBurn DXF/SVG generation require desktop precision."
                    benefits={[
                        'High-precision closed contour vector editor',
                        'Multi-layer LightBurn color mapping: Cut (Red), Score (Blue), Engrave (Black)',
                        'Bridge tab generator for cutouts & dropouts',
                        'Direct 1-click nesting sheet export to your laser PC',
                    ]}
                    onContinueAnyway={() => setBypassDesktopNotice(true)}
                />
            </SafeAreaView>
        );
    }

    // Pro User View — Web View (Seamless Dashboard Integration)
    if (Platform.OS === 'web') {
        return (
            <SafeAreaView style={[styles.safe, { backgroundColor: '#09090B' }]}>
                <ResponsiveContainer padded={false} horizontalInset>
                {/* Embedded Studio Top Toolbar — Obsidian Minimalist */}
                <View style={[styles.topBar, { backgroundColor: '#09090B', borderColor: 'rgba(255,255,255,0.08)' }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <Sparkles size={16} color="#FE7733" />
                        <Text style={[styles.topBarTitle, { color: '#FAFAFA' }]}>
                            LaserAI Studio
                        </Text>
                        {isPro && (
                            <View style={styles.activeProBadge}>
                                <Text style={styles.activeProBadgeText}>PRO</Text>
                            </View>
                        )}
                        <TouchableOpacity
                            onPress={() => startRecharge('pack_300')}
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 5,
                                backgroundColor: '#131316',
                                borderColor: 'rgba(255,255,255,0.1)',
                                borderWidth: 1,
                                paddingHorizontal: 9,
                                paddingVertical: 4,
                                borderRadius: 8,
                            }}
                            activeOpacity={0.8}
                        >
                            <Coins size={12} color="#A1A1AA" />
                            <Text style={{ color: '#FAFAFA', fontSize: 11, fontWeight: '700', fontFamily: 'monospace' }}>
                                {balance} Credits
                            </Text>
                            <Text style={{ color: '#FE7733', fontSize: 10, fontWeight: '800' }}>+ Add</Text>
                        </TouchableOpacity>
                    </View>
                    <TouchableOpacity
                        style={styles.openTabBtn}
                        onPress={() => window.open(activeStudioUrl, '_blank')}
                        activeOpacity={0.8}
                    >
                        <ExternalLink size={13} color="#D4D4D8" />
                        <Text style={styles.openTabText}>Open ↗</Text>
                    </TouchableOpacity>
                </View>

                {/* Direct Embedding of Existing LaserAI Studio */}
                <View style={styles.iframeContainer}>
                    <iframe
                        src={activeStudioUrl}
                        style={{
                            width: '100%',
                            height: '100%',
                            border: 'none',
                            backgroundColor: '#09090B',
                        }}
                        title="0machine LaserAI Studio"
                    />
                </View>
                </ResponsiveContainer>
            </SafeAreaView>
        );
    }

    // Native Mobile View
    return (
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
            <View style={styles.lockedContainer}>
                <View style={[styles.lockedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <Sparkles size={36} color="#FE7733" />
                    <Text style={[styles.lockedTitle, { color: colors.text }]}>LaserAI Studio</Text>
                    <Text style={[styles.lockedDesc, { color: colors.sub }]}>
                        Launch the full autonomous AI vectorizer and image-to-laser studio in your browser.
                    </Text>
                    <TouchableOpacity
                        style={styles.upgradeBtn}
                        onPress={() => Linking.openURL(EXTERNAL_STUDIO_URL)}
                    >
                        <ExternalLink size={16} color="#09090B" />
                        <Text style={styles.upgradeBtnText}>Launch LaserAI Studio ↗</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: {
        flex: 1,
    },
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 12,
        borderBottomWidth: 1,
    },
    topBarTitle: {
        fontSize: 15,
        fontWeight: '800',
    },
    activeProBadge: {
        backgroundColor: 'rgba(177, 250, 99, 0.15)',
        borderWidth: 1,
        borderColor: '#B1FA63',
        borderRadius: 4,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    activeProBadgeText: {
        fontSize: 9,
        fontWeight: '800',
        color: '#B1FA63',
    },
    openTabBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#131316',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
    },
    openTabText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#FAFAFA',
    },
    iframeContainer: {
        flex: 1,
        width: '100%',
        backgroundColor: '#09090B',
    },
    lockedContainer: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
    },
    lockedCard: {
        maxWidth: 520,
        width: '100%',
        borderRadius: 20,
        borderWidth: 1,
        padding: 32,
        alignItems: 'center',
        textAlign: 'center',
    },
    iconCircle: {
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: 'rgba(254, 119, 51, 0.12)',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
    },
    proBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#B1FA63',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
        marginBottom: 12,
    },
    proBadgeText: {
        fontSize: 9,
        fontWeight: '900',
        color: '#09090B',
    },
    lockedTitle: {
        fontSize: 22,
        fontWeight: '900',
        marginBottom: 8,
        textAlign: 'center',
    },
    lockedDesc: {
        fontSize: 13,
        lineHeight: 20,
        textAlign: 'center',
        marginBottom: 20,
    },
    featureList: {
        width: '100%',
        gap: 10,
        marginBottom: 24,
        backgroundColor: 'rgba(0,0,0,0.2)',
        padding: 16,
        borderRadius: 12,
    },
    featureItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    featureText: {
        fontSize: 12,
        fontWeight: '500',
        flex: 1,
    },
    upgradeBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: '#FE7733',
        paddingHorizontal: 24,
        paddingVertical: 14,
        borderRadius: 12,
        width: '100%',
    },
    upgradeBtnText: {
        fontSize: 14,
        fontWeight: '800',
        color: '#09090B',
    },
});
