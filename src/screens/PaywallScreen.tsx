import React, { useState } from 'react';
import {
    ActivityIndicator,
    Image,
    Platform,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Check, ChevronRight, RefreshCw, ShieldCheck, Tag, X } from 'lucide-react-native';
import { ResponsiveContainer } from '../components/ResponsiveContainer';
import { useSubscription, BillingCycle } from '../hooks/useSubscription';
import { usePaymentGateways } from '../hooks/usePaymentGateways';
import { PaymentGatewaySelector } from '../components/PaymentGatewaySelector';
import { consumeIntendedPlanSelection } from '../lib/authHandoff';
import { isAndroidCompanionMode, COMPANION_COPY } from '../lib/platformBilling';

const C = {
    deepest: '#0F0F10',
    bg: '#141415',
    card: '#19191B',
    raised: '#232325',
    border: 'rgba(237,237,237,0.08)',
    borderStrong: 'rgba(237,237,237,0.14)',
    text: '#EDEDED',
    sub: '#A1A1A6',
    muted: '#85858B',
    accent: '#FE7733',
    accentSoft: 'rgba(254,119,51,0.12)',
    accentBorder: 'rgba(254,119,51,0.36)',
    positive: '#4CC38A',
};

const MONO_FONT = Platform.select({
    web: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    default: undefined,
});

const WEB_TRANSITION = Platform.select({
    web: {
        transition:
            'background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms cubic-bezier(0.22, 1, 0.36, 1)',
    } as any,
    default: {},
});

const HERO_IMAGE_SOURCE =
    Platform.OS === 'web'
        ? { uri: '/paywall_hero.png' }
        : require('../../assets/paywall_hero.png');

const PRO_BENEFITS = [
    'LaserAI Vector Studio access (Credit Packs Separate)',
    'Unlimited true-shape sheet nesting',
    'Commercial DXF and SVG Design Vault',
    'PDF quotes and invoices with WhatsApp dispatch',
    'LightBurn, Ruida and xTool ready SVG/DXF export',
    'Laser presets, cost calculator and production tracker',
];

const STARTER_BENEFITS = [
    'Pay-as-you-go AI Credit Packs',
    'Commercial DXF and SVG Design Vault',
    'True-shape nesting (up to 25 parts)',
    'PDF quotes and material inventory',
    'Laser presets and production tracker',
];

const REFUND_SECTIONS = [
    {
        title: '1. No refunds on digital plans',
        body: 'All paid plans (Starter and Workshop Pro, Monthly and Annual) and AI Credit Packs grant instant access to digital software tools and downloadable commercial DXF/SVG files. Because digital resources are delivered immediately, all sales are final and non-refundable.',
    },
    {
        title: '2. Evaluate free before purchasing',
        body: '0Machine provides a Free Plan with the laser cost calculator, parametric CAD tools, and 3 sample design packs so you can evaluate the platform thoroughly before purchasing a paid plan.',
    },
    {
        title: '3. Cancel anytime to stop renewals',
        body: 'Subscriptions renew automatically unless cancelled. Cancel in one click anytime from Settings to stop future renewals. Your access continues through the end of the current paid billing period.',
    },
    {
        title: '4. Duplicate or erroneous charges',
        body: 'If you experience a verified duplicate charge or technical billing error, email support@0machine.com within 7 days of the charge with your account email and receipt so we can investigate and refund the erroneous charge.',
    },
];

export default function PaywallScreen() {
    const navigation = useNavigation();
    const { width } = useWindowDimensions();
    const isDesktop = width >= 768;

    const { createCheckoutSession, checkoutLoading, refetch, subscription } = useSubscription();
    const { gateways, selectedGateway, setSelectedGateway } = usePaymentGateways();

    const [intendedDefaults] = useState(() => consumeIntendedPlanSelection());
    const [cycle, setCycle] = useState<BillingCycle>(intendedDefaults.cycle || 'annual');
    const [selectedPlan, setSelectedPlan] = useState<'pro' | 'starter'>(
        intendedDefaults.plan || 'pro'
    );
    const [activeTab, setActiveTab] = useState<'plans' | 'refund'>('plans');
    const [acceptedRefundPolicy, setAcceptedRefundPolicy] = useState(false);
    const [policyError, setPolicyError] = useState(false);

    const [restoring, setRestoring] = useState(false);
    const [restoreStatus, setRestoreStatus] = useState<string | null>(null);

    const handleRestorePurchase = async () => {
        setRestoring(true);
        setRestoreStatus(null);
        try {
            await refetch();
            setRestoreStatus('Subscription restored');
            setTimeout(() => setRestoreStatus(null), 3000);
        } catch {
            setRestoreStatus('No active subscription found for this account');
            setTimeout(() => setRestoreStatus(null), 3000);
        } finally {
            setRestoring(false);
        }
    };

    const handleCheckout = () => {
        if (!acceptedRefundPolicy) {
            setPolicyError(true);
            return;
        }
        setPolicyError(false);
        createCheckoutSession(selectedPlan, cycle, selectedGateway);
    };

    if (isAndroidCompanionMode()) {
        const tierLabel =
            subscription.plan === 'pro'
                ? 'Workshop Pro account'
                : subscription.plan === 'starter'
                ? 'Starter account'
                : 'Free account';

        return (
            <SafeAreaView style={styles.safe}>
                <ResponsiveContainer padded={false}>
                    <View style={[styles.header, isDesktop && styles.headerDesktop]}>
                        <TouchableOpacity
                            style={styles.iconBtn}
                            onPress={() => navigation.goBack()}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityLabel="Close account plan"
                        >
                            <X color={C.sub} size={16} strokeWidth={1.5} />
                        </TouchableOpacity>
                        <Text style={styles.headerTitle}>Account plan</Text>
                        <TouchableOpacity
                            style={styles.textHeaderBtn}
                            onPress={handleRestorePurchase}
                            disabled={restoring}
                            activeOpacity={0.8}
                        >
                            {restoring ? (
                                <ActivityIndicator color={C.sub} size="small" />
                            ) : (
                                <Text style={styles.textHeaderBtnLabel}>Refresh</Text>
                            )}
                        </TouchableOpacity>
                    </View>

                    <ScrollView
                        contentContainerStyle={[
                            styles.scroll,
                            isDesktop && styles.scrollDesktop,
                            styles.companionScroll,
                        ]}
                        showsVerticalScrollIndicator={false}
                    >
                        <View style={styles.companionInner}>
                            <View style={styles.tierTag}>
                                <Text style={styles.tierTagText}>{tierLabel}</Text>
                            </View>
                            <Text style={styles.mainTitle}>Your 0Machine plan</Text>
                            <Text style={styles.subtitle}>{COMPANION_COPY.planSyncNote}</Text>

                            <View style={styles.companionCard}>
                                {[
                                    'Commercial Design Vault (DXF and SVG library)',
                                    'Laser cost calculator, quotes and invoices',
                                    'Materials, orders and production tracking',
                                    'LaserAI Studio access synced with your AI wallet',
                                ].map((item) => (
                                    <View key={item} style={styles.benefitRow}>
                                        <View style={styles.iconCol}>
                                            <Check color={C.positive} size={16} strokeWidth={1.5} />
                                        </View>
                                        <Text style={styles.benefitTextPrimary}>{item}</Text>
                                    </View>
                                ))}
                            </View>

                            {restoreStatus ? (
                                <Text style={styles.companionStatus}>{restoreStatus}</Text>
                            ) : null}

                            <TouchableOpacity
                                onPress={handleRestorePurchase}
                                disabled={restoring}
                                activeOpacity={0.85}
                                style={[
                                    styles.mainCtaBtn,
                                    restoring && styles.disabledCtaBtn,
                                ]}
                                accessibilityRole="button"
                                accessibilityLabel={COMPANION_COPY.refreshLabel}
                            >
                                {restoring ? (
                                    <ActivityIndicator color={C.deepest} size="small" />
                                ) : (
                                    <View style={styles.ctaBtnContent}>
                                        <RefreshCw color={C.deepest} size={16} strokeWidth={1.75} />
                                        <Text style={styles.mainCtaText}>
                                            {COMPANION_COPY.refreshLabel}
                                        </Text>
                                    </View>
                                )}
                            </TouchableOpacity>
                        </View>
                    </ScrollView>
                </ResponsiveContainer>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safe}>
            <ResponsiveContainer padded={false}>
                <View style={[styles.header, isDesktop && styles.headerDesktop]}>
                    <TouchableOpacity
                        style={styles.iconBtn}
                        onPress={() => navigation.goBack()}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel="Close paywall"
                    >
                        <X color={C.sub} size={16} strokeWidth={1.5} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Workshop plans</Text>
                    <TouchableOpacity
                        style={styles.textHeaderBtn}
                        onPress={handleRestorePurchase}
                        disabled={restoring}
                        activeOpacity={0.8}
                    >
                        {restoring ? (
                            <ActivityIndicator color={C.sub} size="small" />
                        ) : (
                            <Text style={styles.textHeaderBtnLabel}>Restore</Text>
                        )}
                    </TouchableOpacity>
                </View>

                <ScrollView
                    contentContainerStyle={[styles.scroll, isDesktop && styles.scrollDesktop]}
                    showsVerticalScrollIndicator={false}
                >
                    <View style={styles.innerMax}>
                        {/* View Tab Switcher (Plans vs Refund policy) */}
                        <View style={styles.pageTabRow}>
                            <View style={styles.pageTabWrap}>
                                <TouchableOpacity
                                    style={[
                                        styles.pageTabBtn,
                                        activeTab === 'plans' && styles.pageTabBtnActive,
                                    ]}
                                    onPress={() => setActiveTab('plans')}
                                    activeOpacity={0.85}
                                    accessibilityRole="tab"
                                    accessibilityState={{ selected: activeTab === 'plans' }}
                                >
                                    <Text
                                        style={[
                                            styles.pageTabText,
                                            activeTab === 'plans' && styles.pageTabTextActive,
                                        ]}
                                    >
                                        Plans
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[
                                        styles.pageTabBtn,
                                        activeTab === 'refund' && styles.pageTabBtnActive,
                                    ]}
                                    onPress={() => setActiveTab('refund')}
                                    activeOpacity={0.85}
                                    accessibilityRole="tab"
                                    accessibilityState={{ selected: activeTab === 'refund' }}
                                >
                                    <Text
                                        style={[
                                            styles.pageTabText,
                                            activeTab === 'refund' && styles.pageTabTextActive,
                                        ]}
                                    >
                                        Refund policy
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>

                        {activeTab === 'refund' ? (
                            <View style={styles.refundCard}>
                                <View style={styles.refundHeader}>
                                    <Text style={styles.eyebrow}>Digital sales policy</Text>
                                    <Text style={styles.refundTitle}>Refund policy</Text>
                                    <Text style={styles.refundSubtitle}>
                                        All 0Machine plans and design resources are digital and
                                        delivered immediately upon purchase
                                    </Text>
                                    <Text style={styles.refundMeta}>
                                        Last updated: January 2, 2027 · COOLDELO LABS LLC
                                    </Text>
                                </View>

                                <View style={styles.refundList}>
                                    {REFUND_SECTIONS.map((section) => (
                                        <View key={section.title} style={styles.refundItem}>
                                            <Text style={styles.refundItemTitle}>
                                                {section.title}
                                            </Text>
                                            <Text style={styles.refundItemBody}>
                                                {section.body}
                                            </Text>
                                        </View>
                                    ))}
                                </View>

                                <View style={styles.refundFooterRow}>
                                    <TouchableOpacity
                                        style={styles.backToPlansBtn}
                                        onPress={() => setActiveTab('plans')}
                                        activeOpacity={0.85}
                                        accessibilityRole="button"
                                    >
                                        <Text style={styles.backToPlansText}>Back to plans</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        ) : (
                            <>
                        {/* Hero visual blended into graphite page background */}
                        <View
                            style={[
                                styles.heroContainer,
                                isDesktop && styles.heroContainerDesktop,
                            ]}
                        >
                            <Image
                                source={HERO_IMAGE_SOURCE}
                                style={styles.heroImage}
                                resizeMode="cover"
                                accessibilityLabel="Laser-cut birch and walnut box beside a caliper on a dark honeycomb bed"
                            />
                            {Platform.OS === 'web' ? <View style={styles.heroFadeOverlay} /> : null}
                        </View>

                        {/* Heading */}
                        <View style={[styles.titleSection, isDesktop && styles.titleSectionDesktop]}>
                            <Text style={styles.eyebrow}>Workshop OS</Text>
                            <Text style={[styles.mainTitle, isDesktop && styles.mainTitleDesktop]}>
                                Run your laser workshop in one place
                            </Text>
                            <Text style={styles.subtitle}>
                                Nesting, job costing, commercial DXF and SVG files, and client
                                invoicing for CO2, diode, and fiber shops. AI Credit Packs are sold
                                separately.
                            </Text>
                        </View>

                        {/* Quiet Free vs Pro comparison strip */}
                        <View
                            style={[
                                styles.comparisonStrip,
                                isDesktop && styles.comparisonStripRow,
                            ]}
                        >
                            <View style={styles.comparisonCell}>
                                <Text style={styles.comparisonLabel}>Free plan</Text>
                                <Text style={styles.comparisonValue}>
                                    Calculators, CAD tools and 3 sample packs
                                </Text>
                            </View>
                            <View
                                style={[
                                    styles.comparisonDivider,
                                    isDesktop && styles.comparisonDividerVertical,
                                ]}
                            />
                            <View style={styles.comparisonCell}>
                                <Text style={[styles.comparisonLabel, styles.comparisonLabelPro]}>
                                    Workshop Pro
                                </Text>
                                <Text style={styles.comparisonValuePrimary}>
                                    Unlimited nesting, Design Vault and WhatsApp invoicing
                                </Text>
                            </View>
                        </View>

                        {/* Billing Cycle Segmented Control */}
                        <View style={styles.controlsRow}>
                            <View style={styles.cycleToggleWrap}>
                                <TouchableOpacity
                                    style={[
                                        styles.cycleBtn,
                                        cycle === 'monthly' && styles.activeCycleBtn,
                                    ]}
                                    onPress={() => setCycle('monthly')}
                                    activeOpacity={0.85}
                                >
                                    <Text
                                        style={[
                                            styles.cycleBtnText,
                                            cycle === 'monthly' && styles.activeCycleText,
                                        ]}
                                    >
                                        Monthly
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[
                                        styles.cycleBtn,
                                        cycle === 'annual' && styles.activeCycleBtn,
                                    ]}
                                    onPress={() => setCycle('annual')}
                                    activeOpacity={0.85}
                                >
                                    <Text
                                        style={[
                                            styles.cycleBtnText,
                                            cycle === 'annual' && styles.activeCycleText,
                                        ]}
                                    >
                                        Annual{' '}
                                        <Text style={styles.saveText}>Save 35%</Text>
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* Plan Selection Cards (side-by-side on desktop) */}
                        <View style={[styles.plansContainer, isDesktop && styles.plansRow]}>
                            {/* Workshop Pro */}
                            <TouchableOpacity
                                style={[
                                    styles.planCard,
                                    isDesktop && styles.planCardHalf,
                                    selectedPlan === 'pro' && styles.selectedPlanCard,
                                ]}
                                onPress={() => setSelectedPlan('pro')}
                                activeOpacity={0.9}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: selectedPlan === 'pro' }}
                            >
                                {selectedPlan === 'pro' ? <View style={styles.activeRail} /> : null}
                                <View style={styles.planHeaderTop}>
                                    <View style={styles.planTitleGroup}>
                                        <Text style={styles.planTitle}>Workshop Pro</Text>
                                        <Text style={styles.recommendedTag}>Recommended</Text>
                                    </View>
                                    <View
                                        style={[
                                            styles.radioOuter,
                                            selectedPlan === 'pro' && styles.radioOuterActive,
                                        ]}
                                    >
                                        {selectedPlan === 'pro' ? (
                                            <View style={styles.radioInner} />
                                        ) : null}
                                    </View>
                                </View>
                                <Text style={styles.planSubtext}>
                                    Full workshop OS and nesting engine
                                </Text>

                                <View style={styles.priceBlock}>
                                    <Text style={styles.priceNumber}>
                                        {cycle === 'annual' ? '$12.42' : '$19'}
                                    </Text>
                                    <Text style={styles.pricePeriod}>
                                        {cycle === 'annual' ? '/mo · $149/yr' : '/mo'}
                                    </Text>
                                </View>

                                <View style={styles.benefitList}>
                                    {PRO_BENEFITS.map((item) => (
                                        <BenefitRow
                                            key={item}
                                            text={item}
                                            active={selectedPlan === 'pro'}
                                        />
                                    ))}
                                </View>
                            </TouchableOpacity>

                            {/* Starter */}
                            <TouchableOpacity
                                style={[
                                    styles.planCard,
                                    isDesktop && styles.planCardHalf,
                                    selectedPlan === 'starter' && styles.selectedPlanCard,
                                ]}
                                onPress={() => setSelectedPlan('starter')}
                                activeOpacity={0.9}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: selectedPlan === 'starter' }}
                            >
                                {selectedPlan === 'starter' ? (
                                    <View style={styles.activeRail} />
                                ) : null}
                                <View style={styles.planHeaderTop}>
                                    <View style={styles.planTitleGroup}>
                                        <Text style={styles.planTitle}>Starter</Text>
                                    </View>
                                    <View
                                        style={[
                                            styles.radioOuter,
                                            selectedPlan === 'starter' && styles.radioOuterActive,
                                        ]}
                                    >
                                        {selectedPlan === 'starter' ? (
                                            <View style={styles.radioInner} />
                                        ) : null}
                                    </View>
                                </View>
                                <Text style={styles.planSubtext}>
                                    Essential tools for solo makers
                                </Text>

                                <View style={styles.priceBlock}>
                                    <Text style={styles.priceNumber}>
                                        {cycle === 'annual' ? '$4.92' : '$9'}
                                    </Text>
                                    <Text style={styles.pricePeriod}>
                                        {cycle === 'annual' ? '/mo · $59/yr' : '/mo'}
                                    </Text>
                                </View>

                                <View style={styles.benefitList}>
                                    {STARTER_BENEFITS.map((item) => (
                                        <BenefitRow
                                            key={item}
                                            text={item}
                                            active={selectedPlan === 'starter'}
                                        />
                                    ))}
                                </View>
                            </TouchableOpacity>
                        </View>

                        {/* Terms & Promo Code Note */}
                        <View style={styles.metaNoteCard}>
                            <Text style={styles.termsText}>
                                Commercial resale license is included for physical laser-cut
                                products. Subscriptions activate immediately and AI Vector Studio
                                uses separate pay-as-you-go Credit Packs.
                            </Text>
                            <View style={styles.promoInline}>
                                <Tag color={C.muted} size={16} strokeWidth={1.5} />
                                <Text style={styles.promoInlineText}>
                                    Promo codes apply at Stripe checkout
                                </Text>
                            </View>
                        </View>

                        <PaymentGatewaySelector
                            gateways={gateways}
                            selectedGateway={selectedGateway}
                            onSelect={setSelectedGateway}
                        />

                        {restoreStatus ? (
                            <View style={styles.restoreStatusBanner}>
                                <Text style={styles.restoreStatusText}>{restoreStatus}</Text>
                            </View>
                        ) : null}
                            </>
                        )}

                        {/* Spacer for sticky footer */}
                        <View style={{ height: 184 }} />
                    </View>
                </ScrollView>

                {/* Quiet Sticky Footer */}
                <View style={styles.stickyCtaContainer}>
                    <View style={styles.stickyCtaInner}>
                        {/* Required Refund Policy acceptance checkbox */}
                        <View style={styles.consentWrap}>
                            <View style={styles.consentRow}>
                                <TouchableOpacity
                                    style={[
                                        styles.checkboxBox,
                                        acceptedRefundPolicy && styles.checkboxBoxChecked,
                                        policyError &&
                                            !acceptedRefundPolicy &&
                                            styles.checkboxBoxError,
                                    ]}
                                    onPress={() => {
                                        const next = !acceptedRefundPolicy;
                                        setAcceptedRefundPolicy(next);
                                        if (next) setPolicyError(false);
                                    }}
                                    activeOpacity={0.8}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    accessibilityRole="checkbox"
                                    accessibilityState={{ checked: acceptedRefundPolicy }}
                                    accessibilityLabel="Accept Refund Policy"
                                >
                                    {acceptedRefundPolicy ? (
                                        <Check color={C.deepest} size={12} strokeWidth={2.5} />
                                    ) : null}
                                </TouchableOpacity>

                                <Text style={styles.consentText}>
                                    I agree to the{' '}
                                    <Text
                                        style={styles.consentLink}
                                        onPress={() => setActiveTab('refund')}
                                    >
                                        Refund policy
                                    </Text>
                                    {' — digital plans activate immediately and are non-refundable (cancel anytime).'}
                                </Text>
                            </View>
                            {policyError && !acceptedRefundPolicy ? (
                                <Text style={styles.policyErrorText}>
                                    Please confirm the refund policy before continuing
                                </Text>
                            ) : null}
                        </View>

                        <TouchableOpacity
                            style={[
                                styles.mainCtaBtn,
                                (!acceptedRefundPolicy || checkoutLoading) &&
                                    styles.disabledCtaBtn,
                            ]}
                            onPress={handleCheckout}
                            disabled={checkoutLoading}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: !acceptedRefundPolicy || checkoutLoading }}
                        >
                            {checkoutLoading ? (
                                <ActivityIndicator color={C.deepest} size="small" />
                            ) : (
                                <View style={styles.ctaBtnContent}>
                                    <Text style={styles.mainCtaText}>
                                        {selectedPlan === 'pro'
                                            ? 'Continue with Workshop Pro'
                                            : 'Continue with Starter'}
                                    </Text>
                                    <ChevronRight color={C.deepest} size={16} strokeWidth={1.75} />
                                </View>
                            )}
                        </TouchableOpacity>

                        <View style={styles.footerMetaRow}>
                            <View style={styles.footerTrustItem}>
                                <ShieldCheck color={C.muted} size={14} strokeWidth={1.5} />
                                <Text style={styles.footerMetaText}>
                                    All digital sales are final · Cancel anytime in Settings ·
                                    Secured by Stripe
                                </Text>
                            </View>
                            <TouchableOpacity
                                onPress={() => navigation.goBack()}
                                activeOpacity={0.75}
                                style={styles.freeLinkBtn}
                            >
                                <Text style={styles.freeOptionText}>Keep free plan</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </ResponsiveContainer>
        </SafeAreaView>
    );
}

function BenefitRow({ text, active }: { text: string; active?: boolean }) {
    return (
        <View style={styles.benefitRow}>
            <View style={styles.iconCol}>
                <Check
                    color={active ? C.accent : C.muted}
                    size={16}
                    strokeWidth={1.5}
                />
            </View>
            <Text style={[styles.benefitText, active && styles.benefitTextPrimary]}>
                {text}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: C.bg,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        height: 56,
        borderBottomWidth: 1,
        borderBottomColor: C.border,
        backgroundColor: C.deepest,
    },
    headerDesktop: {
        paddingHorizontal: 24,
    },
    iconBtn: {
        width: 36,
        height: 36,
        borderRadius: 8,
        backgroundColor: C.card,
        borderWidth: 1,
        borderColor: C.border,
        justifyContent: 'center',
        alignItems: 'center',
        ...WEB_TRANSITION,
    },
    headerTitle: {
        fontSize: 15,
        fontWeight: '500',
        color: C.text,
    },
    textHeaderBtn: {
        height: 36,
        paddingHorizontal: 12,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
    },
    textHeaderBtnLabel: {
        fontSize: 13,
        fontWeight: '500',
        color: C.sub,
    },
    scroll: {
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 24,
    },
    scrollDesktop: {
        paddingHorizontal: 24,
        paddingTop: 24,
    },
    innerMax: {
        width: '100%',
        maxWidth: 820,
        alignSelf: 'center',
    },

    /* Page View Tabs */
    pageTabRow: {
        marginBottom: 16,
        alignItems: 'flex-start',
    },
    pageTabWrap: {
        flexDirection: 'row',
        backgroundColor: C.deepest,
        borderRadius: 12,
        padding: 4,
        borderWidth: 1,
        borderColor: C.border,
        gap: 4,
    },
    pageTabBtn: {
        height: 36,
        paddingHorizontal: 16,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'transparent',
        ...WEB_TRANSITION,
    },
    pageTabBtnActive: {
        backgroundColor: C.raised,
        borderColor: C.borderStrong,
    },
    pageTabText: {
        fontSize: 13,
        fontWeight: '500',
        color: C.muted,
    },
    pageTabTextActive: {
        color: C.text,
    },

    /* Refund Policy Tab View */
    refundCard: {
        backgroundColor: C.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: C.border,
        padding: 20,
        gap: 20,
    },
    refundHeader: {
        gap: 8,
        paddingBottom: 16,
        borderBottomWidth: 1,
        borderBottomColor: C.border,
    },
    refundTitle: {
        fontSize: 24,
        lineHeight: 28,
        fontWeight: '500',
        color: C.text,
        letterSpacing: -0.3,
    },
    refundSubtitle: {
        fontSize: 14,
        lineHeight: 20,
        fontWeight: '400',
        color: C.sub,
    },
    refundMeta: {
        fontSize: 12,
        fontWeight: '400',
        color: C.muted,
        fontFamily: MONO_FONT,
    },
    refundList: {
        gap: 16,
    },
    refundItem: {
        gap: 4,
    },
    refundItemTitle: {
        fontSize: 14,
        fontWeight: '500',
        color: C.text,
    },
    refundItemBody: {
        fontSize: 13,
        lineHeight: 20,
        fontWeight: '400',
        color: C.sub,
    },
    refundFooterRow: {
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: C.border,
        alignItems: 'flex-start',
    },
    backToPlansBtn: {
        height: 36,
        paddingHorizontal: 16,
        borderRadius: 8,
        backgroundColor: C.raised,
        borderWidth: 1,
        borderColor: C.borderStrong,
        justifyContent: 'center',
        alignItems: 'center',
    },
    backToPlansText: {
        fontSize: 13,
        fontWeight: '500',
        color: C.text,
    },

    /* Refund Policy Consent Checkbox */
    consentWrap: {
        gap: 6,
    },
    consentRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
    },
    checkboxBox: {
        width: 18,
        height: 18,
        borderRadius: 4,
        borderWidth: 1.5,
        borderColor: C.muted,
        backgroundColor: C.deepest,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 1,
    },
    checkboxBoxChecked: {
        backgroundColor: C.accent,
        borderColor: C.accent,
    },
    checkboxBoxError: {
        borderColor: C.accent,
        backgroundColor: C.accentSoft,
    },
    consentText: {
        flex: 1,
        fontSize: 12,
        lineHeight: 18,
        fontWeight: '400',
        color: C.sub,
    },
    consentLink: {
        color: C.accent,
        fontWeight: '500',
        textDecorationLine: 'underline',
    },
    policyErrorText: {
        fontSize: 12,
        fontWeight: '500',
        color: C.accent,
        marginLeft: 28,
    },

    /* Companion Mode */
    companionScroll: {
        flexGrow: 1,
        justifyContent: 'center',
    },
    companionInner: {
        width: '100%',
        maxWidth: 480,
        alignSelf: 'center',
        gap: 16,
    },
    tierTag: {
        alignSelf: 'flex-start',
        paddingHorizontal: 12,
        paddingVertical: 4,
        borderRadius: 6,
        backgroundColor: C.accentSoft,
        borderWidth: 1,
        borderColor: C.accentBorder,
    },
    tierTagText: {
        color: C.accent,
        fontSize: 12,
        fontWeight: '500',
    },
    companionCard: {
        backgroundColor: C.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: C.border,
        padding: 20,
        gap: 12,
    },
    companionStatus: {
        color: C.positive,
        fontSize: 13,
        fontWeight: '400',
    },

    /* Hero Image */
    heroContainer: {
        width: '100%',
        height: 180,
        borderRadius: 12,
        overflow: 'hidden',
        backgroundColor: C.deepest,
        borderWidth: 1,
        borderColor: C.border,
        marginBottom: 20,
        position: 'relative',
    },
    heroContainerDesktop: {
        height: 220,
        marginBottom: 24,
    },
    heroImage: {
        width: '100%',
        height: '100%',
    },
    heroFadeOverlay: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: 72,
        ...Platform.select({
            web: {
                backgroundImage: 'linear-gradient(to bottom, rgba(20,20,21,0) 0%, #141415 100%)',
                pointerEvents: 'none',
            } as any,
            default: {},
        }),
    },

    /* Title */
    titleSection: {
        marginBottom: 20,
        gap: 8,
    },
    titleSectionDesktop: {
        marginBottom: 24,
    },
    eyebrow: {
        fontSize: 13,
        fontWeight: '500',
        color: C.accent,
    },
    mainTitle: {
        fontSize: 28,
        fontWeight: '500',
        color: C.text,
        lineHeight: 32,
        letterSpacing: -0.4,
    },
    mainTitleDesktop: {
        fontSize: 32,
        lineHeight: 36,
    },
    subtitle: {
        fontSize: 15,
        fontWeight: '400',
        color: C.sub,
        lineHeight: 22,
        maxWidth: 620,
    },

    /* Free vs Pro strip */
    comparisonStrip: {
        backgroundColor: C.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: C.border,
        padding: 16,
        gap: 12,
        marginBottom: 20,
    },
    comparisonStripRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 20,
    },
    comparisonCell: {
        flex: 1,
        gap: 4,
    },
    comparisonDivider: {
        height: 1,
        backgroundColor: C.border,
    },
    comparisonDividerVertical: {
        width: 1,
        height: 36,
    },
    comparisonLabel: {
        fontSize: 12,
        fontWeight: '500',
        color: C.muted,
    },
    comparisonLabelPro: {
        color: C.accent,
    },
    comparisonValue: {
        fontSize: 13,
        fontWeight: '400',
        color: C.sub,
        lineHeight: 20,
    },
    comparisonValuePrimary: {
        fontSize: 13,
        fontWeight: '400',
        color: C.text,
        lineHeight: 20,
    },

    /* Billing Cycle Toggle */
    controlsRow: {
        marginBottom: 16,
        alignItems: 'flex-start',
    },
    cycleToggleWrap: {
        flexDirection: 'row',
        width: '100%',
        maxWidth: 320,
        backgroundColor: C.deepest,
        borderRadius: 12,
        padding: 4,
        borderWidth: 1,
        borderColor: C.border,
        gap: 4,
    },
    cycleBtn: {
        flex: 1,
        height: 36,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: 'transparent',
        ...WEB_TRANSITION,
    },
    activeCycleBtn: {
        backgroundColor: C.raised,
        borderColor: C.borderStrong,
    },
    cycleBtnText: {
        fontSize: 13,
        fontWeight: '500',
        color: C.muted,
    },
    activeCycleText: {
        color: C.text,
    },
    saveText: {
        color: C.accent,
        fontWeight: '500',
    },

    /* Plans */
    plansContainer: {
        gap: 16,
        marginBottom: 20,
    },
    plansRow: {
        flexDirection: 'row',
        alignItems: 'stretch',
    },
    planCard: {
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: C.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: C.border,
        padding: 20,
        ...WEB_TRANSITION,
    },
    planCardHalf: {
        flex: 1,
    },
    selectedPlanCard: {
        backgroundColor: C.raised,
        borderColor: C.borderStrong,
    },
    activeRail: {
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        width: 2,
        backgroundColor: C.accent,
    },
    planHeaderTop: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 4,
    },
    planTitleGroup: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
    },
    planTitle: {
        fontSize: 18,
        fontWeight: '500',
        color: C.text,
    },
    recommendedTag: {
        fontSize: 12,
        fontWeight: '500',
        color: C.accent,
    },
    radioOuter: {
        width: 16,
        height: 16,
        borderRadius: 8,
        borderWidth: 1.5,
        borderColor: C.borderStrong,
        justifyContent: 'center',
        alignItems: 'center',
    },
    radioOuterActive: {
        borderColor: C.accent,
    },
    radioInner: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: C.accent,
    },
    planSubtext: {
        fontSize: 13,
        fontWeight: '400',
        color: C.sub,
        marginBottom: 16,
    },
    priceBlock: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: 8,
        marginBottom: 20,
        paddingBottom: 16,
        borderBottomWidth: 1,
        borderBottomColor: C.border,
    },
    priceNumber: {
        fontSize: 32,
        lineHeight: 36,
        fontWeight: '500',
        color: C.text,
        fontFamily: MONO_FONT,
        fontVariant: ['tabular-nums'],
    },
    pricePeriod: {
        fontSize: 13,
        fontWeight: '400',
        color: C.muted,
        fontFamily: MONO_FONT,
        fontVariant: ['tabular-nums'],
    },
    benefitList: {
        gap: 12,
    },
    benefitRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
    },
    iconCol: {
        width: 16,
        height: 20,
        justifyContent: 'center',
        alignItems: 'center',
    },
    benefitText: {
        flex: 1,
        fontSize: 14,
        lineHeight: 20,
        fontWeight: '400',
        color: C.sub,
    },
    benefitTextPrimary: {
        color: C.text,
    },

    /* Terms & Promo */
    metaNoteCard: {
        backgroundColor: C.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: C.border,
        padding: 16,
        gap: 12,
        marginBottom: 16,
    },
    termsText: {
        fontSize: 13,
        lineHeight: 20,
        fontWeight: '400',
        color: C.sub,
    },
    promoInline: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: C.border,
    },
    promoInlineText: {
        fontSize: 13,
        fontWeight: '400',
        color: C.muted,
    },

    restoreStatusBanner: {
        backgroundColor: C.card,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: C.border,
        paddingHorizontal: 16,
        paddingVertical: 12,
        marginTop: 12,
    },
    restoreStatusText: {
        fontSize: 13,
        fontWeight: '400',
        color: C.text,
        textAlign: 'center',
    },

    /* Sticky Footer */
    stickyCtaContainer: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: 'rgba(15,15,16,0.94)',
        borderTopWidth: 1,
        borderTopColor: C.border,
        paddingHorizontal: 20,
        paddingTop: 12,
        paddingBottom: Platform.OS === 'ios' ? 24 : 16,
        ...Platform.select({
            web: {
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
            } as any,
        }),
    },
    stickyCtaInner: {
        width: '100%',
        maxWidth: 820,
        alignSelf: 'center',
        gap: 12,
    },
    mainCtaBtn: {
        width: '100%',
        height: 48,
        backgroundColor: C.accent,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
        ...WEB_TRANSITION,
    },
    disabledCtaBtn: {
        opacity: 0.55,
    },
    ctaBtnContent: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    mainCtaText: {
        color: C.deepest,
        fontSize: 15,
        fontWeight: '600',
    },
    footerMetaRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
    },
    footerTrustItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        flexShrink: 1,
    },
    footerMetaText: {
        fontSize: 12,
        fontWeight: '400',
        color: C.muted,
        lineHeight: 16,
    },
    freeLinkBtn: {
        paddingVertical: 4,
    },
    freeOptionText: {
        fontSize: 13,
        fontWeight: '500',
        color: C.sub,
    },
});
