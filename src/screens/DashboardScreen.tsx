import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, SafeAreaView, ScrollView,
    Image, TextInput, useWindowDimensions, Platform
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
    Plus, ArrowUpRight, Calculator, Layers, Sliders, Sparkles, Download,
    MapPin, Cpu, AlertCircle, UploadCloud, Copy, Check, Play, CheckCircle2,
    Folder, MessageSquare, Wrench, X
} from 'lucide-react-native';
import { useSubscription } from '../hooks/useSubscription';
import { useAiWallet } from '../hooks/useAiWallet';
import { useTheme } from '../context/ThemeContext';
import { useWorkshop, OrderItem } from '../context/WorkshopContext';
import { ResponsiveContainer } from '../components/ResponsiveContainer';
import { ProUpgradeModal } from '../components/ProUpgradeModal';
import { UnverifiedUserBanner } from '../components/UnverifiedUserBanner';
import { downloadCsv } from '../lib/exportCsv';
import { trackEvent } from '../lib/analytics';
import {
    analyzeVectorFile,
    estimateJobQuote,
    VectorAnalysisResult,
} from '../lib/vectorQuoteAnalyzer';

const QUICK_AI_PROMPTS = [
    'Geometric wolf emblem — 3-layer wall art',
    'Celtic six-fold mandala coaster 280mm diameter',
    'Precision gear coaster set with engraved numbers',
    'Wooden family sign plaque with floral border',
    'Minimalist stag head keychain medallion',
];

const MARKUP_OPTIONS = [
    { label: '1.8×', value: 1.8 },
    { label: '2.2×', value: 2.2 },
    { label: '3.0×', value: 3.0 },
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

function chunkItems<T>(items: T[], cols: number): T[][] {
    const rows: T[][] = [];
    for (let i = 0; i < items.length; i += cols) {
        rows.push(items.slice(i, i + cols));
    }
    return rows;
}

function formatDuration(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

function getDeadlineMeta(dueDate: string, status: string) {
    if (status === 'completed' || status === 'delivered') {
        return { label: status.toUpperCase(), urgent: false };
    }
    if (!dueDate) {
        return { label: 'NO DUE DATE', urgent: false };
    }
    const today = new Date();
    const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const parsed = new Date(`${dueDate}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) {
        return { label: dueDate, urgent: false };
    }
    const diffDays = Math.round((parsed.getTime() - todayMidnight) / 86400000);
    if (diffDays < 0) return { label: `OVERDUE ${Math.abs(diffDays)}D`, urgent: true };
    if (diffDays === 0) return { label: 'DUE TODAY', urgent: true };
    if (diffDays <= 3) return { label: `DUE IN ${diffDays}D`, urgent: false };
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

interface KpiItem {
    key: string;
    label: string;
    value: string | number;
    subtext: string;
    alertDot?: boolean;
    onPress: () => void;
}

export default function DashboardScreen({ navigation }: any) {
    const { isStarter, isPro, canAccessFeature } = useSubscription();
    const { balance } = useAiWallet();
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
        lastLensCleanDate,
        logLensCleaned,
        exportBackupData,
    } = useWorkshop();

    // Quick-Launch AI state
    const [quickPrompt, setQuickPrompt] = useState('');
    const [typedPlaceholder, setTypedPlaceholder] = useState(QUICK_AI_PROMPTS[0]);
    const [promptCycleIdx, setPromptCycleIdx] = useState(0);
    const [isPromptFocused, setIsPromptFocused] = useState(false);

    // 10-Second WhatsApp Quick Quote state
    const availableMaterials = materials.length > 0 ? materials : [FALLBACK_MATERIAL];
    const [selectedMatId, setSelectedMatId] = useState<string>(availableMaterials[0].id);
    const [quoteWidth, setQuoteWidth] = useState('200');
    const [quoteHeight, setQuoteHeight] = useState('150');
    const [quoteQty, setQuoteQty] = useState('10');
    const [quoteMarkup, setQuoteMarkup] = useState(2.2);
    const [quoteCopied, setQuoteCopied] = useState(false);
    const [quoteSaved, setQuoteSaved] = useState(false);

    // Drop SVG/DXF state
    const fileInputRef = useRef<any>(null);
    const [isDraggingFile, setIsDraggingFile] = useState(false);
    const [dropError, setDropError] = useState<string | null>(null);
    const [dropResult, setDropResult] = useState<VectorAnalysisResult | null>(null);
    const [dropQty, setDropQty] = useState(1);
    const [dropCopied, setDropCopied] = useState(false);
    const [dropSaved, setDropSaved] = useState(false);

    // Contextual Pro Upgrade Modal
    const [modalConfig, setModalConfig] = useState({
        visible: false,
        featureName: 'Workshop Pro',
        actionTitle: 'Unlock Full 0machine Workshop',
        description: 'Upgrade to Pro ($19/mo) to access LaserAI Studio, True-Shape Nesting, and full workshop backups.',
    });

    const { width } = useWindowDimensions();
    const isMobile = width < 640;
    const isDesktop = width >= 960;

    const isLocalOrDev =
        typeof __DEV__ !== 'undefined' &&
        __DEV__ &&
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const hasAiAccess = isPro || balance > 0 || isLocalOrDev;

    const currency = profile.currency || '$';
    const initials = profile.workshopName ? profile.workshopName.charAt(0).toUpperCase() : '0';

    useEffect(() => {
        trackEvent('dashboard_entered');
    }, []);

    useEffect(() => {
        if (!availableMaterials.some((m) => m.id === selectedMatId)) {
            setSelectedMatId(availableMaterials[0].id);
        }
    }, [availableMaterials, selectedMatId]);

    // Animated typewriter placeholder for Quick Launch AI bar
    useEffect(() => {
        if (quickPrompt.trim().length > 0 || isPromptFocused) return;
        if (
            Platform.OS === 'web' &&
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
            setTypedPlaceholder(QUICK_AI_PROMPTS[0]);
            return;
        }

        let idx = 0;
        let charIdx = QUICK_AI_PROMPTS[0].length;
        let deleting = true;
        let timer: ReturnType<typeof setTimeout> | null = null;

        const tick = () => {
            const target = QUICK_AI_PROMPTS[idx];
            if (!deleting) {
                charIdx += 1;
                setTypedPlaceholder(`${target.slice(0, charIdx)}|`);
                if (charIdx >= target.length) {
                    deleting = true;
                    timer = setTimeout(tick, 1800);
                    return;
                }
                timer = setTimeout(tick, 42);
            } else {
                charIdx = Math.max(0, charIdx - 1);
                setTypedPlaceholder(charIdx > 0 ? `${target.slice(0, charIdx)}|` : 'Describe a vector design...');
                if (charIdx === 0) {
                    deleting = false;
                    idx = (idx + 1) % QUICK_AI_PROMPTS.length;
                    setPromptCycleIdx(idx);
                    timer = setTimeout(tick, 320);
                    return;
                }
                timer = setTimeout(tick, 22);
            }
        };

        timer = setTimeout(tick, 1800);
        return () => {
            if (timer) clearTimeout(timer);
        };
    }, [quickPrompt, isPromptFocused]);

    const navigateTab = (tabName: string, params?: Record<string, any>) => {
        const parent = navigation.getParent();
        if (parent) {
            parent.navigate(tabName, params);
        } else {
            navigation.navigate(tabName, params);
        }
    };

    const openUpgradeModal = (featureName: string, actionTitle: string, description: string) => {
        setModalConfig({ visible: true, featureName, actionTitle, description });
    };

    const handleLaunchAiStudio = (promptToSend?: string) => {
        if (!hasAiAccess) {
            openUpgradeModal(
                'LaserAI Studio',
                'Generate Cut-Ready Vectors with AI',
                'Upgrade to Pro ($19/mo) or recharge AI credits inside LaserAI Studio to convert prompts & photos into DXF/SVG cut paths.'
            );
            return;
        }
        const cleaned = (promptToSend || '').trim();
        if (cleaned && Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
            try {
                window.sessionStorage.setItem('0machine_pending_ai_prompt', cleaned);
            } catch {
                // ignore storage quota errors
            }
        }
        navigateTab('LaserAI Studio', cleaned ? { initialPrompt: cleaned, promptNonce: Date.now() } : undefined);
    };

    const handleQuickPromptSubmit = () => {
        const chosenPrompt = quickPrompt.trim() || QUICK_AI_PROMPTS[promptCycleIdx] || QUICK_AI_PROMPTS[0];
        handleLaunchAiStudio(chosenPrompt);
    };

    const handleOpenNesting = () => {
        if (!canAccessFeature('nesting')) {
            openUpgradeModal(
                '0machine Nesting',
                'True-Shape Sheet Nesting',
                'Starter unlocks True-Shape nesting up to 25 parts. Upgrade to Pro ($19/mo) for unlimited parts and multi-sheet DXF export.'
            );
            return;
        }
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.open('/nest/index.html', '_blank');
        } else {
            navigateTab('Nesting Estimator');
        }
    };

    const handleExportCSV = () => {
        if (!isPro) {
            openUpgradeModal(
                'CSV & Excel Data Export',
                'Export Projects, Materials & Clients',
                'Upgrade to Pro ($19/mo) to download formatted workshop backup and accounting reports.'
            );
            return;
        }
        const csvString = exportBackupData();
        downloadCsv(`0Machine_Workshop_Report_${new Date().toISOString().slice(0, 10)}.json`, csvString);
    };

    // Active material for Quick Quote & Dropzone
    const selectedMaterial = useMemo(
        () => availableMaterials.find((m) => m.id === selectedMatId) || availableMaterials[0],
        [availableMaterials, selectedMatId]
    );

    const parsedW = Math.max(10, Number(quoteWidth) || 0);
    const parsedH = Math.max(10, Number(quoteHeight) || 0);
    const parsedQty = Math.max(1, Math.round(Number(quoteQty) || 1));

    const quickQuote = useMemo(
        () =>
            estimateJobQuote({
                widthMm: parsedW,
                heightMm: parsedH,
                qty: parsedQty,
                materialCostPerSheet: selectedMaterial.costPerUnit,
                sheetWidthMm: selectedMaterial.sheetWidth,
                sheetHeightMm: selectedMaterial.sheetHeight,
                markupMultiplier: quoteMarkup,
            }),
        [parsedW, parsedH, parsedQty, selectedMaterial, quoteMarkup]
    );

    const dropQuote = useMemo(() => {
        if (!dropResult) return null;
        return estimateJobQuote({
            widthMm: dropResult.widthMm,
            heightMm: dropResult.heightMm,
            cutLengthMm: dropResult.cutLengthMm,
            qty: dropQty,
            materialCostPerSheet: selectedMaterial.costPerUnit,
            sheetWidthMm: selectedMaterial.sheetWidth,
            sheetHeightMm: selectedMaterial.sheetHeight,
            markupMultiplier: quoteMarkup,
        });
    }, [dropResult, dropQty, selectedMaterial, quoteMarkup]);

    const handleCopyQuickQuote = async () => {
        const msg = [
            `Laser Cut Quote — ${profile.workshopName || '0Machine Workshop'}`,
            `• Material: ${selectedMaterial.name}`,
            `• Dimensions: ${parsedW} × ${parsedH} mm`,
            `• Quantity: ${parsedQty} pcs`,
            `• Unit Price: ${currency}${quickQuote.unitPrice.toFixed(2)}`,
            `• Total Quote: ${currency}${quickQuote.totalPrice}`,
            `Ready to start production upon confirmation.`,
        ].join('\n');
        await copyTextToClipboard(msg);
        setQuoteCopied(true);
        setTimeout(() => setQuoteCopied(false), 2000);
    };

    const handleSaveQuickQuoteOrder = () => {
        addOrder({
            clientName: 'Walk-in / WhatsApp',
            projectName: `${selectedMaterial.name} (${parsedW}×${parsedH}mm ×${parsedQty})`,
            dueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
            price: quickQuote.totalPrice,
            status: 'pending',
            notes: `Quick Quote · ${selectedMaterial.name} · Unit ${currency}${quickQuote.unitPrice.toFixed(2)}`,
        });
        setQuoteSaved(true);
        setTimeout(() => setQuoteSaved(false), 2000);
    };

    // File analysis for SVG/DXF Dropzone
    const processDroppedFile = async (file: any) => {
        if (!file) return;
        const name = String(file.name || 'design');
        const lower = name.toLowerCase();
        if (!lower.endsWith('.svg') && !lower.endsWith('.dxf')) {
            setDropError('Unsupported file format. Please drop an .svg or .dxf file.');
            return;
        }
        try {
            const text = typeof file.text === 'function' ? await file.text() : '';
            if (!text.trim()) {
                setDropError('This file appears to be empty.');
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
            setDropError(`Unable to read ${name}.`);
        }
    };

    const handleCopyDropQuote = async () => {
        if (!dropResult || !dropQuote) return;
        const msg = [
            `Laser Cut Estimate — ${dropResult.fileName}`,
            `• Material: ${selectedMaterial.name}`,
            `• Dimensions: ${dropResult.widthMm} × ${dropResult.heightMm} mm`,
            `• Cut Path: ${(dropResult.cutLengthMm / 1000).toFixed(2)} m · Est. ${formatDuration(dropQuote.estTimeSec)}`,
            `• Quantity: ${dropQty} pcs`,
            `• Total Quote: ${currency}${dropQuote.totalPrice}`,
        ].join('\n');
        await copyTextToClipboard(msg);
        setDropCopied(true);
        setTimeout(() => setDropCopied(false), 2000);
    };

    const handleAddDropToQueue = () => {
        if (!dropResult || !dropQuote) return;
        const baseName = dropResult.fileName.replace(/\.[^/.]+$/, '');
        addOrder({
            clientName: 'Dropped CAD Job',
            projectName: `${baseName} (${dropResult.widthMm}×${dropResult.heightMm}mm ×${dropQty})`,
            dueDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
            price: dropQuote.totalPrice,
            status: 'pending',
            notes: `${dropResult.format} · ${(dropResult.cutLengthMm / 1000).toFixed(2)}m cut · ${selectedMaterial.name}`,
        });
        setDropSaved(true);
        setTimeout(() => setDropSaved(false), 2000);
    };

    // Prioritize active & pending orders by dueDate for Today's Cut Queue
    const sortedCutQueue = useMemo(() => {
        const rank = (s: OrderItem['status']) =>
            s === 'in-progress' ? 0 : s === 'pending' ? 1 : 2;
        return [...orders]
            .sort((a, b) => {
                const rDiff = rank(a.status) - rank(b.status);
                if (rDiff !== 0) return rDiff;
                return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
            })
            .slice(0, 6);
    }, [orders]);

    // Real Workshop Pulse & Lens Care calculations
    const pendingCount = useMemo(
        () => orders.filter((o) => o.status === 'pending').length,
        [orders]
    );
    const activeCount = stats.inProgressProjects;
    const doneCount = stats.completedProjects + stats.deliveredProjects;
    const pipelineTotal = Math.max(1, activeCount + pendingCount + doneCount);
    const lowStockMaterials = useMemo(
        () => materials.filter((m) => m.stock <= 2).slice(0, 3),
        [materials]
    );

    const lensStatus = useMemo(() => {
        if (!lastLensCleanDate) {
            return { text: 'Not logged yet — inspect optics', needsAttention: true };
        }
        const cleaned = new Date(lastLensCleanDate);
        if (Number.isNaN(cleaned.getTime())) {
            return { text: 'Not logged yet — inspect optics', needsAttention: true };
        }
        const days = Math.max(0, Math.floor((Date.now() - cleaned.getTime()) / 86400000));
        if (days === 0) return { text: 'Cleaned today — optics clear', needsAttention: false };
        if (days < 7) return { text: `Cleaned ${days}d ago`, needsAttention: false };
        return { text: `${days}d since clean — check lens`, needsAttention: true };
    }, [lastLensCleanDate]);

    const kpiItems: KpiItem[] = [
        {
            key: 'revenue',
            label: 'Revenue',
            value: `${currency}${stats.totalRevenue.toFixed(0)}`,
            subtext: `Monthly ${currency}${stats.monthlyRevenue} · Avg ${currency}${stats.averageOrderValue}`,
            onPress: () => navigateTab('Invoice Generator'),
        },
        {
            key: 'unpaid',
            label: 'Unpaid Cash',
            value: `${currency}${stats.unpaidInvoicesAmount.toFixed(0)}`,
            subtext:
                stats.pendingInvoicesCount > 0
                    ? `${stats.pendingInvoicesCount} pending invoice${stats.pendingInvoicesCount > 1 ? 's' : ''}`
                    : 'All invoices settled',
            alertDot: stats.unpaidInvoicesAmount > 0,
            onPress: () => navigateTab('Invoice Generator'),
        },
        {
            key: 'queue',
            label: 'Cut Queue',
            value: activeCount + pendingCount,
            subtext: `${activeCount} cutting · ${pendingCount} queued`,
            onPress: () => navigateTab('Orders'),
        },
        {
            key: 'materials',
            label: 'Sheet Stock',
            value: stats.totalMaterials,
            subtext: stats.lowStockCount > 0 ? `${stats.lowStockCount} low stock` : 'All sheets healthy',
            alertDot: stats.lowStockCount > 0,
            onPress: () => navigateTab('Materials'),
        },
    ];

    const kpiRows = chunkItems(kpiItems, isDesktop ? 4 : 2);
    const planLabel = isPro ? 'PRO' : isStarter ? 'STARTER' : 'FREE';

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

    return (
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
            <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
                <ResponsiveContainer maxWidth={1200}>
                    <UnverifiedUserBanner />

                    {/* Sample Data Reset Banner */}
                    {isSampleData && (
                        <View style={styles.sampleBanner}>
                            <Text style={styles.sampleBannerText}>
                                Previewing sample workshop orders &amp; invoices.
                            </Text>
                            <TouchableOpacity
                                style={styles.sampleBannerBtn}
                                onPress={clearSampleData}
                                activeOpacity={0.82}
                            >
                                <Text style={styles.sampleBannerBtnText}>Start Clean Workshop</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* Clean Obsidian Top Bar */}
                    <View style={[styles.header, isMobile && styles.headerMobile]}>
                        <View style={styles.headerLeft}>
                            {profile.logoUrl ? (
                                <Image source={{ uri: profile.logoUrl }} style={styles.avatar} />
                            ) : (
                                <View style={styles.avatarFallback}>
                                    <Text style={[styles.avatarInitial, DISPLAY_FONT]}>{initials}</Text>
                                </View>
                            )}
                            <View style={styles.headerMeta}>
                                <View style={styles.brandRow}>
                                    <Text style={[styles.brand, DISPLAY_FONT]} numberOfLines={1}>
                                        {profile.workshopName || '0Machine Workshop'}
                                    </Text>
                                    <View style={[styles.planPill, isPro && styles.planPillPro]}>
                                        <Text style={[styles.planPillText, isPro && styles.planPillTextPro]}>
                                            {planLabel}
                                        </Text>
                                    </View>
                                </View>
                                <View style={styles.locationRow}>
                                    <MapPin size={11} color="#71717A" />
                                    <Text style={styles.subtitle} numberOfLines={1}>
                                        {profile.city ? `${profile.city}, ${profile.country}` : (profile.country || 'Laser Workshop')}
                                        {profile.machine?.name ? ` · ${profile.machine.name}` : ''}
                                    </Text>
                                </View>
                            </View>
                        </View>

                        <View style={[styles.headerActions, isMobile && styles.headerActionsMobile]}>
                            <TouchableOpacity
                                style={styles.primaryBtn}
                                onPress={() => navigateTab('Orders')}
                                activeOpacity={0.85}
                            >
                                <Plus size={15} color="#09090B" strokeWidth={2.5} />
                                <Text style={styles.primaryBtnText}>New Order</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={styles.orangeOutlineBtn}
                                onPress={() => handleLaunchAiStudio()}
                                activeOpacity={0.85}
                            >
                                <Sparkles size={14} color="#FE7733" />
                                <Text style={styles.orangeOutlineBtnText}>LaserAI Studio</Text>
                                <ArrowUpRight size={14} color="#FE7733" />
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={styles.iconActionBtn}
                                onPress={handleExportCSV}
                                activeOpacity={0.8}
                                accessibilityLabel="Export workshop backup"
                            >
                                <Download color="#A1A1AA" size={15} />
                            </TouchableOpacity>
                        </View>
                    </View>

                    {/* Hero Command Bar: LaserAI Quick Launch */}
                    <View style={styles.commandCard}>
                        <View style={styles.commandTopRow}>
                            <View style={styles.commandEyebrowRow}>
                                <View style={styles.liveDot} />
                                <Text style={[styles.commandEyebrow, MONO_FONT]}>LASERAI QUICK LAUNCH</Text>
                            </View>
                            <View style={styles.creditsBadge}>
                                <Text style={[styles.creditsBadgeText, MONO_FONT]}>
                                    {balance} AI {balance === 1 ? 'credit' : 'credits'}
                                </Text>
                            </View>
                        </View>

                        <View style={[styles.composerRow, isMobile && styles.composerRowMobile]}>
                            <TextInput
                                value={quickPrompt}
                                onChangeText={setQuickPrompt}
                                onFocus={() => setIsPromptFocused(true)}
                                onBlur={() => setIsPromptFocused(false)}
                                onSubmitEditing={handleQuickPromptSubmit}
                                placeholder={typedPlaceholder}
                                placeholderTextColor="#71717A"
                                returnKeyType="go"
                                style={[styles.composerInput, isMobile && styles.composerInputMobile]}
                            />
                            <TouchableOpacity
                                style={[styles.composerBtn, isMobile && styles.composerBtnMobile]}
                                onPress={handleQuickPromptSubmit}
                                activeOpacity={0.88}
                            >
                                <Text style={styles.composerBtnText}>Generate</Text>
                                <ArrowUpRight size={15} color="#09090B" />
                            </TouchableOpacity>
                        </View>

                        <View style={styles.shortcutRow}>
                            <TouchableOpacity style={styles.shortcutChip} onPress={handleOpenNesting} activeOpacity={0.8}>
                                <Layers size={13} color="#A1A1AA" />
                                <Text style={styles.shortcutText}>Nest Sheet</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.shortcutChip}
                                onPress={() => navigateTab('Cost Calculator')}
                                activeOpacity={0.8}
                            >
                                <Calculator size={13} color="#A1A1AA" />
                                <Text style={styles.shortcutText}>Cost Calculator</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.shortcutChip}
                                onPress={() => navigateTab('Laser Tools')}
                                activeOpacity={0.8}
                            >
                                <Sliders size={13} color="#A1A1AA" />
                                <Text style={styles.shortcutText}>3D Box &amp; CAD</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.shortcutChip}
                                onPress={() => navigateTab('Design Library')}
                                activeOpacity={0.8}
                            >
                                <Folder size={13} color="#A1A1AA" />
                                <Text style={styles.shortcutText}>Design Vault</Text>
                            </TouchableOpacity>
                        </View>
                    </View>

                    {/* 4-Column Business KPI Strip */}
                    <View style={styles.kpiStack}>
                        {kpiRows.map((row, rowIdx) => (
                            <View key={`kpi-row-${rowIdx}`} style={styles.gridRow}>
                                {row.map((item) => (
                                    <TouchableOpacity
                                        key={item.key}
                                        activeOpacity={0.78}
                                        onPress={item.onPress}
                                        style={styles.kpiCard}
                                    >
                                        <Text style={styles.kpiLabel}>{item.label}</Text>
                                        <Text style={[styles.kpiValue, DISPLAY_FONT]}>{item.value}</Text>
                                        <View style={styles.kpiSubRow}>
                                            {item.alertDot && <View style={styles.kpiAlertDot} />}
                                            <Text style={styles.kpiSub} numberOfLines={1}>
                                                {item.subtext}
                                            </Text>
                                        </View>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        ))}
                    </View>

                    {/* Main 2-Column Operations Split */}
                    <View style={[styles.opsSplit, isDesktop && styles.opsSplitDesktop]}>
                        {/* LEFT COLUMN (58%): Today's Cut Queue + Drop SVG/DXF Estimator */}
                        <View style={[styles.opsColLeft, isDesktop && styles.opsColLeftDesktop]}>
                            {/* Today's Cut Queue */}
                            <View style={styles.panelCard}>
                                <View style={styles.panelHeader}>
                                    <View style={styles.panelTitleRow}>
                                        <Text style={[styles.sectionEyebrow, MONO_FONT]}>TODAY&apos;S CUT QUEUE</Text>
                                        <View style={styles.countPill}>
                                            <Text style={[styles.countPillText, MONO_FONT]}>
                                                {activeCount + pendingCount} open
                                            </Text>
                                        </View>
                                    </View>
                                    <TouchableOpacity onPress={() => navigateTab('Orders')} activeOpacity={0.75}>
                                        <Text style={styles.seeAll}>All Orders →</Text>
                                    </TouchableOpacity>
                                </View>

                                {sortedCutQueue.length === 0 ? (
                                    <View style={styles.emptyState}>
                                        <View style={styles.emptyIconCircle}>
                                            <Folder color="#A1A1AA" size={20} />
                                        </View>
                                        <Text style={[styles.emptyTitle, DISPLAY_FONT]}>Cut queue is clear</Text>
                                        <Text style={styles.emptySub}>
                                            Add a client job or save one from Quick Quote / SVG Dropzone.
                                        </Text>
                                        <TouchableOpacity
                                            style={styles.emptyCtaBtn}
                                            onPress={() => navigateTab('Orders')}
                                            activeOpacity={0.85}
                                        >
                                            <Plus size={14} color="#09090B" strokeWidth={2.5} />
                                            <Text style={styles.emptyCtaText}>Create First Order</Text>
                                        </TouchableOpacity>
                                    </View>
                                ) : (
                                    <View style={styles.queueList}>
                                        {sortedCutQueue.map((o) => {
                                            const deadline = getDeadlineMeta(o.dueDate, o.status);
                                            const isPending = o.status === 'pending';
                                            const isCutting = o.status === 'in-progress';
                                            const isDone = o.status === 'completed' || o.status === 'delivered';

                                            return (
                                                <View key={o.id} style={styles.queueRow}>
                                                    <TouchableOpacity
                                                        style={styles.queueInfo}
                                                        onPress={() => navigateTab('Orders')}
                                                        activeOpacity={0.75}
                                                    >
                                                        <View style={styles.queueTopLine}>
                                                            <Text style={styles.queueTitle} numberOfLines={1}>
                                                                {o.projectName}
                                                            </Text>
                                                            <Text
                                                                style={[
                                                                    styles.deadlineTag,
                                                                    MONO_FONT,
                                                                    deadline.urgent && styles.deadlineTagUrgent,
                                                                ]}
                                                            >
                                                                {deadline.label}
                                                            </Text>
                                                        </View>
                                                        <Text style={styles.queueMeta} numberOfLines={1}>
                                                            {o.orderNumber} · {o.clientName} · {currency}{o.price}
                                                        </Text>
                                                    </TouchableOpacity>

                                                    {isPending && (
                                                        <TouchableOpacity
                                                            style={styles.actionStartBtn}
                                                            onPress={() => updateOrder(o.id, { status: 'in-progress' })}
                                                            activeOpacity={0.82}
                                                        >
                                                            <Play size={11} color="#09090B" fill="#09090B" />
                                                            <Text style={styles.actionStartText}>Start Cut</Text>
                                                        </TouchableOpacity>
                                                    )}
                                                    {isCutting && (
                                                        <TouchableOpacity
                                                            style={styles.actionDoneBtn}
                                                            onPress={() => updateOrder(o.id, { status: 'completed' })}
                                                            activeOpacity={0.82}
                                                        >
                                                            <CheckCircle2 size={12} color="#34D399" />
                                                            <Text style={styles.actionDoneText}>Mark Done</Text>
                                                        </TouchableOpacity>
                                                    )}
                                                    {isDone && (
                                                        <View style={styles.donePill}>
                                                            <Text style={styles.donePillText}>Done ✓</Text>
                                                        </View>
                                                    )}
                                                </View>
                                            );
                                        })}
                                    </View>
                                )}
                            </View>

                            {/* Practical Drop SVG / DXF -> Instant Cut Estimate */}
                            <View style={styles.panelCard}>
                                <View style={styles.panelHeader}>
                                    <Text style={[styles.sectionEyebrow, MONO_FONT]}>
                                        DROP SVG / DXF → INSTANT ESTIMATE
                                    </Text>
                                    <Text style={styles.sectionMeta}>{selectedMaterial.name}</Text>
                                </View>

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

                                {!dropResult ? (
                                    <View
                                        {...webDropProps}
                                        style={[styles.dropzoneBox, isDraggingFile && styles.dropzoneBoxActive]}
                                    >
                                        <TouchableOpacity
                                            style={styles.dropzoneTouchable}
                                            onPress={() => {
                                                if (Platform.OS === 'web') {
                                                    fileInputRef.current?.click();
                                                } else {
                                                    navigateTab('Nesting Estimator');
                                                }
                                            }}
                                            activeOpacity={0.8}
                                        >
                                            <View style={styles.dropIconCircle}>
                                                <UploadCloud size={20} color={isDraggingFile ? '#FE7733' : '#FAFAFA'} />
                                            </View>
                                            <Text style={[styles.dropTitle, DISPLAY_FONT]}>
                                                {isDraggingFile
                                                    ? 'Release to measure cut path & price'
                                                    : 'Drop client .SVG or .DXF file here'}
                                            </Text>
                                            <Text style={styles.dropSub}>
                                                Extracts exact mm dimensions, total cut length, runtime &amp; suggested client quote.
                                            </Text>
                                            <View style={styles.dropBrowseBtn}>
                                                <Text style={styles.dropBrowseText}>Choose SVG / DXF File</Text>
                                            </View>
                                        </TouchableOpacity>
                                    </View>
                                ) : (
                                    <View style={styles.dropResultWrap}>
                                        <View style={[styles.dropResultTop, isMobile && { flexDirection: 'column' }]}>
                                            <View style={styles.dropPreviewBox}>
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
                                                            stroke="#FAFAFA"
                                                            strokeWidth={dropResult.strokeWidth}
                                                            fill="none"
                                                        />
                                                    ))}
                                                </Svg>
                                            </View>

                                            <View style={styles.dropMetricsCol}>
                                                <View style={styles.dropFileHeader}>
                                                    <Text style={styles.dropFileName} numberOfLines={1}>
                                                        {dropResult.fileName}
                                                    </Text>
                                                    <View style={styles.formatPill}>
                                                        <Text style={[styles.formatPillText, MONO_FONT]}>
                                                            {dropResult.format}
                                                        </Text>
                                                    </View>
                                                    <TouchableOpacity
                                                        onPress={() => {
                                                            setDropResult(null);
                                                            setDropError(null);
                                                        }}
                                                        style={styles.clearDropBtn}
                                                        accessibilityLabel="Clear vector file"
                                                    >
                                                        <X size={14} color="#A1A1AA" />
                                                    </TouchableOpacity>
                                                </View>

                                                <View style={styles.dropStatsGrid}>
                                                    <View style={styles.dropStatCell}>
                                                        <Text style={styles.dropStatLabel}>Size</Text>
                                                        <Text style={[styles.dropStatVal, MONO_FONT]}>
                                                            {dropResult.widthMm}×{dropResult.heightMm}mm
                                                        </Text>
                                                    </View>
                                                    <View style={styles.dropStatCell}>
                                                        <Text style={styles.dropStatLabel}>Cut Path</Text>
                                                        <Text style={[styles.dropStatVal, MONO_FONT]}>
                                                            {(dropResult.cutLengthMm / 1000).toFixed(2)} m
                                                        </Text>
                                                    </View>
                                                    <View style={styles.dropStatCell}>
                                                        <Text style={styles.dropStatLabel}>Est. Time</Text>
                                                        <Text style={[styles.dropStatVal, MONO_FONT]}>
                                                            {dropQuote ? formatDuration(dropQuote.estTimeSec) : '—'}
                                                        </Text>
                                                    </View>
                                                    <View style={styles.dropStatCell}>
                                                        <Text style={styles.dropStatLabel}>Client Price</Text>
                                                        <Text style={[styles.dropStatPrice, MONO_FONT]}>
                                                            {currency}{dropQuote?.totalPrice ?? 0}
                                                        </Text>
                                                    </View>
                                                </View>

                                                {/* Qty selector + action buttons */}
                                                <View style={styles.dropQtyRow}>
                                                    <Text style={styles.dropQtyLabel}>Qty:</Text>
                                                    {[1, 5, 10, 25].map((q) => (
                                                        <TouchableOpacity
                                                            key={q}
                                                            onPress={() => setDropQty(q)}
                                                            style={[
                                                                styles.miniChip,
                                                                dropQty === q && styles.miniChipActive,
                                                            ]}
                                                        >
                                                            <Text
                                                                style={[
                                                                    styles.miniChipText,
                                                                    dropQty === q && styles.miniChipTextActive,
                                                                ]}
                                                            >
                                                                ×{q}
                                                            </Text>
                                                        </TouchableOpacity>
                                                    ))}
                                                </View>
                                            </View>
                                        </View>

                                        <View style={styles.dropActionRow}>
                                            <TouchableOpacity
                                                style={styles.secondaryBtn}
                                                onPress={handleCopyDropQuote}
                                                activeOpacity={0.82}
                                            >
                                                {dropCopied ? (
                                                    <Check size={14} color="#34D399" />
                                                ) : (
                                                    <Copy size={14} color="#FAFAFA" />
                                                )}
                                                <Text style={styles.secondaryBtnText}>
                                                    {dropCopied ? 'Copied ✓' : 'Copy WhatsApp Quote'}
                                                </Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={styles.primarySmallBtn}
                                                onPress={handleAddDropToQueue}
                                                activeOpacity={0.85}
                                            >
                                                {dropSaved ? (
                                                    <Check size={14} color="#09090B" />
                                                ) : (
                                                    <Plus size={14} color="#09090B" strokeWidth={2.5} />
                                                )}
                                                <Text style={styles.primarySmallBtnText}>
                                                    {dropSaved ? 'Added to Queue ✓' : 'Add to Cut Queue'}
                                                </Text>
                                            </TouchableOpacity>
                                        </View>
                                    </View>
                                )}

                                {dropError && (
                                    <View style={styles.errorBanner}>
                                        <AlertCircle size={14} color="#FE7733" />
                                        <Text style={styles.errorBannerText}>{dropError}</Text>
                                    </View>
                                )}
                            </View>
                        </View>

                        {/* RIGHT COLUMN (42%): 10-Second WhatsApp Quick Quote + Workshop Pulse & Machine Care */}
                        <View style={[styles.opsColRight, isDesktop && styles.opsColRightDesktop]}>
                            {/* 10-Second WhatsApp Quick Quote */}
                            <View style={styles.panelCard}>
                                <View style={styles.panelHeader}>
                                    <View style={styles.panelTitleRow}>
                                        <MessageSquare size={13} color="#FE7733" />
                                        <Text style={[styles.sectionEyebrow, MONO_FONT]}>
                                            10-SEC WHATSAPP QUOTE
                                        </Text>
                                    </View>
                                    <Text style={styles.sectionMeta}>Live inventory rates</Text>
                                </View>

                                {/* Material Selector Pills */}
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.matScroll}>
                                    {availableMaterials.map((m) => {
                                        const active = m.id === selectedMaterial.id;
                                        return (
                                            <TouchableOpacity
                                                key={m.id}
                                                onPress={() => setSelectedMatId(m.id)}
                                                style={[styles.matChip, active && styles.matChipActive]}
                                                activeOpacity={0.8}
                                            >
                                                <Text style={[styles.matChipText, active && styles.matChipTextActive]}>
                                                    {m.name}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>

                                {/* Width x Height x Qty */}
                                <View style={styles.quoteInputsRow}>
                                    <View style={styles.quoteField}>
                                        <Text style={styles.quoteFieldLabel}>Width (mm)</Text>
                                        <TextInput
                                            value={quoteWidth}
                                            onChangeText={setQuoteWidth}
                                            keyboardType="numeric"
                                            style={[styles.quoteInput, MONO_FONT]}
                                            placeholder="200"
                                            placeholderTextColor="#52525B"
                                        />
                                    </View>
                                    <View style={styles.quoteField}>
                                        <Text style={styles.quoteFieldLabel}>Height (mm)</Text>
                                        <TextInput
                                            value={quoteHeight}
                                            onChangeText={setQuoteHeight}
                                            keyboardType="numeric"
                                            style={[styles.quoteInput, MONO_FONT]}
                                            placeholder="150"
                                            placeholderTextColor="#52525B"
                                        />
                                    </View>
                                    <View style={styles.quoteField}>
                                        <Text style={styles.quoteFieldLabel}>Qty</Text>
                                        <TextInput
                                            value={quoteQty}
                                            onChangeText={setQuoteQty}
                                            keyboardType="numeric"
                                            style={[styles.quoteInput, MONO_FONT]}
                                            placeholder="10"
                                            placeholderTextColor="#52525B"
                                        />
                                    </View>
                                </View>

                                {/* Markup Pills */}
                                <View style={styles.markupRow}>
                                    <Text style={styles.markupLabel}>Markup:</Text>
                                    <View style={styles.markupPills}>
                                        {MARKUP_OPTIONS.map((opt) => (
                                            <TouchableOpacity
                                                key={opt.value}
                                                onPress={() => setQuoteMarkup(opt.value)}
                                                style={[
                                                    styles.miniChip,
                                                    quoteMarkup === opt.value && styles.miniChipActive,
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.miniChipText,
                                                        quoteMarkup === opt.value && styles.miniChipTextActive,
                                                    ]}
                                                >
                                                    {opt.label}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </View>

                                {/* Live Quote Output Box */}
                                <View style={styles.quoteResultBox}>
                                    <View style={styles.quoteBreakdownCol}>
                                        <Text style={styles.quoteSmallLabel}>
                                            Cost {currency}{quickQuote.totalCost.toFixed(2)} · {formatDuration(quickQuote.estTimeSec)}
                                        </Text>
                                        <Text style={styles.quoteSmallLabel}>
                                            Unit {currency}{quickQuote.unitPrice.toFixed(2)} / pc
                                        </Text>
                                    </View>
                                    <View style={styles.quoteTotalCol}>
                                        <Text style={styles.quoteTotalLabel}>Client Quote</Text>
                                        <Text style={[styles.quoteTotalValue, DISPLAY_FONT]}>
                                            {currency}{quickQuote.totalPrice}
                                        </Text>
                                    </View>
                                </View>

                                {/* Actions */}
                                <View style={styles.quoteActionsRow}>
                                    <TouchableOpacity
                                        style={styles.primaryBtnFlex}
                                        onPress={handleCopyQuickQuote}
                                        activeOpacity={0.85}
                                    >
                                        {quoteCopied ? (
                                            <Check size={14} color="#09090B" />
                                        ) : (
                                            <Copy size={14} color="#09090B" />
                                        )}
                                        <Text style={styles.primarySmallBtnText}>
                                            {quoteCopied ? 'Copied for WhatsApp ✓' : 'Copy WhatsApp Quote'}
                                        </Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        style={styles.secondaryIconBtn}
                                        onPress={handleSaveQuickQuoteOrder}
                                        activeOpacity={0.82}
                                    >
                                        {quoteSaved ? (
                                            <Check size={14} color="#34D399" />
                                        ) : (
                                            <Plus size={14} color="#FAFAFA" />
                                        )}
                                        <Text style={styles.secondaryBtnText}>
                                            {quoteSaved ? 'Saved ✓' : 'Save Order'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {/* Workshop Pulse & Machine Care */}
                            <View style={styles.panelCard}>
                                <View style={styles.panelHeader}>
                                    <Text style={[styles.sectionEyebrow, MONO_FONT]}>
                                        WORKSHOP PULSE &amp; MACHINE
                                    </Text>
                                    {profile.machine?.powerWatts ? (
                                        <View style={styles.machineBadge}>
                                            <Cpu size={11} color="#A1A1AA" />
                                            <Text style={[styles.machineBadgeText, MONO_FONT]}>
                                                {profile.machine.powerWatts}W
                                            </Text>
                                        </View>
                                    ) : null}
                                </View>

                                {/* Order Pipeline Breakdown */}
                                <View style={styles.pulseBlock}>
                                    <View style={styles.pulseLabelRow}>
                                        <Text style={styles.pulseBlockTitle}>Order Pipeline</Text>
                                        <Text style={[styles.pulseBlockRight, MONO_FONT]}>
                                            {orders.length} total
                                        </Text>
                                    </View>
                                    <View style={styles.pipelineTrack}>
                                        {orders.length > 0 && (
                                            <>
                                                {activeCount > 0 && (
                                                    <View
                                                        style={[
                                                            styles.pipelineSeg,
                                                            { flex: activeCount / pipelineTotal, backgroundColor: '#FE7733' },
                                                        ]}
                                                    />
                                                )}
                                                {pendingCount > 0 && (
                                                    <View
                                                        style={[
                                                            styles.pipelineSeg,
                                                            { flex: pendingCount / pipelineTotal, backgroundColor: '#52525B' },
                                                        ]}
                                                    />
                                                )}
                                                {doneCount > 0 && (
                                                    <View
                                                        style={[
                                                            styles.pipelineSeg,
                                                            { flex: doneCount / pipelineTotal, backgroundColor: '#FAFAFA' },
                                                        ]}
                                                    />
                                                )}
                                            </>
                                        )}
                                    </View>
                                    <View style={styles.pipelineLegend}>
                                        <View style={styles.legendItem}>
                                            <View style={[styles.legendDot, { backgroundColor: '#FE7733' }]} />
                                            <Text style={styles.legendText}>{activeCount} Cutting</Text>
                                        </View>
                                        <View style={styles.legendItem}>
                                            <View style={[styles.legendDot, { backgroundColor: '#52525B' }]} />
                                            <Text style={styles.legendText}>{pendingCount} Queued</Text>
                                        </View>
                                        <View style={styles.legendItem}>
                                            <View style={[styles.legendDot, { backgroundColor: '#FAFAFA' }]} />
                                            <Text style={styles.legendText}>{doneCount} Done</Text>
                                        </View>
                                    </View>
                                </View>

                                {/* Inventory Health */}
                                <TouchableOpacity
                                    style={styles.pulseBlock}
                                    onPress={() => navigateTab('Materials')}
                                    activeOpacity={0.8}
                                >
                                    <View style={styles.pulseLabelRow}>
                                        <Text style={styles.pulseBlockTitle}>Inventory Health</Text>
                                        <Text style={[styles.pulseBlockRight, MONO_FONT]}>
                                            {currency}{stats.inventoryValue.toFixed(0)} stock
                                        </Text>
                                    </View>
                                    {lowStockMaterials.length > 0 ? (
                                        <View style={styles.lowStockList}>
                                            {lowStockMaterials.map((m) => (
                                                <View key={m.id} style={styles.lowStockRow}>
                                                    <View style={styles.lowStockNameWrap}>
                                                        <AlertCircle size={12} color="#FE7733" />
                                                        <Text style={styles.lowStockName} numberOfLines={1}>
                                                            {m.name}
                                                        </Text>
                                                    </View>
                                                    <Text style={[styles.lowStockQty, MONO_FONT]}>
                                                        {m.stock} left
                                                    </Text>
                                                </View>
                                            ))}
                                        </View>
                                    ) : (
                                        <Text style={styles.pulseOkText}>
                                            {stats.totalMaterials} sheet profiles stocked — zero low-stock alerts.
                                        </Text>
                                    )}
                                </TouchableOpacity>

                                {/* Machine & Optics Maintenance */}
                                <View style={styles.pulseBlock}>
                                    <View style={styles.pulseLabelRow}>
                                        <View style={styles.lensTitleRow}>
                                            <Wrench size={12} color="#A1A1AA" />
                                            <Text style={styles.pulseBlockTitle}>Optics &amp; Lens Care</Text>
                                        </View>
                                        <Text style={[styles.pulseBlockRight, MONO_FONT]}>
                                            {profile.machine?.workingArea || 'Laser Bed'}
                                        </Text>
                                    </View>
                                    <View style={styles.lensBottomRow}>
                                        <View style={styles.lensStatusWrap}>
                                            {lensStatus.needsAttention && <View style={styles.kpiAlertDot} />}
                                            <Text style={styles.lensStatusText} numberOfLines={1}>
                                                {lensStatus.text}
                                            </Text>
                                        </View>
                                        <TouchableOpacity
                                            style={styles.lensLogBtn}
                                            onPress={logLensCleaned}
                                            activeOpacity={0.8}
                                        >
                                            <Text style={styles.lensLogBtnText}>Log Cleaned</Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            </View>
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
    safe: { flex: 1, backgroundColor: '#09090B' },
    scroll: { paddingBottom: 40 },

    // Sample Data Banner
    sampleBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 10,
        backgroundColor: '#0E0E11',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 12,
        paddingHorizontal: 14,
        paddingVertical: 10,
        marginTop: 8,
        marginBottom: 8,
    },
    sampleBannerText: { fontSize: 12, color: '#A1A1AA' },
    sampleBannerBtn: {
        backgroundColor: '#18181D',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.14)',
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 5,
    },
    sampleBannerBtnText: { fontSize: 11, fontWeight: '700', color: '#FAFAFA' },

    // Header
    header: {
        paddingTop: 12,
        paddingBottom: 18,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
    },
    headerMobile: { flexDirection: 'column', alignItems: 'stretch', gap: 14 },
    headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
    avatar: {
        width: 42,
        height: 42,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
    },
    avatarFallback: {
        width: 42,
        height: 42,
        borderRadius: 12,
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarInitial: { fontSize: 16, fontWeight: '800', color: '#FAFAFA' },
    headerMeta: { flex: 1, minWidth: 0 },
    brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    brand: { fontSize: 20, fontWeight: '700', color: '#FAFAFA', letterSpacing: -0.3 },
    planPill: {
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
    },
    planPillPro: { borderColor: 'rgba(254,119,51,0.35)', backgroundColor: 'rgba(254,119,51,0.1)' },
    planPillText: { fontSize: 10, fontWeight: '700', color: '#A1A1AA', letterSpacing: 0.6 },
    planPillTextPro: { color: '#FE7733' },
    locationRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
    subtitle: { fontSize: 12, color: '#71717A' },

    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    headerActionsMobile: { width: '100%', flexWrap: 'wrap' },
    primaryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#FAFAFA',
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 10,
    },
    primaryBtnText: { fontSize: 12, fontWeight: '700', color: '#09090B' },
    orangeOutlineBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'transparent',
        borderWidth: 1,
        borderColor: 'rgba(254,119,51,0.55)',
        paddingHorizontal: 13,
        paddingVertical: 9,
        borderRadius: 10,
    },
    orangeOutlineBtnText: { fontSize: 12, fontWeight: '700', color: '#FE7733' },
    iconActionBtn: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: '#0E0E11',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        justifyContent: 'center',
        alignItems: 'center',
    },

    // Hero Quick-Prompt Card
    commandCard: {
        backgroundColor: '#0E0E11',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.09)',
        borderRadius: 16,
        padding: 15,
        marginBottom: 16,
        gap: 11,
    },
    commandTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    commandEyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FE7733' },
    commandEyebrow: { fontSize: 10, fontWeight: '700', color: '#A1A1AA', letterSpacing: 1.4 },
    creditsBadge: {
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 999,
        paddingHorizontal: 9,
        paddingVertical: 3,
    },
    creditsBadgeText: { fontSize: 11, fontWeight: '600', color: '#A1A1AA' },

    composerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 12,
        paddingLeft: 14,
        paddingRight: 6,
        paddingVertical: 5,
    },
    composerRowMobile: { flexDirection: 'column', alignItems: 'stretch', padding: 8 },
    composerInput: { flex: 1, color: '#FAFAFA', fontSize: 14, paddingVertical: 8 },
    composerInputMobile: { paddingHorizontal: 6, paddingVertical: 8 },
    composerBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#FAFAFA',
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 9,
    },
    composerBtnMobile: { width: '100%' },
    composerBtnText: { fontSize: 13, fontWeight: '700', color: '#09090B' },

    shortcutRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    shortcutChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 6,
    },
    shortcutText: { fontSize: 12, fontWeight: '600', color: '#D4D4D8' },

    // KPI Strip
    kpiStack: { gap: 12, marginBottom: 18 },
    gridRow: { flexDirection: 'row', gap: 12 },
    kpiCard: {
        flex: 1,
        minWidth: 0,
        backgroundColor: '#0E0E11',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 14,
        padding: 15,
        gap: 5,
    },
    kpiLabel: { fontSize: 12, fontWeight: '600', color: '#A1A1AA' },
    kpiValue: { fontSize: 26, fontWeight: '700', color: '#FAFAFA', letterSpacing: -0.5 },
    kpiSubRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    kpiAlertDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FE7733' },
    kpiSub: { fontSize: 11, color: '#71717A', flex: 1 },

    // Operations 2-Column Split
    opsSplit: { gap: 16 },
    opsSplitDesktop: { flexDirection: 'row', alignItems: 'flex-start' },
    opsColLeft: { width: '100%', gap: 16 },
    opsColLeftDesktop: { flex: 7, minWidth: 0 },
    opsColRight: { width: '100%', gap: 16 },
    opsColRightDesktop: { flex: 5, minWidth: 0 },

    panelCard: {
        backgroundColor: '#0E0E11',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 16,
        padding: 16,
        gap: 14,
    },
    panelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    panelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    sectionEyebrow: { fontSize: 11, fontWeight: '700', color: '#A1A1AA', letterSpacing: 1.3 },
    sectionMeta: { fontSize: 11, color: '#71717A' },
    seeAll: { fontSize: 12, fontWeight: '700', color: '#FE7733' },
    countPill: {
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 999,
        paddingHorizontal: 7,
        paddingVertical: 2,
    },
    countPillText: { fontSize: 10, color: '#D4D4D8', fontWeight: '600' },

    // Today's Cut Queue
    queueList: { gap: 8 },
    queueRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.06)',
        borderRadius: 11,
        paddingHorizontal: 13,
        paddingVertical: 11,
    },
    queueInfo: { flex: 1, minWidth: 0, gap: 4 },
    queueTopLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    queueTitle: { fontSize: 13, fontWeight: '700', color: '#FAFAFA', flex: 1 },
    deadlineTag: {
        fontSize: 9,
        fontWeight: '700',
        color: '#A1A1AA',
        backgroundColor: '#18181D',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 5,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    deadlineTagUrgent: {
        color: '#FE7733',
        backgroundColor: 'rgba(254,119,51,0.1)',
        borderColor: 'rgba(254,119,51,0.3)',
    },
    queueMeta: { fontSize: 12, color: '#71717A' },

    actionStartBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: '#FAFAFA',
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 8,
    },
    actionStartText: { fontSize: 11, fontWeight: '700', color: '#09090B' },
    actionDoneBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'rgba(16,185,129,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(16,185,129,0.35)',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
    },
    actionDoneText: { fontSize: 11, fontWeight: '700', color: '#34D399' },
    donePill: {
        paddingHorizontal: 9,
        paddingVertical: 5,
        borderRadius: 8,
        backgroundColor: '#18181D',
    },
    donePillText: { fontSize: 11, fontWeight: '600', color: '#71717A' },

    emptyState: { alignItems: 'center', paddingVertical: 24, paddingHorizontal: 14, gap: 8 },
    emptyIconCircle: {
        width: 42,
        height: 42,
        borderRadius: 12,
        backgroundColor: '#18181D',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 2,
    },
    emptyTitle: { fontSize: 15, fontWeight: '700', color: '#FAFAFA' },
    emptySub: { fontSize: 12, color: '#71717A', textAlign: 'center', lineHeight: 18, maxWidth: 320 },
    emptyCtaBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#FAFAFA',
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 9,
        marginTop: 4,
    },
    emptyCtaText: { fontSize: 12, fontWeight: '700', color: '#09090B' },

    // Drop SVG/DXF Dropzone
    dropzoneBox: {
        backgroundColor: '#131316',
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: 'rgba(255,255,255,0.16)',
        borderRadius: 12,
    },
    dropzoneBoxActive: {
        borderColor: '#FE7733',
        backgroundColor: 'rgba(254,119,51,0.06)',
    },
    dropzoneTouchable: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 26,
        paddingHorizontal: 16,
        gap: 8,
    },
    dropIconCircle: {
        width: 42,
        height: 42,
        borderRadius: 11,
        backgroundColor: '#18181D',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 2,
    },
    dropTitle: { fontSize: 14, fontWeight: '700', color: '#FAFAFA', textAlign: 'center' },
    dropSub: { fontSize: 12, color: '#71717A', textAlign: 'center', lineHeight: 17, maxWidth: 380 },
    dropBrowseBtn: {
        marginTop: 4,
        backgroundColor: '#18181D',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 7,
    },
    dropBrowseText: { fontSize: 12, fontWeight: '600', color: '#FAFAFA' },

    dropResultWrap: { gap: 12 },
    dropResultTop: { flexDirection: 'row', gap: 14, alignItems: 'stretch' },
    dropPreviewBox: {
        width: 126,
        height: 126,
        backgroundColor: '#09090B',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 11,
        padding: 10,
        alignSelf: 'center',
    },
    dropMetricsCol: { flex: 1, minWidth: 0, gap: 10 },
    dropFileHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    dropFileName: { fontSize: 13, fontWeight: '700', color: '#FAFAFA', flex: 1 },
    formatPill: {
        backgroundColor: '#18181D',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        borderRadius: 5,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    formatPillText: { fontSize: 9, fontWeight: '700', color: '#A1A1AA' },
    clearDropBtn: {
        width: 26,
        height: 26,
        borderRadius: 7,
        backgroundColor: '#18181D',
        justifyContent: 'center',
        alignItems: 'center',
    },
    dropStatsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    dropStatCell: {
        flex: 1,
        minWidth: '42%',
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.06)',
        borderRadius: 9,
        paddingHorizontal: 10,
        paddingVertical: 8,
        gap: 2,
    },
    dropStatLabel: { fontSize: 10, color: '#71717A', fontWeight: '600' },
    dropStatVal: { fontSize: 13, color: '#FAFAFA', fontWeight: '700' },
    dropStatPrice: { fontSize: 14, color: '#FE7733', fontWeight: '800' },
    dropQtyRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    dropQtyLabel: { fontSize: 11, color: '#71717A', fontWeight: '600', marginRight: 2 },
    dropActionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },

    errorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: 'rgba(254,119,51,0.08)',
        borderWidth: 1,
        borderColor: 'rgba(254,119,51,0.3)',
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 9,
    },
    errorBannerText: { fontSize: 12, color: '#FE7733', flex: 1 },

    // 10-Second WhatsApp Quick Quote
    matScroll: { gap: 6, paddingBottom: 2 },
    matChip: {
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 6,
    },
    matChipActive: {
        backgroundColor: 'rgba(254,119,51,0.12)',
        borderColor: 'rgba(254,119,51,0.45)',
    },
    matChipText: { fontSize: 11, fontWeight: '600', color: '#A1A1AA' },
    matChipTextActive: { color: '#FAFAFA' },

    quoteInputsRow: { flexDirection: 'row', gap: 8 },
    quoteField: { flex: 1, gap: 4 },
    quoteFieldLabel: { fontSize: 10, fontWeight: '600', color: '#71717A' },
    quoteInput: {
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.09)',
        borderRadius: 9,
        paddingHorizontal: 10,
        paddingVertical: 8,
        fontSize: 13,
        fontWeight: '700',
        color: '#FAFAFA',
    },

    markupRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    markupLabel: { fontSize: 11, fontWeight: '600', color: '#71717A' },
    markupPills: { flexDirection: 'row', gap: 6 },
    miniChip: {
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 7,
        paddingHorizontal: 9,
        paddingVertical: 4,
    },
    miniChipActive: { backgroundColor: '#FAFAFA', borderColor: '#FAFAFA' },
    miniChipText: { fontSize: 11, fontWeight: '700', color: '#A1A1AA' },
    miniChipTextActive: { color: '#09090B' },

    quoteResultBox: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 12,
        paddingHorizontal: 13,
        paddingVertical: 11,
    },
    quoteBreakdownCol: { gap: 3 },
    quoteSmallLabel: { fontSize: 11, color: '#A1A1AA' },
    quoteTotalCol: { alignItems: 'flex-end' },
    quoteTotalLabel: { fontSize: 10, color: '#71717A', fontWeight: '600' },
    quoteTotalValue: { fontSize: 22, fontWeight: '800', color: '#FAFAFA' },

    quoteActionsRow: { flexDirection: 'row', gap: 8 },
    primaryBtnFlex: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#FAFAFA',
        borderRadius: 10,
        paddingVertical: 10,
        paddingHorizontal: 12,
    },
    primarySmallBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#FAFAFA',
        borderRadius: 9,
        paddingVertical: 9,
        paddingHorizontal: 12,
    },
    primarySmallBtnText: { fontSize: 12, fontWeight: '700', color: '#09090B' },
    secondaryBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
        borderRadius: 9,
        paddingVertical: 9,
        paddingHorizontal: 12,
    },
    secondaryIconBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
        borderRadius: 10,
        paddingVertical: 10,
        paddingHorizontal: 13,
    },
    secondaryBtnText: { fontSize: 12, fontWeight: '700', color: '#FAFAFA' },

    // Workshop Pulse & Machine Care
    machineBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 6,
        paddingHorizontal: 7,
        paddingVertical: 3,
    },
    machineBadgeText: { fontSize: 10, color: '#A1A1AA', fontWeight: '600' },
    pulseBlock: {
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.06)',
        borderRadius: 11,
        padding: 12,
        gap: 9,
    },
    pulseLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    pulseBlockTitle: { fontSize: 12, fontWeight: '700', color: '#FAFAFA' },
    pulseBlockRight: { fontSize: 11, color: '#71717A' },
    pipelineTrack: {
        flexDirection: 'row',
        height: 6,
        borderRadius: 999,
        backgroundColor: '#1E1E24',
        overflow: 'hidden',
        gap: 2,
    },
    pipelineSeg: { height: '100%', borderRadius: 999 },
    pipelineLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    legendDot: { width: 6, height: 6, borderRadius: 3 },
    legendText: { fontSize: 11, color: '#A1A1AA' },

    lowStockList: { gap: 6 },
    lowStockRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    lowStockNameWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
    lowStockName: { fontSize: 12, color: '#D4D4D8', flex: 1 },
    lowStockQty: { fontSize: 11, fontWeight: '700', color: '#FE7733' },
    pulseOkText: { fontSize: 12, color: '#71717A', lineHeight: 17 },

    lensTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    lensBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    lensStatusWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
    lensStatusText: { fontSize: 12, color: '#A1A1AA', flex: 1 },
    lensLogBtn: {
        backgroundColor: '#18181D',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        borderRadius: 7,
        paddingHorizontal: 10,
        paddingVertical: 5,
    },
    lensLogBtnText: { fontSize: 11, fontWeight: '700', color: '#FAFAFA' },
});
