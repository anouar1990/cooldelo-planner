import React, { useState, useMemo, useEffect } from 'react';
import {
    View, Text, StyleSheet, SafeAreaView, ScrollView,
    TouchableOpacity, TextInput, Platform, Linking, useWindowDimensions,
} from 'react-native';
import { Grid, RotateCcw, Info, Lock, Zap, Check, AlertCircle } from 'lucide-react-native';
import { useSubscription, STARTER_NESTING_MAX_PARTS } from '../hooks/useSubscription';
import { validateNestingPartCount } from '../lib/entitlements';
import { useLanguage } from '../context/LanguageContext';
import { ProUpgradeModal } from '../components/ProUpgradeModal';
import { DesktopRecommendedView } from '../components/DesktopRecommendedView';
import { ResponsiveContainer } from '../components/ResponsiveContainer';
import { trackEvent } from '../lib/analytics';
import { calculateNestingScore, Sheet as NestSheet, Part as NestPart } from '../nest';

const C = {
    bg: '#09090B', surface: '#131316', surface2: '#18181D',
    border: 'rgba(255,255,255,0.07)', primary: '#FE7733',
    neon: '#B1FA63',
    green: '#10B981', amber: '#F59E0B', red: '#EF4444', blue: '#3B82F6',
    text: '#FFFFFF', sub: '#A1A1AA', dim: '#71717A',
};

function n(v: string) { return Math.max(0, parseFloat(v) || 0); }

const PRESETS = [
    { label: '600×400 mm', sw: '600', sh: '400' },
    { label: '1200×600 mm', sw: '1200', sh: '600' },
    { label: 'A4 (297×210)', sw: '297', sh: '210' },
    { label: 'A3 (420×297)', sw: '420', sh: '297' },
];

export default function NestingEstimatorScreen() {
    const { subscription, isPro, canAccessFeature } = useSubscription();
    const { t } = useLanguage();
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    // Inputs
    const [sheetW, setSheetW] = useState('600');
    const [sheetH, setSheetH] = useState('400');
    const [partW, setPartW] = useState('80');
    const [partH, setPartH] = useState('80');
    const [partQty, setPartQty] = useState('24');
    const [spacing, setSpacing] = useState('2');
    const [sheetCost, setSheetCost] = useState('15');
    const [partSellPrice, setPartSellPrice] = useState('3.50');
    const [allowRotation, setAllowRotation] = useState(true);

    const [showProModal, setShowProModal] = useState(false);
    const [bypassDesktopNotice, setBypassDesktopNotice] = useState(false);

    const canUseNesting = canAccessFeature('nesting');
    const isStarterTier = subscription.plan === 'starter';
    const qtyValidation = useMemo(
        () => validateNestingPartCount(subscription.plan, partQty),
        [subscription.plan, partQty]
    );

    useEffect(() => {
        trackEvent('pro_feature_viewed', { feature: 'nesting' });
    }, []);

    const result = useMemo(() => {
        const sw = n(sheetW);
        const sh = n(sheetH);
        const pw = n(partW);
        const ph = n(partH);
        const sp = n(spacing);
        if (!qtyValidation.valid || qtyValidation.normalizedQty === null) return null;
        const qty = qtyValidation.normalizedQty;
        const cost = n(sheetCost);
        const sellPrice = n(partSellPrice);

        if (sw <= 0 || sh <= 0 || pw <= 0 || ph <= 0) return null;

        // Grid calculation
        const colsN = Math.floor((sw + sp) / (pw + sp));
        const rowsN = Math.floor((sh + sp) / (ph + sp));
        const perSheetNormal = colsN * rowsN;

        const colsR = Math.floor((sw + sp) / (ph + sp));
        const rowsR = Math.floor((sh + sp) / (pw + sp));
        const perSheetRotated = colsR * rowsR;

        let bestPerSheet = perSheetNormal;
        let cols = colsN;
        let rows = rowsN;
        let rotated = false;

        if (allowRotation && perSheetRotated > perSheetNormal) {
            bestPerSheet = perSheetRotated;
            cols = colsR;
            rows = rowsR;
            rotated = true;
        }

        if (bestPerSheet <= 0) return null;

        const sheetsNeeded = Math.ceil(qty / bestPerSheet);
        const totalSheetCost = sheetsNeeded * cost;
        const costPerPart = totalSheetCost / qty;
        const totalRevenue = qty * sellPrice;
        const totalProfit = totalRevenue - totalSheetCost;

        const partArea = pw * ph;
        const sheetArea = sw * sh;
        const totalPartArea = qty * partArea;
        const totalSheetArea = sheetsNeeded * sheetArea;
        const usagePct = Math.min(100, (totalPartArea / totalSheetArea) * 100);
        const wastePct = Math.max(0, 100 - usagePct);

        // Core Engine Scoring Integration
        const engineSheet: NestSheet = {
            id: 'nest_sheet_estimate',
            name: `${sw}x${sh}mm`,
            width: sw,
            height: sh,
            margin: Math.min(sp, 5),
            spacing: sp,
            materialPricePerSheet: cost
        };
        const samplePart: NestPart = {
            id: 'part_estimate',
            sourceFileName: 'estimator.svg',
            name: `${pw}x${ph}mm`,
            geometry: {
                contours: [[
                    { x: 0, y: 0 }, { x: pw, y: 0 }, { x: pw, y: ph }, { x: 0, y: ph }, { x: 0, y: 0 }
                ]],
                holes: [],
                bounds: { minX: 0, minY: 0, maxX: pw, maxY: ph, width: pw, height: ph },
                area: partArea
            },
            quantity: Math.min(qty, bestPerSheet),
            width: pw,
            height: ph,
            area: partArea,
            position: { x: engineSheet.margin, y: engineSheet.margin },
            rotation: rotated ? 90 : 0,
            locked: false,
            selected: false
        };
        const engineScore = calculateNestingScore([samplePart], engineSheet);

        return {
            perSheet: bestPerSheet, cols, rows, rotated,
            sheetsNeeded, totalSheetCost, costPerPart,
            totalRevenue, totalProfit,
            usagePct: Number(usagePct.toFixed(1)),
            wastePct: Number(wastePct.toFixed(1)),
            engineScore: engineScore.score,
            usableSheetAreaMm2: engineScore.sheetUsableAreaMm2
        };
    }, [sheetW, sheetH, partW, partH, qtyValidation, spacing, sheetCost, partSellPrice, allowRotation]);

    const handleCalculateAction = () => {
        if (!canUseNesting || qtyValidation.reason === 'starter_limit_exceeded') {
            setShowProModal(true);
        }
    };

    const handleLaunchNestStudio = () => {
        if (!canUseNesting) {
            setShowProModal(true);
            return;
        }
        if (!qtyValidation.valid || qtyValidation.normalizedQty === null) {
            return;
        }
        if (qtyValidation.reason === 'starter_limit_exceeded') {
            setShowProModal(true);
            return;
        }
        const nestUrl = `/nest/index.html?sw=${sheetW}&sh=${sheetH}&sp=${spacing}&pw=${partW}&ph=${partH}&qty=${qtyValidation.normalizedQty}`;
        if (Platform.OS === 'web') {
            window.open(nestUrl, '_blank');
        } else {
            Linking.openURL('https://app.0machine.com' + nestUrl);
        }
    };

    if (isMobile && !bypassDesktopNotice) {
        return (
            <SafeAreaView style={styles.safe}>
                <DesktopRecommendedView
                    toolName="Nesting Estimator & Sheet Optimizer"
                    category="CAD / CAM SHEET PACKING"
                    description="True-shape multi-part nesting, sheet layouts, and kerf gap optimization require a large PC display and mouse controls for production precision."
                    benefits={[
                        'Multi-sheet visual packing with rotation & kerf',
                        'Real-time material usage % and waste optimization',
                        'Precision mouse-based part arrangement and margins',
                        'Direct export to laser machine bed dimensions',
                    ]}
                    onContinueAnyway={() => setBypassDesktopNotice(true)}
                />
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safe}>
            <ResponsiveContainer padded={false} horizontalInset>
            {/* Header */}
            <View style={styles.header}>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">{t('nest_title')}</Text>
                    <Text style={styles.subtitle} numberOfLines={1}>{t('nest_subtitle')}</Text>
                </View>
                {!isPro && (
                    <View style={[styles.tierBadge, isStarterTier && styles.tierBadgeStarter]}>
                        {!canUseNesting && <Lock size={12} color={C.primary} />}
                        <Text style={[styles.tierBadgeText, isStarterTier && { color: C.neon }]}>
                            {isStarterTier
                                ? `STARTER (${STARTER_NESTING_MAX_PARTS} PARTS MAX)`
                                : 'FREE (PREVIEW)'}
                        </Text>
                    </View>
                )}
            </View>

            <ScrollView contentContainerStyle={styles.scroll}>
                {/* 0machine Autonomous CAD/CAM Nesting & LaserAI Launcher */}
                <TouchableOpacity 
                    style={styles.camNestingCard}
                    onPress={handleLaunchNestStudio}
                    activeOpacity={0.85}
                >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                            <View style={styles.camIconBox}>
                                <Zap size={20} color="#FE7733" fill="#FE7733" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <Text style={styles.camTitle}>True-Shape CAM Nesting</Text>
                                    <View style={styles.camBadge}><Text style={styles.camBadgeText}>SVG, DXF & AI</Text></View>
                                </View>
                                <Text style={styles.camSubtitle}>
                                    Multi-part DXF/SVG nesting & common-line cut optimization.
                                </Text>
                            </View>
                        </View>
                        <View style={styles.camActionBtn}>
                            <Text style={styles.camActionBtnText}>Open Studio ↗</Text>
                        </View>
                    </View>
                </TouchableOpacity>
                {/* Upgrade / Limit Notification Banner */}
                {!canUseNesting && (
                    <TouchableOpacity style={styles.upgradeBanner} onPress={() => setShowProModal(true)}>
                        <Zap color={C.primary} size={18} fill={C.primary} />
                        <View style={{ flex: 1 }}>
                            <Text style={styles.bannerTitle}>Unlock True-Shape Nesting Optimization</Text>
                            <Text style={styles.bannerDesc}>
                                Preview mode. Upgrade to Starter ($9/mo, up to 25 parts) or Workshop Pro ($19/mo, unlimited).
                            </Text>
                        </View>
                        <Text style={styles.bannerCTA}>Upgrade →</Text>
                    </TouchableOpacity>
                )}
                {isStarterTier && qtyValidation.reason === 'starter_limit_exceeded' && (
                    <TouchableOpacity style={styles.upgradeBanner} onPress={() => setShowProModal(true)}>
                        <AlertCircle color={C.primary} size={18} />
                        <View style={{ flex: 1 }}>
                            <Text style={styles.bannerTitle}>Starter 25-Part Nesting Limit Reached</Text>
                            <Text style={styles.bannerDesc}>
                                {qtyValidation.message}
                            </Text>
                        </View>
                        <Text style={styles.bannerCTA}>Upgrade Pro →</Text>
                    </TouchableOpacity>
                )}

                {/* Presets */}
                <Text style={styles.sectionLabel}>Quick Sheet Sizes</Text>
                <View style={styles.presetsRow}>
                    {PRESETS.map((p, idx) => (
                        <TouchableOpacity key={idx} style={styles.presetChip} onPress={() => { setSheetW(p.sw); setSheetH(p.sh); }}>
                            <Text style={styles.presetText}>{p.label}</Text>
                        </TouchableOpacity>
                    ))}
                </View>

                {/* Form inputs */}
                <View style={styles.formGrid}>
                    <View style={styles.card}>
                        <Text style={styles.cardTitle}>Sheet Dimensions</Text>
                        <View style={styles.row}>
                            <View style={styles.inputWrap}>
                                <Text style={styles.label}>Width (mm)</Text>
                                <TextInput style={styles.input} value={sheetW} onChangeText={setSheetW} keyboardType="numeric" />
                            </View>
                            <View style={styles.inputWrap}>
                                <Text style={styles.label}>Height (mm)</Text>
                                <TextInput style={styles.input} value={sheetH} onChangeText={setSheetH} keyboardType="numeric" />
                            </View>
                        </View>
                        <View style={styles.row}>
                            <View style={styles.inputWrap}>
                                <Text style={styles.label}>Sheet Cost ($)</Text>
                                <TextInput style={styles.input} value={sheetCost} onChangeText={setSheetCost} keyboardType="decimal-pad" />
                            </View>
                            <View style={styles.inputWrap}>
                                <Text style={styles.label}>Part Spacing (mm)</Text>
                                <TextInput style={styles.input} value={spacing} onChangeText={setSpacing} keyboardType="decimal-pad" />
                            </View>
                        </View>
                    </View>

                    <View style={styles.card}>
                        <Text style={styles.cardTitle}>Part Details</Text>
                        <View style={styles.row}>
                            <View style={styles.inputWrap}>
                                <Text style={styles.label}>Part Width (mm)</Text>
                                <TextInput style={styles.input} value={partW} onChangeText={setPartW} keyboardType="numeric" />
                            </View>
                            <View style={styles.inputWrap}>
                                <Text style={styles.label}>Part Height (mm)</Text>
                                <TextInput style={styles.input} value={partH} onChangeText={setPartH} keyboardType="numeric" />
                            </View>
                        </View>
                        <View style={styles.row}>
                            <View style={styles.inputWrap}>
                                <Text style={styles.label}>
                                    Target Quantity{isStarterTier ? ` (Max ${STARTER_NESTING_MAX_PARTS})` : ''}
                                </Text>
                                <TextInput
                                    style={[
                                        styles.input,
                                        (!qtyValidation.valid || qtyValidation.reason === 'starter_limit_exceeded') && styles.inputError,
                                    ]}
                                    value={partQty}
                                    onChangeText={setPartQty}
                                    keyboardType="number-pad"
                                />
                                {!qtyValidation.valid && (
                                    <Text style={styles.inputErrorText}>{qtyValidation.message}</Text>
                                )}
                            </View>
                            <View style={styles.inputWrap}>
                                <Text style={styles.label}>Retail Sell / Part ($)</Text>
                                <TextInput style={styles.input} value={partSellPrice} onChangeText={setPartSellPrice} keyboardType="decimal-pad" />
                            </View>
                        </View>
                    </View>
                </View>

                {/* Calculation Results Card */}
                {result && qtyValidation.allowed && (
                    <View style={styles.resultsCard}>
                        <Text style={styles.resultsTitle}>Layout & Financial Metrics</Text>
                        <View style={styles.metricsGrid}>
                            <MetricBox label="Parts per Sheet" value={`${result.perSheet}`} color={C.primary} />
                            <MetricBox label="Sheets Needed" value={`${result.sheetsNeeded}`} color={C.blue} />
                            <MetricBox label="Material Usage %" value={`${result.usagePct.toFixed(1)}%`} color={C.neon} bold />
                            <MetricBox label="Material Waste %" value={`${result.wastePct.toFixed(1)}%`} color={C.amber} />
                            <MetricBox label="Cost / Part" value={`$${result.costPerPart.toFixed(2)}`} color={C.text} />
                            <MetricBox label="Total Material Cost" value={`$${result.totalSheetCost.toFixed(2)}`} color={C.text} />
                            <MetricBox label="Est. Net Profit" value={`$${result.totalProfit.toFixed(2)}`} color={C.green} bold />
                        </View>
                    </View>
                )}
                {result && !qtyValidation.allowed && (
                    <View style={styles.resultsCard}>
                        <Text style={styles.resultsTitle}>
                            {qtyValidation.reason === 'starter_limit_exceeded'
                                ? `Starter Limit Exceeded (${qtyValidation.normalizedQty}/${STARTER_NESTING_MAX_PARTS} Parts)`
                                : 'Nesting Layout Preview Locked'}
                        </Text>
                        <Text style={styles.bannerDesc}>{qtyValidation.message}</Text>
                        <TouchableOpacity style={styles.lockOverlayBtn} onPress={handleCalculateAction}>
                            <Lock color="#FFF" size={16} />
                            <Text style={styles.lockOverlayText}>
                                {qtyValidation.reason === 'starter_limit_exceeded'
                                    ? 'Upgrade to Workshop Pro for Unlimited Nesting'
                                    : 'Unlock Nesting Optimization'}
                            </Text>
                        </TouchableOpacity>
                    </View>
                )}
            </ScrollView>
            </ResponsiveContainer>

            <ProUpgradeModal
                visible={showProModal}
                onClose={() => setShowProModal(false)}
                featureName="Production Nesting Calculator"
                actionTitle={
                    qtyValidation.reason === 'starter_limit_exceeded'
                        ? 'Upgrade to Workshop Pro for Unlimited Parts'
                        : 'Unlock Nesting Optimization'
                }
                description={
                    qtyValidation.reason === 'starter_limit_exceeded'
                        ? qtyValidation.message
                        : 'Upgrade to Starter ($9/mo, up to 25 parts) or Workshop Pro ($19/mo, unlimited parts) to calculate production nesting and optimize sheet yields.'
                }
            />
        </SafeAreaView>
    );
}

function MetricBox({ label, value, color, bold }: { label: string; value: string; color: string; bold?: boolean }) {
    return (
        <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>{label}</Text>
            <Text style={[styles.metricValue, { color }, bold && { fontSize: 20, fontWeight: '900' }]}>{value}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.bg },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 10, flexWrap: 'wrap' },
    title: { fontSize: 18, fontWeight: '800', color: C.text, flexShrink: 1 },
    subtitle: { fontSize: 12, color: C.sub, marginTop: 2 },
    tierBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.primary + '15', borderWidth: 1, borderColor: C.primary + '40', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, alignSelf: 'flex-start' },
    tierBadgeStarter: { backgroundColor: C.neon + '15', borderColor: C.neon + '50' },
    tierBadgeText: { fontSize: 10, fontWeight: '800', color: C.primary },
    inputError: { borderColor: C.red },
    inputErrorText: { fontSize: 10, color: C.red, marginTop: 4, fontWeight: '600' },

    scroll: { padding: 16, gap: 14 },
    upgradeBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#1E1410', borderWidth: 1, borderColor: C.primary + '50', borderRadius: 14, padding: 14 },
    bannerTitle: { fontSize: 14, fontWeight: '800', color: C.text },
    bannerDesc: { fontSize: 11, color: C.sub, marginTop: 2, lineHeight: 15 },
    bannerCTA: { fontSize: 12, fontWeight: '800', color: C.primary },

    sectionLabel: { fontSize: 12, fontWeight: '700', color: C.sub, textTransform: 'uppercase' },
    presetsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    presetChip: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
    presetText: { fontSize: 12, color: C.text, fontWeight: '600' },

    formGrid: { gap: 12 },
    card: { backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 14, gap: 10 },
    cardTitle: { fontSize: 14, fontWeight: '800', color: C.text, marginBottom: 4 },
    row: { flexDirection: 'row', gap: 10 },
    inputWrap: { flex: 1 },
    label: { fontSize: 11, fontWeight: '600', color: C.sub, marginBottom: 4 },
    input: { backgroundColor: C.surface2, borderWidth: 1, borderColor: C.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: C.text, fontSize: 13, fontWeight: '700' },

    resultsCard: { backgroundColor: C.surface2, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 16, gap: 12 },
    resultsTitle: { fontSize: 15, fontWeight: '800', color: C.text },
    metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    metricBox: { flex: 1, minWidth: 120, backgroundColor: C.surface, borderRadius: 10, borderWidth: 1, borderColor: C.border, padding: 10 },
    metricLabel: { fontSize: 11, color: C.sub, fontWeight: '600' },
    metricValue: { fontSize: 17, fontWeight: '800', marginTop: 4 },

    lockOverlayBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.primary, borderRadius: 10, paddingVertical: 12, marginTop: 6 },
    lockOverlayText: { color: '#FFF', fontWeight: '800', fontSize: 13 },

    camNestingCard: {
        backgroundColor: '#1E1410',
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: '#FE7733',
        padding: 14,
        shadowColor: '#FE7733',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 10,
    },
    camIconBox: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: 'rgba(254, 119, 51, 0.15)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    camTitle: { fontSize: 13, fontWeight: '800', color: '#FFF' },
    camBadge: { backgroundColor: 'rgba(177, 250, 99, 0.15)', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 },
    camBadgeText: { fontSize: 9, fontWeight: '800', color: '#B1FA63' },
    camSubtitle: { fontSize: 11, color: C.sub, marginTop: 2 },
    camActionBtn: {
        backgroundColor: '#FE7733',
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 7,
    },
    camActionBtnText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
});
