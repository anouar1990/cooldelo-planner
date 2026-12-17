export interface VectorAnalysisResult {
    fileName: string;
    format: 'SVG' | 'DXF';
    widthMm: number;
    heightMm: number;
    cutLengthMm: number;
    pathCount: number;
    previewPaths: string[];
    viewBox: string;
    strokeWidth: number;
}

export interface QuoteEstimateInput {
    widthMm: number;
    heightMm: number;
    cutLengthMm?: number;
    qty: number;
    materialCostPerSheet: number;
    sheetWidthMm: number;
    sheetHeightMm: number;
    markupMultiplier: number;
    cutSpeedMmPerSec?: number;
}

export interface QuoteEstimateOutput {
    materialCost: number;
    machineCost: number;
    setupFee: number;
    totalCost: number;
    totalPrice: number;
    unitPrice: number;
    estTimeSec: number;
}

interface Pt {
    x: number;
    y: number;
}

function sampleCubic(
    p0: Pt,
    p1: Pt,
    p2: Pt,
    p3: Pt,
    addSeg: (x1: number, y1: number, x2: number, y2: number) => void,
    steps = 8
) {
    let prev = p0;
    for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const mt = 1 - t;
        const x = mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x;
        const y = mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y;
        addSeg(prev.x, prev.y, x, y);
        prev = { x, y };
    }
}

function sampleQuad(
    p0: Pt,
    p1: Pt,
    p2: Pt,
    addSeg: (x1: number, y1: number, x2: number, y2: number) => void,
    steps = 6
) {
    let prev = p0;
    for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const mt = 1 - t;
        const x = mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x;
        const y = mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y;
        addSeg(prev.x, prev.y, x, y);
        prev = { x, y };
    }
}

function sampleArc(
    x0: number,
    y0: number,
    rxIn: number,
    ryIn: number,
    xAxisRotDeg: number,
    largeArc: boolean,
    sweep: boolean,
    x1: number,
    y1: number,
    addSeg: (x1: number, y1: number, x2: number, y2: number) => void,
    steps = 10
) {
    if (rxIn === 0 || ryIn === 0 || (x0 === x1 && y0 === y1)) {
        addSeg(x0, y0, x1, y1);
        return;
    }
    let rx = Math.abs(rxIn);
    let ry = Math.abs(ryIn);
    const phi = ((xAxisRotDeg % 360) * Math.PI) / 180;
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);

    const dx2 = (x0 - x1) / 2;
    const dy2 = (y0 - y1) / 2;
    const x1p = cosPhi * dx2 + sinPhi * dy2;
    const y1p = -sinPhi * dx2 + cosPhi * dy2;

    const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lambda > 1) {
        const sqrtL = Math.sqrt(lambda);
        rx *= sqrtL;
        ry *= sqrtL;
    }

    const sign = largeArc !== sweep ? 1 : -1;
    const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    const sq = Math.sqrt(Math.max(0, num / (den || 1)));
    const cxp = sign * sq * ((rx * y1p) / ry);
    const cyp = sign * sq * ((-ry * x1p) / rx);

    const cx = cosPhi * cxp - sinPhi * cyp + (x0 + x1) / 2;
    const cy = sinPhi * cxp + cosPhi * cyp + (y0 + y1) / 2;

    const vecAngle = (ux: number, uy: number, vx: number, vy: number) => {
        const s = ux * vy - uy * vx < 0 ? -1 : 1;
        const dot = ux * vx + uy * vy;
        const mag = Math.hypot(ux, uy) * Math.hypot(vx, vy);
        return s * Math.acos(Math.max(-1, Math.min(1, dot / (mag || 1))));
    };

    const theta1 = vecAngle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dTheta = vecAngle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);

    if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
    if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

    let prev = { x: x0, y: y0 };
    for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const th = theta1 + t * dTheta;
        const cosTh = Math.cos(th);
        const sinTh = Math.sin(th);
        const x = cosPhi * rx * cosTh - sinPhi * ry * sinTh + cx;
        const y = sinPhi * rx * cosTh + cosPhi * ry * sinTh + cy;
        addSeg(prev.x, prev.y, x, y);
        prev = { x, y };
    }
}

function measureSvgPaths(pathStrings: string[]) {
    let totalLen = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const updateBounds = (x: number, y: number) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
    };

    const addSeg = (x1: number, y1: number, x2: number, y2: number) => {
        updateBounds(x1, y1);
        updateBounds(x2, y2);
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (Number.isFinite(len) && len > 0.0001) {
            totalLen += len;
        }
    };

    const tokenRegex = /([a-df-z])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/gi;

    for (const d of pathStrings) {
        tokenRegex.lastIndex = 0;
        let match: RegExpExecArray | null;
        const tokens: (string | number)[] = [];
        while ((match = tokenRegex.exec(d)) !== null) {
            if (match[1]) tokens.push(match[1]);
            else if (match[2]) tokens.push(parseFloat(match[2]));
        }

        let curX = 0;
        let curY = 0;
        let startX = 0;
        let startY = 0;
        let lastCpX = 0;
        let lastCpY = 0;
        let lastCmd = '';
        let i = 0;
        let cmd = '';

        while (i < tokens.length) {
            if (typeof tokens[i] === 'string') {
                cmd = tokens[i] as string;
                i++;
            } else if (!cmd) {
                i++;
                continue;
            }

            const isRel = cmd === cmd.toLowerCase();
            const upper = cmd.toUpperCase();

            if (upper === 'Z') {
                addSeg(curX, curY, startX, startY);
                curX = startX;
                curY = startY;
                lastCmd = upper;
                cmd = '';
                continue;
            }

            const num = (offset = 0) => Number(tokens[i + offset] ?? 0);

            if (upper === 'M') {
                const x = num(0) + (isRel ? curX : 0);
                const y = num(1) + (isRel ? curY : 0);
                curX = x;
                curY = y;
                startX = x;
                startY = y;
                updateBounds(x, y);
                i += 2;
                cmd = isRel ? 'l' : 'L';
            } else if (upper === 'L') {
                const x = num(0) + (isRel ? curX : 0);
                const y = num(1) + (isRel ? curY : 0);
                addSeg(curX, curY, x, y);
                curX = x;
                curY = y;
                i += 2;
            } else if (upper === 'H') {
                const x = num(0) + (isRel ? curX : 0);
                addSeg(curX, curY, x, curY);
                curX = x;
                i += 1;
            } else if (upper === 'V') {
                const y = num(0) + (isRel ? curY : 0);
                addSeg(curX, curY, curX, y);
                curY = y;
                i += 1;
            } else if (upper === 'C') {
                const x1 = num(0) + (isRel ? curX : 0);
                const y1 = num(1) + (isRel ? curY : 0);
                const x2 = num(2) + (isRel ? curX : 0);
                const y2 = num(3) + (isRel ? curY : 0);
                const x = num(4) + (isRel ? curX : 0);
                const y = num(5) + (isRel ? curY : 0);
                sampleCubic({ x: curX, y: curY }, { x: x1, y: y1 }, { x: x2, y: y2 }, { x, y }, addSeg);
                lastCpX = x2;
                lastCpY = y2;
                curX = x;
                curY = y;
                i += 6;
            } else if (upper === 'S') {
                const x1 = lastCmd === 'C' || lastCmd === 'S' ? 2 * curX - lastCpX : curX;
                const y1 = lastCmd === 'C' || lastCmd === 'S' ? 2 * curY - lastCpY : curY;
                const x2 = num(0) + (isRel ? curX : 0);
                const y2 = num(1) + (isRel ? curY : 0);
                const x = num(2) + (isRel ? curX : 0);
                const y = num(3) + (isRel ? curY : 0);
                sampleCubic({ x: curX, y: curY }, { x: x1, y: y1 }, { x: x2, y: y2 }, { x, y }, addSeg);
                lastCpX = x2;
                lastCpY = y2;
                curX = x;
                curY = y;
                i += 4;
            } else if (upper === 'Q') {
                const x1 = num(0) + (isRel ? curX : 0);
                const y1 = num(1) + (isRel ? curY : 0);
                const x = num(2) + (isRel ? curX : 0);
                const y = num(3) + (isRel ? curY : 0);
                sampleQuad({ x: curX, y: curY }, { x: x1, y: y1 }, { x, y }, addSeg);
                lastCpX = x1;
                lastCpY = y1;
                curX = x;
                curY = y;
                i += 4;
            } else if (upper === 'T') {
                const x1 = lastCmd === 'Q' || lastCmd === 'T' ? 2 * curX - lastCpX : curX;
                const y1 = lastCmd === 'Q' || lastCmd === 'T' ? 2 * curY - lastCpY : curY;
                const x = num(0) + (isRel ? curX : 0);
                const y = num(1) + (isRel ? curY : 0);
                sampleQuad({ x: curX, y: curY }, { x: x1, y: y1 }, { x, y }, addSeg);
                lastCpX = x1;
                lastCpY = y1;
                curX = x;
                curY = y;
                i += 2;
            } else if (upper === 'A') {
                const rx = num(0);
                const ry = num(1);
                const rot = num(2);
                const laf = !!num(3);
                const sf = !!num(4);
                const x = num(5) + (isRel ? curX : 0);
                const y = num(6) + (isRel ? curY : 0);
                sampleArc(curX, curY, rx, ry, rot, laf, sf, x, y, addSeg);
                curX = x;
                curY = y;
                i += 7;
            } else {
                i++;
            }
            lastCmd = upper;
        }
    }

    if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
        return null;
    }

    const rawW = Math.max(1, maxX - minX);
    const rawH = Math.max(1, maxY - minY);
    return { totalLen, minX, maxX, minY, maxY, rawW, rawH };
}

function extractSvgPaths(svgText: string): string[] {
    const paths: string[] = [];
    const tagRegex = /<(path|polygon|polyline|rect|circle|ellipse|line)\b([^>]*)>/gi;
    let match: RegExpExecArray | null;

    while ((match = tagRegex.exec(svgText)) !== null) {
        const tag = match[1].toLowerCase();
        const attrs = match[2];

        if (tag === 'path') {
            const dMatch = attrs.match(/\bd=["']([^"']*)["']/i);
            if (dMatch && dMatch[1]?.trim()) {
                paths.push(dMatch[1].trim());
            }
        } else if (tag === 'polygon' || tag === 'polyline') {
            const ptsRaw = attrs.match(/\bpoints=["']([^"']*)["']/i)?.[1] || '';
            const pts = ptsRaw.trim().split(/[\s,]+/).map(Number).filter((n) => !Number.isNaN(n));
            if (pts.length >= 4) {
                let d = `M ${pts[0]} ${pts[1]}`;
                for (let i = 2; i < pts.length - 1; i += 2) {
                    d += ` L ${pts[i]} ${pts[i + 1]}`;
                }
                if (tag === 'polygon') d += ' Z';
                paths.push(d);
            }
        } else if (tag === 'rect') {
            const w = parseFloat(attrs.match(/\bwidth=["']([\d.]+)["']/i)?.[1] || '0');
            const h = parseFloat(attrs.match(/\bheight=["']([\d.]+)["']/i)?.[1] || '0');
            const x = parseFloat(attrs.match(/\bx=["'](-?[\d.]+)["']/i)?.[1] || '0');
            const y = parseFloat(attrs.match(/\by=["'](-?[\d.]+)["']/i)?.[1] || '0');
            if (w > 0 && h > 0) {
                paths.push(`M ${x} ${y} h ${w} v ${h} h ${-w} Z`);
            }
        } else if (tag === 'circle') {
            const cx = parseFloat(attrs.match(/\bcx=["'](-?[\d.]+)["']/i)?.[1] || '0');
            const cy = parseFloat(attrs.match(/\bcy=["'](-?[\d.]+)["']/i)?.[1] || '0');
            const r = parseFloat(attrs.match(/\br=["']([\d.]+)["']/i)?.[1] || '0');
            if (r > 0) {
                paths.push(`M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`);
            }
        } else if (tag === 'ellipse') {
            const cx = parseFloat(attrs.match(/\bcx=["'](-?[\d.]+)["']/i)?.[1] || '0');
            const cy = parseFloat(attrs.match(/\bcy=["'](-?[\d.]+)["']/i)?.[1] || '0');
            const rx = parseFloat(attrs.match(/\brx=["']([\d.]+)["']/i)?.[1] || '0');
            const ry = parseFloat(attrs.match(/\bry=["']([\d.]+)["']/i)?.[1] || '0');
            if (rx > 0 && ry > 0) {
                paths.push(`M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${2 * rx} 0 a ${rx} ${ry} 0 1 0 ${-2 * rx} 0 Z`);
            }
        } else if (tag === 'line') {
            const x1 = parseFloat(attrs.match(/\bx1=["'](-?[\d.]+)["']/i)?.[1] || '0');
            const y1 = parseFloat(attrs.match(/\by1=["'](-?[\d.]+)["']/i)?.[1] || '0');
            const x2 = parseFloat(attrs.match(/\bx2=["'](-?[\d.]+)["']/i)?.[1] || '0');
            const y2 = parseFloat(attrs.match(/\by2=["'](-?[\d.]+)["']/i)?.[1] || '0');
            paths.push(`M ${x1} ${y1} L ${x2} ${y2}`);
        }
    }

    return paths;
}

function extractDxfPaths(dxfText: string): string[] {
    const lines = dxfText.split(/\r?\n/).map((l) => l.trim());
    const paths: string[] = [];
    let i = 0;

    while (i < lines.length - 1) {
        if (lines[i] !== '0') {
            i += 2;
            continue;
        }

        const entityType = (lines[i + 1] || '').toUpperCase();
        i += 2;

        if (entityType === 'POLYLINE') {
            const verts: Pt[] = [];
            let closed = false;
            while (i < lines.length - 1 && !(lines[i] === '0' && lines[i + 1]?.toUpperCase() === 'SEQEND')) {
                if (lines[i] === '70') {
                    closed = (parseInt(lines[i + 1], 10) & 1) === 1;
                    i += 2;
                } else if (lines[i] === '0' && lines[i + 1]?.toUpperCase() === 'VERTEX') {
                    i += 2;
                    let vx = 0;
                    let vy = 0;
                    while (i < lines.length - 1 && lines[i] !== '0') {
                        if (lines[i] === '10') vx = parseFloat(lines[i + 1] || '0');
                        if (lines[i] === '20') vy = parseFloat(lines[i + 1] || '0');
                        i += 2;
                    }
                    if (!Number.isNaN(vx) && !Number.isNaN(vy)) verts.push({ x: vx, y: -vy });
                } else {
                    i += 2;
                }
            }
            if (verts.length >= 2) {
                let d = `M ${verts[0].x} ${verts[0].y}`;
                for (let k = 1; k < verts.length; k++) d += ` L ${verts[k].x} ${verts[k].y}`;
                if (closed) d += ' Z';
                paths.push(d);
            }
            continue;
        }

        const pairs: Array<[string, string]> = [];
        while (i < lines.length - 1 && lines[i] !== '0') {
            pairs.push([lines[i], lines[i + 1] || '']);
            i += 2;
        }

        const first = (code: string) => pairs.find((p) => p[0] === code)?.[1];

        if (entityType === 'LINE') {
            const x1 = parseFloat(first('10') || 'NaN');
            const y1 = -parseFloat(first('20') || 'NaN');
            const x2 = parseFloat(first('11') || 'NaN');
            const y2 = -parseFloat(first('21') || 'NaN');
            if ([x1, y1, x2, y2].every(Number.isFinite)) {
                paths.push(`M ${x1} ${y1} L ${x2} ${y2}`);
            }
        } else if (entityType === 'CIRCLE') {
            const cx = parseFloat(first('10') || '0');
            const cy = -parseFloat(first('20') || '0');
            const r = parseFloat(first('40') || '0');
            if (r > 0 && Number.isFinite(cx) && Number.isFinite(cy)) {
                paths.push(`M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`);
            }
        } else if (entityType === 'ARC') {
            const cx = parseFloat(first('10') || '0');
            const cy = -parseFloat(first('20') || '0');
            const r = parseFloat(first('40') || '0');
            const sa = (parseFloat(first('50') || '0') * Math.PI) / 180;
            const ea = (parseFloat(first('51') || '0') * Math.PI) / 180;
            if (r > 0) {
                const x1 = cx + r * Math.cos(sa);
                const y1 = cy - r * Math.sin(sa);
                const x2 = cx + r * Math.cos(ea);
                const y2 = cy - r * Math.sin(ea);
                let sweep = ea - sa;
                if (sweep <= 0) sweep += 2 * Math.PI;
                const laf = sweep > Math.PI ? 1 : 0;
                paths.push(`M ${x1.toFixed(3)} ${y1.toFixed(3)} A ${r} ${r} 0 ${laf} 0 ${x2.toFixed(3)} ${y2.toFixed(3)}`);
            }
        } else if (entityType === 'LWPOLYLINE') {
            const xs = pairs.filter((p) => p[0] === '10').map((p) => parseFloat(p[1]));
            const ys = pairs.filter((p) => p[0] === '20').map((p) => -parseFloat(p[1]));
            const flag = parseInt(first('70') || '0', 10);
            const closed = (flag & 1) === 1;
            const count = Math.min(xs.length, ys.length);
            if (count >= 2) {
                let d = `M ${xs[0]} ${ys[0]}`;
                for (let k = 1; k < count; k++) {
                    d += ` L ${xs[k]} ${ys[k]}`;
                }
                if (closed) d += ' Z';
                paths.push(d);
            }
        }
    }

    return paths;
}

export function analyzeVectorFile(
    content: string,
    fileName: string
): VectorAnalysisResult | { error: string } {
    try {
        const lower = fileName.toLowerCase();
        const isDxf = lower.endsWith('.dxf') || (!lower.endsWith('.svg') && /\n0\r?\nSECTION/i.test(content));
        const format: 'SVG' | 'DXF' = isDxf ? 'DXF' : 'SVG';

        const paths = format === 'DXF' ? extractDxfPaths(content) : extractSvgPaths(content);
        if (paths.length === 0) {
            return { error: `No cuttable vector shapes found in ${fileName}.` };
        }

        const measured = measureSvgPaths(paths);
        if (!measured || measured.totalLen <= 0) {
            return { error: `Could not measure cut paths inside ${fileName}.` };
        }

        let physicalScale = 1.0;
        if (format === 'SVG') {
            const svgTag = content.match(/<svg[^>]*>/i)?.[0] || '';
            const wAttr = svgTag.match(/\bwidth=["']([^"']+)["']/i)?.[1]?.trim() || '';
            const num = parseFloat(wAttr);
            let explicit = false;

            if (!Number.isNaN(num) && num > 0) {
                if (wAttr.endsWith('mm')) {
                    physicalScale = num / measured.rawW;
                    explicit = true;
                } else if (wAttr.endsWith('cm')) {
                    physicalScale = (num * 10) / measured.rawW;
                    explicit = true;
                } else if (wAttr.endsWith('in')) {
                    physicalScale = (num * 25.4) / measured.rawW;
                    explicit = true;
                }
            }

            if (!explicit) {
                if (measured.rawW > 1000) {
                    physicalScale = measured.rawW / 10 <= 600 ? 0.1 : 25.4 / 96;
                } else if (measured.rawW > 500) {
                    physicalScale = 25.4 / 96;
                }
            }
        }

        const widthMm = Math.max(5, Math.round(measured.rawW * physicalScale));
        const heightMm = Math.max(5, Math.round(measured.rawH * physicalScale));
        const cutLengthMm = Math.max(10, Math.round(measured.totalLen * physicalScale));

        const pad = Math.max(measured.rawW, measured.rawH) * 0.06;
        const viewBox = `${(measured.minX - pad).toFixed(2)} ${(measured.minY - pad).toFixed(2)} ${(measured.rawW + pad * 2).toFixed(2)} ${(measured.rawH + pad * 2).toFixed(2)}`;
        const strokeWidth = Math.max(0.6, Number((Math.max(measured.rawW, measured.rawH) * 0.007).toFixed(3)));

        return {
            fileName,
            format,
            widthMm,
            heightMm,
            cutLengthMm,
            pathCount: paths.length,
            previewPaths: paths.slice(0, 140),
            viewBox,
            strokeWidth,
        };
    } catch {
        return { error: `Failed to parse ${fileName}. Please upload a valid .svg or .dxf file.` };
    }
}

export function estimateJobQuote(input: QuoteEstimateInput): QuoteEstimateOutput {
    const qty = Math.max(1, Math.round(input.qty || 1));
    const widthMm = Math.max(5, input.widthMm || 100);
    const heightMm = Math.max(5, input.heightMm || 100);
    const cutLenSingle =
        input.cutLengthMm && input.cutLengthMm > 0
            ? input.cutLengthMm
            : (widthMm + heightMm) * 2 * 1.35;

    const sheetAreaMm2 = Math.max(10000, (input.sheetWidthMm || 600) * (input.sheetHeightMm || 400));
    const partAreaMm2 = widthMm * heightMm * 1.18;
    const sheetCost = Math.max(1, input.materialCostPerSheet || 18);

    const materialCost = Number(((partAreaMm2 / sheetAreaMm2) * sheetCost * qty).toFixed(2));
    const speed = Math.max(5, input.cutSpeedMmPerSec || 22);
    const estTimeSec = Math.max(8, Math.round(((cutLenSingle * qty) / speed) * 1.15 + 12));
    const machineCost = Number(((estTimeSec / 3600) * 32).toFixed(2));
    const setupFee = 2.0;
    const totalCost = Number((materialCost + machineCost + setupFee).toFixed(2));
    const markup = Math.max(1.1, input.markupMultiplier || 2.2);
    const totalPrice = Math.max(5, Math.ceil(totalCost * markup));
    const unitPrice = Number((totalPrice / qty).toFixed(2));

    return {
        materialCost,
        machineCost,
        setupFee,
        totalCost,
        totalPrice,
        unitPrice,
        estTimeSec,
    };
}
