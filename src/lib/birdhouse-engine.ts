import { Point, LineSegment, TextEntity, PolylineEntity } from './dxf-generator';

export interface StyleOption {
    id: string;
    label: string;
}

export const UPPER_STYLES: StyleOption[] = [
    { id: 'classic_bevel', label: 'Classic Bevel' },
    { id: 'floral_scroll', label: 'Floral Scroll' },
    { id: 'winged', label: 'Winged' },
    { id: 'ribbon', label: 'Ribbon' },
    { id: 'baroque_scroll', label: 'Baroque Scroll' },
    { id: 'swept_wing', label: 'Swept Wing' },
];

export const ROOF_EDGE_STYLES: StyleOption[] = [
    { id: 'classic', label: 'Classic' },
    { id: 'semicircles', label: 'Semicircles' },
    { id: 'sharp_points', label: 'Sharp Points' },
    { id: 'faceted_teeth', label: 'Faceted Teeth' },
    { id: 'petals', label: 'Petals' },
    { id: 'small_waves', label: 'Small Waves' },
    { id: 'ribbon_wave', label: 'Ribbon Wave' },
    { id: 'perforated_scallops', label: 'Perforated Scallops' },
];

export const ENTRANCE_STYLES: StyleOption[] = [
    { id: 'circle', label: 'Circle' },
    { id: 'arch', label: 'Arch' },
    { id: 'heart', label: 'Heart' },
    { id: 'star', label: 'Star' },
    { id: 'pentagon', label: 'Pentagon' },
    { id: 'triangle', label: 'Triangle' },
    { id: 'diamond', label: 'Diamond' },
    { id: 'spade', label: 'Spade' },
    { id: 'club', label: 'Club' },
    { id: 'sunburst', label: 'Sunburst' },
    { id: 'eight_flower', label: '8-Petal Flower' },
    { id: 'tree', label: 'Tree' },
    { id: 'leaf', label: 'Leaf' },
    { id: 'lotus', label: 'Lotus' },
];

export const BASE_STYLES: StyleOption[] = [
    { id: 'classic', label: 'Classic' },
    { id: 'small_scallops', label: 'Small Scallops' },
    { id: 'flower', label: 'Flower' },
    { id: 'rosette', label: 'Rosette' },
    { id: 'petal', label: 'Petal' },
    { id: 'notched_square', label: 'Notched Square' },
    { id: 'concave_square', label: 'Concave Square' },
    { id: 'round', label: 'Round' },
];

export interface BirdhouseConfig {
    thicknessMm: number;
    modelSizeMm: number;
    bodyWidthMm?: number | null;
    modelDepthMm?: number | null;
    upperSlotHeightMm?: number | null;
    roofExtensionMm?: number | null;
    sideHorizontalMm?: number | null;
    wallShoulderYMm?: number | null;
    entranceDiaMm?: number | null;
    entranceYMm?: number | null;
    addPressFitBumps: boolean;
    bumpDiameterMm: number;
    addKerfCompensation: boolean;
    kerfMm: number;
    upperStyle: string;
    roofStyle: string;
    entranceStyle: string;
    baseStyle: string;
}

export interface BirdhouseHandle3D {
    id: 'upper_slot_height' | 'model_depth' | 'body_width' | 'entrance' | 'side_angle' | 'roof_extension';
    icon: 'vertical' | 'horizontal' | 'move' | 'target';
    label: string;
    worldPos: [number, number, number];
}

export interface BirdhousePart {
    id: string;
    name: string;
    outer: Point[];
    holes: Point[][];
    flatRotRad?: number;
    sheetOffset: Point;
    assembled: {
        pos: [number, number, number];
        basis: [[number, number, number], [number, number, number], [number, number, number]];
        explodeDir: [number, number, number];
    };
}

export interface BirdhouseCadResult {
    lines: LineSegment[];
    polylines: PolylineEntity[];
    texts: TextEntity[];
    width: number;
    height: number;
    svgString: string;
    dxfString: string;
    parts: BirdhousePart[];
    handles3D: BirdhouseHandle3D[];
    summary: {
        T: number;
        minSizeMm: number;
        bodyWidthMm: number;
        modelDepthMm: number;
        upperSlotHeightMm: number;
        roofExtensionMm: number;
        sideHorizontalMm: number;
        wallShoulderYMm: number;
        entranceDiaMm: number;
        entranceYMm: number;
        totalHeightMm: number;
        totalWidthMm: number;
        totalDepthMm: number;
    };
}

export function getMinBirdhouseSizeMm(thicknessMm: number): number {
    const t = Math.max(0.5, Number(thicknessMm) || 3);
    return Number(Math.max(25, t * 8.24).toFixed(1));
}

function clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v));
}

function signedArea(pts: Point[]): number {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
        const p1 = pts[i];
        const p2 = pts[(i + 1) % pts.length];
        a += p1.x * p2.y - p2.x * p1.y;
    }
    return a * 0.5;
}

function ensureCCW(pts: Point[]): Point[] {
    return signedArea(pts) < 0 ? [...pts].reverse() : pts;
}

function ensureCW(pts: Point[]): Point[] {
    return signedArea(pts) > 0 ? [...pts].reverse() : pts;
}

function dedupe(pts: Point[], eps = 1e-4): Point[] {
    if (!pts.length) return [];
    const out: Point[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
        const prev = out[out.length - 1];
        if (Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) > eps) {
            out.push(pts[i]);
        }
    }
    if (out.length > 2 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= eps) {
        out.pop();
    }
    return out;
}

function offsetPoly(rawPts: Point[], offsetDist: number): Point[] {
    if (!offsetDist || Math.abs(offsetDist) < 1e-5) return rawPts;
    const pts = dedupe(rawPts);
    const n = pts.length;
    if (n < 3) return pts;
    const isCCW = signedArea(pts) > 0;
    const d = isCCW ? offsetDist : -offsetDist;
    const res: Point[] = [];
    for (let i = 0; i < n; i++) {
        const pPrev = pts[(i - 1 + n) % n];
        const pCurr = pts[i];
        const pNext = pts[(i + 1) % n];
        const v1x = pCurr.x - pPrev.x, v1y = pCurr.y - pPrev.y;
        const l1 = Math.hypot(v1x, v1y) || 1;
        const n1x = v1y / l1, n1y = -v1x / l1;
        const v2x = pNext.x - pCurr.x, v2y = pNext.y - pCurr.y;
        const l2 = Math.hypot(v2x, v2y) || 1;
        const n2x = v2y / l2, n2y = -v2x / l2;
        let bx = n1x + n2x, by = n1y + n2y;
        const bLen = Math.hypot(bx, by);
        if (bLen < 1e-4) {
            res.push({ x: pCurr.x + n1x * d, y: pCurr.y + n1y * d });
        } else {
            bx /= bLen; by /= bLen;
            const dot = bx * n1x + by * n1y;
            const miter = clamp(d / Math.max(0.35, dot), -Math.abs(d) * 2.4, Math.abs(d) * 2.4);
            res.push({ x: pCurr.x + bx * miter, y: pCurr.y + by * miter });
        }
    }
    return res;
}

function buildTabbedEdge(A: Point, B: Point, tabWidth: number, depth: number, mode: number, addBumps: boolean, bumpRadius: number): Point[] {
    const dx = B.x - A.x, dy = B.y - A.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4 || tabWidth <= 0 || depth <= 0 || mode === 0) return [A];
    const ux = dx / len, uy = dy / len;
    const nx = uy * mode, ny = -ux * mode;
    const w = Math.min(tabWidth, len * 0.72);
    const s1 = (len - w) * 0.5;
    const s2 = s1 + w;
    const p1 = { x: A.x + ux * s1, y: A.y + uy * s1 };
    const p2 = { x: p1.x + nx * depth, y: p1.y + ny * depth };
    const p3 = { x: A.x + ux * s2 + nx * depth, y: A.x * 0 + A.y + uy * s2 + ny * depth };
    const p4 = { x: A.x + ux * s2, y: A.y + uy * s2 };
    const pts: Point[] = [A, p1];

    if (mode === 1 && addBumps && bumpRadius > 0.01 && depth > bumpRadius * 2.1) {
        const mid = depth * 0.5;
        for (let k = 0; k <= 8; k++) {
            const ang = -Math.PI / 2 + (Math.PI * k) / 8;
            pts.push({
                x: p1.x + nx * (mid + Math.sin(ang) * bumpRadius) - ux * (Math.cos(ang) * bumpRadius),
                y: p1.y + ny * (mid + Math.sin(ang) * bumpRadius) - uy * (Math.cos(ang) * bumpRadius),
            });
        }
    }
    pts.push(p2, p3);
    if (mode === 1 && addBumps && bumpRadius > 0.01 && depth > bumpRadius * 2.1) {
        const mid = depth * 0.5;
        for (let k = 0; k <= 8; k++) {
            const ang = Math.PI / 2 - (Math.PI * k) / 8;
            pts.push({
                x: p4.x + nx * (mid + Math.sin(ang) * bumpRadius) + ux * (Math.cos(ang) * bumpRadius),
                y: p4.y + ny * (mid + Math.sin(ang) * bumpRadius) + uy * (Math.cos(ang) * bumpRadius),
            });
        }
    }
    pts.push(p4);
    return pts;
}

function circlePoints(cx: number, cy: number, r: number, segs = 40, cw = true): Point[] {
    const pts: Point[] = [];
    for (let i = 0; i < segs; i++) {
        const t = (i / segs) * Math.PI * 2;
        const a = cw ? -t : t;
        pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
}

function rectHole(cx: number, cy: number, w: number, h: number): Point[] {
    const hw = w * 0.5, hh = h * 0.5;
    return [
        { x: cx - hw, y: cy - hh },
        { x: cx - hw, y: cy + hh },
        { x: cx + hw, y: cy + hh },
        { x: cx + hw, y: cy - hh },
    ];
}

function buildEntrance(styleId: string, cx: number, cy: number, dia: number, isHole: boolean): Point[] {
    const R = dia * 0.5;
    let pts: Point[] = [];
    switch (styleId) {
        case 'triangle':
            pts = [{ x: 0, y: R * 1.08 }, { x: -R * 0.99, y: -R * 0.78 }, { x: R * 0.99, y: -R * 0.78 }];
            break;
        case 'pentagon':
            for (let i = 0; i < 5; i++) {
                const a = Math.PI / 2 + (i * 2 * Math.PI) / 5;
                pts.push({ x: Math.cos(a) * R * 1.04, y: Math.sin(a) * R * 1.04 });
            }
            break;
        case 'star':
            for (let i = 0; i < 10; i++) {
                const a = Math.PI / 2 + (i * Math.PI) / 5;
                const rad = i % 2 === 0 ? R * 1.08 : R * 0.48;
                pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
            }
            break;
        case 'heart':
            for (let i = 0; i < 48; i++) {
                const t = (i / 48) * Math.PI * 2;
                const x = 16 * Math.pow(Math.sin(t), 3);
                const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
                pts.push({ x: (x / 17) * R * 1.06, y: ((y + 2.2) / 17) * R * 1.06 });
            }
            break;
        case 'diamond':
            pts = [{ x: 0, y: R * 1.1 }, { x: -R * 0.85, y: 0 }, { x: 0, y: -R * 1.1 }, { x: R * 0.85, y: 0 }];
            break;
        case 'arch': {
            const w = R * 0.92, bot = -R * 0.95;
            pts.push({ x: w, y: bot });
            for (let i = 0; i <= 24; i++) {
                const a = (i / 24) * Math.PI;
                pts.push({ x: Math.cos(a) * w, y: R * 0.1 + Math.sin(a) * w });
            }
            pts.push({ x: -w, y: bot });
            break;
        }
        case 'sunburst':
        case 'eight_flower': {
            const lobes = styleId === 'sunburst' ? 12 : 8;
            for (let i = 0; i < 56; i++) {
                const a = (i / 56) * Math.PI * 2;
                const rad = R * (0.78 + 0.22 * Math.abs(Math.cos((lobes * a) / 2)));
                pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
            }
            break;
        }
        case 'leaf':
            for (let i = 0; i < 40; i++) {
                const t = (i / 40) * Math.PI * 2;
                pts.push({ x: Math.sin(t) * (0.78 - 0.22 * Math.sin(t * 0.5)) * R * 0.92, y: -Math.cos(t) * R * 1.06 });
            }
            break;
        case 'lotus':
            for (let i = 0; i < 48; i++) {
                const a = -Math.PI / 2 + (i / 48) * Math.PI * 2;
                const petal = a > -0.25 && a < Math.PI + 0.25 ? 0.78 + 0.28 * Math.abs(Math.sin(3 * (a + 0.25) * 0.85)) : 0.72;
                pts.push({ x: Math.cos(a) * R * petal, y: Math.sin(a) * R * petal });
            }
            break;
        case 'tree': {
            const tw = R * 0.26, bot = -R * 0.98, cr = R * 0.82;
            pts.push({ x: tw, y: bot }, { x: tw, y: -R * 0.42 });
            for (let i = 0; i <= 24; i++) {
                const a = -Math.PI * 0.32 + (i / 24) * (Math.PI * 1.64);
                const lobe = 1 + 0.1 * Math.cos(5 * a);
                pts.push({ x: Math.cos(a) * cr * lobe, y: R * 0.16 + Math.sin(a) * cr * lobe });
            }
            pts.push({ x: -tw, y: -R * 0.42 }, { x: -tw, y: bot });
            break;
        }
        case 'spade':
        case 'club': {
            const sw = R * 0.23;
            pts.push({ x: sw, y: -R * 0.98 }, { x: sw * 0.75, y: -R * 0.42 });
            for (let i = 0; i <= 32; i++) {
                const a = -Math.PI * 0.33 + (i / 32) * (Math.PI * 1.66);
                const lobe = styleId === 'club'
                    ? 0.68 + 0.32 * Math.max(0, Math.cos(3 * (a - Math.PI / 2)))
                    : 0.75 + 0.25 * Math.sin(a);
                pts.push({ x: Math.cos(a) * R * lobe, y: R * 0.1 + Math.sin(a) * R * lobe });
            }
            pts.push({ x: -sw * 0.75, y: -R * 0.42 }, { x: -sw, y: -R * 0.98 });
            break;
        }
        default:
            pts = circlePoints(0, 0, R, 44, false);
            break;
    }
    const shifted = pts.map((p) => ({ x: cx + p.x, y: cy + p.y }));
    return isHole ? ensureCW(shifted) : ensureCCW(shifted);
}

function buildBase(styleId: string, baseW: number, baseD: number): Point[] {
    const hw = baseW * 0.5, hd = baseD * 0.5;
    const pts: Point[] = [];
    if (styleId === 'round') {
        return ensureCCW(circlePoints(0, 0, Math.max(hw, hd), 56, false).map((p) => ({ x: (p.x / Math.max(hw, hd)) * hw * 1.04, y: (p.y / Math.max(hw, hd)) * hd * 1.04 })));
    }
    if (styleId === 'flower' || styleId === 'rosette' || styleId === 'petal') {
        const lobes = styleId === 'flower' ? 8 : styleId === 'rosette' ? 12 : 4;
        for (let i = 0; i < 80; i++) {
            const a = (i / 80) * Math.PI * 2;
            const rMod = 1 + 0.08 * Math.abs(Math.cos((lobes * a) / 2));
            const sx = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.76);
            const sy = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.76);
            pts.push({ x: sx * hw * rMod, y: sy * hd * rMod });
        }
        return ensureCCW(pts);
    }
    if (styleId === 'notched_square') {
        const c = Math.min(hw, hd) * 0.18;
        return ensureCCW([
            { x: -hw + c, y: -hd }, { x: hw - c, y: -hd }, { x: hw - c, y: -hd + c }, { x: hw, y: -hd + c },
            { x: hw, y: hd - c }, { x: hw - c, y: hd - c }, { x: hw - c, y: hd }, { x: -hw + c, y: hd },
            { x: -hw + c, y: hd - c }, { x: -hw, y: hd - c }, { x: -hw, y: -hd + c }, { x: -hw + c, y: -hd + c },
        ]);
    }
    if (styleId === 'concave_square') {
        for (let i = 0; i <= 12; i++) pts.push({ x: -hw + (2 * hw * i) / 12, y: -hd + Math.sin((i / 12) * Math.PI) * hd * 0.08 });
        for (let i = 1; i <= 12; i++) pts.push({ x: hw - Math.sin((i / 12) * Math.PI) * hw * 0.08, y: -hd + (2 * hd * i) / 12 });
        for (let i = 1; i <= 12; i++) pts.push({ x: hw - (2 * hw * i) / 12, y: hd - Math.sin((i / 12) * Math.PI) * hd * 0.08 });
        for (let i = 1; i < 12; i++) pts.push({ x: -hw + Math.sin((i / 12) * Math.PI) * hw * 0.08, y: hd - (2 * hd * i) / 12 });
        return ensureCCW(pts);
    }
    if (styleId === 'small_scallops') {
        const amp = Math.min(hw, hd) * 0.055;
        const edge = (x1: number, y1: number, x2: number, y2: number, lobes: number) => {
            const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
            const nx = dy / len, ny = -dx / len;
            for (let i = 0; i < lobes * 6; i++) {
                const u = i / (lobes * 6);
                const off = Math.abs(Math.sin(u * lobes * Math.PI)) * amp;
                pts.push({ x: x1 + dx * u + nx * off, y: y1 + dy * u + ny * off });
            }
        };
        edge(-hw, -hd, hw, -hd, 7);
        edge(hw, -hd, hw, hd, 6);
        edge(hw, hd, -hw, hd, 7);
        edge(-hw, hd, -hw, -hd, 6);
        return ensureCCW(pts);
    }
    const ch = Math.min(hw, hd) * 0.14;
    return ensureCCW([
        { x: -hw + ch, y: -hd }, { x: hw - ch, y: -hd }, { x: hw, y: -hd + ch }, { x: hw, y: hd - ch },
        { x: hw - ch, y: hd }, { x: -hw + ch, y: hd }, { x: -hw, y: hd - ch }, { x: -hw, y: -hd + ch },
    ]);
}

export function calculateBirdhouseCad(cfg: BirdhouseConfig): BirdhouseCadResult {
    const T = clamp(Number(cfg.thicknessMm) || 3, 0.5, 40);
    const minSizeMm = getMinBirdhouseSizeMm(T);
    const modelSize = clamp(Number(cfg.modelSizeMm) || 42.5, minSizeMm, 120);
    const scale = modelSize / 42.5;

    const bodyWidth = clamp(cfg.bodyWidthMm != null ? Number(cfg.bodyWidthMm) : 43.7 * scale, Math.max(T * 6.5, 24 * scale), 150);
    const modelDepth = clamp(cfg.modelDepthMm != null ? Number(cfg.modelDepthMm) : 36.0 * scale, Math.max(T * 5.8, 22 * scale), 140);
    const upperSlotHeight = clamp(cfg.upperSlotHeightMm != null ? Number(cfg.upperSlotHeightMm) : modelSize, Math.max(minSizeMm * 0.78, T * 7.2), 165);
    const bodyHeight = upperSlotHeight;
    const roofExtension = clamp(cfg.roofExtensionMm != null ? Number(cfg.roofExtensionMm) : 3.5 * scale, 0, Math.max(25, 28 * scale));
    const bottomWidth = Math.max(T * 4.5, bodyWidth * 0.84);
    const shoulderHalfW = clamp(
        cfg.sideHorizontalMm != null ? Number(cfg.sideHorizontalMm) : bodyWidth * 0.5,
        Math.max(T * 3.1, bottomWidth * 0.36),
        Math.max(bottomWidth * 0.98, bodyWidth * 0.88)
    );
    const wallShoulderY = clamp(
        cfg.wallShoulderYMm != null ? Number(cfg.wallShoulderYMm) : bodyHeight * 0.393,
        Math.max(T * 2.6, bodyHeight * 0.24),
        Math.max(T * 3.2, bodyHeight - T * 3.4)
    );
    const crestHeight = Math.max(T * 2.6, 8.8 * scale);

    const addBumps = Boolean(cfg.addPressFitBumps);
    const bumpDiameter = clamp(Number(cfg.bumpDiameterMm) || 0.6, 0.05, T * 0.5);
    const bumpRadius = bumpDiameter * 0.5;
    const addKerf = Boolean(cfg.addKerfCompensation);
    const kerfMm = clamp(Number(cfg.kerfMm) || 0.1, -(T * 0.5 - 0.01), T * 0.5 - 0.01);

    const roofFrontOverhang = Math.max(T * 0.9, modelDepth * 0.11);
    const innerDepth = Math.max(T * 2.4, modelDepth - 2 * roofFrontOverhang - 2 * T);
    const wallSpanZ = innerDepth + T;

    const minHorizWallSpan = Math.min(bottomWidth, shoulderHalfW * 2);
    const maxSafeEntranceDia = Math.max(T * 1.8, Math.min(minHorizWallSpan * 0.62, (bodyHeight - T * 2.5) * 0.5) - 2 * T);
    const entranceDia = clamp(cfg.entranceDiaMm != null ? Number(cfg.entranceDiaMm) : 16.0 * scale, Math.max(4, T * 1.4), maxSafeEntranceDia);
    const minEntY = entranceDia * 0.5 + T * 1.25;
    const maxEntY = Math.max(minEntY, bodyHeight * 0.68 - entranceDia * 0.5 - T);
    const entranceY = clamp(cfg.entranceYMm != null ? Number(cfg.entranceYMm) : 18.1 * scale, minEntY, maxEntY);

    const tabW_base = bottomWidth * 0.42;
    const lowerLeftBot = { x: -bottomWidth * 0.5, y: 0 };
    const lowerRightBot = { x: bottomWidth * 0.5, y: 0 };
    const shoulderRight = { x: shoulderHalfW, y: wallShoulderY };
    const shoulderLeft = { x: -shoulderHalfW, y: wallShoulderY };

    const sideWallLen = Math.hypot(shoulderRight.x - lowerRightBot.x, shoulderRight.y - lowerRightBot.y);
    const sideAngleRad = Math.atan2(shoulderRight.x - lowerRightBot.x, shoulderRight.y - lowerRightBot.y);
    const tabW_side = sideWallLen * 0.44;

    const gableRise = bodyHeight - wallShoulderY;
    const roofPitchRad = Math.atan2(gableRise, shoulderHalfW);
    const yAtSpineSide = bodyHeight - T * 0.5 * Math.tan(roofPitchRad);
    const apexHalfSlot = Math.max(T * 1.05, gableRise * 0.22);
    const yApexSlotBot = yAtSpineSide - apexHalfSlot;
    const apexRight = { x: T * 0.5, y: yAtSpineSide };
    const apexLeft = { x: -T * 0.5, y: yAtSpineSide };
    const roofSlopeEdgeLen = Math.hypot(apexRight.x - shoulderRight.x, apexRight.y - shoulderRight.y);
    const tabW_roof = roofSlopeEdgeLen * 0.38;

    const wallOuter = ensureCCW(dedupe([
        ...buildTabbedEdge(lowerLeftBot, lowerRightBot, tabW_base, T, 1, addBumps, bumpRadius),
        ...buildTabbedEdge(lowerRightBot, shoulderRight, tabW_side, T, -1, false, 0),
        ...buildTabbedEdge(shoulderRight, apexRight, tabW_roof, T, 1, addBumps, bumpRadius),
        apexRight, { x: T * 0.5, y: yApexSlotBot }, { x: -T * 0.5, y: yApexSlotBot },
        ...buildTabbedEdge(apexLeft, shoulderLeft, tabW_roof, T, 1, addBumps, bumpRadius),
        ...buildTabbedEdge(shoulderLeft, lowerLeftBot, tabW_side, T, -1, false, 0),
    ]));
    const frontHole = buildEntrance(cfg.entranceStyle, 0, entranceY, entranceDia, true);
    const frameInner = buildEntrance(cfg.entranceStyle, 0, 0, entranceDia, true);
    const frameOuter = buildEntrance(cfg.entranceStyle, 0, 0, entranceDia + T * 2.0, false);

    const baseMargin = Math.max(T * 1.35, bodyWidth * 0.09);
    const baseW = bottomWidth + 2 * baseMargin;
    const baseD = innerDepth + 2 * T + 2 * baseMargin;
    const baseOuter = buildBase(cfg.baseStyle, baseW, baseD);
    const baseHoles = [rectHole(0, -wallSpanZ * 0.5, tabW_base, T), rectHole(0, wallSpanZ * 0.5, tabW_base, T)];

    const hwSide = innerDepth * 0.5, hhSide = sideWallLen * 0.5;
    const sideOuter = ensureCCW(dedupe([
        { x: -hwSide, y: -hhSide },
        ...buildTabbedEdge({ x: hwSide, y: -hhSide }, { x: hwSide, y: hhSide }, tabW_side, T, 1, addBumps, bumpRadius),
        { x: hwSide, y: hhSide },
        ...buildTabbedEdge({ x: -hwSide, y: hhSide }, { x: -hwSide, y: -hhSide }, tabW_side, T, 1, addBumps, bumpRadius),
    ]));

    // Roof panels
    const eaveOverhang = roofExtension;
    const slopeLen = roofSlopeEdgeLen + eaveOverhang;
    const hx = modelDepth * 0.5;
    const eaveY = -slopeLen;
    const amp = Math.min(modelDepth * 0.075, slopeLen * 0.14, 3.8);
    const roofOuterPts: Point[] = [{ x: hx, y: 0 }, { x: -hx, y: 0 }, { x: -hx, y: eaveY }];
    const roofExtraHoles: Point[][] = [];
    const eaveCount = Math.max(4, Math.round(modelDepth / 6.5));
    if (cfg.roofStyle === 'classic') {
        roofOuterPts.push({ x: hx, y: eaveY });
    } else if (cfg.roofStyle === 'sharp_points') {
        for (let i = 0; i < eaveCount; i++) {
            roofOuterPts.push({ x: -hx + ((i + 0.5) / eaveCount) * modelDepth, y: eaveY - amp }, { x: -hx + ((i + 1) / eaveCount) * modelDepth, y: eaveY });
        }
    } else if (cfg.roofStyle === 'semicircles' || cfg.roofStyle === 'perforated_scallops') {
        const r = modelDepth / (eaveCount * 2);
        for (let i = 0; i < eaveCount; i++) {
            const cx = -hx + (i + 0.5) * (modelDepth / eaveCount);
            for (let s = 1; s <= 8; s++) {
                const a = Math.PI + (s / 8) * Math.PI;
                roofOuterPts.push({ x: cx + Math.cos(a) * r, y: eaveY + Math.sin(a) * r });
            }
            if (cfg.roofStyle === 'perforated_scallops' && r > 1.3) {
                roofExtraHoles.push(circlePoints(cx, eaveY - r * 0.35, Math.min(r * 0.32, 1.1), 16, true));
            }
        }
    } else {
        const waves = cfg.roofStyle === 'ribbon_wave' ? Math.max(3, Math.round(eaveCount * 0.6)) : eaveCount + 1;
        for (let i = 1; i <= waves * 10; i++) {
            const u = i / (waves * 10);
            roofOuterPts.push({ x: -hx + u * modelDepth, y: eaveY - (0.5 - 0.5 * Math.cos(u * waves * Math.PI * 2)) * amp * 0.85 });
        }
    }
    const roofOuter = ensureCCW(roofOuterPts);
    const roofHoles = [
        rectHole(-wallSpanZ * 0.5, -roofSlopeEdgeLen * 0.5, T, tabW_roof),
        rectHole(wallSpanZ * 0.5, -roofSlopeEdgeLen * 0.5, T, tabW_roof),
        ...roofExtraHoles,
    ];

    // Upper Ridge Hanger
    const holeR = clamp(1.9 * scale, 1.4, Math.max(2.0, crestHeight * 0.32));
    const yBot = -apexHalfSlot * 2, ySlotTop = -apexHalfSlot;
    const spineTop = crestHeight * 0.42;
    const lugR = Math.max(holeR + Math.max(1.8, T * 0.65), crestHeight * 0.48);
    const lugCY = spineTop + lugR * 0.38;
    const s1L = -wallSpanZ * 0.5 - T * 0.5, s1R = -wallSpanZ * 0.5 + T * 0.5;
    const s2L = wallSpanZ * 0.5 - T * 0.5, s2R = wallSpanZ * 0.5 + T * 0.5;
    const upperPts: Point[] = [
        { x: -hx, y: yBot }, { x: s1L, y: yBot }, { x: s1L, y: ySlotTop }, { x: s1R, y: ySlotTop }, { x: s1R, y: yBot },
        { x: s2L, y: yBot }, { x: s2L, y: ySlotTop }, { x: s2R, y: ySlotTop }, { x: s2R, y: yBot }, { x: hx, y: yBot },
    ];
    for (let i = 0; i <= 44; i++) {
        const x = hx - (i / 44) * modelDepth;
        const ax = Math.abs(x);
        let y = spineTop;
        if (ax <= lugR) y = Math.max(y, lugCY + Math.sqrt(Math.max(0, lugR * lugR - x * x)));
        const wingT = clamp((ax - lugR * 0.7) / Math.max(1, hx - lugR * 0.7), 0, 1);
        if (cfg.upperStyle === 'winged') y = Math.max(y, spineTop + wingT * lugR * 0.65);
        else if (cfg.upperStyle === 'swept_wing') y = Math.max(y, spineTop + Math.sin(wingT * Math.PI) * lugR * 0.55);
        else if (cfg.upperStyle === 'floral_scroll' || cfg.upperStyle === 'baroque_scroll') y = Math.max(y, spineTop + Math.abs(Math.sin(wingT * Math.PI * 3)) * lugR * 0.4);
        else if (cfg.upperStyle === 'ribbon') y = Math.max(y, spineTop + (0.5 + 0.5 * Math.cos(wingT * Math.PI * 2)) * lugR * 0.38);
        upperPts.push({ x, y });
    }
    const upperOuter = ensureCCW(upperPts);
    const upperHoles = [circlePoints(0, lugCY + lugR * 0.12, holeR, 30, true)];

    const sinS = Math.sin(sideAngleRad), cosS = Math.cos(sideAngleRad);
    const sinR = Math.sin(roofPitchRad), cosR = Math.cos(roofPitchRad);
    const rightOuterMid: [number, number, number] = [(bottomWidth * 0.5 + shoulderHalfW) * 0.5, wallShoulderY * 0.5, 0];
    const rightSideZ: [number, number, number] = [cosS, -sinS, 0];
    const leftOuterMid: [number, number, number] = [-(bottomWidth * 0.5 + shoulderHalfW) * 0.5, wallShoulderY * 0.5, 0];
    const leftSideZ: [number, number, number] = [-cosS, -sinS, 0];

    const rawParts: Omit<BirdhousePart, 'sheetOffset'>[] = [
        { id: 'base', name: 'Base Plate', outer: baseOuter, holes: baseHoles, assembled: { pos: [0, 0, 0], basis: [[1, 0, 0], [0, 0, 1], [0, -1, 0]], explodeDir: [0, -1.1, 0] } },
        { id: 'front_wall', name: 'Front Wall', outer: wallOuter, holes: [frontHole], assembled: { pos: [0, 0, wallSpanZ * 0.5 - T * 0.5], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], explodeDir: [0, 0, 1.25] } },
        { id: 'back_wall', name: 'Back Wall', outer: wallOuter, holes: [], assembled: { pos: [0, 0, -wallSpanZ * 0.5 - T * 0.5], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], explodeDir: [0, 0, -1.25] } },
        { id: 'entrance_frame', name: 'Entrance Ring', outer: frameOuter, holes: [frameInner], assembled: { pos: [0, entranceY, wallSpanZ * 0.5 + T * 0.5 + 0.04], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], explodeDir: [0, 0, 2.05] } },
        { id: 'right_side', name: 'Right Wall', outer: sideOuter, holes: [], assembled: { pos: [rightOuterMid[0] - T * rightSideZ[0], rightOuterMid[1] - T * rightSideZ[1], 0], basis: [[0, 0, -1], [sinS, cosS, 0], rightSideZ], explodeDir: [1.15, 0, 0] } },
        { id: 'left_side', name: 'Left Wall', outer: sideOuter, holes: [], assembled: { pos: [leftOuterMid[0] - T * leftSideZ[0], leftOuterMid[1] - T * leftSideZ[1], 0], basis: [[0, 0, 1], [-sinS, cosS, 0], leftSideZ], explodeDir: [-1.15, 0, 0] } },
        { id: 'right_roof', name: 'Right Roof', outer: roofOuter, holes: roofHoles, assembled: { pos: [apexRight.x, apexRight.y, 0], basis: [[0, 0, -1], [-cosR, sinR, 0], [sinR, cosR, 0]], explodeDir: [0.95, 0.95, 0] } },
        { id: 'left_roof', name: 'Left Roof', outer: roofOuter, holes: roofHoles, assembled: { pos: [apexLeft.x, apexLeft.y, 0], basis: [[0, 0, 1], [cosR, sinR, 0], [-sinR, cosR, 0]], explodeDir: [-0.95, 0.95, 0] } },
        { id: 'upper_hanger', name: 'Ridge Hanger', outer: upperOuter, holes: upperHoles, assembled: { pos: [-T * 0.5, yAtSpineSide, 0], basis: [[0, 0, -1], [0, 1, 0], [1, 0, 0]], explodeDir: [0, 1.45, 0] } },
    ];

    // Unfolded Birdhouse Cross-Net 1:1 Layout
    const flatRotById: Record<string, number> = {
        base: 0,
        front_wall: 0,
        back_wall: Math.PI,
        entrance_frame: 0,
        left_side: Math.PI * 0.5,
        right_side: -Math.PI * 0.5,
        left_roof: -Math.PI * 0.5,
        right_roof: Math.PI * 0.5,
        upper_hanger: 0,
    };
    const rot2D = (pt: Point, ang: number): Point => {
        if (!ang) return { x: pt.x, y: pt.y };
        const c = Math.cos(ang), s = Math.sin(ang);
        return { x: pt.x * c - pt.y * s, y: pt.x * s + pt.y * c };
    };
    const getBB = (pts: Point[]) => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        pts.forEach((pt) => {
            if (pt.x < minX) minX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y > maxY) maxY = pt.y;
        });
        return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5 };
    };

    const gap = Math.max(4.5, T * 1.5);
    const rbb: Record<string, ReturnType<typeof getBB>> = Object.fromEntries(
        rawParts.map((p) => {
            const ang = flatRotById[p.id] || 0;
            return [p.id, getBB(p.outer.map((pt) => rot2D(pt, ang)))];
        })
    );

    const netOrigins: Record<string, Point> = {};
    netOrigins.base = { x: -rbb.base.cx, y: -rbb.base.cy };
    const baseHalfW = rbb.base.w * 0.5;
    const baseHalfH = rbb.base.h * 0.5;

    netOrigins.front_wall = { x: -rbb.front_wall.cx, y: baseHalfH + gap - rbb.front_wall.minY };
    const fwCenterY = netOrigins.front_wall.y + rbb.front_wall.cy;
    netOrigins.back_wall = { x: -rbb.back_wall.cx, y: -baseHalfH - gap - rbb.back_wall.maxY };

    netOrigins.left_side = { x: -baseHalfW - gap - rbb.left_side.maxX, y: -rbb.left_side.cy };
    const lsMinX = netOrigins.left_side.x + rbb.left_side.minX;
    netOrigins.left_roof = { x: lsMinX - gap - rbb.left_roof.maxX, y: -rbb.left_roof.cy };

    netOrigins.right_side = { x: baseHalfW + gap - rbb.right_side.minX, y: -rbb.right_side.cy };
    const rsMaxX = netOrigins.right_side.x + rbb.right_side.maxX;
    netOrigins.right_roof = { x: rsMaxX + gap - rbb.right_roof.minX, y: -rbb.right_roof.cy };

    const leftWingTopY = Math.max(baseHalfH, rbb.left_side.h * 0.5, rbb.left_roof.h * 0.5);
    netOrigins.entrance_frame = {
        x: -rbb.front_wall.w * 0.5 - gap - rbb.entrance_frame.maxX,
        y: Math.max(leftWingTopY + gap - rbb.entrance_frame.minY, fwCenterY - rbb.entrance_frame.cy),
    };
    const rightWingTopY = Math.max(baseHalfH, rbb.right_side.h * 0.5, rbb.right_roof.h * 0.5);
    netOrigins.upper_hanger = {
        x: rbb.front_wall.w * 0.5 + gap - rbb.upper_hanger.minX,
        y: Math.max(rightWingTopY + gap - rbb.upper_hanger.minY, fwCenterY - rbb.upper_hanger.cy),
    };

    let netMinX = Infinity, netMinY = Infinity, netMaxX = -Infinity, netMaxY = -Infinity;
    rawParts.forEach((p) => {
        const b = rbb[p.id];
        const o = netOrigins[p.id];
        netMinX = Math.min(netMinX, o.x + b.minX);
        netMinY = Math.min(netMinY, o.y + b.minY);
        netMaxX = Math.max(netMaxX, o.x + b.maxX);
        netMaxY = Math.max(netMaxY, o.y + b.maxY);
    });

    const sheetPad = Math.max(6, T * 2.0);
    const shiftX = -netMinX + sheetPad;
    const shiftY = -netMinY + sheetPad;
    const sheetW = netMaxX - netMinX + sheetPad * 2;
    const sheetH = netMaxY - netMinY + sheetPad * 2;

    const polylines: PolylineEntity[] = [];
    const texts: TextEntity[] = [];
    const parts: BirdhousePart[] = rawParts.map((part) => {
        const rotRad = flatRotById[part.id] || 0;
        const ox = netOrigins[part.id].x + shiftX;
        const oy = netOrigins[part.id].y + shiftY;
        return { ...part, flatRotRad: rotRad, sheetOffset: { x: ox, y: oy } };
    });

    const k = addKerf ? kerfMm : 0;
    const innerHolePaths: string[] = [];
    const outerCutPaths: string[] = [];
    const dxfLines: string[] = [
        '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
        '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '2',
        '0', 'LAYER', '2', 'HOLES', '70', '0', '62', '5', '6', 'CONTINUOUS',
        '0', 'LAYER', '2', 'OUTER_CUT', '70', '0', '62', '1', '6', 'CONTINUOUS',
        '0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
    ];

    const pushDxfPoly = (pts: Point[], layer: string, aci: number) => {
        dxfLines.push('0', 'POLYLINE', '8', layer, '62', String(aci), '66', '1', '70', '1');
        pts.forEach((p) => dxfLines.push('0', 'VERTEX', '8', layer, '10', p.x.toFixed(4), '20', p.y.toFixed(4), '30', '0.0'));
        dxfLines.push('0', 'SEQEND', '8', layer);
    };

    const toPath = (pts: Point[]) => pts.map((p, j) => `${j === 0 ? 'M' : 'L'}${p.x.toFixed(4)} ${p.y.toFixed(4)}`).join(' ') + ' Z';

    parts.forEach((part) => {
        const ox = part.sheetOffset.x;
        const oy = part.sheetOffset.y;
        const rot = part.flatRotRad || 0;
        const rotOuter = (k ? ensureCCW(offsetPoly(ensureCCW(part.outer), k)) : part.outer).map((p) => rot2D(p, rot));
        const rotHoles = part.holes.map((h) =>
            (k ? ensureCW(offsetPoly(ensureCCW(h), -k)) : h).map((p) => rot2D(p, rot))
        );

        const expOuter = rotOuter.map((p) => ({ x: p.x + ox, y: sheetH - (p.y + oy) }));
        const expHoles = rotHoles.map((h) => h.map((p) => ({ x: p.x + ox, y: sheetH - (p.y + oy) })));

        expHoles.forEach((hPts) => {
            polylines.push({ points: [...hPts, hPts[0]], closed: true, layer: 'ENGRAVE' });
            pushDxfPoly(hPts.map((p) => ({ x: p.x, y: sheetH - p.y })), 'HOLES', 5);
            innerHolePaths.push(`    <path fill="none" stroke="#0066FF" stroke-width="0.2" d="${toPath(hPts)}" />`);
        });
        polylines.push({ points: [...expOuter, expOuter[0]], closed: true, layer: 'CUT' });
        pushDxfPoly(expOuter.map((p) => ({ x: p.x, y: sheetH - p.y })), 'OUTER_CUT', 1);
        outerCutPaths.push(`    <path fill="none" stroke="#FF0000" stroke-width="0.22" d="${toPath(expOuter)}" />`);

        const bb = rbb[part.id];
        texts.push({
            x: ox + bb.cx - part.name.length * 0.65,
            y: sheetH - (oy + bb.minY - 2.4),
            text: part.name,
            height: 2.2,
            layer: 'ENGRAVE',
        });
    });

    dxfLines.push('0', 'ENDSEC', '0', 'EOF');

    const svgString = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${sheetW.toFixed(3)}mm" height="${sheetH.toFixed(3)}mm" viewBox="0 0 ${sheetW.toFixed(3)} ${sheetH.toFixed(3)}" shape-rendering="geometricPrecision">
  <!-- 0Machine Parametric 3D Birdhouse Ornament Cutting Plan -->
  <g id="INNER_CUTS_01" inkscape:label="C01 - Inner Slots and Holes" fill="none" stroke="#0066FF" stroke-width="0.2" stroke-linecap="round" stroke-linejoin="round">
${innerHolePaths.join('\n')}
  </g>
  <g id="OUTER_CUTS_02" inkscape:label="C02 - Outer Cut Perimeters" fill="none" stroke="#FF0000" stroke-width="0.22" stroke-linecap="round" stroke-linejoin="round">
${outerCutPaths.join('\n')}
  </g>
</svg>`;

    const partById = Object.fromEntries(rawParts.map((p) => [p.id, p]));
    const toWorldPt = (partId: string, lx: number, ly: number, lz: number): [number, number, number] => {
        const p = partById[partId];
        const [ox, oy, oz] = p.assembled.pos;
        const [bx, by, bz] = p.assembled.basis;
        return [
            Number((ox + lx * bx[0] + ly * by[0] + lz * bz[0]).toFixed(3)),
            Number((oy + lx * bx[1] + ly * by[1] + lz * bz[1]).toFixed(3)),
            Number((oz + lx * bx[2] + ly * by[2] + lz * bz[2]).toFixed(3)),
        ];
    };

    const handles3D: BirdhouseHandle3D[] = [
        { id: 'upper_slot_height', icon: 'vertical', label: `Upper slot height: height ${upperSlotHeight.toFixed(1)} mm`, worldPos: toWorldPt('left_roof', wallSpanZ * 0.24, -roofSlopeEdgeLen * 0.16, T + 0.4) },
        { id: 'model_depth', icon: 'horizontal', label: `Model depth: depth ${modelDepth.toFixed(1)} mm`, worldPos: toWorldPt('left_roof', 0, -roofSlopeEdgeLen * 0.52, T + 0.4) },
        { id: 'body_width', icon: 'horizontal', label: `Body width: width ${bodyWidth.toFixed(1)} mm`, worldPos: toWorldPt('front_wall', -(bottomWidth * 0.5 + shoulderHalfW) * 0.5 + T + Math.max(3.2, bottomWidth * 0.09), wallShoulderY * 0.45, T + 0.4) },
        { id: 'entrance', icon: 'target', label: `Entrance: diameter ${entranceDia.toFixed(1)} mm · height ${entranceY.toFixed(1)} mm`, worldPos: toWorldPt('entrance_frame', 0, 0, T + 0.4) },
        { id: 'side_angle', icon: 'move', label: `Side angle: horizontal ${shoulderHalfW.toFixed(1)} mm · vertical ${wallShoulderY.toFixed(1)} mm`, worldPos: toWorldPt('front_wall', shoulderHalfW * 0.6, wallShoulderY * 0.96, T + 0.4) },
        { id: 'roof_extension', icon: 'vertical', label: `Roof extension: overhang ${roofExtension.toFixed(1)} mm`, worldPos: toWorldPt('right_roof', -wallSpanZ * 0.46, -slopeLen + Math.min(2.0, slopeLen * 0.08), T * 0.6) },
    ];

    return {
        lines: [],
        polylines,
        texts,
        width: sheetW,
        height: sheetH,
        svgString,
        dxfString: dxfLines.join('\n'),
        parts,
        handles3D,
        summary: {
            T,
            minSizeMm,
            bodyWidthMm: Number(bodyWidth.toFixed(1)),
            modelDepthMm: Number(modelDepth.toFixed(1)),
            upperSlotHeightMm: Number(upperSlotHeight.toFixed(1)),
            roofExtensionMm: Number(roofExtension.toFixed(1)),
            sideHorizontalMm: Number(shoulderHalfW.toFixed(1)),
            wallShoulderYMm: Number(wallShoulderY.toFixed(1)),
            entranceDiaMm: Number(entranceDia.toFixed(1)),
            entranceYMm: Number(entranceY.toFixed(1)),
            totalHeightMm: Number((yAtSpineSide + apexHalfSlot + crestHeight + T).toFixed(1)),
            totalWidthMm: Number(Math.max(baseW, shoulderHalfW * 2 + 2 * Math.cos(roofPitchRad) * eaveOverhang + 2 * Math.sin(roofPitchRad) * T).toFixed(1)),
            totalDepthMm: Number(Math.max(modelDepth, baseD).toFixed(1)),
        },
    };
}

/**
 * Renders an interactive shaded isometric 3D SVG projection of all 9 assembled/exploded parts
 * with zero WebGL bundle weight for React Native Web.
 */
export function renderBirdhouseIsometricSvg(result: BirdhouseCadResult, yawDeg = -32, explodePct = 0): string {
    const yaw = (yawDeg * Math.PI) / 180;
    const pitch = (24 * Math.PI) / 180;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);

    const T = result.summary.T;
    const expDist = (explodePct / 100) * Math.max(18, result.summary.totalHeightMm * 0.42);

    const project = (wx: number, wy: number, wz: number) => {
        const rx = wx * cy + wz * sy;
        const rz = -wx * sy + wz * cy;
        const sx = rx;
        const sy2 = -wy * cp + rz * sp;
        const depth = wy * sp + rz * cp;
        return { x: sx, y: sy2, depth };
    };

    const faces: { pts: { x: number; y: number }[]; depth: number; fill: string; stroke: string; holePaths?: string }[] = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    result.parts.forEach((part) => {
        const [bx, by, bz] = part.assembled.basis;
        const [ox, oy, oz] = part.assembled.pos;
        const [ex, ey, ez] = part.assembled.explodeDir;
        const px = ox + ex * expDist;
        const py = oy + ey * expDist;
        const pz = oz + ez * expDist;

        const toWorld = (lx: number, ly: number, lz: number) =>
            project(
                px + lx * bx[0] + ly * by[0] + lz * bz[0],
                py + lx * bx[1] + ly * by[1] + lz * bz[1],
                pz + lx * bx[2] + ly * by[2] + lz * bz[2]
            );

        const frontPts = part.outer.map((p) => toWorld(p.x, p.y, T));
        const backPts = part.outer.map((p) => toWorld(p.x, p.y, 0));

        [...frontPts, ...backPts].forEach((pt) => {
            if (pt.x < minX) minX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y > maxY) maxY = pt.y;
        });

        // Laser-charred side quads
        for (let i = 0; i < frontPts.length; i++) {
            const j = (i + 1) % frontPts.length;
            const q = [backPts[i], backPts[j], frontPts[j], frontPts[i]];
            const avgD = (q[0].depth + q[1].depth + q[2].depth + q[3].depth) * 0.25;
            faces.push({ pts: q, depth: avgD, fill: '#3B2110', stroke: '#241308' });
        }

        const buildHoleSubpaths = (lz: number) =>
            part.holes
                .map((h) => {
                    const hp = h.map((pt) => toWorld(pt.x, pt.y, lz));
                    return hp.map((pt, k) => `${k === 0 ? 'M' : 'L'}${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`).join(' ') + ' Z';
                })
                .join(' ');

        const backD = backPts.reduce((s, p) => s + p.depth, 0) / backPts.length;
        const frontD = frontPts.reduce((s, p) => s + p.depth, 0) / frontPts.length;
        faces.push({ pts: backPts, depth: backD, fill: '#C8C3B8', stroke: '#2B1708', holePaths: buildHoleSubpaths(0) });
        faces.push({ pts: frontPts, depth: frontD, fill: '#DEDAD2', stroke: '#2B1708', holePaths: buildHoleSubpaths(T) });
    });

    faces.sort((a, b) => a.depth - b.depth);
    const pad = 12;
    const vbX = (minX - pad).toFixed(1);
    const vbY = (minY - pad).toFixed(1);
    const vbW = Math.max(40, maxX - minX + pad * 2).toFixed(1);
    const vbH = Math.max(40, maxY - minY + pad * 2).toFixed(1);

    const svgFaces = faces
        .map((f) => {
            const outerD = f.pts.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ') + ' Z';
            const fullD = f.holePaths ? `${outerD} ${f.holePaths}` : outerD;
            return `<path d="${fullD}" fill="${f.fill}" fill-rule="evenodd" stroke="${f.stroke}" stroke-width="0.28" stroke-linejoin="round"/>`;
        })
        .join('\n');

    const gizmoNodes = explodePct === 0
        ? result.handles3D.map((h) => {
            const p = project(h.worldPos[0], h.worldPos[1], h.worldPos[2]);
            const glyph = h.icon === 'horizontal' ? '↔' : h.icon === 'vertical' ? '↕' : h.icon === 'move' ? '✥' : '◎';
            return `<g transform="translate(${p.x.toFixed(2)}, ${p.y.toFixed(2)})">
              <title>${h.label}</title>
              <circle r="4.6" fill="none" stroke="#B1FA63" stroke-width="0.32" stroke-dasharray="0.9 0.9" opacity="0.82"/>
              <circle r="3.3" fill="#B1FA63" stroke="#FFFFFF" stroke-width="0.55"/>
              <text x="0" y="1.05" text-anchor="middle" font-size="3.1" font-weight="800" fill="#0B1306" font-family="sans-serif">${glyph}</text>
            </g>`;
        }).join('\n')
        : '';

    return `<svg viewBox="${vbX} ${vbY} ${vbW} ${vbH}" style="width: 100%; max-height: 440px; background: #0E1014; border-radius: 8px; border: 1px solid rgba(255,255,255,0.06);">\n${svgFaces}\n${gizmoNodes}\n</svg>`;
}
