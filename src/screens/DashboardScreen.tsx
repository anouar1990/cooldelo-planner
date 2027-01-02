import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Image,
    Platform,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import {
    ArrowRight,
    ArrowUpRight,
    Calculator,
    Check,
    CheckCircle2,
    Copy,
    FileText,
    Layers,
    Play,
    Plus,
    Sliders,
    Sparkles,
    UploadCloud,
    X,
} from 'lucide-react-native';
import { useSubscription } from '../hooks/useSubscription';
import { useAiWallet } from '../hooks/useAiWallet';
import { useDesignLibrary } from '../hooks/useDesignLibrary';
import { useTheme } from '../context/ThemeContext';
import { useWorkshop, OrderItem } from '../context/WorkshopContext';
import { ResponsiveContainer } from '../components/ResponsiveContainer';
import { ProUpgradeModal } from '../components/ProUpgradeModal';
import { UnverifiedUserBanner } from '../components/UnverifiedUserBanner';
import { trackEvent } from '../lib/analytics';
import {
    analyzeVectorFile,
    estimateJobQuote,
    VectorAnalysisResult,
} from '../lib/vectorQuoteAnalyzer';

type StyleModeId = 'cut' | 'layered' | 'engrave';

const STYLE_MODES: Array<{ id: StyleModeId; label: string; hint: string }> = [
    { id: 'cut', label: 'Cut Vector', hint: 'clean closed-path laser cut vector' },
    { id: 'layered', label: '3D Layered', hint: 'multi-layer stacked laser cut wall art' },
    { id: 'engrave', label: 'Engrave', hint: 'high-contrast monochrome laser engraving stencil' },
];

const PLACEHOLDER_PROMPTS = [
    'Geometric wolf wall emblem, 300mm wide...',
    'Six-fold Celtic mandala coaster, 100mm...',
    'Press-fit living hinge storage box...',
    'Minimalist mountain family name sign...',
];

const STARTER_CHIPS = [
    { label: 'Wolf wall emblem', prompt: 'Geometric wolf emblem — 3-layer wall art' },
    { label: 'Mandala coaster', prompt: 'Celtic six-fold mandala coaster 100mm diameter' },
    { label: 'Living hinge box', prompt: 'Curved living hinge wooden gift box 140x90mm' },
    { label: 'Family name plaque', prompt: 'Wooden family sign plaque with botanical border' },
];

const FALLBACK_MATERIAL = {
    id: 'fallback-birch-3',
    name: 'Birch Plywood 3mm',
    type: 'Wood',
    thickness: '3',
    costPerUnit: 18,
    sheetWidth: 600,
    sheetHeight: 400,
    stock: 10,
};

const DISPLAY_FONT = Platform.select({
    web: { fontFamily: "'Outfit', 'Inter', sans-serif" } as any,
    default: {},
});

const MONO_FONT = Platform.select({
    web: { fontFamily: "'JetBrains Mono', ui-monospace, monospace" } as any,
    default: {},
});

function formatDuration(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

function getDeadlineMeta(dueDate: string, status: string) {
    if (status === 'completed' || status === 'delivered') {
        return { label: status === 'delivered' ? 'Delivered' : 'Done', urgent: false };
    }
    if (!dueDate) return { label: 'No due date', urgent: false };
    const today = new Date();
    const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const parsed = new Date(`${dueDate}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return { label: dueDate, urgent: false };
    const diffDays = Math.round((parsed.getTime() - todayMidnight) / 86400000);
    if (diffDays < 0) return { label: `${Math.abs(diffDays)}d overdue`, urgent: true };
    if (diffDays === 0) return { label: 'Due today', urgent: true };
    if (diffDays <= 3) return { label: `In ${diffDays}d`, urgent: false };
    return { label: dueDate, urgent: false };
}

async function copyTextToClipboard(text: string): Promise<boolean> {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            // fallback below
        }
    }
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(ta);
            return ok;
        } catch {
            return false;
        }
    }
    return false;
}

export default function DashboardScreen({ navigation }: any) {
    const { isStarter, isPro, canAccessFeature } = useSubscription();
    const { balance } = useAiWallet();
    const { designs, fetchDesigns } = useDesignLibrary();
    const { colors } = useTheme();
    const {
        profile,
        stats,
        orders,
        materials,
        addOrder,
        updateOrder,
        isSampleData,
        clearSampleData,
    } = useWorkshop();

    // Unified Composer state
    const [prompt, setPrompt] = useState('');
    const [styleMode, setStyleMode] = useState<StyleModeId>('cut');
    const [placeholderIdx, setPlaceholderIdx] = useState(0);
    const [typedPlaceholder, setTypedPlaceholder] = useState(PLACEHOLDER_PROMPTS[0]);
    const [isPromptFocused, setIsPromptFocused] = useState(false);

    // Inline SVG/DXF Drop & Quote state
    const fileInputRef = useRef<any>(null);
    const [isDraggingFile, setIsDraggingFile] = useState(false);
    const [dropError, setDropError] = useState<string | null>(null);
    const [dropResult, setDropResult] = useState<VectorAnalysisResult | null>(null);
    const [dropQty, setDropQty] = useState(1);
    const [dropCopied, setDropCopied] = useState(false);
    const [dropSaved, setDropSaved] = useState(false);

    // Upgrade Modal
    const [modalConfig, setModalConfig] = useState({
        visible: false,
        featureName: 'Workshop Pro',
        actionTitle: 'Unlock Full 0Machine Studio',
        description: 'Upgrade to Pro ($19/mo) for LaserAI Studio, True-Shape Nesting, and unlimited exports.',
    });

    const { width } = useWindowDimensions();
    const isMobile = width < 640;
    const isDesktop = width >= 960;

    const isLocalOrDev =
        typeof __DEV__ !== 'undefined' &&
        __DEV__ &&
        typeof window !== 'undefined' &&
        typeof window.location !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const hasAiAccess = isPro || balance > 0 || isLocalOrDev;
    const currency = profile.currency || '$';
    const planLabel = isPro ? 'PRO' : isStarter ? 'STARTER' : 'FREE';

    const defaultMaterial = materials.length > 0 ? materials[0] : FALLBACK_MATERIAL;

    useEffect(() => {
        trackEvent('dashboard_entered');
    }, []);

    useEffect(() => {
        if (designs.length === 0) {
            fetchDesigns(true).catch(() => { });
        }
    }, [designs.length, fetchDesigns]);

    // Gentle typewriter placeholder (respects prefers-reduced-motion)
    useEffect(() => {
        if (prompt.trim().length > 0 || isPromptFocused) return;
        if (
            Platform.OS === 'web' &&
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ) {
            setTypedPlaceholder(PLACEHOLDER_PROMPTS[0]);
            return;
        }

        let idx = 0;
        let charIdx = PLACEHOLDER_PROMPTS[0].length;
        let deleting = true;
        let timer: ReturnType<typeof setTimeout> | null = null;

        const tick = () => {
            const target = PLACEHOLDER_PROMPTS[idx];
            if (!deleting) {
                charIdx += 1;
                setTypedPlaceholder(`${target.slice(0, charIdx)}|`);
                if (charIdx >= target.length) {
                    deleting = true;
                    timer = setTimeout(tick, 2200);
                    return;
                }
                timer = setTimeout(tick, 38);
            } else {
                charIdx = Math.max(0, charIdx - 1);
                setTypedPlaceholder(charIdx > 0 ? `${target.slice(0, charIdx)}|` : 'Describe a laser cut or engrave design...');
                if (charIdx === 0) {
                    deleting = false;
                    idx = (idx + 1) % PLACEHOLDER_PROMPTS.length;
                    setPlaceholderIdx(idx);
                    timer = setTimeout(tick, 300);
                    return;
                }
                timer = setTimeout(tick, 20);
            }
        };

        timer = setTimeout(tick, 2200);
        return () => {
            if (timer) clearTimeout(timer);
        };
    }, [prompt, isPromptFocused]);

    const navigateTab = (tabName: string, params?: Record<string, any>) => {
        const parent = navigation.getParent();
        if (parent) parent.navigate(tabName, params);
        else navigation.navigate(tabName, params);
    };

    const openUpgradeModal = (featureName: string, actionTitle: string, description: string) => {
        setModalConfig({ visible: true, featureName, actionTitle, description });
    };

    const handleLaunchAiStudio = (rawPrompt?: string, includeModeHint = true) => {
        if (!hasAiAccess) {
            openUpgradeModal(
                'LaserAI Studio',
                'Generate Cut-Ready Vectors with AI',
                'Upgrade to Pro ($19/mo) or recharge AI credits inside LaserAI Studio to convert prompts into DXF/SVG cut paths.'
            );
            return;
        }
        const base = (rawPrompt ?? prompt).trim();
        const activeMode = STYLE_MODES.find((m) => m.id === styleMode);
        const finalPrompt =
            base && includeModeHint && activeMode
                ? `${base} (${activeMode.hint})`
                : base;

        if (finalPrompt && Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
            try {
                window.sessionStorage.setItem('0machine_pending_ai_prompt', finalPrompt);
            } catch {
                // ignore storage errors
            }
        }
        navigateTab(
            'LaserAI Studio',
            finalPrompt ? { initialPrompt: finalPrompt, promptNonce: Date.now() } : undefined
        );
    };

    const handleComposerSubmit = () => {
        const fallback = PLACEHOLDER_PROMPTS[placeholderIdx].replace(/\.{3}$/, '');
        handleLaunchAiStudio(prompt.trim() || fallback, true);
    };

    const handleOpenNesting = () => {
        if (!canAccessFeature('nesting')) {
            openUpgradeModal(
                '0Machine Nesting',
                'True-Shape Sheet Nesting',
                'Starter unlocks True-Shape nesting up to 25 parts. Upgrade to Pro ($19/mo) for unlimited parts and multi-sheet DXF export.'
            );
            return;
        }
        navigateTab('Nesting Estimator');
    };

    const processDroppedFile = async (file: any) => {
        if (!file) return;
        const name = String(file.name || 'design');
        const lower = name.toLowerCase();
        if (!lower.endsWith('.svg') && !lower.endsWith('.dxf')) {
            setDropError('Drop an .svg or .dxf vector file to calculate cut time and price.');
            return;
        }
        try {
            const text = typeof file.text === 'function' ? await file.text() : '';
            if (!text.trim()) {
                setDropError('This file is empty. Please choose another vector file.');
                return;
            }
            const parsed = analyzeVectorFile(text, name);
            if ('error' in parsed) {
                setDropError(parsed.error);
                setDropResult(null);
            } else {
                setDropError(null);
                setDropResult(parsed);
                setDropQty(1);
            }
        } catch {
            setDropError(`Unable to read ${name}. Try another .svg or .dxf file.`);
        }
    };

    const dropQuote = useMemo(() => {
        if (!dropResult) return null;
        return estimateJobQuote({
            widthMm: dropResult.widthMm,
            heightMm: dropResult.heightMm,
            cutLengthMm: dropResult.cutLengthMm,
            qty: dropQty,
            materialCostPerSheet: defaultMaterial.costPerUnit,
            sheetWidthMm: defaultMaterial.sheetWidth,
            sheetHeightMm: defaultMaterial.sheetHeight,
            markupMultiplier: 2.2,
        });
    }, [dropResult, dropQty, defaultMaterial]);

    const handleCopyDropQuote = async () => {
        if (!dropResult || !dropQuote) return;
        const msg = [
            `Laser Cut Estimate — ${dropResult.fileName}`,
            `• Material: ${defaultMaterial.name}`,
            `• Size: ${dropResult.widthMm} × ${dropResult.heightMm} mm`,
            `• Cut path: ${(dropResult.cutLengthMm / 1000).toFixed(2)} m · Est. ${formatDuration(dropQuote.estTimeSec)}`,
            `• Qty: ${dropQty}`,
            `• Total: ${currency}${dropQuote.totalPrice}`,
        ].join('\n');
        await copyTextToClipboard(msg);
        setDropCopied(true);
        setTimeout(() => setDropCopied(false), 1800);
    };

    const handleAddDropOrder = () => {
        if (!dropResult || !dropQuote) return;
        const baseName = dropResult.fileName.replace(/\.[^/.]+$/, '');
        addOrder({
            clientName: 'Dropped CAD Job',
            projectName: `${baseName} (${dropResult.widthMm}×${dropResult.heightMm}mm ×${dropQty})`,
            dueDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
            price: dropQuote.totalPrice,
            status: 'pending',
            notes: `${dropResult.format} · ${(dropResult.cutLengthMm / 1000).toFixed(2)}m cut · ${defaultMaterial.name}`,
        });
        setDropSaved(true);
        setTimeout(() => setDropSaved(false), 1800);
    };

    const pendingCount = useMemo(
        () => orders.filter((o) => o.status === 'pending').length,
        [orders]
    );
    const activeCount = stats.inProgressProjects;

    const compactQueue = useMemo(() => {
        const rank = (s: OrderItem['status']) =>
            s === 'in-progress' ? 0 : s === 'pending' ? 1 : 2;
        return [...orders]
            .sort((a, b) => {
                const diff = rank(a.status) - rank(b.status);
                if (diff !== 0) return diff;
                return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
            })
            .slice(0, 3);
    }, [orders]);

    const featuredDesigns = useMemo(
        () => designs.filter((d) => Boolean(d.thumbnail_url)).slice(0, 4),
        [designs]
    );
    const vaultMiniThumbs = featuredDesigns.slice(0, 3);

    const webDropProps =
        Platform.OS === 'web'
            ? ({
                onDragOver: (e: any) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!isDraggingFile) setIsDraggingFile(true);
                },
                onDragLeave: (e: any) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingFile(false);
                },
                onDrop: (e: any) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingFile(false);
                    const file = e.dataTransfer?.files?.[0];
                    if (file) processDroppedFile(file);
                },
            } as any)
            : {};

    const secondaryTools = [
        {
            key: 'cad',
            label: '3D Box & CAD',
            sub: 'Press-fit generators',
            Icon: Sliders,
            onPress: () => navigateTab('Free Tools', { toolSlug: 'box-generator' }),
        },
        {
            key: 'nesting',
            label: 'Sheet Nesting',
            sub: 'Zero-scrap layouts',
            Icon: Layers,
            onPress: handleOpenNesting,
        },
        {
            key: 'cost',
            label: 'Cost Calculator',
            sub: 'Margin & laser time',
            Icon: Calculator,
            onPress: () => navigateTab('Cost Calculator'),
        },
        {
            key: 'invoices',
            label: 'Invoices & Quotes',
            sub: 'Client-ready PDFs',
            Icon: FileText,
            onPress: () => navigateTab('Invoice Generator'),
        },
    ];

    const workshopStats = [
        {
            key: 'rev',
            label: 'Revenue',
            value: `${currency}${stats.totalRevenue.toFixed(0)}`,
            onPress: () => navigateTab('Invoice Generator'),
        },
        {
            key: 'queue',
            label: 'Active queue',
            value: String(activeCount + pendingCount),
            onPress: () => navigateTab('Orders'),
        },
        {
            key: 'unpaid',
            label: 'Unpaid',
            value: `${currency}${stats.unpaidInvoicesAmount.toFixed(0)}`,
            alert: stats.unpaidInvoicesAmount > 0,
            onPress: () => navigateTab('Invoice Generator'),
        },
        {
            key: 'stock',
            label: 'Materials',
            value: String(stats.totalMaterials),
            alert: stats.lowStockCount > 0,
            onPress: () => navigateTab('Materials'),
        },
    ];

    return (
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
            <ScrollView
                contentContainerStyle={[styles.scroll, isMobile && styles.scrollMobile]}
                showsVerticalScrollIndicator={false}
            >
                <ResponsiveContainer maxWidth={1120}>
                    <UnverifiedUserBanner />

                    {isSampleData && (
                        <View style={styles.sampleStrip}>
                            <Text style={styles.sampleStripText}>
                                Showing sample workshop orders.
                            </Text>
                            <TouchableOpacity onPress={clearSampleData} activeOpacity={0.8}>
                                <Text style={styles.sampleStripAction}>Clear sample data</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* 1. Minimal Studio Top Bar */}
                    <View style={styles.topBar}>
                        <View style={styles.topBarLeft}>
                            <Text style={[styles.studioTitle, DISPLAY_FONT]} numberOfLines={1}>
                                {profile.workshopName || '0Machine Studio'}
                            </Text>
                            <View style={[styles.planBadge, isPro && styles.planBadgePro]}>
                                <Text style={[styles.planBadgeText, isPro && styles.planBadgeTextPro]}>
                                    {planLabel}
                                </Text>
                            </View>
                        </View>

                        <View style={styles.topBarRight}>
                            <TouchableOpacity
                                style={styles.creditsPill}
                                onPress={() => handleLaunchAiStudio('', false)}
                                activeOpacity={0.82}
                            >
                                <Sparkles size={13} color="#FE7733" />
                                <Text style={[styles.creditsPillText, MONO_FONT]}>
                                    {balance}
                                </Text>
                                {!isMobile && (
                                    <Text style={styles.creditsPillLabel}>credits</Text>
                                )}
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={styles.newOrderBtn}
                                onPress={() => navigateTab('Orders')}
                                activeOpacity={0.82}
                            >
                                <Plus size={14} color="#FAFAFA" strokeWidth={2.2} />
                                {!isMobile && (
                                    <Text style={styles.newOrderBtnText}>New Order</Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>

                    {/* 2. Centered Creative Hero & Unified Composer */}
                    <View style={[styles.heroBlock, isMobile && styles.heroBlockMobile]}>
                        <Text style={[styles.heroHeading, DISPLAY_FONT, isMobile && styles.heroHeadingMobile]}>
                            What are we cutting today?
                        </Text>

                        {Platform.OS === 'web' && (
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".svg,.dxf"
                                style={{ display: 'none' }}
                                onChange={(e: any) => {
                                    const file = e.target?.files?.[0];
                                    if (file) processDroppedFile(file);
                                    e.target.value = '';
                                }}
                            />
                        )}

                        <View
                            {...webDropProps}
                            style={[
                                styles.composer,
                                isPromptFocused && styles.composerFocused,
                                isDraggingFile && styles.composerDragging,
                            ]}
                        >
                            <View style={[styles.composerInputRow, isMobile && styles.composerInputRowMobile]}>
                                <TextInput
                                    value={prompt}
                                    onChangeText={setPrompt}
                                    onFocus={() => setIsPromptFocused(true)}
                                    onBlur={() => setIsPromptFocused(false)}
                                    onSubmitEditing={handleComposerSubmit}
                                    placeholder={isDraggingFile ? 'Drop your .SVG or .DXF file to quote...' : typedPlaceholder}
                                    placeholderTextColor="#71717A"
                                    returnKeyType="go"
                                    style={styles.composerInput}
                                />
                                <TouchableOpacity
                                    style={[styles.generateBtn, isMobile && styles.generateBtnMobile]}
                                    onPress={handleComposerSubmit}
                                    activeOpacity={0.88}
                                >
                                    <Text style={styles.generateBtnText}>Generate</Text>
                                    <ArrowUpRight size={15} color="#09090B" strokeWidth={2.3} />
                                </TouchableOpacity>
                            </View>

                            <View style={styles.composerFooter}>
                                <View style={styles.modeGroup}>
                                    {STYLE_MODES.map((m) => {
                                        const active = styleMode === m.id;
                                        return (
                                            <TouchableOpacity
                                                key={m.id}
                                                onPress={() => setStyleMode(m.id)}
                                                activeOpacity={0.8}
                                                style={[styles.modeChip, active && styles.modeChipActive]}
                                            >
                                                <Text style={[styles.modeChipText, active && styles.modeChipTextActive]}>
                                                    {m.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>

                                <TouchableOpacity
                                    style={styles.quoteFileBtn}
                                    onPress={() => {
                                        if (Platform.OS === 'web') fileInputRef.current?.click();
                                        else navigateTab('Nesting Estimator');
                                    }}
                                    activeOpacity={0.8}
                                >
                                    <UploadCloud size={14} color={isDraggingFile ? '#FE7733' : '#A1A1AA'} />
                                    <Text style={[styles.quoteFileBtnText, isDraggingFile && { color: '#FE7733' }]}>
                                        {isMobile ? 'SVG/DXF' : 'Quote SVG / DXF'}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* Error message for dropped file */}
                        {dropError && (
                            <View style={styles.dropErrorBar}>
                                <Text style={styles.dropErrorText}>{dropError}</Text>
                                <TouchableOpacity onPress={() => setDropError(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                                    <X size={14} color="#FCA5A5" />
                                </TouchableOpacity>
                            </View>
                        )}

                        {/* Inline Estimate Bar when user drops/picks an SVG or DXF */}
                        {dropResult && dropQuote && (
                            <View style={[styles.estimateBar, isMobile && styles.estimateBarMobile]}>
                                <View style={styles.estimatePreview}>
                                    <Svg
                                        width="100%"
                                        height="100%"
                                        viewBox={dropResult.viewBox}
                                        preserveAspectRatio="xMidYMid meet"
                                    >
                                        {dropResult.previewPaths.map((d, idx) => (
                                            <Path
                                                key={idx}
                                                d={d}
                                                fill="none"
                                                stroke="#FE7733"
                                                strokeWidth={1.6}
                                                vectorEffect="non-scaling-stroke"
                                            />
                                        ))}
                                    </Svg>
                                </View>

                                <View style={styles.estimateMeta}>
                                    <Text style={styles.estimateFile} numberOfLines={1}>
                                        {dropResult.fileName}
                                    </Text>
                                    <Text style={[styles.estimateSpecs, MONO_FONT]}>
                                        {dropResult.widthMm}×{dropResult.heightMm}mm · {(dropResult.cutLengthMm / 1000).toFixed(2)}m · {formatDuration(dropQuote.estTimeSec)}
                                    </Text>
                                </View>

                                <View style={styles.estimateControls}>
                                    <View style={styles.qtyStepper}>
                                        <TouchableOpacity
                                            style={styles.qtyBtn}
                                            onPress={() => setDropQty((q) => Math.max(1, q - 1))}
                                        >
                                            <Text style={styles.qtyBtnText}>−</Text>
                                        </TouchableOpacity>
                                        <Text style={[styles.qtyValue, MONO_FONT]}>{dropQty}</Text>
                                        <TouchableOpacity
                                            style={styles.qtyBtn}
                                            onPress={() => setDropQty((q) => q + 1)}
                                        >
                                            <Text style={styles.qtyBtnText}>+</Text>
                                        </TouchableOpacity>
                                    </View>

                                    <Text style={[styles.estimatePrice, DISPLAY_FONT]}>
                                        {currency}{dropQuote.totalPrice}
                                    </Text>

                                    <TouchableOpacity
                                        style={styles.estimateIconBtn}
                                        onPress={handleCopyDropQuote}
                                        accessibilityLabel="Copy estimate"
                                    >
                                        {dropCopied ? (
                                            <Check size={14} color="#34D399" />
                                        ) : (
                                            <Copy size={14} color="#FAFAFA" />
                                        )}
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        style={styles.estimateAddBtn}
                                        onPress={handleAddDropOrder}
                                    >
                                        <Text style={styles.estimateAddText}>
                                            {dropSaved ? 'Added' : 'Add'}
                                        </Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        style={styles.estimateCloseBtn}
                                        onPress={() => {
                                            setDropResult(null);
                                            setDropError(null);
                                        }}
                                        accessibilityLabel="Dismiss estimate"
                                    >
                                        <X size={15} color="#71717A" />
                                    </TouchableOpacity>
                                </View>
                            </View>
                        )}

                        {/* Compact starter prompts */}
                        <View style={styles.starterRow}>
                            {STARTER_CHIPS.map((chip) => (
                                <TouchableOpacity
                                    key={chip.label}
                                    style={styles.starterChip}
                                    onPress={() => handleLaunchAiStudio(chip.prompt, true)}
                                    activeOpacity={0.78}
                                >
                                    <Text style={styles.starterChipText}>{chip.label}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>

                    {/* 3. Studio Launchpad (Asymmetric: 2 Featured + 4 Compact) */}
                    <View style={styles.section}>
                        <Text style={[styles.sectionTitle, DISPLAY_FONT]}>Studio</Text>

                        <View style={[styles.featuredRow, isDesktop && styles.featuredRowDesktop]}>
                            {/* Featured 1: LaserAI Studio */}
                            <TouchableOpacity
                                style={[styles.featuredCard, styles.featuredCardAi]}
                                onPress={() => handleLaunchAiStudio('', false)}
                                activeOpacity={0.86}
                            >
                                <View style={styles.featuredCardCopy}>
                                    <View style={styles.featuredTitleRow}>
                                        <Sparkles size={17} color="#FE7733" />
                                        <Text style={[styles.featuredTitle, DISPLAY_FONT]}>
                                            LaserAI Studio
                                        </Text>
                                    </View>
                                    <Text style={styles.featuredDesc}>
                                        Prompt or photo to closed-path SVG &amp; DXF ready for LightBurn and xTool.
                                    </Text>
                                    <View style={styles.featuredActionRow}>
                                        <Text style={styles.featuredActionText}>Open studio</Text>
                                        <ArrowRight size={14} color="#FAFAFA" />
                                    </View>
                                </View>

                                <View style={styles.aiGlyphWrap} pointerEvents="none">
                                    <Svg width={108} height={108} viewBox="0 0 108 108">
                                        <Rect x={14} y={14} width={80} height={80} rx={16} stroke="rgba(255,255,255,0.09)" strokeWidth={1.2} fill="rgba(255,255,255,0.02)" />
                                        <Circle cx={54} cy={54} r={22} stroke="rgba(254,119,51,0.45)" strokeWidth={1.4} strokeDasharray="4 4" fill="none" />
                                        <Line x1={54} y1={20} x2={54} y2={88} stroke="rgba(255,255,255,0.12)" strokeWidth={1} />
                                        <Line x1={20} y1={54} x2={88} y2={54} stroke="rgba(255,255,255,0.12)" strokeWidth={1} />
                                        <Circle cx={54} cy={54} r={4.5} fill="#FE7733" />
                                    </Svg>
                                </View>
                            </TouchableOpacity>

                            {/* Featured 2: Design Vault */}
                            <TouchableOpacity
                                style={styles.featuredCard}
                                onPress={() => navigateTab('Design Library')}
                                activeOpacity={0.86}
                            >
                                <View style={styles.featuredCardCopy}>
                                    <View style={styles.featuredTitleRow}>
                                        <Layers size={17} color="#FAFAFA" />
                                        <Text style={[styles.featuredTitle, DISPLAY_FONT]}>
                                            Design Vault
                                        </Text>
                                    </View>
                                    <Text style={styles.featuredDesc}>
                                        Commercial cut-ready SVG &amp; DXF packs organized by project type.
                                    </Text>
                                    <View style={styles.featuredActionRow}>
                                        <Text style={styles.featuredActionText}>Browse designs</Text>
                                        <ArrowRight size={14} color="#FAFAFA" />
                                    </View>
                                </View>

                                <View style={styles.vaultPreviewStrip} pointerEvents="none">
                                    {[0, 1, 2].map((slot) => {
                                        const thumb = vaultMiniThumbs[slot]?.thumbnail_url;
                                        return (
                                            <View
                                                key={slot}
                                                style={[
                                                    styles.vaultMiniTile,
                                                    slot === 1 && styles.vaultMiniTileRaised,
                                                ]}
                                            >
                                                {thumb ? (
                                                    <Image
                                                        source={{ uri: thumb }}
                                                        style={styles.vaultMiniImg}
                                                        resizeMode="cover"
                                                        accessibilityLabel="Design vault preview"
                                                    />
                                                ) : (
                                                    <View style={styles.vaultMiniPlaceholder} />
                                                )}
                                            </View>
                                        );
                                    })}
                                </View>
                            </TouchableOpacity>
                        </View>

                        {/* 4 Compact Horizontal Tool Launchers */}
                        <View style={[styles.toolsGrid, isDesktop && styles.toolsGridDesktop]}>
                            {secondaryTools.map(({ key, label, sub, Icon, onPress }) => (
                                <TouchableOpacity
                                    key={key}
                                    style={[styles.toolCard, isDesktop ? styles.toolCardDesktop : styles.toolCardHalf]}
                                    onPress={onPress}
                                    activeOpacity={0.8}
                                >
                                    <View style={styles.toolIconBox}>
                                        <Icon size={16} color="#FAFAFA" strokeWidth={1.8} />
                                    </View>
                                    <View style={styles.toolCopy}>
                                        <Text style={styles.toolLabel} numberOfLines={1}>
                                            {label}
                                        </Text>
                                        <Text style={styles.toolSub} numberOfLines={1}>
                                            {sub}
                                        </Text>
                                    </View>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>

                    {/* 4. Trending in Design Vault (Real Catalog Thumbnails Only) */}
                    {featuredDesigns.length > 0 && (
                        <View style={styles.section}>
                            <View style={styles.sectionHeader}>
                                <Text style={[styles.sectionTitle, styles.sectionTitleInline, DISPLAY_FONT]}>
                                    From Design Vault
                                </Text>
                                <TouchableOpacity
                                    onPress={() => navigateTab('Design Library')}
                                    activeOpacity={0.75}
                                >
                                    <Text style={styles.sectionLink}>See all →</Text>
                                </TouchableOpacity>
                            </View>

                            <View style={[styles.galleryGrid, isDesktop && styles.galleryGridDesktop]}>
                                {featuredDesigns.map((design) => (
                                    <TouchableOpacity
                                        key={design.id}
                                        style={[
                                            styles.designCard,
                                            isDesktop ? styles.designCardDesktop : styles.designCardHalf,
                                        ]}
                                        onPress={() => navigateTab('Design Library')}
                                        activeOpacity={0.84}
                                    >
                                        <View style={styles.designThumbWrap}>
                                            <Image
                                                source={{ uri: design.thumbnail_url! }}
                                                style={styles.designThumb}
                                                resizeMode="cover"
                                                accessibilityLabel={design.title || 'Design thumbnail'}
                                            />
                                        </View>
                                        <View style={styles.designMeta}>
                                            <Text style={styles.designTitle} numberOfLines={1}>
                                                {design.title}
                                            </Text>
                                            <Text style={[styles.designType, MONO_FONT]}>
                                                {String(design.file_type || 'SVG').toUpperCase()}
                                            </Text>
                                        </View>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </View>
                    )}

                    {/* 5. Calm, Compact Workshop Strip */}
                    <View style={styles.section}>
                        <View style={styles.sectionHeader}>
                            <Text style={[styles.sectionTitle, styles.sectionTitleInline, DISPLAY_FONT]}>Workshop</Text>
                            <TouchableOpacity
                                onPress={() => navigateTab('Orders')}
                                activeOpacity={0.75}
                            >
                                <Text style={styles.sectionLink}>All orders →</Text>
                            </TouchableOpacity>
                        </View>

                        {/* Single hairline-divided 4-stat bar */}
                        <View style={styles.statsStrip}>
                            {workshopStats.map((s, idx) => (
                                <TouchableOpacity
                                    key={s.key}
                                    style={[
                                        styles.statCell,
                                        idx > 0 && styles.statCellDivider,
                                        isMobile && styles.statCellMobile,
                                    ]}
                                    onPress={s.onPress}
                                    activeOpacity={0.75}
                                >
                                    <View style={styles.statValueRow}>
                                        {s.alert && <View style={styles.statAlertDot} />}
                                        <Text style={[styles.statValue, MONO_FONT]} numberOfLines={1}>
                                            {s.value}
                                        </Text>
                                    </View>
                                    <Text style={styles.statLabel} numberOfLines={1}>
                                        {s.label}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        {/* Top 3 Cut Queue rows */}
                        <View style={styles.queueCard}>
                            {compactQueue.length === 0 ? (
                                <View style={styles.queueEmpty}>
                                    <Text style={styles.queueEmptyText}>
                                        No active cut orders yet. Drop an SVG/DXF above or create your first order.
                                    </Text>
                                    <TouchableOpacity
                                        style={styles.queueEmptyBtn}
                                        onPress={() => navigateTab('Orders')}
                                        activeOpacity={0.85}
                                    >
                                        <Text style={styles.queueEmptyBtnText}>New Order</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                compactQueue.map((o, idx) => {
                                    const deadline = getDeadlineMeta(o.dueDate, o.status);
                                    const isPending = o.status === 'pending';
                                    const isCutting = o.status === 'in-progress';
                                    const isDone = o.status === 'completed' || o.status === 'delivered';

                                    return (
                                        <View
                                            key={o.id}
                                            style={[
                                                styles.queueRow,
                                                idx > 0 && styles.queueRowDivider,
                                            ]}
                                        >
                                            <TouchableOpacity
                                                style={styles.queueInfo}
                                                onPress={() => navigateTab('Orders')}
                                                activeOpacity={0.75}
                                            >
                                                <Text style={styles.queueName} numberOfLines={1}>
                                                    {o.projectName}
                                                </Text>
                                                <Text style={styles.queueMeta} numberOfLines={1}>
                                                    {o.clientName} · {currency}{o.price} ·{' '}
                                                    <Text style={deadline.urgent ? styles.urgentText : undefined}>
                                                        {deadline.label}
                                                    </Text>
                                                </Text>
                                            </TouchableOpacity>

                                            {isPending && (
                                                <TouchableOpacity
                                                    style={styles.startCutBtn}
                                                    onPress={() => updateOrder(o.id, { status: 'in-progress' })}
                                                    activeOpacity={0.82}
                                                >
                                                    <Play size={11} color="#09090B" fill="#09090B" />
                                                    <Text style={styles.startCutText}>Start</Text>
                                                </TouchableOpacity>
                                            )}
                                            {isCutting && (
                                                <TouchableOpacity
                                                    style={styles.markDoneBtn}
                                                    onPress={() => updateOrder(o.id, { status: 'completed' })}
                                                    activeOpacity={0.82}
                                                >
                                                    <CheckCircle2 size={12} color="#34D399" />
                                                    <Text style={styles.markDoneText}>Done</Text>
                                                </TouchableOpacity>
                                            )}
                                            {isDone && (
                                                <Text style={styles.doneLabel}>Completed</Text>
                                            )}
                                        </View>
                                    );
                                })
                            )}
                        </View>
                    </View>
                </ResponsiveContainer>
            </ScrollView>

            <ProUpgradeModal
                visible={modalConfig.visible}
                onClose={() => setModalConfig((prev) => ({ ...prev, visible: false }))}
                featureName={modalConfig.featureName}
                actionTitle={modalConfig.actionTitle}
                description={modalConfig.description}
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: '#09090B',
    },
    scroll: {
        paddingBottom: 56,
    },
    scrollMobile: {
        paddingBottom: 112,
    },

    sampleStrip: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        backgroundColor: '#0E0E11',
        marginBottom: 18,
    },
    sampleStripText: {
        fontSize: 12.5,
        color: '#A1A1AA',
        flex: 1,
    },
    sampleStripAction: {
        fontSize: 12.5,
        fontWeight: '600',
        color: '#FE7733',
    },

    /* Top Bar */
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        marginBottom: 24,
    },
    topBarLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        flex: 1,
        minWidth: 0,
    },
    studioTitle: {
        fontSize: 18,
        fontWeight: '700',
        color: '#FAFAFA',
        letterSpacing: -0.3,
        flexShrink: 1,
    },
    planBadge: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.10)',
        backgroundColor: '#131316',
    },
    planBadgePro: {
        borderColor: 'rgba(254,119,51,0.38)',
        backgroundColor: 'rgba(254,119,51,0.12)',
    },
    planBadgeText: {
        fontSize: 10,
        fontWeight: '700',
        color: '#A1A1AA',
        letterSpacing: 0.6,
    },
    planBadgeTextPro: {
        color: '#FE7733',
    },
    topBarRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    creditsPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        height: 36,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.10)',
        backgroundColor: '#0E0E11',
    },
    creditsPillText: {
        fontSize: 12.5,
        fontWeight: '700',
        color: '#FAFAFA',
    },
    creditsPillLabel: {
        fontSize: 12,
        color: '#A1A1AA',
    },
    newOrderBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: 12,
        height: 36,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.10)',
        backgroundColor: '#131316',
    },
    newOrderBtnText: {
        fontSize: 12.5,
        fontWeight: '600',
        color: '#FAFAFA',
    },

    /* Hero Composer */
    heroBlock: {
        alignItems: 'center',
        paddingTop: 18,
        paddingBottom: 38,
    },
    heroBlockMobile: {
        paddingTop: 8,
        paddingBottom: 28,
    },
    heroHeading: {
        fontSize: 34,
        fontWeight: '700',
        color: '#FAFAFA',
        letterSpacing: -0.9,
        textAlign: 'center',
        marginBottom: 20,
    },
    heroHeadingMobile: {
        fontSize: 25,
        letterSpacing: -0.6,
        marginBottom: 16,
    },
    composer: {
        width: '100%',
        maxWidth: 780,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.11)',
        backgroundColor: '#0E0E11',
        padding: 14,
        gap: 12,
    },
    composerFocused: {
        borderColor: 'rgba(254,119,51,0.55)',
    },
    composerDragging: {
        borderColor: '#FE7733',
        backgroundColor: '#131316',
    },
    composerInputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    composerInputRowMobile: {
        flexDirection: 'column',
        alignItems: 'stretch',
    },
    composerInput: {
        flex: 1,
        minHeight: 44,
        paddingHorizontal: 8,
        fontSize: 15,
        color: '#FAFAFA',
        ...Platform.select({
            web: { outlineStyle: 'none' } as any,
            default: {},
        }),
    },
    generateBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        height: 42,
        paddingHorizontal: 18,
        borderRadius: 12,
        backgroundColor: '#FAFAFA',
    },
    generateBtnMobile: {
        width: '100%',
    },
    generateBtnText: {
        fontSize: 13.5,
        fontWeight: '700',
        color: '#09090B',
    },
    composerFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: 'rgba(255,255,255,0.06)',
    },
    modeGroup: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        flex: 1,
        gap: 6,
    },
    modeChip: {
        paddingHorizontal: 11,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: 'transparent',
        borderWidth: 1,
        borderColor: 'transparent',
    },
    modeChipActive: {
        backgroundColor: '#18181D',
        borderColor: 'rgba(255,255,255,0.12)',
    },
    modeChipText: {
        fontSize: 12,
        fontWeight: '500',
        color: '#71717A',
    },
    modeChipTextActive: {
        color: '#FAFAFA',
        fontWeight: '600',
    },
    quoteFileBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 11,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.10)',
        backgroundColor: '#131316',
    },
    quoteFileBtnText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#D4D4D8',
    },

    /* Inline SVG/DXF Estimate */
    dropErrorBar: {
        width: '100%',
        maxWidth: 780,
        marginTop: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(248,113,113,0.35)',
        backgroundColor: 'rgba(239,68,68,0.10)',
    },
    dropErrorText: {
        fontSize: 12.5,
        color: '#FCA5A5',
        flex: 1,
    },
    estimateBar: {
        width: '100%',
        maxWidth: 780,
        marginTop: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: 'rgba(254,119,51,0.32)',
        backgroundColor: '#131316',
    },
    estimateBarMobile: {
        flexDirection: 'column',
        alignItems: 'stretch',
    },
    estimatePreview: {
        width: 52,
        height: 52,
        borderRadius: 10,
        backgroundColor: '#09090B',
        padding: 6,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
    },
    estimateMeta: {
        flex: 1,
        minWidth: 0,
    },
    estimateFile: {
        fontSize: 13.5,
        fontWeight: '600',
        color: '#FAFAFA',
    },
    estimateSpecs: {
        fontSize: 11.5,
        color: '#A1A1AA',
        marginTop: 2,
    },
    estimateControls: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    qtyStepper: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 9,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.10)',
        backgroundColor: '#0E0E11',
    },
    qtyBtn: {
        width: 28,
        height: 30,
        alignItems: 'center',
        justifyContent: 'center',
    },
    qtyBtnText: {
        color: '#FAFAFA',
        fontSize: 14,
        fontWeight: '600',
    },
    qtyValue: {
        minWidth: 22,
        textAlign: 'center',
        fontSize: 12,
        fontWeight: '700',
        color: '#FAFAFA',
    },
    estimatePrice: {
        fontSize: 17,
        fontWeight: '700',
        color: '#FAFAFA',
        marginHorizontal: 4,
    },
    estimateIconBtn: {
        width: 32,
        height: 32,
        borderRadius: 9,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.10)',
        backgroundColor: '#0E0E11',
    },
    estimateAddBtn: {
        height: 32,
        paddingHorizontal: 12,
        borderRadius: 9,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FAFAFA',
    },
    estimateAddText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#09090B',
    },
    estimateCloseBtn: {
        width: 26,
        height: 26,
        alignItems: 'center',
        justifyContent: 'center',
    },

    starterRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 8,
        marginTop: 14,
        maxWidth: 780,
    },
    starterChip: {
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        backgroundColor: '#0E0E11',
    },
    starterChipText: {
        fontSize: 12,
        color: '#A1A1AA',
        fontWeight: '500',
    },

    /* Sections */
    section: {
        marginBottom: 34,
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        marginBottom: 14,
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: '700',
        color: '#FAFAFA',
        letterSpacing: -0.3,
        marginBottom: 14,
    },
    sectionTitleInline: {
        marginBottom: 0,
    },
    sectionLink: {
        fontSize: 13,
        fontWeight: '600',
        color: '#A1A1AA',
    },

    /* Featured Cards */
    featuredRow: {
        flexDirection: 'column',
        gap: 12,
        marginBottom: 12,
    },
    featuredRowDesktop: {
        flexDirection: 'row',
        gap: 14,
    },
    featuredCard: {
        flex: 1,
        minHeight: 162,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.09)',
        backgroundColor: '#0E0E11',
        padding: 22,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
        overflow: 'hidden',
    },
    featuredCardAi: {
        borderColor: 'rgba(254,119,51,0.22)',
    },
    featuredCardCopy: {
        flex: 1,
        justifyContent: 'space-between',
        gap: 10,
    },
    featuredTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    featuredTitle: {
        fontSize: 20,
        fontWeight: '700',
        color: '#FAFAFA',
        letterSpacing: -0.4,
    },
    featuredDesc: {
        fontSize: 13.5,
        lineHeight: 20,
        color: '#A1A1AA',
        maxWidth: 320,
    },
    featuredActionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 6,
    },
    featuredActionText: {
        fontSize: 13,
        fontWeight: '600',
        color: '#FAFAFA',
    },
    aiGlyphWrap: {
        width: 108,
        height: 108,
        alignItems: 'center',
        justifyContent: 'center',
    },
    vaultPreviewStrip: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: 6,
    },
    vaultMiniTile: {
        width: 44,
        height: 58,
        borderRadius: 8,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.10)',
        backgroundColor: '#18181D',
    },
    vaultMiniTileRaised: {
        height: 70,
        borderColor: 'rgba(255,255,255,0.16)',
    },
    vaultMiniImg: {
        width: '100%',
        height: '100%',
    },
    vaultMiniPlaceholder: {
        flex: 1,
        backgroundColor: '#18181D',
    },

    /* 4 Compact Tool Launchers */
    toolsGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
    },
    toolsGridDesktop: {
        flexWrap: 'nowrap',
        gap: 12,
    },
    toolCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 14,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        backgroundColor: '#0E0E11',
    },
    toolCardDesktop: {
        flex: 1,
    },
    toolCardHalf: {
        width: '48.4%',
    },
    toolIconBox: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: '#18181D',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    toolCopy: {
        flex: 1,
        minWidth: 0,
    },
    toolLabel: {
        fontSize: 13.5,
        fontWeight: '600',
        color: '#FAFAFA',
    },
    toolSub: {
        fontSize: 11.5,
        color: '#71717A',
        marginTop: 2,
    },

    /* Design Gallery Strip */
    galleryGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
    },
    galleryGridDesktop: {
        flexWrap: 'nowrap',
        gap: 12,
    },
    designCard: {
        borderRadius: 14,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        backgroundColor: '#0E0E11',
    },
    designCardDesktop: {
        flex: 1,
    },
    designCardHalf: {
        width: '48.4%',
    },
    designThumbWrap: {
        width: '100%',
        aspectRatio: 4 / 3,
        backgroundColor: '#131316',
    },
    designThumb: {
        width: '100%',
        height: '100%',
    },
    designMeta: {
        paddingHorizontal: 12,
        paddingVertical: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
    },
    designTitle: {
        fontSize: 13,
        fontWeight: '600',
        color: '#FAFAFA',
        flex: 1,
    },
    designType: {
        fontSize: 10.5,
        color: '#71717A',
        fontWeight: '600',
    },

    /* Workshop Strip */
    statsStrip: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        borderRadius: 14,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        backgroundColor: '#0E0E11',
        marginBottom: 12,
        overflow: 'hidden',
    },
    statCell: {
        flex: 1,
        paddingVertical: 14,
        paddingHorizontal: 16,
    },
    statCellMobile: {
        minWidth: '50%',
    },
    statCellDivider: {
        borderLeftWidth: 1,
        borderLeftColor: 'rgba(255,255,255,0.07)',
    },
    statValueRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    statAlertDot: {
        width: 6,
        height: 6,
        borderRadius: 999,
        backgroundColor: '#FE7733',
    },
    statValue: {
        fontSize: 18,
        fontWeight: '700',
        color: '#FAFAFA',
    },
    statLabel: {
        fontSize: 12,
        color: '#71717A',
        marginTop: 2,
    },

    queueCard: {
        borderRadius: 14,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        backgroundColor: '#0E0E11',
        overflow: 'hidden',
    },
    queueRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 13,
    },
    queueRowDivider: {
        borderTopWidth: 1,
        borderTopColor: 'rgba(255,255,255,0.06)',
    },
    queueInfo: {
        flex: 1,
        minWidth: 0,
    },
    queueName: {
        fontSize: 13.5,
        fontWeight: '600',
        color: '#FAFAFA',
    },
    queueMeta: {
        fontSize: 12,
        color: '#71717A',
        marginTop: 2,
    },
    urgentText: {
        color: '#FE7733',
        fontWeight: '600',
    },
    startCutBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 12,
        height: 30,
        borderRadius: 999,
        backgroundColor: '#FAFAFA',
    },
    startCutText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#09090B',
    },
    markDoneBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 12,
        height: 30,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: 'rgba(52,211,153,0.35)',
        backgroundColor: 'rgba(16,185,129,0.10)',
    },
    markDoneText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#34D399',
    },
    doneLabel: {
        fontSize: 12,
        fontWeight: '500',
        color: '#71717A',
    },
    queueEmpty: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 16,
    },
    queueEmptyText: {
        fontSize: 13,
        color: '#A1A1AA',
        flex: 1,
    },
    queueEmptyBtn: {
        paddingHorizontal: 14,
        height: 32,
        borderRadius: 999,
        backgroundColor: '#FAFAFA',
        alignItems: 'center',
        justifyContent: 'center',
    },
    queueEmptyBtnText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#09090B',
    },
});
