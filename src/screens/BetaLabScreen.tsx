import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    SafeAreaView,
    ScrollView,
    TouchableOpacity,
    TextInput,
    Platform,
    Linking,
    useWindowDimensions,
} from 'react-native';
import Svg, { Rect, Circle, Path, Polygon, Text as SvgText, Defs, LinearGradient, Stop } from 'react-native-svg';
import {
    FlaskConical,
    Users,
    Eye,
    ShieldCheck,
    Link2,
    Download,
    Upload,
    Copy,
    Check,
    ExternalLink,
    AlertTriangle,
    ChevronLeft,
    ChevronRight,
    Sparkles,
    Plus,
    Trash2,
} from 'lucide-react-native';
import { triggerFileDownload } from '../lib/dxf-generator';
import {
    generateBatchPersonalization,
    parseNameList,
    cleanLaserSvg,
    DIRTY_SAMPLE_SVG,
    buildProofShareUrl,
    buildQuoteShareUrl,
    type BatchShape,
    type ProofMaterial,
    type ProofShape,
    type QuoteMaterialRate,
} from '../lib/betaEngines';

const C = {
    bg: '#09090B',
    surface: '#0E0E11',
    card: '#131316',
    hover: '#18181D',
    border: 'rgba(255,255,255,0.08)',
    borderStrong: 'rgba(255,255,255,0.14)',
    orange: '#FE7733',
    lime: '#B1FA63',
    green: '#10B981',
    amber: '#F59E0B',
    red: '#EF4444',
    text: '#FAFAFA',
    sub: '#A1A1AA',
    muted: '#71717A',
};

type BetaTab = 'batch' | 'proof' | 'cleaner' | 'quotelink';

const BETA_TABS: { id: BetaTab; label: string; Icon: any }[] = [
    { id: 'batch', label: 'Batch Names', Icon: Users },
    { id: 'proof', label: 'Client Proof', Icon: Eye },
    { id: 'cleaner', label: 'SVG Cleaner', Icon: ShieldCheck },
    { id: 'quotelink', label: 'Quote Link', Icon: Link2 },
];

const DEFAULT_BATCH_NAMES = [
    'Emma Johnson',
    'Liam Carter',
    'Olivia Brooks',
    'Noah Bennett',
    'Ava Reynolds',
    'Ethan Hayes',
    'Sophia Turner',
    'Mason Walker',
    'Harper Collins',
    'Lucas Morgan',
    'Chloe Reed',
    'Daniel Foster',
].join('\n');

const SAMPLE_50_NAMES = [
    'Olivia Carter', 'Liam Anderson', 'Emma Thompson', 'Noah Martinez', 'Ava Robinson',
    'Elijah Clark', 'Sophia Rodriguez', 'Lucas Lewis', 'Isabella Lee', 'Mason Walker',
    'Mia Hall', 'Ethan Allen', 'Charlotte Young', 'Logan Hernandez', 'Amelia King',
    'Aiden Wright', 'Harper Lopez', 'Jackson Hill', 'Evelyn Scott', 'Sebastian Green',
    'Abigail Adams', 'Mateo Baker', 'Emily Gonzalez', 'Jack Nelson', 'Elizabeth Carter',
    'Owen Mitchell', 'Mila Perez', 'Theodore Roberts', 'Ella Turner', 'Alexander Phillips',
    'Avery Campbell', 'Samuel Parker', 'Sofia Evans', 'Henry Edwards', 'Camila Collins',
    'Joseph Stewart', 'Aria Sanchez', 'Benjamin Morris', 'Scarlett Rogers', 'David Reed',
    'Victoria Cook', 'Daniel Morgan', 'Madison Bell', 'Michael Murphy', 'Luna Bailey',
    'Wyatt Rivera', 'Grace Cooper', 'Matthew Richardson', 'Chloe Cox', 'Julian Howard',
].join('\n');

const BED_PRESETS = [
    { label: '400×400', w: 400, h: 400 },
    { label: '600×400', w: 600, h: 400 },
    { label: '900×600', w: 900, h: 600 },
];

const BATCH_SHAPES: { id: BatchShape; label: string; w: string; h: string }[] = [
    { id: 'keychain', label: 'Keychain', w: '75', h: '26' },
    { id: 'placecard', label: 'Place Card', w: '95', h: '36' },
    { id: 'luggage-tag', label: 'Luggage Tag', w: '90', h: '42' },
    { id: 'coaster', label: 'Coaster', w: '95', h: '95' },
    { id: 'ornament', label: 'Ornament', w: '80', h: '80' },
];

const PROOF_MATERIALS: Record<ProofMaterial, { label: string; bg1: string; bg2: string; stroke: string; ink: string; grain: string }> = {
    birch: { label: 'Baltic Birch', bg1: '#E5CFA8', bg2: '#CFAF7D', stroke: '#8C6239', ink: '#3B2314', grain: 'rgba(120,78,34,0.12)' },
    walnut: { label: 'Dark Walnut', bg1: '#5C3A21', bg2: '#3D2514', stroke: '#2A180C', ink: '#EEDCC6', grain: 'rgba(255,220,180,0.08)' },
    'acrylic-black': { label: 'Black Acrylic', bg1: '#1C1C22', bg2: '#0E0E12', stroke: '#3F3F46', ink: '#F4F4F5', grain: 'rgba(255,255,255,0.06)' },
    slate: { label: 'Charcoal Slate', bg1: '#2E3239', bg2: '#1E2126', stroke: '#4B5563', ink: '#E5E7EB', grain: 'rgba(255,255,255,0.07)' },
    brass: { label: 'Brushed Brass', bg1: '#D4B064', bg2: '#A9833C', stroke: '#7A5B21', ink: '#2B1F0A', grain: 'rgba(255,248,210,0.18)' },
};

const PROOF_SHAPES: { id: ProofShape; label: string }[] = [
    { id: 'rect', label: 'Rect' },
    { id: 'rounded', label: 'Rounded' },
    { id: 'circle', label: 'Circle' },
    { id: 'arch', label: 'Arch' },
    { id: 'hex', label: 'Hex' },
];

const DEFAULT_QUOTE_MATERIALS: QuoteMaterialRate[] = [
    { id: 'birch_3', name: 'Baltic Birch Plywood', thicknessMm: 3, pricePerSqm: 28, speedMmS: 22 },
    { id: 'acrylic_3', name: 'Black Cast Acrylic', thicknessMm: 3, pricePerSqm: 45, speedMmS: 18 },
    { id: 'acrylic_5', name: 'Clear Cast Acrylic', thicknessMm: 5, pricePerSqm: 68, speedMmS: 10 },
    { id: 'slate_5', name: 'Engraved Slate', thicknessMm: 5, pricePerSqm: 55, speedMmS: 35 },
];

function BetaPill({ compact = false }: { compact?: boolean }) {
    return (
        <View style={[styles.betaPill, compact && styles.betaPillCompact]}>
            <Text style={[styles.betaPillText, compact && styles.betaPillTextCompact]}>BETA</Text>
        </View>
    );
}

function CopyFeedbackBtn({
    label,
    copiedLabel = 'Copied!',
    onCopy,
    primary = false,
}: {
    label: string;
    copiedLabel?: string;
    onCopy: () => void;
    primary?: boolean;
}) {
    const [copied, setCopied] = useState(false);
    const handle = () => {
        onCopy();
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    };
    return (
        <TouchableOpacity
            onPress={handle}
            activeOpacity={0.8}
            style={[styles.actionBtn, primary && styles.actionBtnPrimary]}
        >
            {copied ? (
                <Check size={14} color={primary ? '#09090B' : C.green} strokeWidth={2.2} />
            ) : (
                <Copy size={14} color={primary ? '#09090B' : C.text} strokeWidth={2} />
            )}
            <Text style={[styles.actionBtnText, primary && styles.actionBtnTextPrimary]}>
                {copied ? copiedLabel : label}
            </Text>
        </TouchableOpacity>
    );
}

function copyText(text: string) {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(text).catch(() => {});
    }
}

export default function BetaLabScreen({ route, navigation }: any) {
    const { width } = useWindowDimensions();
    const isWide = width >= 980;

    const validTabs: BetaTab[] = ['batch', 'proof', 'cleaner', 'quotelink'];
    const incomingTab: BetaTab = validTabs.includes(route?.params?.betaTab)
        ? route.params.betaTab
        : 'batch';
    const [activeTab, setActiveTab] = useState<BetaTab>(incomingTab);

    useEffect(() => {
        if (incomingTab !== activeTab) {
            setActiveTab(incomingTab);
        }
    }, [incomingTab]);

    const selectTab = (tab: BetaTab) => {
        setActiveTab(tab);
        if (navigation && typeof navigation.setParams === 'function') {
            navigation.setParams({ betaTab: tab });
        }
    };

    // -----------------------------------------------------------------------
    // 1. Batch Names state
    // -----------------------------------------------------------------------
    const [batchNamesRaw, setBatchNamesRaw] = useState(DEFAULT_BATCH_NAMES);
    const [batchShape, setBatchShape] = useState<BatchShape>('keychain');
    const [itemW, setItemW] = useState('75');
    const [itemH, setItemH] = useState('26');
    const [holeDia, setHoleDia] = useState('4');
    const [bedW, setBedW] = useState('600');
    const [bedH, setBedH] = useState('400');
    const [batchSpacing, setBatchSpacing] = useState('3');
    const [batchMode, setBatchMode] = useState<'engrave' | 'score'>('engrave');
    const [sheetIdx, setSheetIdx] = useState(0);
    const batchFileRef = useRef<any>(null);

    const parsedNames = useMemo(() => parseNameList(batchNamesRaw), [batchNamesRaw]);
    const batchResult = useMemo(
        () =>
            generateBatchPersonalization({
                names: parsedNames,
                shape: batchShape,
                itemWidthMm: parseFloat(itemW) || 75,
                itemHeightMm: parseFloat(itemH) || 26,
                holeDiameterMm: parseFloat(holeDia) || 4,
                bedWidthMm: parseFloat(bedW) || 600,
                bedHeightMm: parseFloat(bedH) || 400,
                spacingMm: parseFloat(batchSpacing) || 3,
                mode: batchMode,
            }),
        [parsedNames, batchShape, itemW, itemH, holeDia, bedW, bedH, batchSpacing, batchMode]
    );

    const clampedSheetIdx = Math.min(sheetIdx, Math.max(0, batchResult.sheets.length - 1));
    const currentSheet = batchResult.sheets[clampedSheetIdx];
    const batchPreviewUri = useMemo(() => {
        if (!currentSheet) return '';
        return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(currentSheet.svg)}`;
    }, [currentSheet]);

    // -----------------------------------------------------------------------
    // 2. Client Proof state
    // -----------------------------------------------------------------------
    const [proofShop, setProofShop] = useState('0Machine Studio');
    const [proofClient, setProofClient] = useState('Emma & Ryan');
    const [proofTitle, setProofTitle] = useState('Custom Wedding Welcome Sign');
    const [proofLine1, setProofLine1] = useState('Emma & Ryan');
    const [proofLine2, setProofLine2] = useState('JUNE 14 · 2026');
    const [proofMaterial, setProofMaterial] = useState<ProofMaterial>('walnut');
    const [proofShape, setProofShape] = useState<ProofShape>('arch');
    const [proofW, setProofW] = useState('180');
    const [proofH, setProofH] = useState('240');
    const [proofQty, setProofQty] = useState('1');
    const [proofPrice, setProofPrice] = useState('$65');
    const [proofNotes, setProofNotes] = useState('Please double-check exact spelling of both names & wedding date before laser cutting.');
    const [proofWhatsapp, setProofWhatsapp] = useState('');

    const proofUrl = useMemo(
        () =>
            buildProofShareUrl({
                shop: proofShop,
                client: proofClient,
                title: proofTitle,
                line1: proofLine1,
                line2: proofLine2,
                material: proofMaterial,
                shape: proofShape,
                widthMm: parseFloat(proofW) || 180,
                heightMm: parseFloat(proofH) || 240,
                qty: parseInt(proofQty, 10) || 1,
                price: proofPrice,
                notes: proofNotes,
                whatsapp: proofWhatsapp,
            }),
        [proofShop, proofClient, proofTitle, proofLine1, proofLine2, proofMaterial, proofShape, proofW, proofH, proofQty, proofPrice, proofNotes, proofWhatsapp]
    );

    const handleDownloadProofPng = () => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return;
        const mat = PROOF_MATERIALS[proofMaterial];
        const canvas = document.createElement('canvas');
        canvas.width = 1000;
        canvas.height = 700;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#09090B';
        ctx.fillRect(0, 0, 1000, 700);

        ctx.fillStyle = '#A1A1AA';
        ctx.font = '600 18px sans-serif';
        ctx.fillText(`${proofShop.toUpperCase()}  ·  CLIENT PROOF (BETA)`, 48, 52);

        ctx.fillStyle = '#FAFAFA';
        ctx.font = '700 28px sans-serif';
        ctx.fillText(proofTitle, 48, 92);

        // Mockup board
        const bx = 260, by = 140, bw = 480, bh = 380;
        const grad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
        grad.addColorStop(0, mat.bg1);
        grad.addColorStop(1, mat.bg2);
        ctx.fillStyle = grad;
        ctx.strokeStyle = mat.stroke;
        ctx.lineWidth = 4;
        ctx.beginPath();
        if (proofShape === 'circle') {
            ctx.arc(bx + bw / 2, by + bh / 2, 170, 0, Math.PI * 2);
        } else {
            ctx.roundRect(bx, by, bw, bh, proofShape === 'arch' ? 220 : proofShape === 'rounded' ? 28 : 4);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = mat.ink;
        ctx.textAlign = 'center';
        ctx.font = '700 42px serif';
        ctx.fillText(proofLine1 || 'Your Text', bx + bw / 2, by + bh / 2 - 8);
        if (proofLine2) {
            ctx.font = '600 20px sans-serif';
            ctx.fillText(proofLine2, bx + bw / 2, by + bh / 2 + 34);
        }

        ctx.textAlign = 'left';
        ctx.fillStyle = '#A1A1AA';
        ctx.font = '500 16px monospace';
        ctx.fillText(`Size: ${proofW} × ${proofH} mm   ·   Qty: ${proofQty}   ·   Price: ${proofPrice}   ·   Material: ${mat.label}`, 48, 600);
        ctx.fillStyle = '#71717A';
        ctx.font = '500 14px sans-serif';
        ctx.fillText(`Client: ${proofClient}  |  Generated with 0Machine Client Proof (BETA)`, 48, 636);

        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `0machine-proof-${Date.now()}.png`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => document.body.removeChild(a), 150);
    };

    // -----------------------------------------------------------------------
    // 3. SVG Pre-Flight Cleaner state
    // -----------------------------------------------------------------------
    const [cleanerInputSvg, setCleanerInputSvg] = useState(DIRTY_SAMPLE_SVG);
    const [cleanerFileName, setCleanerFileName] = useState('sample-dirty-tag.svg');
    const [optDedup, setOptDedup] = useState(true);
    const [optSpecks, setOptSpecks] = useState(true);
    const [optHairline, setOptHairline] = useState(true);
    const [optColors, setOptColors] = useState(true);
    const cleanerFileRef = useRef<any>(null);

    const cleanerResult = useMemo(
        () =>
            cleanLaserSvg(cleanerInputSvg, {
                removeDuplicates: optDedup,
                removeSpecks: optSpecks,
                minSpeckMm: 0.5,
                normalizeHairline: optHairline,
                mapLightBurnColors: optColors,
            }),
        [cleanerInputSvg, optDedup, optSpecks, optHairline, optColors]
    );

    const cleanedPreviewUri = useMemo(
        () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanerResult.cleanedSvg)}`,
        [cleanerResult.cleanedSvg]
    );

    // -----------------------------------------------------------------------
    // 4. Instant Quote Link state
    // -----------------------------------------------------------------------
    const [qShop, setQShop] = useState('My Laser Workshop');
    const [qWhatsapp, setQWhatsapp] = useState('');
    const [qCurrency, setQCurrency] = useState('$');
    const [qMachineRate, setQMachineRate] = useState('0.75');
    const [qMarkup, setQMarkup] = useState('45');
    const [qMinOrder, setQMinOrder] = useState('15');
    const [qMaterials, setQMaterials] = useState<QuoteMaterialRate[]>(DEFAULT_QUOTE_MATERIALS);

    const quoteUrl = useMemo(
        () =>
            buildQuoteShareUrl({
                shop: qShop,
                whatsapp: qWhatsapp,
                currency: qCurrency,
                machineRatePerMin: parseFloat(qMachineRate) || 0.75,
                markupPct: parseFloat(qMarkup) || 45,
                minOrder: parseFloat(qMinOrder) || 15,
                materials: qMaterials,
            }),
        [qShop, qWhatsapp, qCurrency, qMachineRate, qMarkup, qMinOrder, qMaterials]
    );

    const embedSnippet = `<iframe src="${quoteUrl}" title="${qShop} Instant Laser Quote" style="width:100%;height:680px;border:0;border-radius:16px;background:#09090B;"></iframe>`;

    const updateMaterial = (idx: number, patch: Partial<QuoteMaterialRate>) => {
        setQMaterials((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
    };

    const addMaterial = () => {
        setQMaterials((prev) => [
            ...prev,
            { id: `mat_${Date.now()}`, name: 'Walnut Veneer', thicknessMm: 3, pricePerSqm: 52, speedMmS: 20 },
        ]);
    };

    const matPreview = PROOF_MATERIALS[proofMaterial];

    return (
        <SafeAreaView style={styles.safe}>
            {/* Header + Beta Tab Bar */}
            <View style={styles.header}>
                <View style={styles.headerLeft}>
                    <View style={styles.headerIconWrap}>
                        <FlaskConical size={18} color={C.lime} strokeWidth={2} />
                    </View>
                    <View>
                        <View style={styles.headerTitleRow}>
                            <Text style={styles.headerTitle}>Pro Lab</Text>
                            <BetaPill />
                        </View>
                        <Text style={styles.headerSub}>
                            Experimental workshop business tools — test &amp; share feedback before GA
                        </Text>
                    </View>
                </View>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.tabsRow}
                >
                    {BETA_TABS.map(({ id, label, Icon }) => {
                        const active = activeTab === id;
                        return (
                            <TouchableOpacity
                                key={id}
                                onPress={() => selectTab(id)}
                                activeOpacity={0.78}
                                style={[styles.tabPill, active && styles.tabPillActive]}
                            >
                                <Icon size={14} color={active ? C.orange : C.muted} strokeWidth={2} />
                                <Text style={[styles.tabPillText, active && styles.tabPillTextActive]}>
                                    {label}
                                </Text>
                                <BetaPill compact />
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
                {/* --------------------------------------------------------- */}
                {/* TAB 1: BATCH NAMES (BETA)                                  */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'batch' && (
                    <View style={[styles.grid, isWide && styles.gridWide]}>
                        <View style={[styles.panel, isWide && { flex: 1.05 }]}>
                            <View style={styles.panelHeader}>
                                <Text style={styles.panelTitle}>Batch Personalization</Text>
                                <BetaPill compact />
                            </View>
                            <Text style={styles.panelDesc}>
                                Paste 10–500 names once. Auto-shrinks long names to fit and nests onto LightBurn-ready SVG/DXF sheets.
                            </Text>

                            <Text style={styles.fieldLabel}>ITEM SHAPE</Text>
                            <View style={styles.chipWrap}>
                                {BATCH_SHAPES.map((s) => {
                                    const active = batchShape === s.id;
                                    return (
                                        <TouchableOpacity
                                            key={s.id}
                                            style={[styles.chip, active && styles.chipActive]}
                                            onPress={() => {
                                                setBatchShape(s.id);
                                                setItemW(s.w);
                                                setItemH(s.h);
                                            }}
                                        >
                                            <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.label}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>WIDTH (mm)</Text>
                                    <TextInput style={styles.input} value={itemW} onChangeText={setItemW} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>HEIGHT (mm)</Text>
                                    <TextInput style={styles.input} value={itemH} onChangeText={setItemH} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>HOLE (mm)</Text>
                                    <TextInput style={styles.input} value={holeDia} onChangeText={setHoleDia} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>GAP (mm)</Text>
                                    <TextInput style={styles.input} value={batchSpacing} onChangeText={setBatchSpacing} keyboardType="decimal-pad" />
                                </View>
                            </View>

                            <View style={styles.rowBetween}>
                                <Text style={styles.fieldLabel}>LASER BED SIZE (mm)</Text>
                                <View style={styles.chipRow}>
                                    {BED_PRESETS.map((p) => (
                                        <TouchableOpacity
                                            key={p.label}
                                            style={[
                                                styles.miniChip,
                                                bedW === String(p.w) && bedH === String(p.h) && styles.chipActive,
                                            ]}
                                            onPress={() => {
                                                setBedW(String(p.w));
                                                setBedH(String(p.h));
                                            }}
                                        >
                                            <Text style={styles.miniChipText}>{p.label}</Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>
                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <TextInput style={styles.input} value={bedW} onChangeText={setBedW} keyboardType="decimal-pad" placeholder="600" placeholderTextColor={C.muted} />
                                </View>
                                <View style={styles.inputCol}>
                                    <TextInput style={styles.input} value={bedH} onChangeText={setBedH} keyboardType="decimal-pad" placeholder="400" placeholderTextColor={C.muted} />
                                </View>
                                <TouchableOpacity
                                    style={[styles.modeToggle, batchMode === 'engrave' && styles.chipActive]}
                                    onPress={() => setBatchMode('engrave')}
                                >
                                    <Text style={[styles.chipText, batchMode === 'engrave' && styles.chipTextActive]}>Engrave</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.modeToggle, batchMode === 'score' && styles.chipActive]}
                                    onPress={() => setBatchMode('score')}
                                >
                                    <Text style={[styles.chipText, batchMode === 'score' && styles.chipTextActive]}>Score</Text>
                                </TouchableOpacity>
                            </View>

                            <View style={styles.rowBetween}>
                                <Text style={styles.fieldLabel}>NAMES ({parsedNames.length})</Text>
                                <View style={styles.chipRow}>
                                    <TouchableOpacity
                                        style={styles.miniChip}
                                        onPress={() => {
                                            setBatchNamesRaw(SAMPLE_50_NAMES);
                                            setSheetIdx(0);
                                        }}
                                    >
                                        <Sparkles size={11} color={C.orange} />
                                        <Text style={styles.miniChipText}>Load 50 Wedding Names</Text>
                                    </TouchableOpacity>
                                    {Platform.OS === 'web' && (
                                        <TouchableOpacity
                                            style={styles.miniChip}
                                            onPress={() => batchFileRef.current?.click()}
                                        >
                                            <Upload size={11} color={C.sub} />
                                            <Text style={styles.miniChipText}>TXT / CSV</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                            </View>
                            {Platform.OS === 'web' && (
                                /* @ts-ignore hidden web file input */
                                <input
                                    ref={batchFileRef}
                                    type="file"
                                    accept=".txt,.csv"
                                    style={{ display: 'none' }}
                                    onChange={(e: any) => {
                                        const file = e.target.files?.[0];
                                        if (!file) return;
                                        file.text().then((txt: string) => {
                                            setBatchNamesRaw(txt);
                                            setSheetIdx(0);
                                        });
                                        e.target.value = '';
                                    }}
                                />
                            )}
                            <TextInput
                                style={[styles.input, styles.textarea]}
                                value={batchNamesRaw}
                                onChangeText={(v) => {
                                    setBatchNamesRaw(v);
                                    setSheetIdx(0);
                                }}
                                multiline
                                placeholder="One name per line (or comma-separated)..."
                                placeholderTextColor={C.muted}
                            />
                        </View>

                        <View style={[styles.panel, isWide && { flex: 1.25 }]}>
                            <View style={styles.statsStrip}>
                                <View style={styles.statCell}>
                                    <Text style={styles.statVal}>{batchResult.totalNames}</Text>
                                    <Text style={styles.statLbl}>ITEMS</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={styles.statVal}>{batchResult.perSheetCapacity}</Text>
                                    <Text style={styles.statLbl}>PER SHEET</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={[styles.statVal, { color: C.orange }]}>{batchResult.totalSheets}</Text>
                                    <Text style={styles.statLbl}>SHEETS</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={[styles.statVal, { color: C.green }]}>{batchResult.utilizationPct}%</Text>
                                    <Text style={styles.statLbl}>YIELD</Text>
                                </View>
                            </View>

                            <View style={styles.previewBox}>
                                {Platform.OS === 'web' && batchPreviewUri ? (
                                    /* @ts-ignore safe data-URI img preview */
                                    <img
                                        src={batchPreviewUri}
                                        alt="Batch sheet preview"
                                        style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 8, background: '#FFFFFF' }}
                                    />
                                ) : (
                                    <Text style={styles.mutedCenter}>
                                        {batchResult.totalNames} items across {batchResult.totalSheets} sheet(s).
                                    </Text>
                                )}
                            </View>

                            <View style={styles.actionsBar}>
                                {batchResult.totalSheets > 1 && (
                                    <View style={styles.pager}>
                                        <TouchableOpacity
                                            style={styles.pagerBtn}
                                            onPress={() => setSheetIdx(Math.max(0, clampedSheetIdx - 1))}
                                        >
                                            <ChevronLeft size={14} color={C.text} />
                                        </TouchableOpacity>
                                        <Text style={styles.pagerText}>
                                            Sheet {clampedSheetIdx + 1} / {batchResult.totalSheets}
                                        </Text>
                                        <TouchableOpacity
                                            style={styles.pagerBtn}
                                            onPress={() => setSheetIdx(Math.min(batchResult.totalSheets - 1, clampedSheetIdx + 1))}
                                        >
                                            <ChevronRight size={14} color={C.text} />
                                        </TouchableOpacity>
                                    </View>
                                )}
                                <View style={styles.btnGroup}>
                                    <TouchableOpacity
                                        style={[styles.actionBtn, styles.actionBtnPrimary]}
                                        onPress={() => {
                                            if (currentSheet) {
                                                triggerFileDownload(
                                                    `0machine-batch-${batchShape}-sheet${clampedSheetIdx + 1}.svg`,
                                                    currentSheet.svg,
                                                    'image/svg+xml'
                                                );
                                            }
                                        }}
                                    >
                                        <Download size={14} color="#09090B" />
                                        <Text style={[styles.actionBtnText, styles.actionBtnTextPrimary]}>Download LightBurn SVG</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={styles.actionBtn}
                                        onPress={() => {
                                            if (currentSheet) {
                                                triggerFileDownload(
                                                    `0machine-batch-${batchShape}-sheet${clampedSheetIdx + 1}.dxf`,
                                                    currentSheet.dxf,
                                                    'application/dxf'
                                                );
                                            }
                                        }}
                                    >
                                        <Download size={14} color={C.text} />
                                        <Text style={styles.actionBtnText}>DXF</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    </View>
                )}

                {/* --------------------------------------------------------- */}
                {/* TAB 2: CLIENT PROOF & APPROVAL LINK (BETA)                 */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'proof' && (
                    <View style={[styles.grid, isWide && styles.gridWide]}>
                        <View style={[styles.panel, isWide && { flex: 1 }]}>
                            <View style={styles.panelHeader}>
                                <Text style={styles.panelTitle}>Client Proof Builder</Text>
                                <BetaPill compact />
                            </View>
                            <Text style={styles.panelDesc}>
                                Generate a realistic material mockup + shareable approval link so clients confirm spelling before you cut.
                            </Text>

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>YOUR SHOP NAME</Text>
                                    <TextInput style={styles.input} value={proofShop} onChangeText={setProofShop} />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>CLIENT NAME</Text>
                                    <TextInput style={styles.input} value={proofClient} onChangeText={setProofClient} />
                                </View>
                            </View>

                            <Text style={styles.fieldLabel}>ORDER TITLE</Text>
                            <TextInput style={styles.input} value={proofTitle} onChangeText={setProofTitle} />

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>ENGRAVE LINE 1</Text>
                                    <TextInput style={styles.input} value={proofLine1} onChangeText={setProofLine1} />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>ENGRAVE LINE 2</Text>
                                    <TextInput style={styles.input} value={proofLine2} onChangeText={setProofLine2} />
                                </View>
                            </View>

                            <Text style={styles.fieldLabel}>MATERIAL MOCKUP</Text>
                            <View style={styles.chipWrap}>
                                {(Object.keys(PROOF_MATERIALS) as ProofMaterial[]).map((key) => {
                                    const m = PROOF_MATERIALS[key];
                                    const active = proofMaterial === key;
                                    return (
                                        <TouchableOpacity
                                            key={key}
                                            style={[styles.chip, active && styles.chipActive]}
                                            onPress={() => setProofMaterial(key)}
                                        >
                                            <View style={[styles.swatchDot, { backgroundColor: m.bg1 }]} />
                                            <Text style={[styles.chipText, active && styles.chipTextActive]}>{m.label}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <Text style={styles.fieldLabel}>SHAPE</Text>
                            <View style={styles.chipWrap}>
                                {PROOF_SHAPES.map((s) => (
                                    <TouchableOpacity
                                        key={s.id}
                                        style={[styles.chip, proofShape === s.id && styles.chipActive]}
                                        onPress={() => setProofShape(s.id)}
                                    >
                                        <Text style={[styles.chipText, proofShape === s.id && styles.chipTextActive]}>{s.label}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>W (mm)</Text>
                                    <TextInput style={styles.input} value={proofW} onChangeText={setProofW} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>H (mm)</Text>
                                    <TextInput style={styles.input} value={proofH} onChangeText={setProofH} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>QTY</Text>
                                    <TextInput style={styles.input} value={proofQty} onChangeText={setProofQty} keyboardType="numeric" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>PRICE</Text>
                                    <TextInput style={styles.input} value={proofPrice} onChangeText={setProofPrice} />
                                </View>
                            </View>

                            <Text style={styles.fieldLabel}>YOUR WHATSAPP (for instant approval reply)</Text>
                            <TextInput
                                style={styles.input}
                                value={proofWhatsapp}
                                onChangeText={setProofWhatsapp}
                                placeholder="+1 555 123 4567"
                                placeholderTextColor={C.muted}
                            />

                            <Text style={styles.fieldLabel}>CLIENT NOTE</Text>
                            <TextInput
                                style={[styles.input, { minHeight: 56 }]}
                                value={proofNotes}
                                onChangeText={setProofNotes}
                                multiline
                            />
                        </View>

                        <View style={[styles.panel, isWide && { flex: 1.15 }]}>
                            <View style={styles.rowBetween}>
                                <Text style={styles.fieldLabel}>LIVE MATERIAL MOCKUP</Text>
                                <Text style={styles.metaMono}>{proofW} × {proofH} mm · {matPreview.label}</Text>
                            </View>

                            <View style={styles.proofStage}>
                                <Svg width="100%" height={300} viewBox="0 0 420 280">
                                    <Defs>
                                        <LinearGradient id="matGrad" x1="0" y1="0" x2="1" y2="1">
                                            <Stop offset="0" stopColor={matPreview.bg1} />
                                            <Stop offset="1" stopColor={matPreview.bg2} />
                                        </LinearGradient>
                                    </Defs>
                                    {proofShape === 'circle' ? (
                                        <Circle cx="210" cy="140" r="110" fill="url(#matGrad)" stroke={matPreview.stroke} strokeWidth="3" />
                                    ) : proofShape === 'hex' ? (
                                        <Polygon points="210,25 320,82 320,198 210,255 100,198 100,82" fill="url(#matGrad)" stroke={matPreview.stroke} strokeWidth="3" />
                                    ) : proofShape === 'arch' ? (
                                        <Path d="M 105 245 L 105 130 A 105 105 0 0 1 315 130 L 315 245 Z" fill="url(#matGrad)" stroke={matPreview.stroke} strokeWidth="3" />
                                    ) : (
                                        <Rect
                                            x="65"
                                            y="42"
                                            width="290"
                                            height="196"
                                            rx={proofShape === 'rounded' ? 22 : 3}
                                            fill="url(#matGrad)"
                                            stroke={matPreview.stroke}
                                            strokeWidth="3"
                                        />
                                    )}
                                    <SvgText
                                        x="210"
                                        y={proofLine2 ? '132' : '146'}
                                        fill={matPreview.ink}
                                        fontSize="24"
                                        fontWeight="bold"
                                        textAnchor="middle"
                                    >
                                        {proofLine1 || 'Your Text'}
                                    </SvgText>
                                    {proofLine2 ? (
                                        <SvgText
                                            x="210"
                                            y="164"
                                            fill={matPreview.ink}
                                            fontSize="12"
                                            fontWeight="600"
                                            letterSpacing="2"
                                            textAnchor="middle"
                                            opacity="0.88"
                                        >
                                            {proofLine2}
                                        </SvgText>
                                    ) : null}
                                </Svg>
                            </View>

                            <View style={styles.urlBox}>
                                <Text style={styles.urlBoxText} numberOfLines={2}>{proofUrl}</Text>
                            </View>

                            <View style={styles.btnGroup}>
                                <CopyFeedbackBtn label="Copy Approval Link" copiedLabel="Link Copied!" primary onCopy={() => copyText(proofUrl)} />
                                <TouchableOpacity
                                    style={styles.actionBtn}
                                    onPress={() => Linking.openURL(proofUrl).catch(() => {})}
                                >
                                    <ExternalLink size={14} color={C.text} />
                                    <Text style={styles.actionBtnText}>Open Client View</Text>
                                </TouchableOpacity>
                                {Platform.OS === 'web' && (
                                    <TouchableOpacity style={styles.actionBtn} onPress={handleDownloadProofPng}>
                                        <Download size={14} color={C.text} />
                                        <Text style={styles.actionBtnText}>PNG</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>
                    </View>
                )}

                {/* --------------------------------------------------------- */}
                {/* TAB 3: SVG PRE-FLIGHT CLEANER (BETA)                       */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'cleaner' && (
                    <View style={[styles.grid, isWide && styles.gridWide]}>
                        <View style={[styles.panel, isWide && { flex: 1 }]}>
                            <View style={styles.panelHeader}>
                                <Text style={styles.panelTitle}>SVG Pre-Flight Cleaner</Text>
                                <BetaPill compact />
                            </View>
                            <Text style={styles.panelDesc}>
                                Removes duplicate overlapping lines (prevents double-burn scorching), strips micro-specks, flags open contours, and maps LightBurn C00 red.
                            </Text>

                            <View style={styles.btnGroup}>
                                {Platform.OS === 'web' && (
                                    <TouchableOpacity
                                        style={[styles.actionBtn, styles.actionBtnPrimary]}
                                        onPress={() => cleanerFileRef.current?.click()}
                                    >
                                        <Upload size={14} color="#09090B" />
                                        <Text style={[styles.actionBtnText, styles.actionBtnTextPrimary]}>Upload SVG File</Text>
                                    </TouchableOpacity>
                                )}
                                <TouchableOpacity
                                    style={styles.actionBtn}
                                    onPress={() => {
                                        setCleanerInputSvg(DIRTY_SAMPLE_SVG);
                                        setCleanerFileName('sample-dirty-tag.svg');
                                    }}
                                >
                                    <Sparkles size={14} color={C.orange} />
                                    <Text style={styles.actionBtnText}>Load Dirty Sample SVG</Text>
                                </TouchableOpacity>
                            </View>
                            {Platform.OS === 'web' && (
                                /* @ts-ignore hidden web file input */
                                <input
                                    ref={cleanerFileRef}
                                    type="file"
                                    accept=".svg,image/svg+xml"
                                    style={{ display: 'none' }}
                                    onChange={(e: any) => {
                                        const file = e.target.files?.[0];
                                        if (!file) return;
                                        setCleanerFileName(file.name);
                                        file.text().then((txt: string) => setCleanerInputSvg(txt));
                                        e.target.value = '';
                                    }}
                                />
                            )}

                            <Text style={styles.metaMono}>Active file: {cleanerFileName}</Text>

                            <View style={styles.togglesList}>
                                {[
                                    { label: 'Remove duplicate / reversed cut lines', val: optDedup, set: setOptDedup },
                                    { label: 'Strip micro-specks smaller than 0.5mm', val: optSpecks, set: setOptSpecks },
                                    { label: 'Normalize hairline stroke (0.05mm)', val: optHairline, set: setOptHairline },
                                    { label: 'Map LightBurn layers (Red Cut / Blue Score)', val: optColors, set: setOptColors },
                                ].map((item) => (
                                    <TouchableOpacity
                                        key={item.label}
                                        style={styles.toggleRow}
                                        onPress={() => item.set(!item.val)}
                                        activeOpacity={0.75}
                                    >
                                        <View style={[styles.checkbox, item.val && styles.checkboxOn]}>
                                            {item.val && <Check size={12} color="#09090B" strokeWidth={3} />}
                                        </View>
                                        <Text style={styles.toggleLabel}>{item.label}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            {cleanerResult.warnings.length > 0 && (
                                <View style={styles.warningsBox}>
                                    {cleanerResult.warnings.map((w, idx) => (
                                        <View key={idx} style={styles.warningRow}>
                                            <AlertTriangle size={13} color={C.amber} />
                                            <Text style={styles.warningText}>{w}</Text>
                                        </View>
                                    ))}
                                </View>
                            )}
                        </View>

                        <View style={[styles.panel, isWide && { flex: 1.2 }]}>
                            <View style={styles.statsStrip}>
                                <View style={styles.statCell}>
                                    <Text style={[styles.statVal, { color: C.green }]}>{cleanerResult.stats.duplicatesRemoved}</Text>
                                    <Text style={styles.statLbl}>DUPES REMOVED</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={[styles.statVal, { color: C.lime }]}>{cleanerResult.stats.specksRemoved}</Text>
                                    <Text style={styles.statLbl}>SPECKS STRIPPED</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={[styles.statVal, { color: cleanerResult.stats.openPathsDetected > 0 ? C.amber : C.green }]}>
                                        {cleanerResult.stats.openPathsDetected}
                                    </Text>
                                    <Text style={styles.statLbl}>OPEN PATHS</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={styles.statVal}>{Math.round(cleanerResult.stats.totalCutLengthMm)}</Text>
                                    <Text style={styles.statLbl}>CUT MM</Text>
                                </View>
                            </View>

                            <View style={styles.previewBox}>
                                {Platform.OS === 'web' ? (
                                    /* @ts-ignore safe data-URI img preview */
                                    <img
                                        src={cleanedPreviewUri}
                                        alt="Cleaned SVG preview"
                                        style={{ maxWidth: '100%', maxHeight: 310, borderRadius: 8, background: '#FFFFFF' }}
                                    />
                                ) : (
                                    <Text style={styles.mutedCenter}>Cleaned {cleanerResult.stats.keptElements} vector elements.</Text>
                                )}
                            </View>

                            <View style={styles.btnGroup}>
                                <TouchableOpacity
                                    style={[styles.actionBtn, styles.actionBtnPrimary]}
                                    onPress={() =>
                                        triggerFileDownload(
                                            `clean-${cleanerFileName.replace(/\.svg$/i, '')}.svg`,
                                            cleanerResult.cleanedSvg,
                                            'image/svg+xml'
                                        )
                                    }
                                >
                                    <Download size={14} color="#09090B" />
                                    <Text style={[styles.actionBtnText, styles.actionBtnTextPrimary]}>Download Clean SVG</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.actionBtn}
                                    onPress={() =>
                                        triggerFileDownload(
                                            `clean-${cleanerFileName.replace(/\.svg$/i, '')}.dxf`,
                                            cleanerResult.dxfString,
                                            'application/dxf'
                                        )
                                    }
                                >
                                    <Download size={14} color={C.text} />
                                    <Text style={styles.actionBtnText}>Download DXF</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                )}

                {/* --------------------------------------------------------- */}
                {/* TAB 4: INSTANT SELF-QUOTE LINK (BETA)                      */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'quotelink' && (
                    <View style={[styles.grid, isWide && styles.gridWide]}>
                        <View style={[styles.panel, isWide && { flex: 1.15 }]}>
                            <View style={styles.panelHeader}>
                                <Text style={styles.panelTitle}>Instant Self-Quote Link</Text>
                                <BetaPill compact />
                            </View>
                            <Text style={styles.panelDesc}>
                                Put this link in your Instagram bio. Customers upload their SVG/DXF, pick a material, see your price instantly, and send the order on WhatsApp.
                            </Text>

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>WORKSHOP NAME</Text>
                                    <TextInput style={styles.input} value={qShop} onChangeText={setQShop} />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>WHATSAPP NUMBER</Text>
                                    <TextInput style={styles.input} value={qWhatsapp} onChangeText={setQWhatsapp} placeholder="+1 555 123 4567" placeholderTextColor={C.muted} />
                                </View>
                            </View>

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>CURRENCY</Text>
                                    <View style={styles.chipRow}>
                                        {['$', '€', '£', 'MAD'].map((cur) => (
                                            <TouchableOpacity
                                                key={cur}
                                                style={[styles.miniChip, qCurrency === cur && styles.chipActive]}
                                                onPress={() => setQCurrency(cur)}
                                            >
                                                <Text style={styles.miniChipText}>{cur}</Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>MACHINE / MIN</Text>
                                    <TextInput style={styles.input} value={qMachineRate} onChangeText={setQMachineRate} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>MARKUP %</Text>
                                    <TextInput style={styles.input} value={qMarkup} onChangeText={setQMarkup} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>MIN ORDER</Text>
                                    <TextInput style={styles.input} value={qMinOrder} onChangeText={setQMinOrder} keyboardType="decimal-pad" />
                                </View>
                            </View>

                            <View style={styles.rowBetween}>
                                <Text style={styles.fieldLabel}>MATERIAL RATES (private — hidden from buyers)</Text>
                                <TouchableOpacity style={styles.miniChip} onPress={addMaterial}>
                                    <Plus size={12} color={C.orange} />
                                    <Text style={styles.miniChipText}>Add</Text>
                                </TouchableOpacity>
                            </View>
                            <View style={styles.materialsList}>
                                {qMaterials.map((m, idx) => (
                                    <View key={m.id} style={styles.materialRow}>
                                        <TextInput
                                            style={[styles.input, { flex: 2 }]}
                                            value={m.name}
                                            onChangeText={(v) => updateMaterial(idx, { name: v })}
                                        />
                                        <TextInput
                                            style={[styles.input, { width: 52 }]}
                                            value={String(m.thicknessMm)}
                                            onChangeText={(v) => updateMaterial(idx, { thicknessMm: parseFloat(v) || 3 })}
                                            keyboardType="decimal-pad"
                                            placeholder="mm"
                                            placeholderTextColor={C.muted}
                                        />
                                        <TextInput
                                            style={[styles.input, { width: 64 }]}
                                            value={String(m.pricePerSqm)}
                                            onChangeText={(v) => updateMaterial(idx, { pricePerSqm: parseFloat(v) || 35 })}
                                            keyboardType="decimal-pad"
                                            placeholder="$/m²"
                                            placeholderTextColor={C.muted}
                                        />
                                        <TextInput
                                            style={[styles.input, { width: 58 }]}
                                            value={String(m.speedMmS)}
                                            onChangeText={(v) => updateMaterial(idx, { speedMmS: parseFloat(v) || 20 })}
                                            keyboardType="decimal-pad"
                                            placeholder="mm/s"
                                            placeholderTextColor={C.muted}
                                        />
                                        {qMaterials.length > 1 && (
                                            <TouchableOpacity
                                                style={styles.delBtn}
                                                onPress={() => setQMaterials((prev) => prev.filter((_, i) => i !== idx))}
                                            >
                                                <Trash2 size={14} color={C.muted} />
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                ))}
                            </View>
                        </View>

                        <View style={[styles.panel, isWide && { flex: 0.95 }]}>
                            <View style={styles.panelHeader}>
                                <Text style={styles.panelTitle}>Share Your Quote Page</Text>
                                <BetaPill compact />
                            </View>
                            <Text style={styles.panelDesc}>
                                Buyers only see the final retail price — your private material cost, speed, and markup % stay encoded and hidden.
                            </Text>

                            <Text style={styles.fieldLabel}>YOUR BIO / SHARE LINK</Text>
                            <View style={styles.urlBox}>
                                <Text style={styles.urlBoxText} numberOfLines={3}>{quoteUrl}</Text>
                            </View>

                            <View style={styles.btnGroup}>
                                <CopyFeedbackBtn label="Copy Quote Link" copiedLabel="Link Copied!" primary onCopy={() => copyText(quoteUrl)} />
                                <TouchableOpacity
                                    style={styles.actionBtn}
                                    onPress={() => Linking.openURL(quoteUrl).catch(() => {})}
                                >
                                    <ExternalLink size={14} color={C.text} />
                                    <Text style={styles.actionBtnText}>Open Live Page</Text>
                                </TouchableOpacity>
                            </View>

                            <Text style={[styles.fieldLabel, { marginTop: 14 }]}>EMBED ON YOUR WEBSITE (IFRAME)</Text>
                            <View style={styles.urlBox}>
                                <Text style={styles.urlBoxText} numberOfLines={3}>{embedSnippet}</Text>
                            </View>
                            <CopyFeedbackBtn label="Copy Embed Code" copiedLabel="Embed Copied!" onCopy={() => copyText(embedSnippet)} />
                        </View>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.bg },
    header: {
        backgroundColor: C.surface,
        borderBottomWidth: 1,
        borderBottomColor: C.border,
        paddingHorizontal: 20,
        paddingVertical: 14,
        gap: 12,
    },
    headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    headerIconWrap: {
        width: 38,
        height: 38,
        borderRadius: 10,
        backgroundColor: 'rgba(177,250,99,0.1)',
        borderWidth: 1,
        borderColor: 'rgba(177,250,99,0.28)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    headerTitle: { fontSize: 19, fontWeight: '800', color: C.text },
    headerSub: { fontSize: 12, color: C.sub, marginTop: 2 },
    betaPill: {
        backgroundColor: 'rgba(177,250,99,0.12)',
        borderColor: 'rgba(177,250,99,0.34)',
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    betaPillCompact: { paddingHorizontal: 4.5, paddingVertical: 1, borderRadius: 5 },
    betaPillText: { color: C.lime, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.7 },
    betaPillTextCompact: { fontSize: 8.5, letterSpacing: 0.5 },
    tabsRow: { gap: 8, alignItems: 'center' },
    tabPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        height: 34,
        paddingHorizontal: 11,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: 'transparent',
    },
    tabPillActive: { backgroundColor: C.hover, borderColor: 'rgba(254,119,51,0.45)' },
    tabPillText: { fontSize: 12.5, fontWeight: '600', color: C.sub },
    tabPillTextActive: { color: C.text },
    scroll: { flex: 1 },
    content: { padding: 20, paddingBottom: 40 },
    grid: { gap: 16 },
    gridWide: { flexDirection: 'row', alignItems: 'flex-start' },
    panel: {
        backgroundColor: C.card,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 14,
        padding: 16,
        gap: 10,
    },
    panelHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    panelTitle: { fontSize: 16, fontWeight: '700', color: C.text },
    panelDesc: { fontSize: 12.5, color: C.sub, lineHeight: 18 },
    fieldLabel: { fontSize: 10, fontWeight: '700', color: C.muted, letterSpacing: 0.8, marginTop: 4 },
    inputRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    inputCol: { flex: 1, minWidth: 72, gap: 4 },
    input: {
        backgroundColor: C.surface,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 8,
        color: C.text,
        fontSize: 13,
    },
    textarea: { minHeight: 110, textAlignVertical: 'top' },
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chipRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.surface,
    },
    miniChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.surface,
    },
    miniChipText: { fontSize: 10.5, fontWeight: '600', color: C.sub },
    modeToggle: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.surface,
        justifyContent: 'center',
    },
    chipActive: { backgroundColor: 'rgba(254,119,51,0.14)', borderColor: 'rgba(254,119,51,0.45)' },
    chipText: { fontSize: 12, fontWeight: '600', color: C.sub },
    chipTextActive: { color: C.text },
    swatchDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
    statsStrip: {
        flexDirection: 'row',
        backgroundColor: C.surface,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 10,
        overflow: 'hidden',
    },
    statCell: {
        flex: 1,
        paddingVertical: 10,
        paddingHorizontal: 8,
        alignItems: 'center',
        borderRightWidth: 1,
        borderRightColor: C.border,
    },
    statVal: { fontSize: 18, fontWeight: '800', color: C.text },
    statLbl: { fontSize: 9.5, fontWeight: '700', color: C.muted, letterSpacing: 0.7, marginTop: 2 },
    previewBox: {
        minHeight: 280,
        backgroundColor: C.bg,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 10,
        padding: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    proofStage: {
        backgroundColor: C.bg,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 12,
        padding: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    mutedCenter: { fontSize: 13, color: C.muted, textAlign: 'center' },
    metaMono: { fontSize: 11, color: C.muted },
    actionsBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
    btnGroup: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    actionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: C.borderStrong,
        backgroundColor: C.hover,
    },
    actionBtnPrimary: { backgroundColor: '#FAFAFA', borderColor: '#FAFAFA' },
    actionBtnText: { fontSize: 12.5, fontWeight: '700', color: C.text },
    actionBtnTextPrimary: { color: '#09090B' },
    pager: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    pagerBtn: {
        width: 28,
        height: 28,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pagerText: { fontSize: 12, fontWeight: '600', color: C.sub },
    urlBox: {
        backgroundColor: C.bg,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 8,
        padding: 10,
    },
    urlBoxText: { fontSize: 11.5, color: C.sub },
    togglesList: { gap: 8, marginTop: 4 },
    toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    checkbox: {
        width: 18,
        height: 18,
        borderRadius: 5,
        borderWidth: 1,
        borderColor: C.borderStrong,
        backgroundColor: C.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },
    checkboxOn: { backgroundColor: C.orange, borderColor: C.orange },
    toggleLabel: { fontSize: 12.5, color: C.text, flex: 1 },
    warningsBox: {
        backgroundColor: 'rgba(245,158,11,0.08)',
        borderWidth: 1,
        borderColor: 'rgba(245,158,11,0.28)',
        borderRadius: 9,
        padding: 10,
        gap: 6,
    },
    warningRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
    warningText: { fontSize: 12, color: '#FDE68A', flex: 1, lineHeight: 16 },
    materialsList: { gap: 6 },
    materialRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    delBtn: {
        width: 30,
        height: 30,
        borderRadius: 7,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: C.border,
    },
});
