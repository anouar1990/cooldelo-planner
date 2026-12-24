// Self-contained pure TS engine (zero relative imports so both tsc and node --test run cleanly)

interface Point { x: number; y: number; }
interface LineSegment { x1: number; y1: number; x2: number; y2: number; layer?: string; }
interface TextEntity { text: string; x: number; y: number; height: number; layer?: string; }
interface PolylineEntity { points: Point[]; closed: boolean; layer?: string; }
interface DxfDocument { lines: LineSegment[]; polylines: PolylineEntity[]; texts: TextEntity[]; }

function generateDxfString(doc: DxfDocument): string {
    const lines: string[] = [];
    lines.push('0', 'SECTION', '2', 'HEADER');
    lines.push('9', '$ACADVER', '1', 'AC1009');
    lines.push('9', '$INSUNITS', '70', '4');
    lines.push('0', 'ENDSEC');
    lines.push('0', 'SECTION', '2', 'TABLES');
    lines.push('0', 'TABLE', '2', 'LAYER', '70', '2');
    lines.push('0', 'LAYER', '2', 'CUT', '70', '0', '62', '1', '6', 'CONTINUOUS');
    lines.push('0', 'LAYER', '2', 'ENGRAVE', '70', '0', '62', '5', '6', 'CONTINUOUS');
    lines.push('0', 'ENDTAB', '0', 'ENDSEC');
    lines.push('0', 'SECTION', '2', 'ENTITIES');
    for (const line of doc.lines) {
        lines.push('0', 'LINE', '8', line.layer || 'CUT', '10', line.x1.toFixed(3), '20', line.y1.toFixed(3), '30', '0.0', '11', line.x2.toFixed(3), '21', line.y2.toFixed(3), '31', '0.0');
    }
    for (const poly of doc.polylines) {
        if (poly.points.length < 2) continue;
        lines.push('0', 'POLYLINE', '8', poly.layer || 'CUT', '66', '1', '70', poly.closed ? '1' : '0');
        for (const pt of poly.points) {
            lines.push('0', 'VERTEX', '8', poly.layer || 'CUT', '10', pt.x.toFixed(3), '20', pt.y.toFixed(3), '30', '0.0');
        }
        lines.push('0', 'SEQEND');
    }
    for (const txt of doc.texts) {
        lines.push('0', 'TEXT', '8', txt.layer || 'ENGRAVE', '10', txt.x.toFixed(3), '20', txt.y.toFixed(3), '30', '0.0', '40', txt.height.toFixed(2), '1', txt.text);
    }
    lines.push('0', 'ENDSEC', '0', 'EOF');
    return lines.join('\r\n');
}

function resolveFreeToolsBaseUrl(): string {
    const envUrl =
        typeof process !== 'undefined' && process.env
            ? process.env.EXPO_PUBLIC_SITE_URL
            : undefined;
    if (typeof envUrl === 'string' && envUrl.trim()) {
        return envUrl.trim().replace(/\/+$/, '');
    }
    if (typeof window !== 'undefined' && window.location) {
        const host = window.location.hostname;
        if (host === 'localhost' || host === '127.0.0.1') {
            return 'http://localhost:3000';
        }
    }
    return 'https://www.0machine.com';
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function escapeXml(value: string): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

function quantizeCoord(n: number): number {
    // 0.05 mm tolerance for segment deduplication
    return Math.round(n * 20) / 20;
}

function parseNumericAttr(tag: string, attr: string, fallback = 0): number {
    const re = new RegExp(`\\b${attr}\\s*=\\s*["']([^"']+)["']`, 'i');
    const m = tag.match(re);
    if (!m) return fallback;
    const v = parseFloat(m[1]);
    return Number.isFinite(v) ? v : fallback;
}

function parseStringAttr(tag: string, attr: string): string | null {
    const re = new RegExp(`\\b${attr}\\s*=\\s*["']([^"']*)["']`, 'i');
    const m = tag.match(re);
    return m ? m[1] : null;
}

function buildDarkGridMarkup(widthMm: number, heightMm: number, stepMm = 50): string {
    const lines: string[] = [];
    const safeStep = Math.max(10, Math.min(200, stepMm));
    for (let x = safeStep; x < widthMm; x += safeStep) {
        lines.push(`<line x1="${round2(x)}" y1="0" x2="${round2(x)}" y2="${round2(heightMm)}" stroke="rgba(255,255,255,0.05)" stroke-width="${round2(Math.max(0.2, widthMm * 0.0012))}"/>`);
    }
    for (let y = safeStep; y < heightMm; y += safeStep) {
        lines.push(`<line x1="0" y1="${round2(y)}" x2="${round2(widthMm)}" y2="${round2(y)}" stroke="rgba(255,255,255,0.05)" stroke-width="${round2(Math.max(0.2, widthMm * 0.0012))}"/>`);
    }
    return lines.join('');
}

// ---------------------------------------------------------------------------
// 1. BATCH PERSONALIZATION ENGINE (PRODUCTION-READY)
// ---------------------------------------------------------------------------

export type BatchShape = 'keychain' | 'placecard' | 'luggage-tag' | 'coaster' | 'ornament';
export type BatchFontStyle = 'sans' | 'serif' | 'mono' | 'script';

export const BATCH_FONT_STACKS: Record<BatchFontStyle, string> = {
    sans: 'Inter, Helvetica, Arial, sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    mono: '"JetBrains Mono", "Courier New", monospace',
    script: '"Brush Script MT", "Apple Chancery", Georgia, serif',
};

export interface BatchConfig {
    names: string[];
    subtitle?: string;
    shape: BatchShape;
    itemWidthMm: number;
    itemHeightMm: number;
    holeDiameterMm: number;
    bedWidthMm: number;
    bedHeightMm: number;
    spacingMm: number;
    mode: 'engrave' | 'score';
    fontStyle?: BatchFontStyle;
    fontFamily?: string;
}

export interface BatchPlacedItem {
    name: string;
    x: number;
    y: number;
    fontSizeMm: number;
}

export interface BatchSheet {
    sheetIndex: number;
    items: BatchPlacedItem[];
    /** Pure laser-ready vector SVG (no white background rect that LightBurn could cut/engrave) */
    svg: string;
    /** Dark CAD drafting bed preview SVG for crisp on-screen rendering */
    previewSvg: string;
    dxf: string;
    cutLengthMm: number;
}

export interface BatchResult {
    sheets: BatchSheet[];
    totalNames: number;
    duplicateCount: number;
    perSheetCapacity: number;
    cols: number;
    rows: number;
    totalSheets: number;
    totalCutLengthMm: number;
    estimatedMinutes: number;
    utilizationPct: number;
}

export function parseNameList(raw: string): string[] {
    return String(raw ?? '')
        .split(/[\r\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
}

export function deduplicateNames(names: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of names) {
        const clean = raw.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            out.push(clean);
        }
    }
    return out;
}

export function countDuplicateNames(names: string[]): number {
    const seen = new Set<string>();
    let dupes = 0;
    for (const raw of names) {
        const key = raw.trim().toLowerCase();
        if (!key) continue;
        if (seen.has(key)) dupes += 1;
        else seen.add(key);
    }
    return dupes;
}

function computeRoundedRectPoints(x: number, y: number, w: number, h: number, r: number, segs = 4): { x: number; y: number }[] {
    const cr = Math.max(0, Math.min(r, w / 2, h / 2));
    if (cr < 0.2) {
        return [
            { x, y },
            { x: x + w, y },
            { x: x + w, y: y + h },
            { x, y: y + h },
        ];
    }
    const pts: { x: number; y: number }[] = [];
    const corners = [
        { cx: x + w - cr, cy: y + cr, a0: -Math.PI / 2, a1: 0 },
        { cx: x + w - cr, cy: y + h - cr, a0: 0, a1: Math.PI / 2 },
        { cx: x + cr, cy: y + h - cr, a0: Math.PI / 2, a1: Math.PI },
        { cx: x + cr, cy: y + cr, a0: Math.PI, a1: Math.PI * 1.5 },
    ];
    for (const c of corners) {
        for (let i = 0; i <= segs; i++) {
            const a = c.a0 + ((c.a1 - c.a0) * i) / segs;
            pts.push({ x: round2(c.cx + cr * Math.cos(a)), y: round2(c.cy + cr * Math.sin(a)) });
        }
    }
    return pts;
}

function computeCirclePoints(cx: number, cy: number, r: number, segs = 28): { x: number; y: number }[] {
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < segs; i++) {
        const a = (Math.PI * 2 * i) / segs;
        pts.push({ x: round2(cx + r * Math.cos(a)), y: round2(cy + r * Math.sin(a)) });
    }
    return pts;
}

function computeShapeOutline(shape: BatchShape, x: number, y: number, w: number, h: number, holeDia: number, strokeColor = '#EF4444', strokeW = '0.15') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    if (shape === 'coaster') {
        const r = Math.min(w, h) / 2;
        const svg = `<circle cx="${round2(cx)}" cy="${round2(cy)}" r="${round2(r)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeW}"/>`;
        return {
            svg,
            dxfPolys: [{ points: computeCirclePoints(cx, cy, r), closed: true, layer: 'CUT' }],
            cutLen: 2 * Math.PI * r,
            textCenterX: cx,
            textCenterY: cy,
            availW: w * 0.78,
        };
    }

    if (shape === 'ornament') {
        const r = Math.min(w, h) / 2;
        const hr = Math.max(1, holeDia / 2);
        const hcy = y + Math.max(hr + 2.5, h * 0.14);
        const svg =
            `<circle cx="${round2(cx)}" cy="${round2(cy)}" r="${round2(r)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeW}"/>` +
            `<circle cx="${round2(cx)}" cy="${round2(hcy)}" r="${round2(hr)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeW}"/>`;
        return {
            svg,
            dxfPolys: [
                { points: computeCirclePoints(cx, cy, r), closed: true, layer: 'CUT' },
                { points: computeCirclePoints(cx, hcy, hr, 16), closed: true, layer: 'CUT' },
            ],
            cutLen: 2 * Math.PI * (r + hr),
            textCenterX: cx,
            textCenterY: cy + r * 0.08,
            availW: w * 0.78,
        };
    }

    if (shape === 'luggage-tag') {
        const notch = Math.min(h * 0.32, w * 0.16);
        const pts = [
            { x: round2(x + notch), y: round2(y) },
            { x: round2(x + w - 4), y: round2(y) },
            { x: round2(x + w), y: round2(y + 4) },
            { x: round2(x + w), y: round2(y + h - 4) },
            { x: round2(x + w - 4), y: round2(y + h) },
            { x: round2(x + notch), y: round2(y + h) },
            { x: round2(x), y: round2(y + h / 2) },
        ];
        const hr = Math.max(1, holeDia / 2);
        const hcx = x + notch * 0.75 + hr;
        const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z';
        const svg =
            `<path d="${pathD}" fill="none" stroke="${strokeColor}" stroke-width="${strokeW}"/>` +
            `<circle cx="${round2(hcx)}" cy="${round2(cy)}" r="${round2(hr)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeW}"/>`;
        let perim = 0;
        for (let i = 0; i < pts.length; i++) {
            const a = pts[i];
            const b = pts[(i + 1) % pts.length];
            perim += Math.hypot(b.x - a.x, b.y - a.y);
        }
        return {
            svg,
            dxfPolys: [
                { points: pts, closed: true, layer: 'CUT' },
                { points: computeCirclePoints(hcx, cy, hr, 16), closed: true, layer: 'CUT' },
            ],
            cutLen: perim + 2 * Math.PI * hr,
            textCenterX: x + notch + hr * 2 + (w - notch - hr * 2) / 2,
            textCenterY: cy,
            availW: Math.max(10, w - notch - hr * 2 - 8),
        };
    }

    if (shape === 'keychain') {
        const cr = Math.min(h / 2, 7);
        const hr = Math.max(1, holeDia / 2);
        const hcx = x + Math.max(hr + 3.5, 6);
        const svg =
            `<rect x="${round2(x)}" y="${round2(y)}" width="${round2(w)}" height="${round2(h)}" rx="${round2(cr)}" ry="${round2(cr)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeW}"/>` +
            `<circle cx="${round2(hcx)}" cy="${round2(cy)}" r="${round2(hr)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeW}"/>`;
        const leftReserve = hcx - x + hr + 3;
        return {
            svg,
            dxfPolys: [
                { points: computeRoundedRectPoints(x, y, w, h, cr), closed: true, layer: 'CUT' },
                { points: computeCirclePoints(hcx, cy, hr, 16), closed: true, layer: 'CUT' },
            ],
            cutLen: 2 * (w + h) - 8 * cr + 2 * Math.PI * cr + 2 * Math.PI * hr,
            textCenterX: x + leftReserve + (w - leftReserve - 3) / 2,
            textCenterY: cy,
            availW: Math.max(10, w - leftReserve - 4),
        };
    }

    // placecard (clean rounded rectangle, no hole)
    const cr = Math.min(h * 0.14, 4);
    const svg = `<rect x="${round2(x)}" y="${round2(y)}" width="${round2(w)}" height="${round2(h)}" rx="${round2(cr)}" ry="${round2(cr)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeW}"/>`;
    return {
        svg,
        dxfPolys: [{ points: computeRoundedRectPoints(x, y, w, h, cr), closed: true, layer: 'CUT' }],
        cutLen: 2 * (w + h) - 8 * cr + 2 * Math.PI * cr,
        textCenterX: cx,
        textCenterY: cy,
        availW: Math.max(10, w - 10),
    };
}

export function generateBatchPersonalization(config: BatchConfig): BatchResult {
    const names = (config.names || []).map((n) => n.trim()).filter(Boolean);
    const duplicateCount = countDuplicateNames(names);
    const subtitle = String(config.subtitle ?? '').trim();
    const hasSubtitle = subtitle.length > 0;
    const w = Math.max(15, Number(config.itemWidthMm) || 70);
    const h = Math.max(12, Number(config.itemHeightMm) || 26);
    const holeDia = Math.max(1, Number(config.holeDiameterMm) || 4);
    const bedW = Math.max(w + 10, Number(config.bedWidthMm) || 600);
    const bedH = Math.max(h + 10, Number(config.bedHeightMm) || 400);
    const spacing = Math.max(1, Number(config.spacingMm) || 3);
    const margin = 5;
    const fontFamily = config.fontFamily || BATCH_FONT_STACKS[config.fontStyle || 'sans'] || BATCH_FONT_STACKS.sans;
    const textFill = config.mode === 'score' ? 'none' : '#000000';
    const textStroke = config.mode === 'score' ? '#2563EB' : 'none';
    const textStrokeW = config.mode === 'score' ? '0.15' : '0';

    const previewTextFill = config.mode === 'score' ? 'none' : '#FAFAFA';
    const previewTextStroke = config.mode === 'score' ? '#60A5FA' : 'none';
    const previewStrokeW = round2(Math.max(0.45, Math.min(1.4, bedW * 0.0018)));
    const previewTextStrokeW = config.mode === 'score' ? String(round2(previewStrokeW * 0.65)) : '0';
    const previewGrid = buildDarkGridMarkup(bedW, bedH, 50);

    const cols = Math.max(1, Math.floor((bedW - margin * 2 + spacing) / (w + spacing)));
    const rows = Math.max(1, Math.floor((bedH - margin * 2 + spacing) / (h + spacing)));
    const perSheetCapacity = cols * rows;

    if (names.length === 0) {
        const emptySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${bedW}mm" height="${bedH}mm" viewBox="0 0 ${bedW} ${bedH}"></svg>`;
        const emptyPreviewSvg =
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bedW} ${bedH}">` +
            `<rect x="0" y="0" width="${bedW}" height="${bedH}" fill="#16161A" stroke="rgba(254,119,51,0.55)" stroke-width="${previewStrokeW}"/>` +
            previewGrid +
            `</svg>`;
        return {
            sheets: [{ sheetIndex: 0, items: [], svg: emptySvg, previewSvg: emptyPreviewSvg, dxf: generateDxfString({ lines: [], polylines: [], texts: [] }), cutLengthMm: 0 }],
            totalNames: 0,
            duplicateCount: 0,
            perSheetCapacity,
            cols,
            rows,
            totalSheets: 0,
            totalCutLengthMm: 0,
            estimatedMinutes: 0,
            utilizationPct: 0,
        };
    }

    const totalSheets = Math.ceil(names.length / perSheetCapacity);
    const sheets: BatchSheet[] = [];
    let totalCutLengthMm = 0;

    for (let s = 0; s < totalSheets; s++) {
        const slice = names.slice(s * perSheetCapacity, (s + 1) * perSheetCapacity);
        const svgParts: string[] = [];
        const previewParts: string[] = [];
        const dxfPolys: PolylineEntity[] = [];
        const dxfTexts: TextEntity[] = [];
        const placed: BatchPlacedItem[] = [];
        let sheetCutLen = 0;

        for (let i = 0; i < slice.length; i++) {
            const name = slice[i];
            const col = i % cols;
            const row = Math.floor(i / cols);
            const x = round2(margin + col * (w + spacing));
            const y = round2(margin + row * (h + spacing));

            const shapeGeom = computeShapeOutline(config.shape, x, y, w, h, holeDia, '#EF4444', '0.15');
            const previewGeom = computeShapeOutline(config.shape, x, y, w, h, holeDia, '#FE7733', String(previewStrokeW));
            const estCharWidthFactor = config.fontStyle === 'mono' ? 0.62 : 0.56;
            const maxByWidth = shapeGeom.availW / Math.max(1, name.length * estCharWidthFactor);
            const maxByHeight = hasSubtitle ? h * 0.30 : h * 0.44;
            const fontSizeMm = round2(Math.max(2.6, Math.min(maxByWidth, maxByHeight, 18)));
            const subFontSizeMm = round2(
                Math.max(2.2, Math.min(shapeGeom.availW / Math.max(1, subtitle.length * 0.56), fontSizeMm * 0.62, 10))
            );
            const nameY = hasSubtitle ? shapeGeom.textCenterY - subFontSizeMm * 0.68 : shapeGeom.textCenterY;
            const subY = shapeGeom.textCenterY + fontSizeMm * 0.68;

            svgParts.push(shapeGeom.svg);
            svgParts.push(
                `<text x="${round2(shapeGeom.textCenterX)}" y="${round2(nameY)}" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(fontFamily)}" font-size="${fontSizeMm}" font-weight="600" fill="${textFill}" stroke="${textStroke}" stroke-width="${textStrokeW}">${escapeXml(name)}</text>`
            );
            if (hasSubtitle) {
                svgParts.push(
                    `<text x="${round2(shapeGeom.textCenterX)}" y="${round2(subY)}" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(fontFamily)}" font-size="${subFontSizeMm}" font-weight="400" fill="${textFill}" stroke="${textStroke}" stroke-width="${textStrokeW}">${escapeXml(subtitle)}</text>`
                );
            }

            previewParts.push(previewGeom.svg);
            previewParts.push(
                `<text x="${round2(shapeGeom.textCenterX)}" y="${round2(nameY)}" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(fontFamily)}" font-size="${fontSizeMm}" font-weight="600" fill="${previewTextFill}" stroke="${previewTextStroke}" stroke-width="${previewTextStrokeW}">${escapeXml(name)}</text>`
            );
            if (hasSubtitle) {
                previewParts.push(
                    `<text x="${round2(shapeGeom.textCenterX)}" y="${round2(subY)}" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(fontFamily)}" font-size="${subFontSizeMm}" font-weight="400" fill="${config.mode === 'score' ? 'none' : '#A1A1AA'}" stroke="${previewTextStroke}" stroke-width="${previewTextStrokeW}">${escapeXml(subtitle)}</text>`
                );
            }

            dxfPolys.push(...shapeGeom.dxfPolys);
            dxfTexts.push({
                text: name,
                x: round2(shapeGeom.textCenterX - name.length * fontSizeMm * 0.28),
                y: round2(bedH - nameY - fontSizeMm * 0.35),
                height: fontSizeMm,
                layer: 'ENGRAVE',
            });
            if (hasSubtitle) {
                dxfTexts.push({
                    text: subtitle,
                    x: round2(shapeGeom.textCenterX - subtitle.length * subFontSizeMm * 0.26),
                    y: round2(bedH - subY - subFontSizeMm * 0.35),
                    height: subFontSizeMm,
                    layer: 'ENGRAVE',
                });
            }

            sheetCutLen += shapeGeom.cutLen;
            placed.push({ name, x, y, fontSizeMm });
        }

        // Pure vector SVG for LightBurn / xTool / Ruida (NO white background rectangle!)
        const svg =
            `<svg xmlns="http://www.w3.org/2000/svg" width="${bedW}mm" height="${bedH}mm" viewBox="0 0 ${bedW} ${bedH}">` +
            svgParts.join('') +
            `</svg>`;

        const previewSvg =
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bedW} ${bedH}">` +
            `<rect x="0" y="0" width="${bedW}" height="${bedH}" fill="#16161A" stroke="rgba(254,119,51,0.75)" stroke-width="${previewStrokeW}"/>` +
            previewGrid +
            previewParts.join('') +
            `</svg>`;

        const dxf = generateDxfString({
            lines: [],
            polylines: dxfPolys.map((poly) => ({
                ...poly,
                points: poly.points.map((pt) => ({ x: pt.x, y: round2(bedH - pt.y) })),
            })),
            texts: dxfTexts,
        });

        totalCutLengthMm += sheetCutLen;
        sheets.push({
            sheetIndex: s,
            items: placed,
            svg,
            previewSvg,
            dxf,
            cutLengthMm: round2(sheetCutLen),
        });
    }

    const firstSheetCount = sheets[0]?.items.length || 0;
    const itemArea = config.shape === 'coaster' || config.shape === 'ornament'
        ? Math.PI * Math.pow(Math.min(w, h) / 2, 2)
        : w * h;
    const utilizationPct = Math.min(100, round2(((firstSheetCount * itemArea) / (bedW * bedH)) * 100));
    const cutMinutes = totalCutLengthMm / (22 * 60);
    const markMinutes = names.length * (config.mode === 'score' ? 0.08 : 0.25) * (hasSubtitle ? 1.35 : 1);
    const estimatedMinutes = Math.max(1, Math.round((cutMinutes + markMinutes) * 10) / 10);

    return {
        sheets,
        totalNames: names.length,
        duplicateCount,
        perSheetCapacity,
        cols,
        rows,
        totalSheets,
        totalCutLengthMm: round2(totalCutLengthMm),
        estimatedMinutes,
        utilizationPct,
    };
}

// ---------------------------------------------------------------------------
// 2. SVG PRE-FLIGHT CLEANER (PRODUCTION-READY)
// ---------------------------------------------------------------------------

export interface SvgCleanOptions {
    removeDuplicates?: boolean;
    removeSpecks?: boolean;
    minSpeckMm?: number;
    normalizeHairline?: boolean;
    mapLightBurnColors?: boolean;
    autoCloseOpenPaths?: boolean;
}

export interface SvgCleanResult {
    cleanedSvg: string;
    previewCleanedSvg: string;
    previewOriginalSvg: string;
    previewDiffSvg: string;
    dxfString: string;
    stats: {
        originalElements: number;
        keptElements: number;
        duplicatesRemoved: number;
        specksRemoved: number;
        openPathsDetected: number;
        pathsClosed: number;
        totalCutLengthMm: number;
        widthMm: number;
        heightMm: number;
    };
    warnings: string[];
}

export const DIRTY_SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="80mm" viewBox="0 0 120 80">
  <!-- Main cut outline with 2 duplicate overlapping edges -->
  <rect x="10" y="10" width="100" height="60" rx="6" fill="none" stroke="#111111" stroke-width="1.2"/>
  <line x1="10" y1="10" x2="110" y2="10" stroke="#000000" stroke-width="0.8"/>
  <line x1="110" y1="10" x2="10" y2="10" stroke="#EF4444" stroke-width="0.5"/>
  <line x1="25" y1="40" x2="95" y2="40" stroke="#0000FF" stroke-width="0.5"/>
  <line x1="95" y1="40" x2="25" y2="40" stroke="#0000FF" stroke-width="0.5"/>
  <!-- Mounting hole -->
  <circle cx="20" cy="40" r="3" fill="none" stroke="#000000" stroke-width="0.6"/>
  <!-- Tiny stray micro-specks (< 0.5mm) -->
  <circle cx="5" cy="5" r="0.12" fill="none" stroke="#000000"/>
  <line x1="115" y1="74" x2="115.2" y2="74.1" stroke="#000000"/>
  <!-- Open path missing Z close -->
  <path d="M 45 25 L 75 25 L 75 55 L 45 55" fill="none" stroke="#EF4444" stroke-width="0.5"/>
</svg>`;

function stripUnsafeSvgMarkup(raw: string): string {
    return String(raw ?? '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
        .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
        .replace(/<object[\s\S]*?<\/object>/gi, '')
        .replace(/<embed[^>]*\/?>/gi, '')
        .replace(/\bon[a-z]+\s*=\s*["'][^"']*["']/gi, '')
        .replace(/javascript\s*:/gi, '');
}

function canonicalSegmentKey(x1: number, y1: number, x2: number, y2: number): string {
    const ax = quantizeCoord(x1);
    const ay = quantizeCoord(y1);
    const bx = quantizeCoord(x2);
    const by = quantizeCoord(y2);
    if (ax < bx || (ax === bx && ay <= by)) {
        return `L:${ax},${ay}|${bx},${by}`;
    }
    return `L:${bx},${by}|${ax},${ay}`;
}

function parsePointsList(raw: string): { x: number; y: number }[] {
    const nums = (String(raw ?? '').match(/[-+]?(?:\d*\.\d+|\d+)/g) || []).map(Number);
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
        pts.push({ x: nums[i], y: nums[i + 1] });
    }
    return pts;
}

function analyzePathCommands(d: string): {
    segments: { x1: number; y1: number; x2: number; y2: number }[];
    length: number;
    bboxW: number;
    bboxH: number;
    isOpen: boolean;
    closeGapLen: number;
} {
    const cmds = d.match(/([a-df-z][^a-df-z]*)/gi) || [];
    const segments: { x1: number; y1: number; x2: number; y2: number }[] = [];
    let curX = 0, curY = 0, startX = 0, startY = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let length = 0;
    let hasClose = false;
    let moveCount = 0;

    const expand = (px: number, py: number) => {
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
    };

    for (const c of cmds) {
        const type = c[0];
        const nums = (c.slice(1).match(/[-+]?(?:\d*\.\d+|\d+)/g) || []).map(Number);
        if (type === 'M' || type === 'm') {
            for (let i = 0; i + 1 < nums.length; i += 2) {
                const nx = type === 'M' ? nums[i] : curX + nums[i];
                const ny = type === 'M' ? nums[i + 1] : curY + nums[i + 1];
                if (i === 0) {
                    curX = nx; curY = ny; startX = nx; startY = ny; moveCount += 1;
                    expand(nx, ny);
                } else {
                    segments.push({ x1: curX, y1: curY, x2: nx, y2: ny });
                    length += Math.hypot(nx - curX, ny - curY);
                    curX = nx; curY = ny;
                    expand(nx, ny);
                }
            }
        } else if (type === 'L' || type === 'l') {
            for (let i = 0; i + 1 < nums.length; i += 2) {
                const nx = type === 'L' ? nums[i] : curX + nums[i];
                const ny = type === 'L' ? nums[i + 1] : curY + nums[i + 1];
                segments.push({ x1: curX, y1: curY, x2: nx, y2: ny });
                length += Math.hypot(nx - curX, ny - curY);
                curX = nx; curY = ny;
                expand(nx, ny);
            }
        } else if (type === 'H' || type === 'h') {
            for (const v of nums) {
                const nx = type === 'H' ? v : curX + v;
                segments.push({ x1: curX, y1: curY, x2: nx, y2: curY });
                length += Math.abs(nx - curX);
                curX = nx;
                expand(curX, curY);
            }
        } else if (type === 'V' || type === 'v') {
            for (const v of nums) {
                const ny = type === 'V' ? v : curY + v;
                segments.push({ x1: curX, y1: curY, x2: curX, y2: ny });
                length += Math.abs(ny - curY);
                curY = ny;
                expand(curX, curY);
            }
        } else if (type === 'C' || type === 'c') {
            for (let i = 0; i + 5 < nums.length; i += 6) {
                const nx = type === 'C' ? nums[i + 4] : curX + nums[i + 4];
                const ny = type === 'C' ? nums[i + 5] : curY + nums[i + 5];
                length += Math.hypot(nx - curX, ny - curY) * 1.15;
                curX = nx; curY = ny;
                expand(nx, ny);
            }
        } else if (type === 'Q' || type === 'q') {
            for (let i = 0; i + 3 < nums.length; i += 4) {
                const nx = type === 'Q' ? nums[i + 2] : curX + nums[i + 2];
                const ny = type === 'Q' ? nums[i + 3] : curY + nums[i + 3];
                length += Math.hypot(nx - curX, ny - curY) * 1.08;
                curX = nx; curY = ny;
                expand(nx, ny);
            }
        } else if (type === 'Z' || type === 'z') {
            if (Math.hypot(startX - curX, startY - curY) > 0.05) {
                segments.push({ x1: curX, y1: curY, x2: startX, y2: startY });
                length += Math.hypot(startX - curX, startY - curY);
            }
            curX = startX; curY = startY;
            hasClose = true;
        }
    }

    const bboxW = Number.isFinite(minX) ? maxX - minX : 0;
    const bboxH = Number.isFinite(minY) ? maxY - minY : 0;
    const closeGapLen = moveCount > 0 ? Math.hypot(curX - startX, curY - startY) : 0;
    const isClosedByDist = moveCount > 0 && closeGapLen <= 0.1;
    return {
        segments,
        length,
        bboxW,
        bboxH,
        isOpen: !hasClose && !isClosedByDist && length > 0.5,
        closeGapLen,
    };
}

function classifyLightBurnStroke(rawStroke: string | null): { stroke: string; previewStroke: string; layer: string } {
    if (!rawStroke) return { stroke: '#EF4444', previewStroke: '#FE7733', layer: 'CUT' };
    const s = rawStroke.trim().toLowerCase();
    if (s.includes('00f') || s.includes('2563eb') || s.includes('60a5fa') || s.includes('blue')) {
        return { stroke: '#2563EB', previewStroke: '#60A5FA', layer: 'ENGRAVE' };
    }
    return { stroke: '#EF4444', previewStroke: '#FE7733', layer: 'CUT' };
}

export function cleanLaserSvg(rawSvg: string, options: SvgCleanOptions = {}): SvgCleanResult {
    const removeDuplicates = options.removeDuplicates !== false;
    const removeSpecks = options.removeSpecks !== false;
    const minSpeckMm = Math.max(0.05, Number(options.minSpeckMm) || 0.5);
    const normalizeHairline = options.normalizeHairline !== false;
    const mapLightBurnColors = options.mapLightBurnColors !== false;
    const autoCloseOpenPaths = options.autoCloseOpenPaths === true;

    const sanitized = stripUnsafeSvgMarkup(rawSvg);
    const svgTagMatch = sanitized.match(/<svg\b[^>]*>/i);
    const svgTag = svgTagMatch ? svgTagMatch[0] : '';

    let widthMm = 200;
    let heightMm = 200;
    const vbMatch = svgTag.match(/viewBox\s*=\s*["']([^"']+)["']/i);
    if (vbMatch) {
        const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
            widthMm = parts[2];
            heightMm = parts[3];
        }
    } else {
        widthMm = parseNumericAttr(svgTag, 'width', 200) || 200;
        heightMm = parseNumericAttr(svgTag, 'height', 200) || 200;
    }

    const previewSw = round2(Math.max(0.35, Math.min(1.6, Math.max(widthMm, heightMm) * 0.0055)));
    const removedSw = round2(previewSw * 1.6);
    const speckRingR = round2(Math.max(1.8, Math.max(widthMm, heightMm) * 0.022));

    const seenKeys = new Set<string>();
    const keptSvgElements: string[] = [];
    const keptPreviewElements: string[] = [];
    const originalPreviewElements: string[] = [];
    const diffRemovedElements: string[] = [];
    const dxfLines: LineSegment[] = [];
    const dxfPolys: PolylineEntity[] = [];
    const warnings: string[] = [];

    let originalElements = 0;
    let duplicatesRemoved = 0;
    let specksRemoved = 0;
    let openPathsDetected = 0;
    let pathsClosed = 0;
    let totalCutLengthMm = 0;

    const elementRe = /<(line|rect|circle|ellipse|polyline|polygon|path)\b([^>]*?)\/?\s*>/gi;
    let match: RegExpExecArray | null;

    while ((match = elementRe.exec(sanitized)) !== null) {
        const tag = match[1].toLowerCase();
        const attrs = match[2];
        originalElements += 1;

        const strokeInfo = mapLightBurnColors
            ? classifyLightBurnStroke(parseStringAttr(attrs, 'stroke'))
            : { stroke: parseStringAttr(attrs, 'stroke') || '#EF4444', previewStroke: '#FE7733', layer: 'CUT' };
        const sw = normalizeHairline ? '0.05' : String(parseNumericAttr(attrs, 'stroke-width', 0.25) || 0.25);

        if (tag === 'line') {
            const x1 = parseNumericAttr(attrs, 'x1', 0);
            const y1 = parseNumericAttr(attrs, 'y1', 0);
            const x2 = parseNumericAttr(attrs, 'x2', 0);
            const y2 = parseNumericAttr(attrs, 'y2', 0);
            const segLen = Math.hypot(x2 - x1, y2 - y1);
            const bboxMax = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));

            originalPreviewElements.push(`<line x1="${round2(x1)}" y1="${round2(y1)}" x2="${round2(x2)}" y2="${round2(y2)}" stroke="#A1A1AA" stroke-width="${previewSw}" fill="none"/>`);

            if (removeSpecks && bboxMax < minSpeckMm) {
                specksRemoved += 1;
                diffRemovedElements.push(`<circle cx="${round2((x1 + x2) / 2)}" cy="${round2((y1 + y2) / 2)}" r="${speckRingR}" fill="rgba(245,158,11,0.16)" stroke="#F59E0B" stroke-width="${previewSw}" stroke-dasharray="${round2(previewSw * 2)},${round2(previewSw * 1.5)}"/>`);
                continue;
            }
            const key = canonicalSegmentKey(x1, y1, x2, y2);
            if (removeDuplicates && seenKeys.has(key)) {
                duplicatesRemoved += 1;
                diffRemovedElements.push(`<line x1="${round2(x1)}" y1="${round2(y1)}" x2="${round2(x2)}" y2="${round2(y2)}" stroke="#EF4444" stroke-width="${removedSw}" stroke-dasharray="${round2(previewSw * 3)},${round2(previewSw * 2)}" fill="none"/>`);
                continue;
            }
            seenKeys.add(key);
            totalCutLengthMm += segLen;
            keptSvgElements.push(`<line x1="${round2(x1)}" y1="${round2(y1)}" x2="${round2(x2)}" y2="${round2(y2)}" stroke="${strokeInfo.stroke}" stroke-width="${sw}" fill="none"/>`);
            keptPreviewElements.push(`<line x1="${round2(x1)}" y1="${round2(y1)}" x2="${round2(x2)}" y2="${round2(y2)}" stroke="${strokeInfo.previewStroke}" stroke-width="${previewSw}" fill="none"/>`);
            dxfLines.push({ x1, y1: heightMm - y1, x2, y2: heightMm - y2, layer: strokeInfo.layer });
        } else if (tag === 'rect') {
            const x = parseNumericAttr(attrs, 'x', 0);
            const y = parseNumericAttr(attrs, 'y', 0);
            const w = parseNumericAttr(attrs, 'width', 0);
            const h = parseNumericAttr(attrs, 'height', 0);
            const rx = parseNumericAttr(attrs, 'rx', parseNumericAttr(attrs, 'ry', 0));
            originalPreviewElements.push(`<rect x="${round2(x)}" y="${round2(y)}" width="${round2(w)}" height="${round2(h)}"${rx > 0 ? ` rx="${round2(rx)}"` : ''} stroke="#A1A1AA" stroke-width="${previewSw}" fill="none"/>`);

            if (removeSpecks && Math.max(w, h) < minSpeckMm) {
                specksRemoved += 1;
                diffRemovedElements.push(`<circle cx="${round2(x + w / 2)}" cy="${round2(y + h / 2)}" r="${speckRingR}" fill="rgba(245,158,11,0.16)" stroke="#F59E0B" stroke-width="${previewSw}"/>`);
                continue;
            }
            const key = `R:${quantizeCoord(x)},${quantizeCoord(y)},${quantizeCoord(w)},${quantizeCoord(h)},${quantizeCoord(rx)}`;
            if (removeDuplicates && seenKeys.has(key)) {
                duplicatesRemoved += 1;
                diffRemovedElements.push(`<rect x="${round2(x)}" y="${round2(y)}" width="${round2(w)}" height="${round2(h)}"${rx > 0 ? ` rx="${round2(rx)}"` : ''} stroke="#EF4444" stroke-width="${removedSw}" stroke-dasharray="${round2(previewSw * 3)},${round2(previewSw * 2)}" fill="none"/>`);
                continue;
            }
            seenKeys.add(key);
            totalCutLengthMm += 2 * (w + h);
            keptSvgElements.push(`<rect x="${round2(x)}" y="${round2(y)}" width="${round2(w)}" height="${round2(h)}"${rx > 0 ? ` rx="${round2(rx)}"` : ''} stroke="${strokeInfo.stroke}" stroke-width="${sw}" fill="none"/>`);
            keptPreviewElements.push(`<rect x="${round2(x)}" y="${round2(y)}" width="${round2(w)}" height="${round2(h)}"${rx > 0 ? ` rx="${round2(rx)}"` : ''} stroke="${strokeInfo.previewStroke}" stroke-width="${previewSw}" fill="none"/>`);
            const pts = computeRoundedRectPoints(x, y, w, h, rx).map((p) => ({ x: p.x, y: heightMm - p.y }));
            dxfPolys.push({ points: pts, closed: true, layer: strokeInfo.layer });
        } else if (tag === 'circle') {
            const cx = parseNumericAttr(attrs, 'cx', 0);
            const cy = parseNumericAttr(attrs, 'cy', 0);
            const r = parseNumericAttr(attrs, 'r', 0);
            originalPreviewElements.push(`<circle cx="${round2(cx)}" cy="${round2(cy)}" r="${round2(r)}" stroke="#A1A1AA" stroke-width="${previewSw}" fill="none"/>`);

            if (removeSpecks && r * 2 < minSpeckMm) {
                specksRemoved += 1;
                diffRemovedElements.push(`<circle cx="${round2(cx)}" cy="${round2(cy)}" r="${speckRingR}" fill="rgba(245,158,11,0.16)" stroke="#F59E0B" stroke-width="${previewSw}"/>`);
                continue;
            }
            const key = `C:${quantizeCoord(cx)},${quantizeCoord(cy)},${quantizeCoord(r)}`;
            if (removeDuplicates && seenKeys.has(key)) {
                duplicatesRemoved += 1;
                diffRemovedElements.push(`<circle cx="${round2(cx)}" cy="${round2(cy)}" r="${round2(r)}" stroke="#EF4444" stroke-width="${removedSw}" stroke-dasharray="${round2(previewSw * 3)},${round2(previewSw * 2)}" fill="none"/>`);
                continue;
            }
            seenKeys.add(key);
            totalCutLengthMm += 2 * Math.PI * r;
            keptSvgElements.push(`<circle cx="${round2(cx)}" cy="${round2(cy)}" r="${round2(r)}" stroke="${strokeInfo.stroke}" stroke-width="${sw}" fill="none"/>`);
            keptPreviewElements.push(`<circle cx="${round2(cx)}" cy="${round2(cy)}" r="${round2(r)}" stroke="${strokeInfo.previewStroke}" stroke-width="${previewSw}" fill="none"/>`);
            dxfPolys.push({ points: computeCirclePoints(cx, heightMm - cy, r), closed: true, layer: strokeInfo.layer });
        } else if (tag === 'ellipse') {
            const cx = parseNumericAttr(attrs, 'cx', 0);
            const cy = parseNumericAttr(attrs, 'cy', 0);
            const rx = parseNumericAttr(attrs, 'rx', 0);
            const ry = parseNumericAttr(attrs, 'ry', 0);
            originalPreviewElements.push(`<ellipse cx="${round2(cx)}" cy="${round2(cy)}" rx="${round2(rx)}" ry="${round2(ry)}" stroke="#A1A1AA" stroke-width="${previewSw}" fill="none"/>`);

            if (removeSpecks && Math.max(rx * 2, ry * 2) < minSpeckMm) {
                specksRemoved += 1;
                diffRemovedElements.push(`<circle cx="${round2(cx)}" cy="${round2(cy)}" r="${speckRingR}" fill="rgba(245,158,11,0.16)" stroke="#F59E0B" stroke-width="${previewSw}"/>`);
                continue;
            }
            const key = `E:${quantizeCoord(cx)},${quantizeCoord(cy)},${quantizeCoord(rx)},${quantizeCoord(ry)}`;
            if (removeDuplicates && seenKeys.has(key)) {
                duplicatesRemoved += 1;
                diffRemovedElements.push(`<ellipse cx="${round2(cx)}" cy="${round2(cy)}" rx="${round2(rx)}" ry="${round2(ry)}" stroke="#EF4444" stroke-width="${removedSw}" stroke-dasharray="${round2(previewSw * 3)},${round2(previewSw * 2)}" fill="none"/>`);
                continue;
            }
            seenKeys.add(key);
            totalCutLengthMm += Math.PI * (rx + ry);
            keptSvgElements.push(`<ellipse cx="${round2(cx)}" cy="${round2(cy)}" rx="${round2(rx)}" ry="${round2(ry)}" stroke="${strokeInfo.stroke}" stroke-width="${sw}" fill="none"/>`);
            keptPreviewElements.push(`<ellipse cx="${round2(cx)}" cy="${round2(cy)}" rx="${round2(rx)}" ry="${round2(ry)}" stroke="${strokeInfo.previewStroke}" stroke-width="${previewSw}" fill="none"/>`);
        } else if (tag === 'polyline' || tag === 'polygon') {
            const pts = parsePointsList(parseStringAttr(attrs, 'points') || '');
            if (pts.length < 2) {
                specksRemoved += 1;
                continue;
            }
            const ptsAttr = pts.map((p) => `${round2(p.x)},${round2(p.y)}`).join(' ');
            originalPreviewElements.push(`<${tag} points="${ptsAttr}" stroke="#A1A1AA" stroke-width="${previewSw}" fill="none"/>`);

            const xs = pts.map((p) => p.x);
            const ys = pts.map((p) => p.y);
            const bboxMax = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
            if (removeSpecks && bboxMax < minSpeckMm) {
                specksRemoved += 1;
                diffRemovedElements.push(`<circle cx="${round2((Math.min(...xs) + Math.max(...xs)) / 2)}" cy="${round2((Math.min(...ys) + Math.max(...ys)) / 2)}" r="${speckRingR}" fill="rgba(245,158,11,0.16)" stroke="#F59E0B" stroke-width="${previewSw}"/>`);
                continue;
            }
            const wasClosed = tag === 'polygon' || Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) <= 0.1;
            const fwdKey = pts.map((p) => `${quantizeCoord(p.x)},${quantizeCoord(p.y)}`).join('|');
            const revKey = [...pts].reverse().map((p) => `${quantizeCoord(p.x)},${quantizeCoord(p.y)}`).join('|');
            const key = `P:${fwdKey < revKey ? fwdKey : revKey}`;
            if (removeDuplicates && seenKeys.has(key)) {
                duplicatesRemoved += 1;
                diffRemovedElements.push(`<${tag} points="${ptsAttr}" stroke="#EF4444" stroke-width="${removedSw}" stroke-dasharray="${round2(previewSw * 3)},${round2(previewSw * 2)}" fill="none"/>`);
                continue;
            }
            seenKeys.add(key);

            let outTag = tag;
            let isClosed = wasClosed;
            if (!wasClosed) {
                if (autoCloseOpenPaths && pts.length >= 3) {
                    outTag = 'polygon';
                    isClosed = true;
                    pathsClosed += 1;
                    totalCutLengthMm += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
                } else {
                    openPathsDetected += 1;
                }
            }
            for (let i = 0; i < pts.length - 1; i++) {
                totalCutLengthMm += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
            }
            if (tag === 'polygon' && pts.length > 2) {
                totalCutLengthMm += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
            }
            keptSvgElements.push(`<${outTag} points="${ptsAttr}" stroke="${strokeInfo.stroke}" stroke-width="${sw}" fill="none"/>`);
            keptPreviewElements.push(`<${outTag} points="${ptsAttr}" stroke="${!isClosed ? '#F59E0B' : strokeInfo.previewStroke}" stroke-width="${previewSw}" fill="none"/>`);
            dxfPolys.push({ points: pts.map((p) => ({ x: p.x, y: heightMm - p.y })), closed: isClosed, layer: strokeInfo.layer });
        } else if (tag === 'path') {
            const d = (parseStringAttr(attrs, 'd') || '').trim();
            const info = analyzePathCommands(d);
            originalPreviewElements.push(`<path d="${escapeXml(d)}" stroke="#A1A1AA" stroke-width="${previewSw}" fill="none"/>`);

            if (removeSpecks && Math.max(info.bboxW, info.bboxH) < minSpeckMm) {
                specksRemoved += 1;
                continue;
            }
            // Canonicalize simple 2-point straight line paths (M x1 y1 L x2 y2) to catch reversed duplicates
            const key = info.segments.length === 1 && !/[CQ]/i.test(d)
                ? canonicalSegmentKey(info.segments[0].x1, info.segments[0].y1, info.segments[0].x2, info.segments[0].y2)
                : `D:${d.replace(/\s+/g, ' ').trim()}`;
            if (removeDuplicates && seenKeys.has(key)) {
                duplicatesRemoved += 1;
                diffRemovedElements.push(`<path d="${escapeXml(d)}" stroke="#EF4444" stroke-width="${removedSw}" stroke-dasharray="${round2(previewSw * 3)},${round2(previewSw * 2)}" fill="none"/>`);
                continue;
            }
            seenKeys.add(key);

            let finalD = d;
            let stillOpen = info.isOpen;
            if (info.isOpen) {
                // Only auto-close multi-segment contours (>= 2 segments); never turn a single straight score/cut line into a zero-area loop
                if (autoCloseOpenPaths && info.segments.length >= 2) {
                    finalD = `${d} Z`;
                    stillOpen = false;
                    pathsClosed += 1;
                    totalCutLengthMm += info.closeGapLen;
                } else {
                    openPathsDetected += 1;
                }
            }
            totalCutLengthMm += info.length;
            keptSvgElements.push(`<path d="${escapeXml(finalD)}" stroke="${strokeInfo.stroke}" stroke-width="${sw}" fill="none"/>`);
            keptPreviewElements.push(`<path d="${escapeXml(finalD)}" stroke="${stillOpen ? '#F59E0B' : strokeInfo.previewStroke}" stroke-width="${previewSw}" fill="none"/>`);
            for (const seg of info.segments) {
                dxfLines.push({ x1: seg.x1, y1: heightMm - seg.y1, x2: seg.x2, y2: heightMm - seg.y2, layer: strokeInfo.layer });
            }
        }
    }

    if (duplicatesRemoved > 0) {
        warnings.push(`Removed ${duplicatesRemoved} duplicate/overlapping cut ${duplicatesRemoved === 1 ? 'line' : 'lines'} (prevents double-burn scorching).`);
    }
    if (specksRemoved > 0) {
        warnings.push(`Stripped ${specksRemoved} micro-speck ${specksRemoved === 1 ? 'fragment' : 'fragments'} smaller than ${minSpeckMm}mm.`);
    }
    if (pathsClosed > 0) {
        warnings.push(`Auto-closed ${pathsClosed} open ${pathsClosed === 1 ? 'contour' : 'contours'} for clean cutout paths.`);
    }
    if (openPathsDetected > 0) {
        warnings.push(`Detected ${openPathsDetected} open ${openPathsDetected === 1 ? 'path' : 'paths'} — enable Auto-close or verify contours in LightBurn.`);
    }
    if (originalElements === 0) {
        warnings.push('No vector shapes found. Upload a valid SVG containing paths, lines, circles, or rectangles.');
    }

    // Pure laser-ready vector SVG (NO white background rectangle!)
    const cleanedSvg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${round2(widthMm)}mm" height="${round2(heightMm)}mm" viewBox="0 0 ${round2(widthMm)} ${round2(heightMm)}">` +
        keptSvgElements.join('') +
        `</svg>`;

    const bedFrame =
        `<rect x="0" y="0" width="${round2(widthMm)}" height="${round2(heightMm)}" fill="#16161A" stroke="rgba(255,255,255,0.12)" stroke-width="${previewSw}"/>` +
        buildDarkGridMarkup(widthMm, heightMm, Math.max(10, Math.round(Math.max(widthMm, heightMm) / 8)));

    const previewCleanedSvg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${round2(widthMm)} ${round2(heightMm)}">${bedFrame}${keptPreviewElements.join('')}</svg>`;
    const previewOriginalSvg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${round2(widthMm)} ${round2(heightMm)}">${bedFrame}${originalPreviewElements.join('')}</svg>`;
    const previewDiffSvg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${round2(widthMm)} ${round2(heightMm)}">${bedFrame}${keptPreviewElements.join('')}${diffRemovedElements.join('')}</svg>`;

    const doc: DxfDocument = { lines: dxfLines, polylines: dxfPolys, texts: [] };
    return {
        cleanedSvg,
        previewCleanedSvg,
        previewOriginalSvg,
        previewDiffSvg,
        dxfString: generateDxfString(doc),
        stats: {
            originalElements,
            keptElements: keptSvgElements.length,
            duplicatesRemoved,
            specksRemoved,
            openPathsDetected,
            pathsClosed,
            totalCutLengthMm: round2(totalCutLengthMm),
            widthMm: round2(widthMm),
            heightMm: round2(heightMm),
        },
        warnings,
    };
}

// ---------------------------------------------------------------------------
// 3. SALES CHANNEL NET PROFIT ENGINE
// ---------------------------------------------------------------------------

export type SalesChannel = 'local' | 'etsy' | 'shopify' | 'wholesale';

export interface ChannelProfitInput {
    productionCostPerUnit: number;
    qty: number;
    targetMarginPct: number;
    channel: SalesChannel;
    packagingPerUnit: number;
    shippingPerOrder: number;
    scrapPct: number;
    etsyOffsiteAds?: boolean;
    wholesaleDiscountPct?: number;
}

export interface ChannelProfitResult {
    channel: SalesChannel;
    adjustedUnitCost: number;
    platformFeePct: number;
    platformFixedFeePerOrder: number;
    breakEvenUnitPrice: number;
    recommendedUnitPrice: number;
    recommendedTotal: number;
    platformFeePerUnit: number;
    netProfitPerUnit: number;
    netProfitTotal: number;
    netMarginPct: number;
    wholesaleUnitPrice: number;
    wholesaleBelowBreakEven: boolean;
}

export function calculateChannelProfit(input: ChannelProfitInput): ChannelProfitResult {
    const safeQty = Math.max(1, Math.round(Number(input.qty) || 1));
    const baseCost = Math.max(0, Number(input.productionCostPerUnit) || 0);
    const packaging = Math.max(0, Number(input.packagingPerUnit) || 0);
    const shippingOrder = Math.max(0, Number(input.shippingPerOrder) || 0);
    const scrap = Math.max(0, Number(input.scrapPct) || 0);

    const adjustedUnitCost = baseCost * (1 + scrap / 100) + packaging + shippingOrder / safeQty;

    let platformFeePct = 0;
    let platformFixedFeePerOrder = 0;

    if (input.channel === 'etsy') {
        platformFeePct = 9.5 + (input.etsyOffsiteAds ? 12 : 0);
        platformFixedFeePerOrder = 0.45;
    } else if (input.channel === 'shopify') {
        platformFeePct = 2.9;
        platformFixedFeePerOrder = 0.30;
    }

    const fixedPerUnit = platformFixedFeePerOrder / safeQty;
    const feeRate = platformFeePct / 100;
    const safeTargetMargin = Math.min(85, Math.max(0, Number(input.targetMarginPct) || 0));

    const breakEvenUnitPrice = (adjustedUnitCost + fixedPerUnit) / Math.max(0.05, 1 - feeRate);
    const denom = Math.max(0.05, 1 - feeRate - safeTargetMargin / 100);
    const recommendedUnitPrice = (adjustedUnitCost + fixedPerUnit) / denom;
    const platformFeePerUnit = recommendedUnitPrice * feeRate + fixedPerUnit;
    const netProfitPerUnit = recommendedUnitPrice - adjustedUnitCost - platformFeePerUnit;
    const netMarginPct = recommendedUnitPrice > 0 ? (netProfitPerUnit / recommendedUnitPrice) * 100 : 0;

    const discountPct = Math.min(80, Math.max(0, Number(input.wholesaleDiscountPct ?? 40)));
    const wholesaleUnitPrice = recommendedUnitPrice * (1 - discountPct / 100);
    const wholesaleBelowBreakEven = wholesaleUnitPrice < adjustedUnitCost;

    return {
        channel: input.channel,
        adjustedUnitCost: round2(adjustedUnitCost),
        platformFeePct: round2(platformFeePct),
        platformFixedFeePerOrder: round2(platformFixedFeePerOrder),
        breakEvenUnitPrice: round2(breakEvenUnitPrice),
        recommendedUnitPrice: round2(recommendedUnitPrice),
        recommendedTotal: round2(recommendedUnitPrice * safeQty),
        platformFeePerUnit: round2(platformFeePerUnit),
        netProfitPerUnit: round2(netProfitPerUnit),
        netProfitTotal: round2(netProfitPerUnit * safeQty),
        netMarginPct: round2(netMarginPct),
        wholesaleUnitPrice: round2(wholesaleUnitPrice),
        wholesaleBelowBreakEven,
    };
}

// ---------------------------------------------------------------------------
// 4 & 5. STATELESS URL PAYLOAD CODECS — CLIENT PROOF & INSTANT QUOTE LINK
// ---------------------------------------------------------------------------

export type ProofMaterial = 'birch' | 'walnut' | 'acrylic-black' | 'slate' | 'brass';
export type ProofShape = 'rect' | 'rounded' | 'circle' | 'arch' | 'hex';
export type ProofFontStyle = 'serif' | 'sans' | 'script';

export interface ProofPayload {
    shop: string;
    client: string;
    title: string;
    line1: string;
    line2?: string;
    material: ProofMaterial;
    shape: ProofShape;
    fontStyle?: ProofFontStyle;
    showHole?: boolean;
    widthMm: number;
    heightMm: number;
    qty: number;
    price: string;
    notes?: string;
    whatsapp?: string;
}

export interface QuoteMaterialRate {
    id: string;
    name: string;
    thicknessMm: number;
    pricePerSqm: number;
    speedMmS: number;
}

export interface QuoteShopConfig {
    shop: string;
    whatsapp: string;
    currency: string;
    machineRatePerMin: number;
    markupPct: number;
    minOrder: number;
    materials: QuoteMaterialRate[];
}

export interface QuoteEstimateInput {
    widthMm: number;
    heightMm: number;
    cutLengthMm: number;
    materialId: string;
    qty: number;
}

export interface QuoteEstimateResult {
    unitPrice: number;
    totalPrice: number;
    baseUnitCost: number;
    totalCost: number;
    estimatedProfit: number;
    profitMarginPct: number;
    bulkDiscountPct: number;
    minOrderApplied: boolean;
    runtimeMin: number;
}

export function computeQuoteEstimate(config: QuoteShopConfig, input: QuoteEstimateInput): QuoteEstimateResult {
    const safeQty = Math.max(1, Math.round(Number(input.qty) || 1));
    const widthMm = Math.max(10, Number(input.widthMm) || 150);
    const heightMm = Math.max(10, Number(input.heightMm) || 100);
    const cutLengthMm = Math.max(10, Number(input.cutLengthMm) || 2 * (widthMm + heightMm) * 1.4);
    const selectedMat = config.materials.find((m) => m.id === input.materialId) || config.materials[0];
    const areaSqm = (widthMm * heightMm) / 1_000_000;
    const matCost = areaSqm * (selectedMat?.pricePerSqm || 35) * 1.25;
    const runtimePerUnitMin = cutLengthMm / Math.max(1, (selectedMat?.speedMmS || 20) * 60);
    const machineCost = Math.max(0.5, runtimePerUnitMin) * Math.max(0.05, Number(config.machineRatePerMin) || 0.75);
    const baseUnitCost = matCost + machineCost;
    const rawUnitPrice = baseUnitCost * (1 + Math.max(0, Number(config.markupPct) || 0) / 100);
    const bulkDiscountPct = safeQty >= 50 ? 20 : safeQty >= 20 ? 12 : safeQty >= 10 ? 6 : 0;
    const discountedUnit = rawUnitPrice * (1 - bulkDiscountPct / 100);
    const subtotal = discountedUnit * safeQty;
    const minOrder = Math.max(0, Number(config.minOrder) || 0);
    const minOrderApplied = subtotal < minOrder;
    const totalPrice = Math.max(minOrder, subtotal);
    const totalCost = baseUnitCost * safeQty;
    const estimatedProfit = totalPrice - totalCost;
    const profitMarginPct = totalPrice > 0 ? (estimatedProfit / totalPrice) * 100 : 0;

    return {
        unitPrice: round2(totalPrice / safeQty),
        totalPrice: round2(totalPrice),
        baseUnitCost: round2(baseUnitCost),
        totalCost: round2(totalCost),
        estimatedProfit: round2(estimatedProfit),
        profitMarginPct: round2(profitMarginPct),
        bulkDiscountPct,
        minOrderApplied,
        runtimeMin: round2(Math.max(0.5, runtimePerUnitMin * safeQty)),
    };
}

function bytesToBase64Url(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    const b64 = typeof btoa === 'function'
        ? btoa(binary)
        : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    if (typeof atob === 'function') {
        const binary = atob(padded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
    }
    return new Uint8Array(Buffer.from(padded, 'base64'));
}

export function encodeUrlPayload(obj: unknown): string {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    return bytesToBase64Url(bytes);
}

export function decodeUrlPayload<T>(encoded: string): T | null {
    try {
        if (!encoded || typeof encoded !== 'string') return null;
        const bytes = base64UrlToBytes(encoded.trim());
        const json = new TextDecoder().decode(bytes);
        return JSON.parse(json) as T;
    } catch {
        return null;
    }
}

export function buildProofShareUrl(payload: ProofPayload): string {
    const fontStyle: ProofFontStyle =
        payload.fontStyle === 'sans' || payload.fontStyle === 'script' ? payload.fontStyle : 'serif';
    const sanitized: ProofPayload = {
        shop: String(payload.shop || 'My Laser Studio').slice(0, 60),
        client: String(payload.client || 'Valued Client').slice(0, 60),
        title: String(payload.title || 'Custom Laser Order').slice(0, 80),
        line1: String(payload.line1 || '').slice(0, 60),
        line2: String(payload.line2 || '').slice(0, 60),
        material: payload.material,
        shape: payload.shape,
        fontStyle,
        showHole: Boolean(payload.showHole),
        widthMm: Math.max(10, Math.min(2000, Number(payload.widthMm) || 120)),
        heightMm: Math.max(10, Math.min(2000, Number(payload.heightMm) || 80)),
        qty: Math.max(1, Math.min(10000, Math.round(Number(payload.qty) || 1))),
        price: String(payload.price || '').slice(0, 24),
        notes: String(payload.notes || '').slice(0, 240),
        whatsapp: String(payload.whatsapp || '').replace(/[^\d+]/g, '').slice(0, 20),
    };
    const base = resolveFreeToolsBaseUrl();
    return `${base}/proof?p=${encodeUrlPayload(sanitized)}`;
}

export function buildQuoteShareUrl(config: QuoteShopConfig): string {
    const sanitized: QuoteShopConfig = {
        shop: String(config.shop || 'My Laser Workshop').slice(0, 60),
        whatsapp: String(config.whatsapp || '').replace(/[^\d+]/g, '').slice(0, 20),
        currency: String(config.currency || '$').slice(0, 6),
        machineRatePerMin: Math.max(0.05, Math.min(100, Number(config.machineRatePerMin) || 0.75)),
        markupPct: Math.max(0, Math.min(300, Number(config.markupPct) || 40)),
        minOrder: Math.max(0, Math.min(10000, Number(config.minOrder) || 15)),
        materials: (config.materials || []).slice(0, 8).map((m) => ({
            id: String(m.id || 'mat').slice(0, 24),
            name: String(m.name || 'Material').slice(0, 40),
            thicknessMm: Math.max(0.5, Math.min(50, Number(m.thicknessMm) || 3)),
            pricePerSqm: Math.max(1, Math.min(5000, Number(m.pricePerSqm) || 35)),
            speedMmS: Math.max(1, Math.min(1000, Number(m.speedMmS) || 22)),
        })),
    };
    const base = resolveFreeToolsBaseUrl();
    return `${base}/q?c=${encodeUrlPayload(sanitized)}`;
}
