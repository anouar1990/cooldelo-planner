import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    SafeAreaView,
    TouchableOpacity,
    Platform,
    Linking,
    useWindowDimensions,
} from 'react-native';
import { Grid, Zap, ArrowRight, ShieldCheck, ExternalLink } from 'lucide-react-native';
import { useSubscription, STARTER_NESTING_MAX_PARTS } from '../hooks/useSubscription';
import { ProUpgradeModal } from '../components/ProUpgradeModal';
import { DesktopRecommendedView } from '../components/DesktopRecommendedView';
import { trackEvent } from '../lib/analytics';

const DEFAULT_NEST_URL = '/nest?sw=600&sh=400&sp=2&pw=80&ph=80&qty=24';
const EMBEDDED_NEST_URL = '/nest/index.html?sw=600&sh=400&sp=2&pw=80&ph=80&qty=24&embed=1';

export default function NestingEstimatorScreen() {
    const { isPro, canAccessFeature } = useSubscription();
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const [showProModal, setShowProModal] = useState(false);
    const [bypassDesktopNotice, setBypassDesktopNotice] = useState(false);

    const canUseNesting = canAccessFeature('nesting');
    const isLocalOrDev =
        typeof __DEV__ !== 'undefined' &&
        __DEV__ &&
        typeof window !== 'undefined' &&
        typeof window.location !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const hasAccess = canUseNesting || isLocalOrDev;

    useEffect(() => {
        trackEvent('pro_feature_viewed', { feature: 'nesting' });
    }, []);

    // Free user upgrade gate
    if (!hasAccess) {
        return (
            <SafeAreaView style={styles.safe}>
                <View style={styles.centerContainer}>
                    <View style={styles.lockedCard}>
                        <View style={styles.iconCircle}>
                            <Grid size={26} color="#FE7733" />
                        </View>
                        <View style={styles.proBadge}>
                            <Zap size={11} color="#09090B" fill="#09090B" />
                            <Text style={styles.proBadgeText}>STARTER / PRO</Text>
                        </View>
                        <Text style={styles.lockedTitle}>0Machine Nest</Text>
                        <Text style={styles.lockedDesc}>
                            True-shape 2D sheet nesting, kerf spacing, common-line cutting, and instant cut-cost quotes.
                        </Text>

                        <View style={styles.featureList}>
                            <View style={styles.featureItem}>
                                <ShieldCheck size={14} color="#B1FA63" />
                                <Text style={styles.featureText}>
                                    Starter: Up to {STARTER_NESTING_MAX_PARTS} parts per nest
                                </Text>
                            </View>
                            <View style={styles.featureItem}>
                                <ShieldCheck size={14} color="#B1FA63" />
                                <Text style={styles.featureText}>
                                    Pro: Unlimited multi-sheet packing &amp; DXF/SVG export
                                </Text>
                            </View>
                            <View style={styles.featureItem}>
                                <ShieldCheck size={14} color="#B1FA63" />
                                <Text style={styles.featureText}>
                                    Real-time material yield % &amp; common-line cut savings
                                </Text>
                            </View>
                            <View style={styles.featureItem}>
                                <ShieldCheck size={14} color="#B1FA63" />
                                <Text style={styles.featureText}>
                                    Built-in LaserAI vector generator &amp; PDF job quote
                                </Text>
                            </View>
                        </View>

                        <TouchableOpacity
                            style={styles.upgradeBtn}
                            onPress={() => setShowProModal(true)}
                            activeOpacity={0.85}
                        >
                            <Zap size={15} color="#09090B" fill="#09090B" />
                            <Text style={styles.upgradeBtnText}>
                                {isPro ? 'Manage Plan' : 'Upgrade to Unlock Nesting'}
                            </Text>
                            <ArrowRight size={15} color="#09090B" />
                        </TouchableOpacity>
                    </View>
                </View>
                <ProUpgradeModal visible={showProModal} onClose={() => setShowProModal(false)} />
            </SafeAreaView>
        );
    }

    // Mobile desktop-first guard
    if (isMobile && !bypassDesktopNotice) {
        return (
            <SafeAreaView style={styles.safe}>
                <DesktopRecommendedView
                    toolName="0Machine Nest Studio"
                    category="CAD / CAM SHEET PACKING"
                    description="True-shape multi-part nesting, sheet layouts, and kerf gap optimization work best on a desktop display with mouse controls."
                    benefits={[
                        'Multi-sheet visual packing with rotation & kerf',
                        'Real-time material usage % and common-line savings',
                        'Direct drag-to-place & part inspection handles',
                        'Export ready-to-cut LightBurn SVG & AutoCAD DXF',
                    ]}
                    onContinueAnyway={() => setBypassDesktopNotice(true)}
                />
            </SafeAreaView>
        );
    }

    // Web: Full-bleed embedded 0Machine Nest Studio (zero scroll, zero duplicate header)
    if (Platform.OS === 'web') {
        return (
            <View style={styles.embedRoot}>
                <iframe
                    src={EMBEDDED_NEST_URL}
                    title="0Machine Nest Studio"
                    style={{
                        width: '100%',
                        height: '100%',
                        border: 'none',
                        display: 'block',
                        backgroundColor: '#09090B',
                    }}
                />
            </View>
        );
    }

    // Native Mobile Fallback
    return (
        <SafeAreaView style={styles.safe}>
            <View style={styles.centerContainer}>
                <View style={styles.lockedCard}>
                    <Grid size={32} color="#FE7733" />
                    <Text style={styles.lockedTitle}>0Machine Nest Studio</Text>
                    <Text style={styles.lockedDesc}>
                        Open the full true-shape CAD nesting and SVG/DXF export studio in your browser.
                    </Text>
                    <TouchableOpacity
                        style={styles.upgradeBtn}
                        onPress={() => Linking.openURL(`https://app.0machine.com${DEFAULT_NEST_URL}`)}
                        activeOpacity={0.85}
                    >
                        <ExternalLink size={15} color="#09090B" />
                        <Text style={styles.upgradeBtnText}>Open Nest Studio</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: '#09090B',
    },
    embedRoot: {
        flex: 1,
        width: '100%',
        height: '100%' as any,
        backgroundColor: '#09090B',
        overflow: 'hidden',
    },
    centerContainer: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
    },
    lockedCard: {
        width: '100%',
        maxWidth: 440,
        backgroundColor: '#111113',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 12,
        padding: 28,
        alignItems: 'center',
        gap: 12,
    },
    iconCircle: {
        width: 52,
        height: 52,
        borderRadius: 12,
        backgroundColor: 'rgba(254,119,51,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(254,119,51,0.35)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    proBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#FE7733',
        paddingHorizontal: 10,
        paddingVertical: 3,
        borderRadius: 999,
    },
    proBadgeText: {
        color: '#09090B',
        fontSize: 10,
        fontWeight: '700',
        letterSpacing: 0.4,
    },
    lockedTitle: {
        color: '#FAFAFA',
        fontSize: 20,
        fontWeight: '600',
        textAlign: 'center',
    },
    lockedDesc: {
        color: '#A1A1AA',
        fontSize: 13,
        lineHeight: 20,
        textAlign: 'center',
    },
    featureList: {
        width: '100%',
        gap: 8,
        marginTop: 4,
        marginBottom: 4,
    },
    featureItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    featureText: {
        color: '#D4D4D8',
        fontSize: 12.5,
        flex: 1,
    },
    upgradeBtn: {
        width: '100%',
        height: 42,
        borderRadius: 8,
        backgroundColor: '#FE7733',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        marginTop: 6,
    },
    upgradeBtnText: {
        color: '#09090B',
        fontSize: 13,
        fontWeight: '700',
    },
});
