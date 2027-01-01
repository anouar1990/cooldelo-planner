import React, { useState, useMemo, useEffect } from 'react';
import {
    View, Text, StyleSheet, SafeAreaView, ScrollView,
    TextInput, TouchableOpacity, Platform, ActivityIndicator, Alert
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Calculator, RotateCcw, Save, DollarSign, Zap, Wrench, Clock, UploadCloud, FileText, Check, Trash2, Store, AlertTriangle } from 'lucide-react-native';
import { calculateChannelProfit, type SalesChannel } from '../lib/betaEngines';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { trackEvent } from '../lib/analytics';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../context/LanguageContext';

import { OnboardingModal } from '../components/OnboardingModal';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { ResponsiveContainer } from '../components/ResponsiveContainer';
import { WT, TABULAR_NUMS } from '../theme/workshopTokens';

const C = {
    bg: WT.bg, surface: WT.surface, surface2: WT.surfaceRaised,
    border: WT.border, primary: WT.accent,
    green: WT.positive, amber: WT.warning, blue: WT.info,
    text: WT.text, sub: WT.sub, dim: WT.muted,
};

interface Inputs {
    projectName: string;
    materialType: string;
    sheetCost: string;
    sheetWidth: string;
    sheetHeight: string;
    usagePct: string;
    laserTime: string;     // minutes
    electricityRate: string; // $/hr
    machineWear: string;   // $ flat
    laborCost: string;     // $ flat
    profitMargin: string;  // %
    quantity: string;
}

const DEFAULT: Inputs = {
    projectName: '', materialType: '',
    sheetCost: '', sheetWidth: '600', sheetHeight: '400',
    usagePct: '80', laserTime: '', electricityRate: '0.15',
    machineWear: '', laborCost: '', profitMargin: '30',
    quantity: '1',
};

function n(v: string) { return Math.max(0, parseFloat(v) || 0); }

function InputField({ label, value, onChange, placeholder, prefix }: {
    label: string; value: string; onChange: (v: string) => void;
    placeholder?: string; prefix?: string;
}) {
    return (
        <View style={styles.inputGroup}>
            <Text style={styles.label}>{label}</Text>
            <View style={styles.inputWrap}>
                {prefix ? <Text style={styles.inputPrefix}>{prefix}</Text> : null}
                <TextInput
                    style={[styles.input, prefix ? styles.inputPrefixed : undefined]}
                    value={value}
                    onChangeText={onChange}
                    placeholder={placeholder ?? '0'}
                    placeholderTextColor={C.sub}
                    keyboardType="decimal-pad"
                />
            </View>
        </View>
    );
}

export default function CostCalculatorScreen() {
    const [f, setF] = useState<Inputs>(DEFAULT);
    const [showOnboarding, setShowOnboarding] = useState(false);
    const [showResetModal, setShowResetModal] = useState(false);

    // Sales Channel & True Net Profit (BETA)
    const [salesChannel, setSalesChannel] = useState<SalesChannel>('local');
    const [packagingCost, setPackagingCost] = useState('1.50');
    const [shippingOrderCost, setShippingOrderCost] = useState('0');
    const [scrapPct, setScrapPct] = useState('10');
    const [etsyOffsiteAds, setEtsyOffsiteAds] = useState(false);
    const [wholesaleDiscountPct, setWholesaleDiscountPct] = useState('40');

    useEffect(() => {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            const hasDone = window.localStorage.getItem('0machine_onboarded');
            if (!hasDone) {
                setShowOnboarding(true);
            }
            return undefined;
        }
        if (Platform.OS === 'web') return undefined;

        let cancelled = false;
        AsyncStorage.getItem('0machine_onboarded')
            .then((hasDone) => {
                if (!cancelled && !hasDone) {
                    setShowOnboarding(true);
                }
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, []);
    const upd = (k: keyof Inputs) => (v: string) => setF(prev => ({ ...prev, [k]: v }));

    // SVG Analyzer State
    const [fileName, setFileName] = useState('');
    const [rawSvgText, setRawSvgText] = useState('');
    const [targetWidth, setTargetWidth] = useState('300'); // physical target width in mm
    const [cutSpeed, setCutSpeed] = useState('30'); // speed in mm/s
    const [analyzing, setAnalyzing] = useState(false);
    
    const [totalLengthMm, setTotalLengthMm] = useState(0); 
    const [estimatedTimeMin, setEstimatedTimeMin] = useState(0); 

    const parsePathDataLength = (d: string): number => {
        let len = 0;
        const commands = d.match(/([a-df-z][^a-df-z]*)/gi) || [];
        let curX = 0, curY = 0, startX = 0, startY = 0;
        for (const cmd of commands) {
            const type = cmd[0];
            const nums = (cmd.slice(1).match(/[-+]?(?:\d*\.\d+|\d+)/g) || []).map(Number);
            if (type === 'M' || type === 'm') {
                if (nums.length >= 2) {
                    curX = type === 'M' ? nums[0] : curX + nums[0];
                    curY = type === 'M' ? nums[1] : curY + nums[1];
                    startX = curX; startY = curY;
                }
            } else if (type === 'L' || type === 'l') {
                for (let i = 0; i < nums.length - 1; i += 2) {
                    const nx = type === 'L' ? nums[i] : curX + nums[i];
                    const ny = type === 'L' ? nums[i+1] : curY + nums[i+1];
                    len += Math.hypot(nx - curX, ny - curY);
                    curX = nx; curY = ny;
                }
            } else if (type === 'H' || type === 'h') {
                for (const nVal of nums) {
                    const nx = type === 'H' ? nVal : curX + nVal;
                    len += Math.abs(nx - curX);
                    curX = nx;
                }
            } else if (type === 'V' || type === 'v') {
                for (const nVal of nums) {
                    const ny = type === 'V' ? nVal : curY + nVal;
                    len += Math.abs(ny - curY);
                    curY = ny;
                }
            } else if (type === 'Z' || type === 'z') {
                len += Math.hypot(startX - curX, startY - curY);
                curX = startX; curY = startY;
            } else if (type.toUpperCase() === 'C' || type.toUpperCase() === 'S' || type.toUpperCase() === 'Q' || type.toUpperCase() === 'T' || type.toUpperCase() === 'A') {
                if (nums.length >= 2) {
                    const endX = type === type.toUpperCase() ? nums[nums.length - 2] : curX + nums[nums.length - 2];
                    const endY = type === type.toUpperCase() ? nums[nums.length - 1] : curY + nums[nums.length - 1];
                    len += Math.hypot(endX - curX, endY - curY) * 1.15;
                    curX = endX; curY = endY;
                }
            }
        }
        return len;
    };

    const recalculateSVG = (text: string, widthMm: number, speedMms: number) => {
        if (!text) return;
        try {
            let viewBoxWidth = 800;
            const viewBoxMatch = text.match(/viewBox=["']([^"']+)["']/i);
            if (viewBoxMatch) {
                const parts = viewBoxMatch[1].trim().split(/[\s,]+/).map(Number);
                if (parts.length >= 4 && parts[2] > 0) {
                    viewBoxWidth = parts[2];
                }
            } else {
                const widthMatch = text.match(/width=["']([^"']+)["']/i);
                if (widthMatch) {
                    const w = parseFloat(widthMatch[1]);
                    if (!isNaN(w) && w > 0) viewBoxWidth = w;
                }
            }

            let totalLengthPx = 0;

            // 1. Paths
            const pathMatches = text.matchAll(/<path[^>]*\sd=["']([^"']+)["']/gi);
            for (const match of pathMatches) {
                totalLengthPx += parsePathDataLength(match[1]);
            }

            // 2. Circles
            const circleMatches = text.matchAll(/<circle[^>]*\sr=["']([^"']+)["']/gi);
            for (const match of circleMatches) {
                const r = parseFloat(match[1]) || 0;
                totalLengthPx += 2 * Math.PI * r;
            }

            // 3. Rectangles
            const rectMatches = text.matchAll(/<rect[^>]*\swidth=["']([^"']+)["'][^>]*\sheight=["']([^"']+)["']/gi);
            for (const match of rectMatches) {
                const w = parseFloat(match[1]) || 0;
                const h = parseFloat(match[2]) || 0;
                totalLengthPx += 2 * (w + h);
            }

            // 4. Lines
            const lineMatches = text.matchAll(/<line[^>]*\sx1=["']([^"']+)["'][^>]*\sy1=["']([^"']+)["'][^>]*\sx2=["']([^"']+)["'][^>]*\sy2=["']([^"']+)["']/gi);
            for (const match of lineMatches) {
                const x1 = parseFloat(match[1]) || 0; const y1 = parseFloat(match[2]) || 0;
                const x2 = parseFloat(match[3]) || 0; const y2 = parseFloat(match[4]) || 0;
                totalLengthPx += Math.hypot(x2 - x1, y2 - y1);
            }

            // 5. Polygons / Polylines
            const polyMatches = text.matchAll(/<(polygon|polyline)[^>]*\spoints=["']([^"']+)["']/gi);
            for (const match of polyMatches) {
                const isPolygon = match[1].toLowerCase() === 'polygon';
                const coords = match[2].trim().split(/[\s,]+/).map(Number).filter(v => !isNaN(v));
                let polyLen = 0;
                for (let j = 0; j < coords.length - 3; j += 2) {
                    polyLen += Math.hypot(coords[j+2] - coords[j], coords[j+3] - coords[j+1]);
                }
                if (isPolygon && coords.length >= 4) {
                    const len = coords.length;
                    polyLen += Math.hypot(coords[len-2] - coords[0], coords[len-1] - coords[1]);
                }
                totalLengthPx += polyLen;
            }

            const scale = widthMm / Math.max(viewBoxWidth, 1);
            const finalLengthMm = totalLengthPx * scale;
            setTotalLengthMm(finalLengthMm);

            const timeSeconds = finalLengthMm / Math.max(speedMms, 0.1);
            const timeMinutes = timeSeconds / 60;
            setEstimatedTimeMin(timeMinutes);

        } catch (err) {
            console.error('Error recalculating SVG:', err);
        }
    };

    React.useEffect(() => {
        if (rawSvgText) {
            recalculateSVG(rawSvgText, parseFloat(targetWidth) || 300, parseFloat(cutSpeed) || 30);
        }
    }, [targetWidth, cutSpeed, rawSvgText]);

    const handlePickSVG = async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: 'image/svg+xml',
                copyToCacheDirectory: true,
            });
            
            if (result.canceled || !result.assets || result.assets.length === 0) return;
            
            const file = result.assets[0];
            setFileName(file.name);
            setAnalyzing(true);
            
            if (Platform.OS === 'web') {
                const webFile = file.file as File;
                const text = await webFile.text();
                setRawSvgText(text);
            } else {
                const text = await FileSystem.readAsStringAsync(file.uri);
                setRawSvgText(text);
            }
        } catch (err: any) {
            console.error(err);
            if (Platform.OS === 'web') {
                window.alert('Failed to read SVG file: ' + err.message);
            } else {
                Alert.alert('Error', 'Failed to read SVG file');
            }
        } finally {
            setAnalyzing(false);
        }
    };

    const handleApplyTime = () => {
        if (estimatedTimeMin <= 0) return;
        setF(prev => ({
            ...prev,
            laserTime: Math.ceil(estimatedTimeMin).toString()
        }));
        
        if (Platform.OS === 'web') {
            window.alert(`Applied ${Math.ceil(estimatedTimeMin)} minutes of laser cut time to the pricing calculator below.`);
        } else {
            Alert.alert('Success', `Applied ${Math.ceil(estimatedTimeMin)} minutes of laser cut time.`);
        }
    };

    const calc = useMemo(() => {
        const qty = Math.max(n(f.quantity), 1);
        // Material cost = sheetCost × (usagePct / 100)
        const materialCost = n(f.sheetCost) * (n(f.usagePct) / 100);
        // Electricity = (laserTime / 60) × electricityRate
        const electricityCost = (n(f.laserTime) / 60) * n(f.electricityRate);
        const machineWear = n(f.machineWear);
        const laborCost = n(f.laborCost);
        const productionCostPerUnit = materialCost + electricityCost + machineWear + laborCost;
        const productionCostTotal = productionCostPerUnit * qty;
        const margin = Math.min(Math.max(n(f.profitMargin), 0), 99.9);
        // Selling price using margin: price = cost / (1 - margin/100)
        const sellingPricePerUnit = margin > 0
            ? productionCostPerUnit / (1 - margin / 100)
            : productionCostPerUnit;
        const sellingPriceTotal = sellingPricePerUnit * qty;
        const profitPerUnit = sellingPricePerUnit - productionCostPerUnit;
        const profitTotal = profitPerUnit * qty;
        const effectiveMargin = sellingPricePerUnit > 0
            ? (profitPerUnit / sellingPricePerUnit) * 100
            : 0;

        return {
            materialCost, electricityCost, machineWear, laborCost,
            productionCostPerUnit, productionCostTotal,
            sellingPricePerUnit, sellingPriceTotal,
            profitPerUnit, profitTotal,
            effectiveMargin, qty,
        };
    }, [f]);

    const { user } = useAuth();

    const channelCalc = useMemo(
        () =>
            calculateChannelProfit({
                productionCostPerUnit: calc.productionCostPerUnit,
                qty: calc.qty,
                targetMarginPct: n(f.profitMargin),
                channel: salesChannel,
                packagingPerUnit: n(packagingCost),
                shippingPerOrder: n(shippingOrderCost),
                scrapPct: n(scrapPct),
                etsyOffsiteAds,
                wholesaleDiscountPct: n(wholesaleDiscountPct),
            }),
        [calc.productionCostPerUnit, calc.qty, f.profitMargin, salesChannel, packagingCost, shippingOrderCost, scrapPct, etsyOffsiteAds, wholesaleDiscountPct]
    );

    useEffect(() => {
        if (calc && calc.productionCostTotal > 0) {
            trackEvent('activated', { feature: 'cost_calculator' }, `activated_${user?.id || 'guest'}`);
        }
    }, [calc?.productionCostTotal, user?.id]);    const { t } = useLanguage();

    const reset = () => setF(DEFAULT);
    const fmt = (v: number) => `$${v.toFixed(2)}`;

    return (
        <SafeAreaView style={styles.safe}>
            <ResponsiveContainer padded={false} horizontalInset>
            <View style={styles.header}>
                <View style={styles.headerTitleRow}>
                    <View>
                        <Text style={styles.title}>{t('calc_title')}</Text>
                        <Text style={styles.subtitle}>{t('calc_subtitle')}</Text>
                    </View>
                </View>
            </View>

            <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
                {/* ── SVG File Analyzer Card ── */}
                <View style={styles.analyzerCard}>
                    <View style={styles.analyzerHeader}>
                        <View style={styles.analyzerTitleRow}>
                            <UploadCloud color={C.primary} size={18} />
                            <Text style={styles.analyzerTitle}>Vector Path Analyzer</Text>
                        </View>
                        <Text style={styles.analyzerSubtitle}>
                            Auto-compute cut length and runtime from SVG vector files.
                        </Text>
                    </View>

                    <View style={styles.analyzerBody}>
                        {/* Drop / picker zone */}
                        <TouchableOpacity style={styles.uploadZone} onPress={handlePickSVG}>
                            {analyzing ? (
                                <ActivityIndicator color={C.primary} size="small" />
                            ) : fileName ? (
                                <View style={styles.uploadZoneContent}>
                                    <FileText color={C.green} size={24} />
                                    <Text style={styles.fileNameText}>{fileName}</Text>
                                    <Text style={styles.changeFileText}>Change design file</Text>
                                </View>
                            ) : (
                                <View style={styles.uploadZoneContent}>
                                    <UploadCloud color={C.sub} size={28} />
                                    <Text style={styles.uploadZoneText}>Click to select SVG vector file</Text>
                                    <Text style={styles.uploadZoneHint}>optimized for Web browser</Text>
                                </View>
                            )}
                        </TouchableOpacity>

                        {fileName ? (
                            <View style={styles.analyzerParams}>
                                <View style={styles.paramGroup}>
                                    <Text style={styles.paramLabel}>Design Width (mm)</Text>
                                    <TextInput
                                        style={styles.paramInput}
                                        value={targetWidth}
                                        onChangeText={setTargetWidth}
                                        keyboardType="decimal-pad"
                                        placeholder="300"
                                    />
                                    <Text style={styles.paramHint}>Used to scale paths correctly</Text>
                                </View>

                                <View style={styles.paramGroup}>
                                    <Text style={styles.paramLabel}>Cut Speed (mm/s)</Text>
                                    <TextInput
                                        style={styles.paramInput}
                                        value={cutSpeed}
                                        onChangeText={setCutSpeed}
                                        keyboardType="decimal-pad"
                                        placeholder="30"
                                    />
                                    <Text style={styles.paramHint}>Laser head speed for cutting</Text>
                                </View>

                                <View style={styles.metricsGroup}>
                                    <View style={styles.metricRow}>
                                        <Text style={styles.metricLabel}>Total Cut Length:</Text>
                                        <Text style={styles.metricValue}>
                                            {(totalLengthMm / 1000).toFixed(2)} meters <Text style={styles.metricUnit}>({Math.round(totalLengthMm)} mm)</Text>
                                        </Text>
                                    </View>
                                    <View style={styles.metricRow}>
                                        <Text style={styles.metricLabel}>Est. Cut Time:</Text>
                                        <Text style={[styles.metricValue, { color: C.primary }]}>
                                            {estimatedTimeMin.toFixed(1)} mins <Text style={styles.metricUnit}>({Math.ceil(estimatedTimeMin * 60)} secs)</Text>
                                        </Text>
                                    </View>

                                    <TouchableOpacity style={styles.applyBtn} onPress={handleApplyTime}>
                                        <Check color={WT.accentInk} size={14} />
                                        <Text style={styles.applyBtnText}>Apply to Calculator</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        ) : null}
                    </View>
                </View>

                <View style={styles.grid}>
                    {/* ── Form ── */}
                    <View style={styles.formCard}>
                        <Text style={styles.cardTitle}>Project Details</Text>

                        <View style={styles.row}>
                            <View style={styles.inputGroup}>
                                <Text style={styles.label}>Project Name</Text>
                                <TextInput style={styles.input} value={f.projectName}
                                    onChangeText={upd('projectName')} placeholder="Custom Coasters"
                                    placeholderTextColor={C.sub} />
                            </View>
                            <View style={styles.inputGroup}>
                                <Text style={styles.label}>Material</Text>
                                <TextInput style={styles.input} value={f.materialType}
                                    onChangeText={upd('materialType')} placeholder="Birch Plywood 3mm"
                                    placeholderTextColor={C.sub} />
                            </View>
                        </View>

                        <View style={styles.sectionLabel}>
                            <DollarSign color={C.sub} size={14} />
                            <Text style={styles.sectionLabelText}>Material</Text>
                        </View>
                        <View style={styles.row}>
                            <InputField label="Sheet Cost ($)" value={f.sheetCost} onChange={upd('sheetCost')} placeholder="25.00" prefix="$" />
                            <InputField label="Usage (%)" value={f.usagePct} onChange={upd('usagePct')} placeholder="80" />
                        </View>
                        <View style={styles.row}>
                            <InputField label="Sheet Width (mm)" value={f.sheetWidth} onChange={upd('sheetWidth')} placeholder="600" />
                            <InputField label="Sheet Height (mm)" value={f.sheetHeight} onChange={upd('sheetHeight')} placeholder="400" />
                        </View>

                        <View style={styles.sectionLabel}>
                            <Zap color={C.sub} size={14} />
                            <Text style={styles.sectionLabelText}>Machine & Energy</Text>
                        </View>
                        <View style={styles.row}>
                            <InputField label="Laser Time (min)" value={f.laserTime} onChange={upd('laserTime')} placeholder="45" />
                            <InputField label="Electricity ($/hr)" value={f.electricityRate} onChange={upd('electricityRate')} placeholder="0.15" prefix="$" />
                        </View>
                        <View style={styles.row}>
                            <InputField label="Machine Wear ($)" value={f.machineWear} onChange={upd('machineWear')} placeholder="2.00" prefix="$" />
                            <InputField label="Labor Cost ($)" value={f.laborCost} onChange={upd('laborCost')} placeholder="10.00" prefix="$" />
                        </View>

                        <View style={styles.sectionLabel}>
                            <Clock color={C.sub} size={14} />
                            <Text style={styles.sectionLabelText}>Pricing</Text>
                        </View>
                        <View style={styles.row}>
                            <InputField label="Profit Margin (%)" value={f.profitMargin} onChange={upd('profitMargin')} placeholder="30" />
                            <InputField label="Quantity" value={f.quantity} onChange={upd('quantity')} placeholder="1" />
                        </View>
                    </View>

                    {/* ── Results ── */}
                    <View style={styles.sidebar}>
                        {/* Cost Breakdown */}
                        <View style={styles.card}>
                            <Text style={styles.cardTitle}>Cost Breakdown</Text>
                            <Text style={styles.perUnit}>Per unit</Text>
                            <CostRow icon={<DollarSign color={C.sub} size={14}/>} label="Material" value={fmt(calc.materialCost)} />
                            <CostRow icon={<Zap color={C.sub} size={14}/>} label="Electricity" value={fmt(calc.electricityCost)} />
                            <CostRow icon={<Wrench color={C.sub} size={14}/>} label="Machine Wear" value={fmt(calc.machineWear)} />
                            <CostRow icon={<Clock color={C.sub} size={14}/>} label="Labor" value={fmt(calc.laborCost)} />
                            <View style={styles.divider} />
                            <View style={styles.costRow}>
                                <Text style={styles.totalLabel}>Production Cost / unit</Text>
                                <Text style={styles.totalValue}>{fmt(calc.productionCostPerUnit)}</Text>
                            </View>
                            {calc.qty > 1 && (
                                <View style={styles.costRow}>
                                    <Text style={styles.totalLabel}>Production Cost × {calc.qty}</Text>
                                    <Text style={styles.totalValue}>{fmt(calc.productionCostTotal)}</Text>
                                </View>
                            )}
                        </View>

                        {/* Selling Price */}
                        <View style={[styles.card, styles.priceCard]}>
                            <Text style={styles.cardTitle}>Recommended Pricing</Text>
                            <View style={styles.bigPrice}>
                                <Text style={styles.bigPriceLabel}>Selling Price</Text>
                                <Text style={styles.bigPriceValue}>{fmt(calc.sellingPricePerUnit)}<Text style={styles.bigPriceUnit}>/unit</Text></Text>
                                {calc.qty > 1 && <Text style={styles.totalPriceTotal}>Total: {fmt(calc.sellingPriceTotal)}</Text>}
                            </View>
                            <View style={styles.divider} />
                            <View style={styles.profitGrid}>
                                <ProfitStat label="Profit / unit" value={fmt(calc.profitPerUnit)} color={C.green} />
                                <ProfitStat label="Margin" value={`${calc.effectiveMargin.toFixed(1)}%`} color={C.blue} />
                                {calc.qty > 1 && <ProfitStat label="Total Profit" value={fmt(calc.profitTotal)} color={C.green} />}
                            </View>
                        </View>

                        {/* Sales Channel & True Net Profit (BETA) */}
                        <View style={styles.card}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                    <Store color={C.primary} size={17} />
                                    <Text style={[styles.cardTitle, { marginBottom: 0 }]}>Sales Channel Net Profit</Text>
                                </View>
                                <View style={styles.betaBadge}>
                                    <Text style={styles.betaBadgeText}>New</Text>
                                </View>
                            </View>

                            <View style={styles.channelRow}>
                                {([
                                    { id: 'local', label: 'Local' },
                                    { id: 'etsy', label: 'Etsy' },
                                    { id: 'shopify', label: 'Shopify' },
                                    { id: 'wholesale', label: 'Wholesale' },
                                ] as { id: SalesChannel; label: string }[]).map((ch) => {
                                    const active = salesChannel === ch.id;
                                    return (
                                        <TouchableOpacity
                                            key={ch.id}
                                            style={[styles.channelPill, active && styles.channelPillActive]}
                                            onPress={() => setSalesChannel(ch.id)}
                                        >
                                            <Text style={[styles.channelPillText, active && styles.channelPillTextActive]}>
                                                {ch.label}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <View style={[styles.row, { marginTop: 10 }]}>
                                <InputField label="Packaging / unit" value={packagingCost} onChange={setPackagingCost} prefix="$" />
                                <InputField label="Shipping / order" value={shippingOrderCost} onChange={setShippingOrderCost} prefix="$" />
                                <InputField label="Scrap buffer %" value={scrapPct} onChange={setScrapPct} placeholder="10" />
                            </View>

                            {salesChannel === 'etsy' && (
                                <TouchableOpacity
                                    style={styles.adsToggleRow}
                                    onPress={() => setEtsyOffsiteAds((v) => !v)}
                                    activeOpacity={0.8}
                                >
                                    <View style={[styles.adsCheck, etsyOffsiteAds && styles.adsCheckOn]}>
                                        {etsyOffsiteAds && <Check size={11} color="#09090B" strokeWidth={3} />}
                                    </View>
                                    <Text style={styles.adsToggleText}>Include Etsy Offsite Ads fee (+12%)</Text>
                                </TouchableOpacity>
                            )}

                            {salesChannel === 'wholesale' && (
                                <View style={{ marginTop: 4 }}>
                                    <InputField label="Wholesale discount % (50+ pcs)" value={wholesaleDiscountPct} onChange={setWholesaleDiscountPct} placeholder="40" />
                                </View>
                            )}

                            <View style={styles.divider} />

                            <View style={styles.channelMetrics}>
                                <ProfitStat
                                    label={`Platform Fees (${channelCalc.platformFeePct}%)`}
                                    value={fmt(channelCalc.platformFeePerUnit)}
                                    color={C.amber}
                                />
                                <ProfitStat label="Break-Even" value={fmt(channelCalc.breakEvenUnitPrice)} color={C.sub} />
                                <ProfitStat label="Channel Retail" value={fmt(channelCalc.recommendedUnitPrice)} color={C.primary} />
                                <ProfitStat label="True Net / unit" value={fmt(channelCalc.netProfitPerUnit)} color={C.green} />
                            </View>

                            <View style={styles.wholesaleBox}>
                                <Text style={styles.wholesaleLabel}>
                                    Wholesale Price ({wholesaleDiscountPct}% off): <Text style={{ color: C.text, fontWeight: '600', ...TABULAR_NUMS }}>{fmt(channelCalc.wholesaleUnitPrice)}/unit</Text>
                                </Text>
                                {channelCalc.wholesaleBelowBreakEven && (
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 }}>
                                        <AlertTriangle size={12} color={C.amber} />
                                        <Text style={{ color: '#FDE68A', fontSize: 11 }}>
                                            Below adjusted unit cost ({fmt(channelCalc.adjustedUnitCost)}) — reduce discount.
                                        </Text>
                                    </View>
                                )}
                            </View>
                        </View>

                        {/* Actions */}
                        <View style={styles.actionsRow}>
                            <TouchableOpacity style={styles.resetBtn} onPress={() => setShowResetModal(true)}>
                                <RotateCcw color={C.sub} size={18} />
                                <Text style={styles.resetBtnText}>Reset</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </ScrollView>
            </ResponsiveContainer>

            <OnboardingModal
                visible={showOnboarding}
                onComplete={(data) => {
                    setShowOnboarding(false);
                    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
                        window.localStorage.setItem('0machine_onboarded', 'true');
                    } else if (Platform.OS !== 'web') {
                        AsyncStorage.setItem('0machine_onboarded', 'true').catch(() => {});
                    }
                    // Auto-fill calculator with initial stock material & project
                    setF(prev => ({
                        ...prev,
                        projectName: 'Sample Laser Sign Project',
                        materialType: data.material === 'birch_3mm' ? 'Birch Plywood 3mm' : 'Cast Acrylic 3mm',
                        sheetCost: data.material === 'birch_3mm' ? '12.00' : '18.50',
                        laserTime: '15',
                        machineWear: '2.50',
                        laborCost: '10.00',
                    }));
                }}
            />

            {/* Confirm Reset Calculator Inputs Modal */}
            <ConfirmDeleteModal
                visible={showResetModal}
                title="Reset Calculator"
                message="Are you sure you want to reset all calculation inputs? All entered sheet dimensions, laser cut times, hourly rates, and price markup will be cleared."
                confirmText="Reset Inputs"
                icon="warning"
                isDestructive={false}
                onConfirm={() => {
                    setF(DEFAULT);
                    setShowResetModal(false);
                }}
                onCancel={() => setShowResetModal(false)}
            />
        </SafeAreaView>
    );
}

function CostRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
    return (
        <View style={styles.costRow}>
            <View style={styles.costRowLeft}>
                {icon}
                <Text style={styles.costLabel}>{label}</Text>
            </View>
            <Text style={styles.costValue}>{value}</Text>
        </View>
    );
}

function ProfitStat({ label, value, color }: { label: string; value: string; color: string }) {
    return (
        <View style={[styles.profitStat, { borderColor: color + '30', backgroundColor: color + '10' }]}>
            <Text style={[styles.profitStatValue, { color }]}>{value}</Text>
            <Text style={styles.profitStatLabel}>{label}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: C.bg },
    header: { padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { fontSize: 22, fontWeight: '600', color: C.text, letterSpacing: -0.3 },
    subtitle: { fontSize: 13, color: C.sub, marginTop: 4 },
    scroll: { padding: 16, paddingTop: 0, paddingBottom: 40 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
    formCard: {
        flex: 2, minWidth: 300, backgroundColor: C.surface, borderRadius: WT.radius.card, padding: 20,
        borderWidth: 1, borderColor: C.border,
    },
    cardTitle: { fontSize: 16, fontWeight: '600', color: C.text, marginBottom: 16 },
    sectionLabel: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, marginBottom: 12, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.border },
    sectionLabelText: { fontSize: 12, fontWeight: '600', color: C.sub },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 0 },
    inputGroup: { flex: 1, minWidth: 140, marginBottom: 12 },
    label: { fontSize: 12, fontWeight: '500', color: C.sub, marginBottom: 8 },
    inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.border, borderRadius: WT.radius.control, backgroundColor: C.surface2, overflow: 'hidden' },
    betaBadge: { backgroundColor: C.surface2, borderColor: C.border, borderWidth: 1, borderRadius: WT.radius.chip, paddingHorizontal: 6, paddingVertical: 2 },
    betaBadgeText: { color: C.sub, fontSize: 11, fontWeight: '500' },
    channelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    channelPill: { flex: 1, minWidth: 68, height: 32, paddingHorizontal: 8, borderRadius: WT.radius.chip, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
    channelPillActive: { backgroundColor: WT.surfaceActive, borderColor: WT.borderStrong },
    channelPillText: { fontSize: 12, fontWeight: '500', color: C.sub },
    channelPillTextActive: { color: C.text },
    adsToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, marginBottom: 4 },
    adsCheck: { width: 16, height: 16, borderRadius: 4, borderWidth: 1, borderColor: WT.borderStrong, alignItems: 'center', justifyContent: 'center' },
    adsCheckOn: { backgroundColor: C.primary, borderColor: C.primary },
    adsToggleText: { fontSize: 12, color: C.sub },
    channelMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    wholesaleBox: { marginTop: 12, padding: 12, borderRadius: WT.radius.control, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.border },
    wholesaleLabel: { fontSize: 12, color: C.sub, ...TABULAR_NUMS },
    inputPrefix: { paddingHorizontal: 10, fontSize: 13, color: C.sub, backgroundColor: C.surface, alignSelf: 'stretch', textAlignVertical: 'center', lineHeight: 40 },
    input: { flex: 1, height: 40, paddingHorizontal: 12, color: C.text, fontSize: 13, ...TABULAR_NUMS, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : {}) },
    inputPrefixed: { borderRadius: 0 },
    sidebar: { flex: 1, minWidth: 260, gap: 16 },
    card: {
        backgroundColor: C.surface, borderRadius: WT.radius.card, padding: 20,
        borderWidth: 1, borderColor: C.border,
    },
    priceCard: { borderColor: C.border, borderWidth: 1 },
    perUnit: { fontSize: 12, fontWeight: '500', color: C.sub, marginBottom: 12 },
    costRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    costRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    costLabel: { color: C.sub, fontSize: 13 },
    costValue: { color: C.text, fontSize: 13, fontWeight: '500', ...TABULAR_NUMS },
    divider: { height: 1, backgroundColor: C.border, marginVertical: 12 },
    totalLabel: { color: C.text, fontSize: 14, fontWeight: '500' },
    totalValue: { color: C.text, fontSize: 14, fontWeight: '600', ...TABULAR_NUMS },
    bigPrice: { alignItems: 'center', paddingVertical: 12 },
    bigPriceLabel: { fontSize: 12, color: C.sub, fontWeight: '500', marginBottom: 4 },
    bigPriceValue: { fontSize: 32, fontWeight: '600', color: C.primary, ...TABULAR_NUMS },
    bigPriceUnit: { fontSize: 14, fontWeight: '500', color: C.sub },
    totalPriceTotal: { fontSize: 13, color: C.sub, marginTop: 4, ...TABULAR_NUMS },
    profitGrid: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    profitStat: { flex: 1, minWidth: 80, borderRadius: WT.radius.control, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface2, padding: 12, alignItems: 'center' },
    profitStatValue: { fontSize: 16, fontWeight: '600', ...TABULAR_NUMS },
    profitStatLabel: { fontSize: 12, color: C.sub, marginTop: 4, fontWeight: '400' },
    actionsRow: { gap: 8 },
    resetBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 40, borderRadius: WT.radius.control, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
    resetBtnText: { color: C.sub, fontSize: 13, fontWeight: '500' },
    analyzerCard: {
        backgroundColor: C.surface,
        borderRadius: WT.radius.card,
        padding: 20,
        borderWidth: 1,
        borderColor: C.border,
        marginBottom: 20,
        width: '100%',
    },
    analyzerHeader: {
        marginBottom: 20,
    },
    analyzerTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 6,
    },
    analyzerTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: C.text,
    },
    analyzerSubtitle: {
        fontSize: 13,
        color: C.sub,
        lineHeight: 18,
    },
    analyzerBody: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 20,
    },
    uploadZone: {
        flex: 1,
        minWidth: 260,
        borderWidth: 2,
        borderColor: C.border,
        borderStyle: 'dashed',
        borderRadius: 12,
        padding: 30,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.01)',
    },
    uploadZoneContent: {
        alignItems: 'center',
        gap: 10,
    },
    uploadZoneText: {
        color: C.text,
        fontSize: 14,
        fontWeight: '600',
        textAlign: 'center',
    },
    uploadZoneHint: {
        color: C.dim,
        fontSize: 12,
    },
    fileNameText: {
        color: C.green,
        fontSize: 14,
        fontWeight: '600',
        textAlign: 'center',
    },
    changeFileText: {
        color: C.primary,
        fontSize: 12,
        fontWeight: '600',
        textDecorationLine: 'underline',
    },
    analyzerParams: {
        flex: 1.2,
        minWidth: 280,
        backgroundColor: 'rgba(0,0,0,0.15)',
        borderRadius: 12,
        padding: 20,
        borderWidth: 1,
        borderColor: C.border,
        gap: 16,
    },
    paramGroup: {
        gap: 6,
    },
    paramLabel: {
        fontSize: 12,
        fontWeight: '500',
        color: C.text,
    },
    paramInput: {
        height: 40,
        backgroundColor: C.surface2,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: WT.radius.control,
        paddingHorizontal: 12,
        color: C.text,
        fontSize: 14,
        ...TABULAR_NUMS,
        ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : {}),
    },
    paramHint: {
        fontSize: 11,
        color: C.sub,
    },
    metricsGroup: {
        marginTop: 8,
        gap: 12,
        borderTopWidth: 1,
        borderTopColor: C.border,
        paddingTop: 16,
    },
    metricRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    metricLabel: {
        fontSize: 13,
        fontWeight: '600',
        color: C.sub,
    },
    metricValue: {
        fontSize: 14,
        fontWeight: '600',
        color: C.text,
        ...TABULAR_NUMS,
    },
    metricUnit: {
        fontSize: 11,
        fontWeight: '500',
        color: C.sub,
    },
    applyBtn: {
        backgroundColor: C.primary,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        height: 40,
        borderRadius: WT.radius.control,
        marginTop: 8,
    },
    applyBtnText: {
        color: WT.accentInk,
        fontSize: 13,
        fontWeight: '600',
    },
});
