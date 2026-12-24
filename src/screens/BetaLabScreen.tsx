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
import Svg, { Rect, Circle, Path, Polygon, Line, Text as SvgText, Defs, LinearGradient, Stop } from 'react-native-svg';
import JSZip from 'jszip';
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
    Archive,
} from 'lucide-react-native';
import { triggerFileDownload } from '../lib/dxf-generator';
import {
    generateBatchPersonalization,
    parseNameList,
    deduplicateNames,
    cleanLaserSvg,
    DIRTY_SAMPLE_SVG,
    buildProofShareUrl,
    buildQuoteShareUrl,
    computeQuoteEstimate,
    type BatchShape,
    type BatchFontStyle,
    type ProofMaterial,
    type ProofShape,
    type ProofFontStyle,
    type QuoteMaterialRate,
} from '../lib/betaEngines';

const C = {
    bg: '#09090B',
    surface: '#111113',
    card: '#131316',
    elevated: '#18181B',
    hover: '#202024',
    bed: '#0C0C0E',
    border: 'rgba(255,255,255,0.08)',
    borderStrong: 'rgba(255,255,255,0.14)',
    orange: '#FE7733',
    orangeHover: '#E86522',
    orangeTint: 'rgba(254,119,51,0.12)',
    orangeBorder: 'rgba(254,119,51,0.35)',
    lime: '#B1FA63',
    limeTint: 'rgba(177,250,99,0.10)',
    limeBorder: 'rgba(177,250,99,0.30)',
    amber: '#F59E0B',
    red: '#EF4444',
    text: '#FAFAFA',
    sub: '#A1A1AA',
    muted: '#71717A',
};

const STORAGE_KEY = '0machine_prolab_v1';

type BetaTab = 'batch' | 'proof' | 'cleaner' | 'quotelink';
type CleanerPreviewMode = 'cleaned' | 'diff' | 'original';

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

const BATCH_FONTS: { id: BatchFontStyle; label: string }[] = [
    { id: 'sans', label: 'Sans' },
    { id: 'serif', label: 'Serif' },
    { id: 'mono', label: 'Mono' },
    { id: 'script', label: 'Script' },
];

const PROOF_FONTS: { id: ProofFontStyle; label: string; css: string }[] = [
    { id: 'serif', label: 'Serif', css: 'Georgia, "Times New Roman", serif' },
    { id: 'sans', label: 'Sans', css: 'Inter, Helvetica, Arial, sans-serif' },
    { id: 'script', label: 'Script', css: '"Brush Script MT", "Apple Chancery", Georgia, serif' },
];

const PROOF_MATERIALS: Record<ProofMaterial, { label: string; bg1: string; bg2: string; stroke: string; ink: string; grain: string }> = {
    birch: { label: 'Baltic Birch', bg1: '#E5CFA8', bg2: '#CFAF7D', stroke: '#8C6239', ink: '#3B2314', grain: 'rgba(120,78,34,0.12)' },
    walnut: { label: 'Dark Walnut', bg1: '#5C3A21', bg2: '#3D2514', stroke: '#2A180C', ink: '#EEDCC6', grain: 'rgba(255,220,180,0.08)' },
    'acrylic-black': { label: 'Black Acrylic', bg1: '#1C1C22', bg2: '#0E0E12', stroke: '#3F3F46', ink: '#F4F4F5', grain: 'rgba(255,255,255,0.05)' },
    slate: { label: 'Charcoal Slate', bg1: '#2E3239', bg2: '#1E2126', stroke: '#4B5563', ink: '#E5E7EB', grain: 'rgba(255,255,255,0.06)' },
    brass: { label: 'Brushed Brass', bg1: '#D4B064', bg2: '#A9833C', stroke: '#7A5B21', ink: '#2B1F0A', grain: 'rgba(255,248,210,0.16)' },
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

function CopyFeedbackBtn({
    label,
    copiedLabel = 'Copied',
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
                <Check size={14} color={primary ? '#09090B' : C.lime} strokeWidth={2.2} />
            ) : (
                <Copy size={14} color={primary ? '#09090B' : C.text} strokeWidth={1.75} />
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

function computeProofFontSize(text: string, maxWidth: number, maxSize: number, minSize: number): number {
    const len = Math.max(1, (text || '').length);
    return Math.round(Math.max(minSize, Math.min(maxSize, maxWidth / (len * 0.56))));
}

function loadSavedProfile(): Record<string, any> | null {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.localStorage) return null;
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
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

    const saved = useMemo(() => loadSavedProfile(), []);

    // -----------------------------------------------------------------------
    // 1. Batch Names state
    // -----------------------------------------------------------------------
    const [batchNamesRaw, setBatchNamesRaw] = useState(DEFAULT_BATCH_NAMES);
    const [batchSubtitle, setBatchSubtitle] = useState('');
    const [batchFontStyle, setBatchFontStyle] = useState<BatchFontStyle>('sans');
    const [batchShape, setBatchShape] = useState<BatchShape>('keychain');
    const [itemW, setItemW] = useState('75');
    const [itemH, setItemH] = useState('26');
    const [holeDia, setHoleDia] = useState('4');
    const [bedW, setBedW] = useState('600');
    const [bedH, setBedH] = useState('400');
    const [batchSpacing, setBatchSpacing] = useState('3');
    const [batchMode, setBatchMode] = useState<'engrave' | 'score'>('engrave');
    const [sheetIdx, setSheetIdx] = useState(0);
    const [zipBusy, setZipBusy] = useState(false);
    const batchFileRef = useRef<any>(null);

    const parsedNames = useMemo(() => parseNameList(batchNamesRaw), [batchNamesRaw]);
    const batchResult = useMemo(
        () =>
            generateBatchPersonalization({
                names: parsedNames,
                subtitle: batchSubtitle,
                fontStyle: batchFontStyle,
                shape: batchShape,
                itemWidthMm: parseFloat(itemW) || 75,
                itemHeightMm: parseFloat(itemH) || 26,
                holeDiameterMm: parseFloat(holeDia) || 4,
                bedWidthMm: parseFloat(bedW) || 600,
                bedHeightMm: parseFloat(bedH) || 400,
                spacingMm: parseFloat(batchSpacing) || 3,
                mode: batchMode,
            }),
        [parsedNames, batchSubtitle, batchFontStyle, batchShape, itemW, itemH, holeDia, bedW, bedH, batchSpacing, batchMode]
    );

    const clampedSheetIdx = Math.min(sheetIdx, Math.max(0, batchResult.sheets.length - 1));
    const currentSheet = batchResult.sheets[clampedSheetIdx];
    const batchPreviewUri = useMemo(() => {
        if (!currentSheet) return '';
        return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(currentSheet.previewSvg)}`;
    }, [currentSheet]);

    const handleDownloadAllZip = async () => {
        if (Platform.OS !== 'web' || typeof document === 'undefined' || batchResult.sheets.length === 0) return;
        setZipBusy(true);
        try {
            const zip = new JSZip();
            const manifest = [
                '0Machine Batch Personalization Export',
                `Shape: ${batchShape} (${itemW}x${itemH} mm)`,
                `Bed: ${bedW}x${bedH} mm`,
                `Total items: ${batchResult.totalNames}`,
                `Total sheets: ${batchResult.totalSheets}`,
                `Estimated runtime: ~${batchResult.estimatedMinutes} min`,
                `Font style: ${batchFontStyle}`,
                batchSubtitle ? `Subtitle: ${batchSubtitle}` : '',
                '',
                'Files included:',
            ].filter(Boolean);

            for (const sheet of batchResult.sheets) {
                const num = String(sheet.sheetIndex + 1).padStart(2, '0');
                const svgName = `sheet-${num}-${batchShape}.svg`;
                const dxfName = `sheet-${num}-${batchShape}.dxf`;
                zip.file(svgName, sheet.svg);
                zip.file(dxfName, sheet.dxf);
                manifest.push(`- ${svgName} / ${dxfName} (${sheet.items.length} items)`);
            }
            zip.file('manifest.txt', manifest.join('\n'));
            const blob = await zip.generateAsync({ type: 'blob' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `0machine-batch-${batchShape}-${batchResult.totalSheets}sheets.zip`;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => {
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
            }, 300);
        } finally {
            setZipBusy(false);
        }
    };

    // -----------------------------------------------------------------------
    // 2. Client Proof state
    // -----------------------------------------------------------------------
    const [proofShop, setProofShop] = useState(saved?.proofShop || '0Machine Studio');
    const [proofClient, setProofClient] = useState('Emma & Ryan');
    const [proofTitle, setProofTitle] = useState('Custom Wedding Welcome Sign');
    const [proofLine1, setProofLine1] = useState('Emma & Ryan');
    const [proofLine2, setProofLine2] = useState('June 14, 2026');
    const [proofMaterial, setProofMaterial] = useState<ProofMaterial>('walnut');
    const [proofShape, setProofShape] = useState<ProofShape>('arch');
    const [proofFont, setProofFont] = useState<ProofFontStyle>('serif');
    const [proofShowHole, setProofShowHole] = useState(false);
    const [proofW, setProofW] = useState('180');
    const [proofH, setProofH] = useState('240');
    const [proofQty, setProofQty] = useState('1');
    const [proofPrice, setProofPrice] = useState('$65');
    const [proofNotes, setProofNotes] = useState('Please double-check exact spelling of both names and date before laser cutting.');
    const [proofWhatsapp, setProofWhatsapp] = useState(saved?.proofWhatsapp || '');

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
                fontStyle: proofFont,
                showHole: proofShowHole,
                widthMm: parseFloat(proofW) || 180,
                heightMm: parseFloat(proofH) || 240,
                qty: parseInt(proofQty, 10) || 1,
                price: proofPrice,
                notes: proofNotes,
                whatsapp: proofWhatsapp,
            }),
        [proofShop, proofClient, proofTitle, proofLine1, proofLine2, proofMaterial, proofShape, proofFont, proofShowHole, proofW, proofH, proofQty, proofPrice, proofNotes, proofWhatsapp]
    );

    const handleDownloadProofPng = () => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return;
        const mat = PROOF_MATERIALS[proofMaterial];
        const fontStack = PROOF_FONTS.find((f) => f.id === proofFont)?.css || PROOF_FONTS[0].css;
        const canvas = document.createElement('canvas');
        canvas.width = 1000;
        canvas.height = 720;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#09090B';
        ctx.fillRect(0, 0, 1000, 720);

        ctx.fillStyle = '#A1A1AA';
        ctx.font = '500 16px Inter, sans-serif';
        ctx.fillText(`${proofShop}  ·  Design Approval Proof`, 56, 52);

        ctx.fillStyle = '#FAFAFA';
        ctx.font = '600 28px Inter, sans-serif';
        ctx.fillText(proofTitle, 56, 92);

        // Mockup frame
        ctx.fillStyle = '#0C0C0E';
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(56, 120, 888, 460, 12);
        ctx.fill();
        ctx.stroke();

        const cx = 500, cy = 350;
        const grad = ctx.createLinearGradient(300, 170, 700, 530);
        grad.addColorStop(0, mat.bg1);
        grad.addColorStop(1, mat.bg2);
        ctx.fillStyle = grad;
        ctx.strokeStyle = mat.stroke;
        ctx.lineWidth = 5;

        ctx.beginPath();
        if (proofShape === 'circle') {
            ctx.arc(cx, cy, 165, 0, Math.PI * 2);
        } else if (proofShape === 'hex') {
            const r = 165;
            for (let i = 0; i < 6; i++) {
                const a = -Math.PI / 2 + (Math.PI / 3) * i;
                const px = cx + r * Math.cos(a);
                const py = cy + r * Math.sin(a);
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
        } else if (proofShape === 'arch') {
            const w = 310, r = w / 2, bot = 515, spring = 315;
            ctx.moveTo(cx - r, bot);
            ctx.lineTo(cx - r, spring);
            ctx.arc(cx, spring, r, Math.PI, 0, false);
            ctx.lineTo(cx + r, bot);
            ctx.closePath();
        } else {
            ctx.roundRect(cx - 210, cy - 140, 420, 280, proofShape === 'rounded' ? 28 : 4);
        }
        ctx.fill();
        ctx.stroke();

        if (proofShowHole) {
            ctx.beginPath();
            const hy = proofShape === 'rect' || proofShape === 'rounded' ? cy - 114 : cy - 134;
            ctx.arc(cx, hy, 10, 0, Math.PI * 2);
            ctx.fillStyle = '#0C0C0E';
            ctx.fill();
            ctx.strokeStyle = mat.stroke;
            ctx.lineWidth = 2.5;
            ctx.stroke();
        }

        const safeW = proofShape === 'circle' || proofShape === 'hex' ? 250 : proofShape === 'arch' ? 250 : 350;
        const size1 = computeProofFontSize(proofLine1 || 'Your Text', safeW, 44, 18);
        const size2 = computeProofFontSize(proofLine2 || '', safeW, 20, 12);

        ctx.fillStyle = mat.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${size1}px ${fontStack}`;
        ctx.fillText(proofLine1 || 'Your Text', cx, proofLine2 ? cy - 14 : cy);
        if (proofLine2) {
            ctx.font = `500 ${size2}px Inter, sans-serif`;
            ctx.fillText(proofLine2, cx, cy + size1 * 0.65);
        }

        // Bottom metadata bar (no BETA watermark for clients!)
        ctx.textAlign = 'left';
        ctx.fillStyle = '#A1A1AA';
        ctx.font = '500 15px "JetBrains Mono", monospace';
        ctx.fillText(`${proofW} × ${proofH} mm   ·   ${mat.label}   ·   Qty ${proofQty}   ·   ${proofPrice}`, 56, 632);
        ctx.fillStyle = '#71717A';
        ctx.font = '400 14px Inter, sans-serif';
        ctx.fillText(`Prepared for ${proofClient} · Please confirm spelling & layout before cutting.`, 56, 668);

        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `${proofShop.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-proof.png`;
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
    const [optAutoClose, setOptAutoClose] = useState(false);
    const [cleanerPreviewMode, setCleanerPreviewMode] = useState<CleanerPreviewMode>('diff');
    const [cleanerDragging, setCleanerDragging] = useState(false);
    const cleanerFileRef = useRef<any>(null);

    const cleanerResult = useMemo(
        () =>
            cleanLaserSvg(cleanerInputSvg, {
                removeDuplicates: optDedup,
                removeSpecks: optSpecks,
                minSpeckMm: 0.5,
                normalizeHairline: optHairline,
                mapLightBurnColors: optColors,
                autoCloseOpenPaths: optAutoClose,
            }),
        [cleanerInputSvg, optDedup, optSpecks, optHairline, optColors, optAutoClose]
    );

    const activeCleanerPreviewSvg =
        cleanerPreviewMode === 'diff'
            ? cleanerResult.previewDiffSvg
            : cleanerPreviewMode === 'original'
            ? cleanerResult.previewOriginalSvg
            : cleanerResult.previewCleanedSvg;

    const cleanedPreviewUri = useMemo(
        () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeCleanerPreviewSvg)}`,
        [activeCleanerPreviewSvg]
    );

    // -----------------------------------------------------------------------
    // 4. Instant Quote Link state
    // -----------------------------------------------------------------------
    const [qShop, setQShop] = useState(saved?.qShop || 'My Laser Workshop');
    const [qWhatsapp, setQWhatsapp] = useState(saved?.qWhatsapp || '');
    const [qCurrency, setQCurrency] = useState(saved?.qCurrency || '$');
    const [qMachineRate, setQMachineRate] = useState(saved?.qMachineRate || '0.75');
    const [qMarkup, setQMarkup] = useState(saved?.qMarkup || '45');
    const [qMinOrder, setQMinOrder] = useState(saved?.qMinOrder || '15');
    const [qMaterials, setQMaterials] = useState<QuoteMaterialRate[]>(
        Array.isArray(saved?.qMaterials) && saved.qMaterials.length > 0 ? saved.qMaterials : DEFAULT_QUOTE_MATERIALS
    );

    // Owner Live Buyer Simulator state
    const [simW, setSimW] = useState('150');
    const [simH, setSimH] = useState('100');
    const [simQty, setSimQty] = useState(10);
    const [simMatId, setSimMatId] = useState(qMaterials[0]?.id || 'birch_3');

    // Auto-save shop profile settings to localStorage (web)
    useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.localStorage) return;
        try {
            window.localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({ proofShop, proofWhatsapp, qShop, qWhatsapp, qCurrency, qMachineRate, qMarkup, qMinOrder, qMaterials })
            );
        } catch {
            // ignore quota/private mode errors
        }
    }, [proofShop, proofWhatsapp, qShop, qWhatsapp, qCurrency, qMachineRate, qMarkup, qMinOrder, qMaterials]);

    const quoteConfig = useMemo(
        () => ({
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

    const quoteUrl = useMemo(() => buildQuoteShareUrl(quoteConfig), [quoteConfig]);
    const simResult = useMemo(() => {
        const w = Math.max(10, parseFloat(simW) || 150);
        const h = Math.max(10, parseFloat(simH) || 100);
        return computeQuoteEstimate(quoteConfig, {
            widthMm: w,
            heightMm: h,
            cutLengthMm: 2 * (w + h) * 1.4,
            materialId: simMatId,
            qty: simQty,
        });
    }, [quoteConfig, simW, simH, simMatId, simQty]);

    const embedSnippet = `<iframe src="${quoteUrl}" title="${qShop} Instant Laser Quote" style="width:100%;height:680px;border:0;border-radius:12px;background:#09090B;"></iframe>`;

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
    const proofFontCss = PROOF_FONTS.find((f) => f.id === proofFont)?.css || PROOF_FONTS[0].css;
    const proofMaxTextW = proofShape === 'circle' || proofShape === 'hex' || proofShape === 'arch' ? 168 : 244;
    const proofLine1Size = computeProofFontSize(proofLine1 || 'Your Text', proofMaxTextW, 24, 12);
    const proofLine2Size = computeProofFontSize(proofLine2 || '', proofMaxTextW, 12, 9);

    return (
        <SafeAreaView style={styles.safe}>
            {/* Unified Header + Tool Tabs */}
            <View style={styles.header}>
                <View style={styles.headerLeft}>
                    <View style={styles.headerIconWrap}>
                        <FlaskConical size={16} color={C.lime} strokeWidth={1.75} />
                    </View>
                    <View>
                        <View style={styles.headerTitleRow}>
                            <Text style={styles.headerTitle}>Pro Lab</Text>
                            <View style={styles.betaPill}>
                                <Text style={styles.betaPillText}>New</Text>
                            </View>
                        </View>
                        <Text style={styles.headerSub}>
                            Workshop production &amp; client-facing tools · shop profile auto-saved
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
                                <Icon size={14} color={active ? C.orange : C.muted} strokeWidth={1.75} />
                                <Text style={[styles.tabPillText, active && styles.tabPillTextActive]}>
                                    {label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
                {/* --------------------------------------------------------- */}
                {/* TAB 1: BATCH NAMES                                        */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'batch' && (
                    <View style={[styles.grid, isWide && styles.gridWide]}>
                        <View style={[styles.panel, isWide && { flex: 1.05 }]}>
                            <Text style={styles.panelTitle}>Batch Personalization</Text>
                            <Text style={styles.panelDesc}>
                                Paste 10–500 names once. Auto-shrinks long text to fit safely and exports pure LightBurn-ready SVG/DXF sheets (no background cut box).
                            </Text>

                            <Text style={styles.fieldLabel}>Item shape</Text>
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
                                    <Text style={styles.fieldLabel}>Width (mm)</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={itemW} onChangeText={setItemW} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Height (mm)</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={itemH} onChangeText={setItemH} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Hole (mm)</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={holeDia} onChangeText={setHoleDia} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Gap (mm)</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={batchSpacing} onChangeText={setBatchSpacing} keyboardType="decimal-pad" />
                                </View>
                            </View>

                            <View style={styles.rowBetween}>
                                <Text style={styles.fieldLabel}>Font style</Text>
                                <View style={styles.chipRow}>
                                    {BATCH_FONTS.map((f) => (
                                        <TouchableOpacity
                                            key={f.id}
                                            style={[styles.miniChip, batchFontStyle === f.id && styles.chipActive]}
                                            onPress={() => setBatchFontStyle(f.id)}
                                        >
                                            <Text style={[styles.miniChipText, batchFontStyle === f.id && styles.chipTextActive]}>{f.label}</Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>

                            <Text style={styles.fieldLabel}>Optional 2nd line (date, table, event)</Text>
                            <TextInput
                                style={styles.input}
                                value={batchSubtitle}
                                onChangeText={setBatchSubtitle}
                                placeholder="e.g. June 14, 2026"
                                placeholderTextColor={C.muted}
                            />

                            <View style={styles.rowBetween}>
                                <Text style={styles.fieldLabel}>Laser bed (mm)</Text>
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
                                    <TextInput style={[styles.input, styles.tabular]} value={bedW} onChangeText={setBedW} keyboardType="decimal-pad" placeholder="600" placeholderTextColor={C.muted} />
                                </View>
                                <View style={styles.inputCol}>
                                    <TextInput style={[styles.input, styles.tabular]} value={bedH} onChangeText={setBedH} keyboardType="decimal-pad" placeholder="400" placeholderTextColor={C.muted} />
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
                                <Text style={styles.fieldLabel}>Names ({parsedNames.length})</Text>
                                <View style={styles.chipRow}>
                                    {batchResult.duplicateCount > 0 && (
                                        <TouchableOpacity
                                            style={[styles.miniChip, { borderColor: 'rgba(245,158,11,0.45)', backgroundColor: 'rgba(245,158,11,0.1)' }]}
                                            onPress={() => {
                                                setBatchNamesRaw(deduplicateNames(parsedNames).join('\n'));
                                                setSheetIdx(0);
                                            }}
                                        >
                                            <Text style={[styles.miniChipText, { color: C.amber }]}>
                                                Dedupe ({batchResult.duplicateCount})
                                            </Text>
                                        </TouchableOpacity>
                                    )}
                                    <TouchableOpacity
                                        style={styles.miniChip}
                                        onPress={() => {
                                            setBatchNamesRaw(SAMPLE_50_NAMES);
                                            setSheetIdx(0);
                                        }}
                                    >
                                        <Sparkles size={11} color={C.orange} />
                                        <Text style={styles.miniChipText}>Load 50 names</Text>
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
                                    <Text style={[styles.statVal, styles.tabular]}>{batchResult.totalNames}</Text>
                                    <Text style={styles.statLbl}>Items</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={[styles.statVal, styles.tabular]}>{batchResult.perSheetCapacity}</Text>
                                    <Text style={styles.statLbl}>Per sheet</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={[styles.statVal, styles.tabular, { color: C.orange }]}>{batchResult.totalSheets}</Text>
                                    <Text style={styles.statLbl}>Sheets</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={[styles.statVal, styles.tabular, { color: C.lime }]}>{batchResult.utilizationPct}%</Text>
                                    <Text style={styles.statLbl}>Yield</Text>
                                </View>
                                <View style={[styles.statCell, { borderRightWidth: 0 }]}>
                                    <Text style={[styles.statVal, styles.tabular]}>~{batchResult.estimatedMinutes}m</Text>
                                    <Text style={styles.statLbl}>Est. time</Text>
                                </View>
                            </View>

                            <View style={styles.previewBox}>
                                {Platform.OS === 'web' && batchPreviewUri ? (
                                    /* @ts-ignore safe data-URI img preview */
                                    <img
                                        src={batchPreviewUri}
                                        alt="Batch sheet preview"
                                        style={{ maxWidth: '100%', maxHeight: 380, borderRadius: 6 }}
                                    />
                                ) : (
                                    <Text style={styles.mutedCenter}>
                                        {batchResult.totalNames} items across {batchResult.totalSheets} sheet(s).
                                    </Text>
                                )}
                            </View>

                            <View style={styles.actionsBar}>
                                {batchResult.totalSheets > 1 ? (
                                    <View style={styles.pager}>
                                        <TouchableOpacity
                                            style={styles.pagerBtn}
                                            onPress={() => setSheetIdx(Math.max(0, clampedSheetIdx - 1))}
                                        >
                                            <ChevronLeft size={14} color={C.text} />
                                        </TouchableOpacity>
                                        <Text style={[styles.pagerText, styles.tabular]}>
                                            Sheet {clampedSheetIdx + 1} / {batchResult.totalSheets}
                                        </Text>
                                        <TouchableOpacity
                                            style={styles.pagerBtn}
                                            onPress={() => setSheetIdx(Math.min(batchResult.totalSheets - 1, clampedSheetIdx + 1))}
                                        >
                                            <ChevronRight size={14} color={C.text} />
                                        </TouchableOpacity>
                                    </View>
                                ) : (
                                    <Text style={styles.metaMono}>
                                        Pure vectors · Cut red (#EF4444) · {batchMode === 'score' ? 'Score blue' : 'Engrave black'}
                                    </Text>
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
                                        <Text style={[styles.actionBtnText, styles.actionBtnTextPrimary]}>LightBurn SVG</Text>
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
                                    {Platform.OS === 'web' && batchResult.totalSheets > 1 && (
                                        <TouchableOpacity
                                            style={styles.actionBtn}
                                            disabled={zipBusy}
                                            onPress={handleDownloadAllZip}
                                        >
                                            <Archive size={14} color={C.lime} />
                                            <Text style={styles.actionBtnText}>
                                                {zipBusy ? 'Zipping...' : `All (${batchResult.totalSheets}) ZIP`}
                                            </Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                            </View>
                        </View>
                    </View>
                )}

                {/* --------------------------------------------------------- */}
                {/* TAB 2: CLIENT PROOF & APPROVAL LINK                       */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'proof' && (
                    <View style={[styles.grid, isWide && styles.gridWide]}>
                        <View style={[styles.panel, isWide && { flex: 1 }]}>
                            <Text style={styles.panelTitle}>Client Proof Builder</Text>
                            <Text style={styles.panelDesc}>
                                Share a clean, unbranded approval link with realistic material mockup so clients verify spelling before cutting.
                            </Text>

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Shop name</Text>
                                    <TextInput style={styles.input} value={proofShop} onChangeText={setProofShop} />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Client name</Text>
                                    <TextInput style={styles.input} value={proofClient} onChangeText={setProofClient} />
                                </View>
                            </View>

                            <Text style={styles.fieldLabel}>Order title</Text>
                            <TextInput style={styles.input} value={proofTitle} onChangeText={setProofTitle} />

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Engrave line 1</Text>
                                    <TextInput style={styles.input} value={proofLine1} onChangeText={setProofLine1} />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Engrave line 2</Text>
                                    <TextInput style={styles.input} value={proofLine2} onChangeText={setProofLine2} />
                                </View>
                            </View>

                            <Text style={styles.fieldLabel}>Material mockup</Text>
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

                            <View style={styles.rowBetween}>
                                <Text style={styles.fieldLabel}>Shape</Text>
                                <TouchableOpacity
                                    style={styles.toggleInline}
                                    onPress={() => setProofShowHole(!proofShowHole)}
                                >
                                    <View style={[styles.checkboxSm, proofShowHole && styles.checkboxOn]}>
                                        {proofShowHole && <Check size={10} color="#09090B" strokeWidth={3} />}
                                    </View>
                                    <Text style={styles.miniChipText}>Hanging hole</Text>
                                </TouchableOpacity>
                            </View>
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
                                {PROOF_FONTS.map((f) => (
                                    <TouchableOpacity
                                        key={f.id}
                                        style={[styles.miniChip, proofFont === f.id && styles.chipActive]}
                                        onPress={() => setProofFont(f.id)}
                                    >
                                        <Text style={[styles.miniChipText, proofFont === f.id && styles.chipTextActive]}>{f.label}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>W (mm)</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={proofW} onChangeText={setProofW} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>H (mm)</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={proofH} onChangeText={setProofH} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Qty</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={proofQty} onChangeText={setProofQty} keyboardType="numeric" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Price</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={proofPrice} onChangeText={setProofPrice} />
                                </View>
                            </View>

                            <Text style={styles.fieldLabel}>WhatsApp number (for instant client approval)</Text>
                            <TextInput
                                style={styles.input}
                                value={proofWhatsapp}
                                onChangeText={setProofWhatsapp}
                                placeholder="+1 555 123 4567"
                                placeholderTextColor={C.muted}
                            />

                            <Text style={styles.fieldLabel}>Note to client</Text>
                            <TextInput
                                style={[styles.input, { minHeight: 52 }]}
                                value={proofNotes}
                                onChangeText={setProofNotes}
                                multiline
                            />
                        </View>

                        <View style={[styles.panel, isWide && { flex: 1.15 }]}>
                            <View style={styles.rowBetween}>
                                <Text style={styles.fieldLabel}>Live material mockup</Text>
                                <Text style={[styles.metaMono, styles.tabular]}>{proofW} × {proofH} mm · {matPreview.label}</Text>
                            </View>

                            <View style={styles.proofStage}>
                                <Svg width="100%" height={310} viewBox="0 0 420 280">
                                    <Defs>
                                        <LinearGradient id="matGrad" x1="0" y1="0" x2="1" y2="1">
                                            <Stop offset="0" stopColor={matPreview.bg1} />
                                            <Stop offset="1" stopColor={matPreview.bg2} />
                                        </LinearGradient>
                                    </Defs>
                                    {/* Hairline drafting guides */}
                                    <Line x1="65" y1="22" x2="355" y2="22" stroke="rgba(255,255,255,0.12)" strokeWidth="1" strokeDasharray="3,3" />
                                    <SvgText x="210" y="16" fill="#71717A" fontSize="9.5" textAnchor="middle">{proofW} mm</SvgText>

                                    {proofShape === 'circle' ? (
                                        <>
                                            <Circle cx="210" cy="146" r="108" fill="url(#matGrad)" stroke={matPreview.stroke} strokeWidth="3" />
                                            <Circle cx="210" cy="146" r="100" fill="none" stroke={matPreview.grain} strokeWidth="1" strokeDasharray="2,3" />
                                        </>
                                    ) : proofShape === 'hex' ? (
                                        <>
                                            <Polygon points="210,36 312,92 312,200 210,256 108,200 108,92" fill="url(#matGrad)" stroke={matPreview.stroke} strokeWidth="3" />
                                            <Polygon points="210,44 304,96 304,196 210,248 116,196 116,96" fill="none" stroke={matPreview.grain} strokeWidth="1" />
                                        </>
                                    ) : proofShape === 'arch' ? (
                                        <>
                                            <Path d="M 110 250 L 110 136 A 100 100 0 0 1 310 136 L 310 250 Z" fill="url(#matGrad)" stroke={matPreview.stroke} strokeWidth="3" />
                                            <Path d="M 118 242 L 118 136 A 92 92 0 0 1 302 136 L 302 242 Z" fill="none" stroke={matPreview.grain} strokeWidth="1" />
                                        </>
                                    ) : (
                                        <>
                                            <Rect
                                                x="68"
                                                y="50"
                                                width="284"
                                                height="192"
                                                rx={proofShape === 'rounded' ? 22 : 3}
                                                fill="url(#matGrad)"
                                                stroke={matPreview.stroke}
                                                strokeWidth="3"
                                            />
                                            <Rect
                                                x="77"
                                                y="59"
                                                width="266"
                                                height="174"
                                                rx={proofShape === 'rounded' ? 16 : 2}
                                                fill="none"
                                                stroke={matPreview.grain}
                                                strokeWidth="1"
                                            />
                                        </>
                                    )}

                                    {proofShowHole && (
                                        <Circle
                                            cx="210"
                                            cy={proofShape === 'rect' || proofShape === 'rounded' ? '68' : '54'}
                                            r="7"
                                            fill={C.bed}
                                            stroke={matPreview.stroke}
                                            strokeWidth="2"
                                        />
                                    )}

                                    <SvgText
                                        x="210"
                                        y={proofLine2 ? '138' : '152'}
                                        fill={matPreview.ink}
                                        fontFamily={proofFontCss}
                                        fontSize={proofLine1Size}
                                        fontWeight="bold"
                                        textAnchor="middle"
                                    >
                                        {proofLine1 || 'Your Text'}
                                    </SvgText>
                                    {proofLine2 ? (
                                        <SvgText
                                            x="210"
                                            y={146 + proofLine1Size * 0.78}
                                            fill={matPreview.ink}
                                            fontSize={proofLine2Size}
                                            fontWeight="500"
                                            letterSpacing="1.6"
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
                                <CopyFeedbackBtn label="Copy approval link" copiedLabel="Link copied" primary onCopy={() => copyText(proofUrl)} />
                                <TouchableOpacity
                                    style={styles.actionBtn}
                                    onPress={() => Linking.openURL(proofUrl).catch(() => {})}
                                >
                                    <ExternalLink size={14} color={C.text} />
                                    <Text style={styles.actionBtnText}>Open client view</Text>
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
                {/* TAB 3: SVG PRE-FLIGHT CLEANER                             */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'cleaner' && (
                    <View style={[styles.grid, isWide && styles.gridWide]}>
                        <View style={[styles.panel, isWide && { flex: 1 }]}>
                            <Text style={styles.panelTitle}>SVG Pre-Flight Cleaner</Text>
                            <Text style={styles.panelDesc}>
                                Removes duplicate &amp; reversed cut lines, strips micro-specks, optionally auto-closes open paths, and exports pure LightBurn vectors (no white box).
                            </Text>

                            {Platform.OS === 'web' ? (
                                /* @ts-ignore web drag-drop SVG zone */
                                <div
                                    onClick={() => cleanerFileRef.current?.click()}
                                    onDragOver={(e: any) => { e.preventDefault(); setCleanerDragging(true); }}
                                    onDragLeave={() => setCleanerDragging(false)}
                                    onDrop={(e: any) => {
                                        e.preventDefault();
                                        setCleanerDragging(false);
                                        const file = e.dataTransfer?.files?.[0];
                                        if (!file) return;
                                        setCleanerFileName(file.name);
                                        file.text().then((txt: string) => setCleanerInputSvg(txt));
                                    }}
                                    style={{
                                        border: `1px dashed ${cleanerDragging ? C.orange : C.borderStrong}`,
                                        background: cleanerDragging ? C.orangeTint : 'rgba(255,255,255,0.02)',
                                        borderRadius: 8,
                                        padding: '16px 12px',
                                        textAlign: 'center',
                                        cursor: 'pointer',
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
                                        <Upload size={18} color={cleanerDragging ? C.orange : C.sub} />
                                    </div>
                                    <div style={{ color: C.text, fontSize: 12.5, fontWeight: 500 }}>
                                        Drop SVG file here or click to browse
                                    </div>
                                    <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                                        Active: {cleanerFileName}
                                    </div>
                                </div>
                            ) : (
                                <Text style={styles.metaMono}>Active file: {cleanerFileName}</Text>
                            )}

                            <View style={styles.btnGroup}>
                                <TouchableOpacity
                                    style={styles.actionBtn}
                                    onPress={() => {
                                        setCleanerInputSvg(DIRTY_SAMPLE_SVG);
                                        setCleanerFileName('sample-dirty-tag.svg');
                                    }}
                                >
                                    <Sparkles size={14} color={C.orange} />
                                    <Text style={styles.actionBtnText}>Load dirty sample</Text>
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

                            <View style={styles.togglesList}>
                                {[
                                    { label: 'Remove duplicate / reversed cut lines', val: optDedup, set: setOptDedup },
                                    { label: 'Strip micro-specks smaller than 0.5mm', val: optSpecks, set: setOptSpecks },
                                    { label: 'Auto-close open cut paths (append Z)', val: optAutoClose, set: setOptAutoClose },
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
                                    <Text style={[styles.statVal, styles.tabular, { color: C.lime }]}>{cleanerResult.stats.duplicatesRemoved}</Text>
                                    <Text style={styles.statLbl}>Dupes removed</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={[styles.statVal, styles.tabular, { color: C.lime }]}>{cleanerResult.stats.specksRemoved}</Text>
                                    <Text style={styles.statLbl}>Specks stripped</Text>
                                </View>
                                <View style={styles.statCell}>
                                    <Text style={[styles.statVal, styles.tabular, { color: cleanerResult.stats.openPathsDetected > 0 ? C.amber : C.lime }]}>
                                        {optAutoClose ? cleanerResult.stats.pathsClosed : cleanerResult.stats.openPathsDetected}
                                    </Text>
                                    <Text style={styles.statLbl}>{optAutoClose ? 'Paths closed' : 'Open paths'}</Text>
                                </View>
                                <View style={[styles.statCell, { borderRightWidth: 0 }]}>
                                    <Text style={[styles.statVal, styles.tabular]}>{Math.round(cleanerResult.stats.totalCutLengthMm)}</Text>
                                    <Text style={styles.statLbl}>Cut mm</Text>
                                </View>
                            </View>

                            <View style={styles.rowBetween}>
                                <View style={styles.chipRow}>
                                    {([
                                        { id: 'diff', label: 'Diff (removed)' },
                                        { id: 'cleaned', label: 'Cleaned' },
                                        { id: 'original', label: 'Original' },
                                    ] as { id: CleanerPreviewMode; label: string }[]).map((m) => (
                                        <TouchableOpacity
                                            key={m.id}
                                            style={[styles.miniChip, cleanerPreviewMode === m.id && styles.chipActive]}
                                            onPress={() => setCleanerPreviewMode(m.id)}
                                        >
                                            <Text style={[styles.miniChipText, cleanerPreviewMode === m.id && styles.chipTextActive]}>
                                                {m.label}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                                <Text style={[styles.metaMono, styles.tabular]}>
                                    {cleanerResult.stats.widthMm} × {cleanerResult.stats.heightMm} mm
                                </Text>
                            </View>

                            <View style={styles.previewBox}>
                                {Platform.OS === 'web' ? (
                                    /* @ts-ignore safe data-URI img preview */
                                    <img
                                        src={cleanedPreviewUri}
                                        alt="Cleaned SVG preview"
                                        style={{ maxWidth: '100%', maxHeight: 310, borderRadius: 6 }}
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
                                    <Text style={[styles.actionBtnText, styles.actionBtnTextPrimary]}>Download clean SVG</Text>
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
                                    <Text style={styles.actionBtnText}>DXF</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                )}

                {/* --------------------------------------------------------- */}
                {/* TAB 4: INSTANT SELF-QUOTE LINK                            */}
                {/* --------------------------------------------------------- */}
                {activeTab === 'quotelink' && (
                    <View style={[styles.grid, isWide && styles.gridWide]}>
                        <View style={[styles.panel, isWide && { flex: 1.15 }]}>
                            <Text style={styles.panelTitle}>Instant Self-Quote Link</Text>
                            <Text style={styles.panelDesc}>
                                Put this link in your Instagram bio. Customers drop their SVG/DXF, pick a material, see the retail price immediately, and send the order via WhatsApp.
                            </Text>

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Workshop name</Text>
                                    <TextInput style={styles.input} value={qShop} onChangeText={setQShop} />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>WhatsApp number</Text>
                                    <TextInput style={styles.input} value={qWhatsapp} onChangeText={setQWhatsapp} placeholder="+1 555 123 4567" placeholderTextColor={C.muted} />
                                </View>
                            </View>

                            <View style={styles.inputRow}>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Currency</Text>
                                    <View style={styles.chipRow}>
                                        {['$', '€', '£', 'MAD'].map((cur) => (
                                            <TouchableOpacity
                                                key={cur}
                                                style={[styles.miniChip, qCurrency === cur && styles.chipActive]}
                                                onPress={() => setQCurrency(cur)}
                                            >
                                                <Text style={[styles.miniChipText, qCurrency === cur && styles.chipTextActive]}>{cur}</Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Machine / min</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={qMachineRate} onChangeText={setQMachineRate} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Markup %</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={qMarkup} onChangeText={setQMarkup} keyboardType="decimal-pad" />
                                </View>
                                <View style={styles.inputCol}>
                                    <Text style={styles.fieldLabel}>Min order</Text>
                                    <TextInput style={[styles.input, styles.tabular]} value={qMinOrder} onChangeText={setQMinOrder} keyboardType="decimal-pad" />
                                </View>
                            </View>

                            <View style={styles.rowBetween}>
                                <Text style={styles.fieldLabel}>Material rates (hidden from buyers)</Text>
                                <TouchableOpacity style={styles.miniChip} onPress={addMaterial}>
                                    <Plus size={12} color={C.orange} />
                                    <Text style={styles.miniChipText}>Add</Text>
                                </TouchableOpacity>
                            </View>
                            <View style={styles.matHeaderRow}>
                                <Text style={[styles.matHeaderTxt, { flex: 2 }]}>Material</Text>
                                <Text style={[styles.matHeaderTxt, { width: 52 }]}>mm</Text>
                                <Text style={[styles.matHeaderTxt, { width: 64 }]}>{qCurrency}/m²</Text>
                                <Text style={[styles.matHeaderTxt, { width: 58 }]}>mm/s</Text>
                                <View style={{ width: 30 }} />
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
                                            style={[styles.input, styles.tabular, { width: 52 }]}
                                            value={String(m.thicknessMm)}
                                            onChangeText={(v) => updateMaterial(idx, { thicknessMm: parseFloat(v) || 3 })}
                                            keyboardType="decimal-pad"
                                        />
                                        <TextInput
                                            style={[styles.input, styles.tabular, { width: 64 }]}
                                            value={String(m.pricePerSqm)}
                                            onChangeText={(v) => updateMaterial(idx, { pricePerSqm: parseFloat(v) || 35 })}
                                            keyboardType="decimal-pad"
                                        />
                                        <TextInput
                                            style={[styles.input, styles.tabular, { width: 58 }]}
                                            value={String(m.speedMmS)}
                                            onChangeText={(v) => updateMaterial(idx, { speedMmS: parseFloat(v) || 20 })}
                                            keyboardType="decimal-pad"
                                        />
                                        {qMaterials.length > 1 ? (
                                            <TouchableOpacity
                                                style={styles.delBtn}
                                                onPress={() => setQMaterials((prev) => prev.filter((_, i) => i !== idx))}
                                            >
                                                <Trash2 size={14} color={C.muted} />
                                            </TouchableOpacity>
                                        ) : (
                                            <View style={{ width: 30 }} />
                                        )}
                                    </View>
                                ))}
                            </View>
                        </View>

                        <View style={[styles.panel, isWide && { flex: 0.95 }]}>
                            <Text style={styles.panelTitle}>Live buyer price preview</Text>
                            <View style={styles.simBox}>
                                <View style={styles.inputRow}>
                                    <View style={styles.inputCol}>
                                        <Text style={styles.fieldLabel}>Test W (mm)</Text>
                                        <TextInput style={[styles.input, styles.tabular]} value={simW} onChangeText={setSimW} keyboardType="decimal-pad" />
                                    </View>
                                    <View style={styles.inputCol}>
                                        <Text style={styles.fieldLabel}>Test H (mm)</Text>
                                        <TextInput style={[styles.input, styles.tabular]} value={simH} onChangeText={setSimH} keyboardType="decimal-pad" />
                                    </View>
                                </View>
                                <View style={styles.chipWrap}>
                                    {qMaterials.map((m) => (
                                        <TouchableOpacity
                                            key={m.id}
                                            style={[styles.miniChip, simMatId === m.id && styles.chipActive]}
                                            onPress={() => setSimMatId(m.id)}
                                        >
                                            <Text style={[styles.miniChipText, simMatId === m.id && styles.chipTextActive]}>
                                                {m.name.split(' ')[0]} {m.thicknessMm}mm
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                                <View style={styles.chipRow}>
                                    {[1, 10, 25, 50].map((q) => (
                                        <TouchableOpacity
                                            key={q}
                                            style={[styles.miniChip, simQty === q && styles.chipActive]}
                                            onPress={() => setSimQty(q)}
                                        >
                                            <Text style={[styles.miniChipText, styles.tabular, simQty === q && styles.chipTextActive]}>
                                                {q} pcs
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                <View style={styles.simResultRow}>
                                    <View>
                                        <Text style={styles.fieldLabel}>Buyer total</Text>
                                        <Text style={[styles.simTotalVal, styles.tabular]}>
                                            {qCurrency}{simResult.totalPrice.toFixed(2)}
                                        </Text>
                                        <Text style={[styles.metaMono, styles.tabular]}>
                                            {qCurrency}{simResult.unitPrice.toFixed(2)} / unit
                                            {simResult.bulkDiscountPct > 0 ? ` · ${simResult.bulkDiscountPct}% off` : ''}
                                            {simResult.minOrderApplied ? ' · min order' : ''}
                                        </Text>
                                    </View>
                                    <View style={{ alignItems: 'flex-end' }}>
                                        <Text style={styles.fieldLabel}>Your est. profit</Text>
                                        <Text style={[styles.simProfitVal, styles.tabular]}>
                                            {qCurrency}{simResult.estimatedProfit.toFixed(2)}
                                        </Text>
                                        <Text style={[styles.metaMono, styles.tabular]}>
                                            {simResult.profitMarginPct.toFixed(0)}% margin · ~{Math.ceil(simResult.runtimeMin)}m
                                        </Text>
                                    </View>
                                </View>
                            </View>

                            <Text style={styles.fieldLabel}>Bio / share link</Text>
                            <View style={styles.urlBox}>
                                <Text style={styles.urlBoxText} numberOfLines={2}>{quoteUrl}</Text>
                            </View>

                            <View style={styles.btnGroup}>
                                <CopyFeedbackBtn label="Copy quote link" copiedLabel="Link copied" primary onCopy={() => copyText(quoteUrl)} />
                                <TouchableOpacity
                                    style={styles.actionBtn}
                                    onPress={() => Linking.openURL(quoteUrl).catch(() => {})}
                                >
                                    <ExternalLink size={14} color={C.text} />
                                    <Text style={styles.actionBtnText}>Open live page</Text>
                                </TouchableOpacity>
                            </View>

                            <Text style={[styles.fieldLabel, { marginTop: 6 }]}>Website iframe embed</Text>
                            <View style={styles.urlBox}>
                                <Text style={styles.urlBoxText} numberOfLines={2}>{embedSnippet}</Text>
                            </View>
                            <CopyFeedbackBtn label="Copy embed code" copiedLabel="Embed copied" onCopy={() => copyText(embedSnippet)} />
                        </View>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.bg },
    tabular: { fontVariant: ['tabular-nums'] },
    header: {
        backgroundColor: C.surface,
        borderBottomWidth: 1,
        borderBottomColor: C.border,
        paddingHorizontal: 16,
        paddingVertical: 10,
        gap: 10,
    },
    headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    headerIconWrap: {
        width: 34,
        height: 34,
        borderRadius: 8,
        backgroundColor: C.limeTint,
        borderWidth: 1,
        borderColor: C.limeBorder,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    headerTitle: { fontSize: 16, fontWeight: '600', color: C.text },
    headerSub: { fontSize: 11.5, color: C.sub, marginTop: 1 },
    betaPill: {
        backgroundColor: C.limeTint,
        borderColor: C.limeBorder,
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: 7,
        paddingVertical: 1,
    },
    betaPillText: { color: C.lime, fontSize: 10, fontWeight: '600' },
    tabsRow: { gap: 6, alignItems: 'center' },
    tabPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 32,
        paddingHorizontal: 12,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: 'transparent',
    },
    tabPillActive: { backgroundColor: C.orangeTint, borderColor: C.orangeBorder },
    tabPillText: { fontSize: 12, fontWeight: '500', color: C.sub },
    tabPillTextActive: { color: C.orange },
    scroll: { flex: 1 },
    content: { padding: 16, paddingBottom: 32 },
    grid: { gap: 12 },
    gridWide: { flexDirection: 'row', alignItems: 'flex-start' },
    panel: {
        backgroundColor: C.surface,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 12,
        padding: 16,
        gap: 10,
    },
    panelTitle: { fontSize: 14, fontWeight: '600', color: C.text },
    panelDesc: { fontSize: 12, color: C.sub, lineHeight: 17 },
    fieldLabel: { fontSize: 11.5, fontWeight: '500', color: C.sub, marginTop: 2 },
    inputRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    inputCol: { flex: 1, minWidth: 68, gap: 4 },
    input: {
        backgroundColor: C.elevated,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 6,
        paddingHorizontal: 10,
        height: 34,
        color: C.text,
        fontSize: 12.5,
    },
    textarea: { minHeight: 104, paddingVertical: 8, textAlignVertical: 'top', height: 'auto' as any },
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chipRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 10,
        height: 30,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.elevated,
    },
    miniChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        height: 26,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.elevated,
    },
    miniChipText: { fontSize: 11, fontWeight: '500', color: C.sub },
    modeToggle: {
        paddingHorizontal: 12,
        height: 34,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.elevated,
        justifyContent: 'center',
    },
    toggleInline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    chipActive: { backgroundColor: C.orangeTint, borderColor: C.orangeBorder },
    chipText: { fontSize: 12, fontWeight: '500', color: C.sub },
    chipTextActive: { color: C.orange },
    swatchDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
    statsStrip: {
        flexDirection: 'row',
        backgroundColor: C.elevated,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 8,
        overflow: 'hidden',
    },
    statCell: {
        flex: 1,
        paddingVertical: 10,
        paddingHorizontal: 6,
        alignItems: 'center',
        borderRightWidth: 1,
        borderRightColor: C.border,
    },
    statVal: { fontSize: 16, fontWeight: '600', color: C.text },
    statLbl: { fontSize: 10.5, fontWeight: '500', color: C.muted, marginTop: 2 },
    previewBox: {
        minHeight: 300,
        backgroundColor: C.bed,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 8,
        padding: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    proofStage: {
        backgroundColor: C.bed,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 8,
        padding: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    mutedCenter: { fontSize: 12.5, color: C.muted, textAlign: 'center' },
    metaMono: { fontSize: 11, color: C.muted },
    actionsBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
    btnGroup: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    actionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        height: 34,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: C.borderStrong,
        backgroundColor: C.elevated,
    },
    actionBtnPrimary: { backgroundColor: C.orange, borderColor: C.orange },
    actionBtnText: { fontSize: 12, fontWeight: '500', color: C.text },
    actionBtnTextPrimary: { color: '#09090B', fontWeight: '600' },
    pager: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    pagerBtn: {
        width: 28,
        height: 28,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: C.border,
        backgroundColor: C.elevated,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pagerText: { fontSize: 12, fontWeight: '500', color: C.sub },
    urlBox: {
        backgroundColor: C.bed,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 6,
        padding: 10,
    },
    urlBoxText: { fontSize: 11, color: C.sub },
    togglesList: { gap: 8, marginTop: 2 },
    toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    checkbox: {
        width: 17,
        height: 17,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: C.borderStrong,
        backgroundColor: C.elevated,
        alignItems: 'center',
        justifyContent: 'center',
    },
    checkboxSm: {
        width: 14,
        height: 14,
        borderRadius: 3,
        borderWidth: 1,
        borderColor: C.borderStrong,
        backgroundColor: C.elevated,
        alignItems: 'center',
        justifyContent: 'center',
    },
    checkboxOn: { backgroundColor: C.orange, borderColor: C.orange },
    toggleLabel: { fontSize: 12, color: C.text, flex: 1 },
    warningsBox: {
        backgroundColor: 'rgba(245,158,11,0.08)',
        borderWidth: 1,
        borderColor: 'rgba(245,158,11,0.28)',
        borderRadius: 8,
        padding: 10,
        gap: 6,
    },
    warningRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
    warningText: { fontSize: 11.5, color: '#FDE68A', flex: 1, lineHeight: 16 },
    matHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
    matHeaderTxt: { fontSize: 10.5, fontWeight: '500', color: C.muted },
    materialsList: { gap: 6 },
    materialRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    delBtn: {
        width: 30,
        height: 30,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: C.border,
    },
    simBox: {
        backgroundColor: C.elevated,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 8,
        padding: 12,
        gap: 8,
    },
    simResultRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        borderTopWidth: 1,
        borderTopColor: C.border,
        paddingTop: 10,
        marginTop: 2,
    },
    simTotalVal: { fontSize: 22, fontWeight: '600', color: C.text },
    simProfitVal: { fontSize: 18, fontWeight: '600', color: C.lime },
});
