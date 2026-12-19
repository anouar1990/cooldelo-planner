export type FreeToolCategory = 'CAD' | 'Vector' | 'Engrave' | 'Maker';

export type FreeToolIconName =
    | 'box'
    | 'home'
    | 'grid'
    | 'layers'
    | 'image'
    | 'cpu'
    | 'circle-dot'
    | 'mountain'
    | 'puzzle'
    | 'grid-2x2';

export interface FreeWorkshopTool {
    slug: string;
    label: string;
    title: string;
    category: FreeToolCategory;
    icon: FreeToolIconName;
}

export const FREE_WORKSHOP_TOOLS: FreeWorkshopTool[] = [
    {
        slug: 'box-generator',
        label: 'Box Generator',
        title: 'Finger-Joint Box Generator',
        category: 'CAD',
        icon: 'box',
    },
    {
        slug: 'birdhouse-generator',
        label: '3D Birdhouse',
        title: '3D Birdhouse Ornament Generator',
        category: 'CAD',
        icon: 'home',
    },
    {
        slug: 'test-matrix',
        label: 'Test Matrix',
        title: 'Power & Speed Test Matrix',
        category: 'CAD',
        icon: 'grid',
    },
    {
        slug: 'living-hinge',
        label: 'Living Hinge',
        title: 'Living Hinge Generator',
        category: 'CAD',
        icon: 'layers',
    },
    {
        slug: 'photo-to-svg',
        label: 'Photo to SVG',
        title: 'Photo to Laser SVG Converter',
        category: 'Vector',
        icon: 'image',
    },
    {
        slug: 'image-to-dxf',
        label: 'Image to DXF',
        title: 'Image to CAD DXF Converter',
        category: 'Vector',
        icon: 'cpu',
    },
    {
        slug: 'halftone-generator',
        label: 'Halftone Studio',
        title: 'Laser Halftone Generator',
        category: 'Engrave',
        icon: 'circle-dot',
    },
    {
        slug: 'depth-map',
        label: 'Depth Map 3D',
        title: 'Depth Map & 3D Relief Converter',
        category: 'Engrave',
        icon: 'mountain',
    },
    {
        slug: 'puzzle-maker',
        label: 'Jigsaw Puzzle',
        title: 'Jigsaw Puzzle Maker',
        category: 'Maker',
        icon: 'puzzle',
    },
    {
        slug: 'family-crossword',
        label: 'Family Crossword',
        title: 'Family Crossword Generator',
        category: 'Maker',
        icon: 'grid-2x2',
    },
];

export const DEFAULT_FREE_TOOL_SLUG = 'box-generator';

const VALID_FREE_TOOL_SLUGS = new Set(FREE_WORKSHOP_TOOLS.map((t) => t.slug));

export function getFreeToolBySlug(slug?: string | null): FreeWorkshopTool {
    const safeSlug = typeof slug === 'string' && VALID_FREE_TOOL_SLUGS.has(slug)
        ? slug
        : DEFAULT_FREE_TOOL_SLUG;
    return FREE_WORKSHOP_TOOLS.find((t) => t.slug === safeSlug) || FREE_WORKSHOP_TOOLS[0];
}

export function resolveFreeToolsBaseUrl(): string {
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

export function buildFreeToolUrl(slug: string, embed = true): string {
    const safeSlug = VALID_FREE_TOOL_SLUGS.has(slug) ? slug : DEFAULT_FREE_TOOL_SLUG;
    const base = resolveFreeToolsBaseUrl();
    return `${base}/tools/${safeSlug}${embed ? '?embed=1' : ''}`;
}
