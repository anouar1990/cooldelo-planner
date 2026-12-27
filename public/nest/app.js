/**
 * 0machine Auto-Nesting UI & Canvas Controller
 */

document.addEventListener('DOMContentLoaded', () => {
    // Detect embedded mode inside app.0machine.com/Nesting Estimator
    try {
        const initParams = new URLSearchParams(window.location.search);
        if (initParams.get('embed') === '1') {
            document.body.classList.add('is-embedded');
        }
        const fullscreenBtn = document.getElementById('openFullscreenNestBtn');
        if (fullscreenBtn) {
            fullscreenBtn.addEventListener('click', () => {
                const nextUrl = new URL(window.location.href);
                nextUrl.searchParams.delete('embed');
                window.open(nextUrl.pathname + nextUrl.search, '_blank');
            });
        }
    } catch (e) {
        // Ignore URL parsing issues
    }

    // Canvas setup
    const canvas = document.getElementById('nestCanvas');
    const ctx = canvas.getContext('2d');
    const container = document.getElementById('canvasContainer');

    // Workspace & Canvas State
    let zoom = 0.85;
    let panX = 40;
    let panY = 40;
    let activeTool = 'select'; // 'select' | 'pan'
    let selectedSheetPlacementIndex = -1; // Index in nester.bestResult.sheets[currentSheetIndex].placements
    let isDraggingPart = false;
    let isPanning = false;
    let dragStartSheetPt = { x: 0, y: 0 };
    let hasCollision = false;
    let startX = 0, startY = 0;
    let partSearchQuery = '';

    // Initialize Nester
    const nester = new Nester({
        sheetWidth: 1000,
        sheetHeight: 600,
        spacing: 4,
        margin: 8,
        rotations: 4,
        maxGenerations: 50
    });
    window.nester = nester;

    // Disciplined CAD drafting palette anchored to 0Machine neutrals, #FE7733, and #B1FA63
    const colorPalette = [
        '#FE7733', '#B1FA63', '#D4D4D8', '#F59E0B',
        '#60A5FA', '#FB923C', '#34D399', '#A1A1AA'
    ];

    // Presets library: Industrial parts for CNC/Laser/Plasma
    const presetParts = [
        {
            name: 'Gantry Frame (Cutout)',
            polygon: [
                { x: 0, y: 0 }, { x: 260, y: 0 }, { x: 260, y: 190 }, { x: 0, y: 190 }
            ],
            holes: [
                [
                    { x: 45, y: 35 }, { x: 215, y: 35 }, { x: 215, y: 155 }, { x: 45, y: 155 }
                ]
            ],
            quantity: 2,
            color: '#D4D4D8'
        },
        {
            name: 'Mount Flange (Hollow)',
            polygon: [
                { x: 45, y: 0 }, { x: 135, y: 0 }, { x: 180, y: 45 },
                { x: 180, y: 135 }, { x: 135, y: 180 }, { x: 45, y: 180 },
                { x: 0, y: 135 }, { x: 0, y: 45 }
            ],
            holes: [
                [
                    { x: 45, y: 45 }, { x: 135, y: 45 }, { x: 135, y: 135 }, { x: 45, y: 135 }
                ]
            ],
            quantity: 2,
            color: '#F59E0B'
        },
        {
            name: 'L-Bracket 90-Deg',
            polygon: [
                { x: 0, y: 0 }, { x: 140, y: 0 }, { x: 140, y: 40 },
                { x: 45, y: 40 }, { x: 45, y: 140 }, { x: 0, y: 140 }
            ],
            quantity: 4,
            color: '#FE7733'
        },
        {
            name: 'Gusset Plate',
            polygon: [
                { x: 0, y: 0 }, { x: 110, y: 0 }, { x: 110, y: 50 },
                { x: 50, y: 110 }, { x: 0, y: 110 }
            ],
            quantity: 4,
            color: '#FB923C'
        },
        {
            name: 'Hex Flange',
            polygon: [
                { x: 40, y: 0 }, { x: 80, y: 0 }, { x: 120, y: 35 },
                { x: 100, y: 80 }, { x: 20, y: 80 }, { x: 0, y: 35 }
            ],
            quantity: 4,
            color: '#B1FA63'
        },
        {
            name: 'Motor Mount',
            polygon: [
                { x: 0, y: 25 }, { x: 30, y: 25 }, { x: 30, y: 0 },
                { x: 90, y: 0 }, { x: 90, y: 25 }, { x: 120, y: 25 },
                { x: 120, y: 85 }, { x: 0, y: 85 }
            ],
            quantity: 4,
            color: '#60A5FA'
        },
        {
            name: 'Cam Arm',
            polygon: [
                { x: 0, y: 15 }, { x: 35, y: 0 }, { x: 150, y: 10 },
                { x: 165, y: 35 }, { x: 135, y: 55 }, { x: 25, y: 45 }
            ],
            quantity: 4,
            color: '#34D399'
        }
    ];

    // Load presets initially
    presetParts.forEach(p => nester.addPart(p));

    // Starter 25-part limit & plan entitlement enforcement (resolved from Supabase user_settings)
    const STARTER_MAX_PARTS = 25;
    const PRODUCTION_SUPABASE_REF = 'kfydsuuelaxaffntdjxh';
    const runtimeCfg = (typeof window !== 'undefined' && window.__OMACHINE_RUNTIME_CONFIG__) || {};
    const runtimeHost = (typeof window !== 'undefined' && window.location && window.location.hostname || '').toLowerCase();
    const isStagingNestRuntime =
        runtimeCfg.appEnv === 'staging' ||
        runtimeCfg.appEnv === 'preview' ||
        runtimeHost.endsWith('.vercel.app') ||
        runtimeHost.startsWith('staging.') ||
        runtimeHost.startsWith('app-staging.') ||
        runtimeHost.startsWith('staging-');

    const configuredSupabaseUrl = typeof runtimeCfg.supabaseUrl === 'string' ? runtimeCfg.supabaseUrl.trim() : '';
    const configuredSupabaseAnonKey = typeof runtimeCfg.supabaseAnonKey === 'string' ? runtimeCfg.supabaseAnonKey.trim() : '';
    if (isStagingNestRuntime) {
        if (!configuredSupabaseUrl || configuredSupabaseUrl.includes(PRODUCTION_SUPABASE_REF)) {
            throw new Error('Staging isolation error: /nest cannot use production Supabase in staging/preview.');
        }
        if (!configuredSupabaseAnonKey) {
            throw new Error('Staging isolation error: /nest requires staging supabaseAnonKey.');
        }
    }
    const SUPABASE_REST_URL = configuredSupabaseUrl || 'https://kfydsuuelaxaffntdjxh.supabase.co';
    const SUPABASE_PUBLIC_ANON_KEY = configuredSupabaseAnonKey || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtmeWRzdXVlbGF4YWZmbnRkanhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI1NDM1NDQsImV4cCI6MjA4ODExOTU0NH0._hb_RTEmoUevs3fjlv3IaZksZo7Ho3AdIdprYA1OaGQ';
    let nestingEntitlement = {
        plan: 'free',
        maxParts: 0,
        loaded: false,
    };

    function getTotalPartsCount() {
        return nester.parts.reduce((sum, part) => {
            const q = Number.isInteger(part.quantity) && part.quantity > 0 ? part.quantity : 0;
            return sum + q;
        }, 0);
    }

    function showPlanLimitNotice(message) {
        let banner = document.getElementById('planLimitNoticeBanner');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'planLimitNoticeBanner';
            banner.style.cssText = [
                'position:fixed',
                'top:14px',
                'left:50%',
                'transform:translateX(-50%)',
                'z-index:9999',
                'max-width:560px',
                'width:calc(100% - 32px)',
                'background:#1E1410',
                'border:1px solid #FE7733',
                'color:#FFFCE1',
                'border-radius:12px',
                'padding:12px 16px',
                'display:flex',
                'align-items:center',
                'justify-content:space-between',
                'gap:12px',
                'box-shadow:0 12px 32px rgba(0,0,0,0.55)',
                'font-size:13px',
                'font-weight:600',
            ].join(';');
            document.body.appendChild(banner);
        }
        banner.innerHTML = '';
        const textSpan = document.createElement('span');
        textSpan.textContent = message;
        const actions = document.createElement('div');
        actions.style.cssText = 'display:flex;align-items:center;gap:8px;flex-shrink:0;';
        const upgradeLink = document.createElement('a');
        upgradeLink.href = '/paywall';
        upgradeLink.textContent = 'Upgrade';
        upgradeLink.style.cssText = 'background:#FE7733;color:#111317;padding:6px 12px;border-radius:8px;text-decoration:none;font-weight:800;font-size:12px;';
        const dismissBtn = document.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.textContent = '×';
        dismissBtn.style.cssText = 'background:transparent;border:none;color:#94A3B8;font-size:18px;cursor:pointer;line-height:1;';
        dismissBtn.addEventListener('click', () => { banner.style.display = 'none'; });
        actions.appendChild(upgradeLink);
        actions.appendChild(dismissBtn);
        banner.appendChild(textSpan);
        banner.appendChild(actions);
        banner.style.display = 'flex';
    }

    function canAddPartsToNest(additionalQty) {
        if (!Number.isInteger(additionalQty) || additionalQty < 1) {
            showPlanLimitNotice('Invalid part quantity detected. Quantity must be a whole number of at least 1.');
            return false;
        }
        if (!nestingEntitlement.loaded) {
            return true;
        }
        if (nestingEntitlement.plan === 'free') {
            showPlanLimitNotice('True-Shape Sheet Nesting requires Starter ($9/mo, up to 25 parts) or Workshop Pro ($19/mo, unlimited).');
            return false;
        }
        const nextTotal = getTotalPartsCount() + additionalQty;
        if (nestingEntitlement.plan === 'starter' && nextTotal > STARTER_MAX_PARTS) {
            showPlanLimitNotice(`Starter plan supports up to ${STARTER_MAX_PARTS} parts per nest (would be ${nextTotal}). Reduce parts or upgrade to Workshop Pro ($19/mo) for unlimited nesting.`);
            return false;
        }
        return true;
    }

    async function resolveNestingEntitlement() {
        const host = window.location.hostname;
        const isLocalhost = host === 'localhost' || host === '127.0.0.1';
        const { userId, userEmail, accessToken } = getLoggedSessionInfo();

        if (!userId || !accessToken) {
            nestingEntitlement = isLocalhost
                ? { plan: 'pro', maxParts: Infinity, loaded: true }
                : { plan: 'free', maxParts: 0, loaded: true };
            return nestingEntitlement;
        }

        const normalizedEmail = (userEmail || '').toLowerCase();
        if (
            normalizedEmail.endsWith('@0machine.com') ||
            normalizedEmail.endsWith('@cooldelo.com') ||
            normalizedEmail === 'anouarkharbache@gmail.com' ||
            normalizedEmail === 'cooldelodxf@gmail.com' ||
            normalizedEmail === 'jocasisto@gmail.com' ||
            normalizedEmail === 'anwarreal120@gmail.com'
        ) {
            nestingEntitlement = { plan: 'pro', maxParts: Infinity, loaded: true };
            return nestingEntitlement;
        }

        try {
            const url = `${SUPABASE_REST_URL}/rest/v1/user_settings?user_id=eq.${encodeURIComponent(userId)}&select=plan,subscription_status,current_period_end`;
            const res = await fetch(url, {
                headers: {
                    apikey: SUPABASE_PUBLIC_ANON_KEY,
                    Authorization: `Bearer ${accessToken}`,
                },
            });
            if (res.ok) {
                const rows = await res.json();
                const row = Array.isArray(rows) ? rows[0] : null;
                const status = row?.subscription_status || 'free';
                const periodEndMs = row?.current_period_end ? Date.parse(row.current_period_end) : NaN;
                const isExpired = Number.isFinite(periodEndMs) && periodEndMs <= Date.now();
                const isEntitled = (status === 'active' || status === 'trialing') && !isExpired;
                const resolvedPlan = isEntitled
                    ? (row?.plan === 'starter' ? 'starter' : 'pro')
                    : 'free';
                nestingEntitlement = {
                    plan: resolvedPlan,
                    maxParts: resolvedPlan === 'pro' ? Infinity : resolvedPlan === 'starter' ? STARTER_MAX_PARTS : 0,
                    loaded: true,
                };
            } else {
                nestingEntitlement = { plan: 'free', maxParts: 0, loaded: true };
            }
        } catch (err) {
            nestingEntitlement = isLocalhost
                ? { plan: 'pro', maxParts: Infinity, loaded: true }
                : { plan: 'free', maxParts: 0, loaded: true };
        }

        // Enforce Starter 25-part cap retroactively if URL params loaded >25 parts before auth resolved
        if (nestingEntitlement.plan === 'starter' && getTotalPartsCount() > STARTER_MAX_PARTS) {
            let remaining = STARTER_MAX_PARTS;
            nester.parts.forEach((p) => {
                const keep = Math.min(Math.max(0, p.quantity || 0), remaining);
                p.quantity = keep;
                remaining -= keep;
            });
            nester.parts = nester.parts.filter((p) => (p.quantity || 0) > 0);
            renderPartsList();
            if (typeof repackLayoutInstant === 'function') repackLayoutInstant();
            showPlanLimitNotice(`Starter plan supports up to ${STARTER_MAX_PARTS} parts per nest. Loaded parts were capped at ${STARTER_MAX_PARTS}.`);
        }

        renderPartsList();
        return nestingEntitlement;
    }

    const entitlementPromise = resolveNestingEntitlement();

    // UI Elements
    const partsListEl = document.getElementById('partsList');
    const startBtn = document.getElementById('startBtn');
    const stopBtn = document.getElementById('stopBtn');
    const resetBtn = document.getElementById('resetBtn');
    const exportBtn = document.getElementById('exportBtn');
    const exportDxfBtn = document.getElementById('exportDxfBtn');
    const statusPill = document.getElementById('statusPill');
    const statusText = document.getElementById('statusText');

    // Toolbar Tools & View Controls
    const toolSelectBtn = document.getElementById('toolSelectBtn');
    const toolPanBtn = document.getElementById('toolPanBtn');
    const fitSheetBtn = document.getElementById('fitSheetBtn');
    const zoomInBtn = document.getElementById('zoomInBtn');
    const zoomOutBtn = document.getElementById('zoomOutBtn');
    const toolbarPartActions = document.getElementById('toolbarPartActions');
    const toolbarRotateBtn = document.getElementById('toolbarRotateBtn');
    const toolbarDeleteBtn = document.getElementById('toolbarDeleteBtn');

    // Left Sidebar Elements
    const addDesignBtn = document.getElementById('addDesignBtn');
    const designsCountBadge = document.getElementById('designsCountBadge');
    const totalItemsSummary = document.getElementById('totalItemsSummary');
    const partSearchInput = document.getElementById('partSearchInput');
    const clearSearchBtn = document.getElementById('clearSearchBtn');
    const emptyPartsState = document.getElementById('emptyPartsState');

    // Right Sidebar Inspector Elements
    const sheetInspectorMode = document.getElementById('sheetInspectorMode');
    const partInspectorMode = document.getElementById('partInspectorMode');
    const deselectPartBtn = document.getElementById('deselectPartBtn');
    const deselectPartBottomBtn = document.getElementById('deselectPartBottomBtn');
    const inspectorTitleText = document.getElementById('inspectorTitleText');

    // Inspector Part Elements
    const selectedPartName = document.getElementById('selectedPartName');
    const selectedPartDims = document.getElementById('selectedPartDims');
    const selectedPartX = document.getElementById('selectedPartX');
    const selectedPartY = document.getElementById('selectedPartY');
    const selectedPartRotationVal = document.getElementById('selectedPartRotationVal');
    const selectedPartLockToggle = document.getElementById('selectedPartLockToggle');
    const inspectorPartPreview = document.getElementById('inspectorPartPreview');
    const rotatePartBtn = document.getElementById('rotatePartBtn');
    const deletePartFromSheetBtn = document.getElementById('deletePartFromSheetBtn');

    // Controls
    const sheetWidthInput = document.getElementById('sheetWidth');
    const sheetHeightInput = document.getElementById('sheetHeight');
    const spacingSlider = document.getElementById('spacingSlider');
    const spacingVal = document.getElementById('spacingVal');
    const marginSlider = document.getElementById('marginSlider');
    const marginVal = document.getElementById('marginVal');
    const rotationsSelect = document.getElementById('rotationsSelect');
    const useHolesToggle = document.getElementById('useHolesToggle');
    const commonLineToggle = document.getElementById('commonLineToggle');

    // Cost Calculator & Quote Elements (Always USD $)
    const costCalc = new CostCalculator();
    const materialSelect = document.getElementById('materialSelect');
    const thicknessSelect = document.getElementById('thicknessSelect');
    const devisSavingsPill = document.getElementById('devisSavingsPill');
    const devisTotalMAD = document.getElementById('devisTotalMAD');
    const devisUnitPart = document.getElementById('devisUnitPart');
    const printDevisBtn = document.getElementById('printDevisBtn');
    const activeCurrency = 'USD';

    // HUD Elements
    const hudEfficiency = document.getElementById('hudEfficiency');
    const hudPlaced = document.getElementById('hudPlaced');
    const hudSharedCut = document.getElementById('hudSharedCut');
    const hudSheetCount = document.getElementById('hudSheetCount');
    const hudSheetDisplay = document.getElementById('hudSheetDisplay');
    const prevSheetBtn = document.getElementById('prevSheetBtn');
    const nextSheetBtn = document.getElementById('nextSheetBtn');
    let currentSheetIndex = 0;

    // Convert Screen (Client) coordinates to Sheet coordinates (mm)
    function screenToSheet(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        return {
            x: (clientX - rect.left - panX) / zoom,
            y: (clientY - rect.top - panY) / zoom
        };
    }

    // Auto fit sheet into canvas viewport (leaving clearance for mm callouts)
    function fitToView() {
        const sw = nester.config.sheetWidth;
        const sh = nester.config.sheetHeight;
        const padLeft = 72;
        const padRight = 36;
        const padTop = 44;
        const padBottom = 48;
        const availableW = canvas.width - (padLeft + padRight);
        const availableH = canvas.height - (padTop + padBottom);
        if (availableW <= 0 || availableH <= 0) return;
        zoom = Math.min(availableW / sw, availableH / sh, 1.4);
        panX = padLeft + (availableW - sw * zoom) / 2;
        panY = padTop + (availableH - sh * zoom) / 2;
        draw();
    }

    function getPlacementDimensions(p) {
        if (p && p.bounds) {
            const bw = Number.isFinite(p.bounds.width) ? p.bounds.width : (p.bounds.maxX - p.bounds.minX);
            const bh = Number.isFinite(p.bounds.height) ? p.bounds.height : (p.bounds.maxY - p.bounds.minY);
            if (Number.isFinite(bw) && Number.isFinite(bh)) {
                return { width: bw, height: bh };
            }
        }
        if (p && Array.isArray(p.polygon) && p.polygon.length > 0) {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const pt of p.polygon) {
                if (pt.x < minX) minX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y > maxY) maxY = pt.y;
            }
            return { width: maxX - minX, height: maxY - minY };
        }
        return { width: 0, height: 0 };
    }

    function updateSheetPagination() {
        const totalSheets = (nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets.length) || 1;
        if (currentSheetIndex >= totalSheets) {
            currentSheetIndex = Math.max(0, totalSheets - 1);
        }
        if (currentSheetIndex < 0) {
            currentSheetIndex = 0;
        }
        if (hudSheetDisplay) {
            hudSheetDisplay.textContent = `${currentSheetIndex + 1} / ${totalSheets}`;
        }
        if (hudSheetCount) {
            hudSheetCount.textContent = `${totalSheets}`;
        }
        if (prevSheetBtn) {
            prevSheetBtn.disabled = currentSheetIndex <= 0;
        }
        if (nextSheetBtn) {
            nextSheetBtn.disabled = currentSheetIndex >= totalSheets - 1;
        }
    }

    // Render Contextual Right Inspector (Sheet Settings vs Selected Part)
    function renderInspector() {
        const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];
        const p = (sheet && sheet.placements && selectedSheetPlacementIndex >= 0 && selectedSheetPlacementIndex < sheet.placements.length)
            ? sheet.placements[selectedSheetPlacementIndex]
            : null;

        if (p) {
            // Mode B: Part Inspector
            if (sheetInspectorMode) sheetInspectorMode.style.display = 'none';
            if (partInspectorMode) partInspectorMode.style.display = 'flex';
            if (deselectPartBtn) deselectPartBtn.style.display = 'block';
            if (inspectorTitleText) inspectorTitleText.textContent = 'Selected Design';
            if (toolbarPartActions) {
                toolbarPartActions.style.opacity = '1';
                toolbarPartActions.style.pointerEvents = 'auto';
            }

            if (selectedPartName) selectedPartName.value = p.name || 'Design';
            const dims = getPlacementDimensions(p);
            const w = Math.round(dims.width);
            const h = Math.round(dims.height);
            if (selectedPartDims) selectedPartDims.textContent = `${w} × ${h} mm`;
            if (selectedPartX) {
                selectedPartX.value = Math.round(p.x);
                selectedPartX.disabled = !!p.locked;
            }
            if (selectedPartY) {
                selectedPartY.value = Math.round(p.y);
                selectedPartY.disabled = !!p.locked;
            }
            if (selectedPartRotationVal) selectedPartRotationVal.textContent = `${Math.round(p.rotation || 0)}°`;
            if (selectedPartLockToggle) selectedPartLockToggle.checked = !!p.locked;
            if (rotatePartBtn) rotatePartBtn.disabled = !!p.locked;
            if (toolbarRotateBtn) toolbarRotateBtn.disabled = !!p.locked;

            // Highlight rotation button
            const curRot = Math.round(p.rotation || 0) % 360;
            document.querySelectorAll('.rot-quick-btn').forEach(btn => {
                const deg = parseInt(btn.dataset.deg);
                btn.classList.toggle('active', deg === curRot);
                btn.disabled = !!p.locked;
            });

            // Mini SVG Preview in Inspector (safe DOM nodes, zero innerHTML interpolation)
            if (inspectorPartPreview && p.polygon && p.polygon.length > 2) {
                const minX = p.bounds ? p.bounds.minX : 0;
                const minY = p.bounds ? p.bounds.minY : 0;
                const pw = Math.max(1, Number(p.bounds ? p.bounds.width : 50) || 50);
                const ph = Math.max(1, Number(p.bounds ? p.bounds.height : 50) || 50);
                const safeColor = /^#[0-9a-fA-F]{3,8}$|^rgba?\([0-9.,\s%]+\)$/.test(String(p.color || ''))
                    ? p.color
                    : '#FE7733';
                const svgNs = 'http://www.w3.org/2000/svg';
                const svgEl = document.createElementNS(svgNs, 'svg');
                svgEl.setAttribute('width', '44');
                svgEl.setAttribute('height', '44');
                svgEl.setAttribute('viewBox', `0 0 ${pw} ${ph}`);
                const polyEl = document.createElementNS(svgNs, 'polygon');
                polyEl.setAttribute('points', p.polygon.map(pt => `${pt.x - minX},${pt.y - minY}`).join(' '));
                polyEl.setAttribute('fill', safeColor);
                polyEl.setAttribute('fill-opacity', '0.35');
                polyEl.setAttribute('stroke', safeColor);
                polyEl.setAttribute('stroke-width', '2');
                svgEl.appendChild(polyEl);
                inspectorPartPreview.replaceChildren(svgEl);
            }
        } else {
            // Mode A: Sheet & Material Inspector
            if (sheetInspectorMode) sheetInspectorMode.style.display = 'flex';
            if (partInspectorMode) partInspectorMode.style.display = 'none';
            if (deselectPartBtn) deselectPartBtn.style.display = 'none';
            if (inspectorTitleText) inspectorTitleText.textContent = 'Sheet & Material';
            if (toolbarPartActions) {
                toolbarPartActions.style.opacity = '0.4';
                toolbarPartActions.style.pointerEvents = 'none';
            }
        }
    }

    function deselectCurrentPart() {
        selectedSheetPlacementIndex = -1;
        hasCollision = false;
        const collisionBadge = document.getElementById('canvasCollisionWarning');
        if (collisionBadge) collisionBadge.style.display = 'none';
        renderInspector();
        renderPartsList();
        draw();
    }

    if (deselectPartBtn) deselectPartBtn.addEventListener('click', deselectCurrentPart);
    if (deselectPartBottomBtn) deselectPartBottomBtn.addEventListener('click', deselectCurrentPart);

    // Rotate Selected Part
    function rotateSelectedPart(deltaDeg) {
        const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];
        const p = (sheet && sheet.placements && selectedSheetPlacementIndex >= 0) ? sheet.placements[selectedSheetPlacementIndex] : null;
        if (!p || !p.polygon || p.polygon.length < 3) return;
        if (p.locked) {
            if (statusText) statusText.textContent = 'Part is locked on sheet — unlock to rotate.';
            return;
        }

        const cx = (p.bounds.minX + p.bounds.maxX) / 2;
        const cy = (p.bounds.minY + p.bounds.maxY) / 2;
        const rad = (deltaDeg * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        p.polygon.forEach(pt => {
            const relX = pt.x - cx;
            const relY = pt.y - cy;
            pt.x = cx + relX * cos - relY * sin;
            pt.y = cy + relX * sin + relY * cos;
        });

        if (p.polygon.holes) {
            p.polygon.holes.forEach(hole => {
                hole.forEach(pt => {
                    const relX = pt.x - cx;
                    const relY = pt.y - cy;
                    pt.x = cx + relX * cos - relY * sin;
                    pt.y = cy + relX * sin + relY * cos;
                });
            });
        }

        // Recompute bounds
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        p.polygon.forEach(pt => {
            if (pt.x < minX) minX = pt.x;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.y > maxY) maxY = pt.y;
        });

        p.bounds = { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
        p.rotation = ((p.rotation || 0) + deltaDeg + 360) % 360;
        p.x = minX;
        p.y = minY;
        const halfSp = (nester.config.spacing || 0) / 2;
        p.collisionPolygon = p.polygon;
        p.offsetPolygon = (halfSp > 0 && GeometryUtil.offsetPolygon)
            ? (GeometryUtil.offsetPolygon(p.polygon, halfSp)[0] || p.polygon)
            : p.polygon;
        p.collisionOffsetPoly = p.offsetPolygon;

        checkPlacementCollision(p, sheet);
        renderInspector();
        draw();
    }

    if (toolbarRotateBtn) toolbarRotateBtn.addEventListener('click', () => rotateSelectedPart(90));
    if (rotatePartBtn) rotatePartBtn.addEventListener('click', () => rotateSelectedPart(90));

    // Quick Rotation Buttons in Inspector (0°, 90°, 180°, 270°)
    document.querySelectorAll('.rot-quick-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetDeg = parseInt(btn.dataset.deg) || 0;
            const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];
            const p = (sheet && sheet.placements && selectedSheetPlacementIndex >= 0) ? sheet.placements[selectedSheetPlacementIndex] : null;
            if (p) {
                const currentDeg = Math.round(p.rotation || 0) % 360;
                let delta = targetDeg - currentDeg;
                if (delta < 0) delta += 360;
                rotateSelectedPart(delta);
            }
        });
    });

    // Delete Selected Placement from Sheet
    function deleteSelectedPlacement() {
        const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];
        if (sheet && sheet.placements && selectedSheetPlacementIndex >= 0) {
            sheet.placements.splice(selectedSheetPlacementIndex, 1);
            selectedSheetPlacementIndex = -1;
            hasCollision = false;
            const collisionBadge = document.getElementById('canvasCollisionWarning');
            if (collisionBadge) collisionBadge.style.display = 'none';
            renderInspector();
            updateDevis();
            draw();
        }
    }

    if (toolbarDeleteBtn) toolbarDeleteBtn.addEventListener('click', deleteSelectedPlacement);
    if (deletePartFromSheetBtn) deletePartFromSheetBtn.addEventListener('click', deleteSelectedPlacement);

    // Edit Selected Part Name & Coordinates
    if (selectedPartName) {
        selectedPartName.addEventListener('input', (e) => {
            const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];
            const p = (sheet && sheet.placements && selectedSheetPlacementIndex >= 0) ? sheet.placements[selectedSheetPlacementIndex] : null;
            if (p) {
                p.name = e.target.value;
                draw();
            }
        });
    }

    if (selectedPartX) {
        selectedPartX.addEventListener('change', (e) => {
            const newX = parseFloat(e.target.value) || 0;
            const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];
            const p = (sheet && sheet.placements && selectedSheetPlacementIndex >= 0) ? sheet.placements[selectedSheetPlacementIndex] : null;
            if (p) {
                if (p.locked) {
                    e.target.value = Math.round(p.x);
                    return;
                }
                const dx = newX - p.x;
                p.x += dx;
                p.polygon.forEach(pt => pt.x += dx);
                if (p.polygon.holes) p.polygon.holes.forEach(h => h.forEach(pt => pt.x += dx));
                if (p.bounds) { p.bounds.minX += dx; p.bounds.maxX += dx; }
                checkPlacementCollision(p, sheet);
                draw();
            }
        });
    }

    if (selectedPartY) {
        selectedPartY.addEventListener('change', (e) => {
            const newY = parseFloat(e.target.value) || 0;
            const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];
            const p = (sheet && sheet.placements && selectedSheetPlacementIndex >= 0) ? sheet.placements[selectedSheetPlacementIndex] : null;
            if (p) {
                if (p.locked) {
                    e.target.value = Math.round(p.y);
                    return;
                }
                const dy = newY - p.y;
                p.y += dy;
                p.polygon.forEach(pt => pt.y += dy);
                if (p.polygon.holes) p.polygon.holes.forEach(h => h.forEach(pt => pt.y += dy));
                if (p.bounds) { p.bounds.minY += dy; p.bounds.maxY += dy; }
                checkPlacementCollision(p, sheet);
                draw();
            }
        });
    }

    if (selectedPartLockToggle) {
        selectedPartLockToggle.addEventListener('change', (e) => {
            const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];
            const p = (sheet && sheet.placements && selectedSheetPlacementIndex >= 0) ? sheet.placements[selectedSheetPlacementIndex] : null;
            if (p) {
                p.locked = e.target.checked;
                renderInspector();
                draw();
            }
        });
    }

    // Helper: check if innerPoly sits completely inside any cutout hole of hostPoly
    function isNestedCleanlyInsideAnyHole(innerPoly, hostPoly) {
        if (!innerPoly || !hostPoly || !Array.isArray(hostPoly.holes) || hostPoly.holes.length === 0) {
            return false;
        }
        for (let h = 0; h < hostPoly.holes.length; h++) {
            if (GeometryUtil.isPolygonInsidePolygon(innerPoly, hostPoly.holes[h])) {
                return true;
            }
        }
        return false;
    }

    // Collision & Boundary Checker (Hole-aware — prevents false positives on parts nested inside cutouts)
    function checkPlacementCollision(p, sheet) {
        const margin = nester.config.margin || 8;
        const sw = nester.config.sheetWidth || 1000;
        const sh = nester.config.sheetHeight || 600;

        let outOfBounds = false;
        if (p.bounds) {
            if (p.bounds.minX < margin - 1e-3 || p.bounds.minY < margin - 1e-3 || p.bounds.maxX > sw - margin + 1e-3 || p.bounds.maxY > sh - margin + 1e-3) {
                outOfBounds = true;
            }
        }

        let overlaps = false;
        if (sheet && sheet.placements) {
            for (let i = 0; i < sheet.placements.length; i++) {
                if (i === selectedSheetPlacementIndex) continue;
                const other = sheet.placements[i];
                if (p.bounds && other.bounds) {
                    if (p.bounds.maxX < other.bounds.minX || p.bounds.minX > other.bounds.maxX ||
                        p.bounds.maxY < other.bounds.minY || p.bounds.minY > other.bounds.maxY) {
                        continue;
                    }
                }
                // Exempt valid Hole-in-Hole placements where one part sits completely inside the other's cutout hole
                if (
                    isNestedCleanlyInsideAnyHole(p.polygon, other.polygon) ||
                    isNestedCleanlyInsideAnyHole(other.polygon, p.polygon)
                ) {
                    continue;
                }
                const intersects = GeometryUtil.clipperIntersect
                    ? GeometryUtil.clipperIntersect(p.polygon, other.polygon)
                    : GeometryUtil.doPolygonsIntersect(p.polygon, other.polygon);
                if (intersects) {
                    overlaps = true;
                    break;
                }
            }
        }

        hasCollision = outOfBounds || overlaps;
        const collisionBadge = document.getElementById('canvasCollisionWarning');
        const collisionText = document.getElementById('canvasCollisionText');
        if (collisionBadge && collisionText) {
            if (hasCollision) {
                collisionBadge.style.display = 'flex';
                collisionText.textContent = outOfBounds && overlaps ? 'Overlap & outside sheet margin' :
                    outOfBounds ? 'Part outside sheet margin' : 'Parts colliding / overlapping';
            } else {
                collisionBadge.style.display = 'none';
            }
        }
    }

    // Tool Buttons: Select vs Pan
    if (toolSelectBtn) {
        toolSelectBtn.addEventListener('click', () => {
            activeTool = 'select';
            toolSelectBtn.classList.add('active');
            if (toolPanBtn) toolPanBtn.classList.remove('active');
            container.classList.remove('tool-pan');
        });
    }

    if (toolPanBtn) {
        toolPanBtn.addEventListener('click', () => {
            activeTool = 'pan';
            toolPanBtn.classList.add('active');
            if (toolSelectBtn) toolSelectBtn.classList.remove('active');
            container.classList.add('tool-pan');
        });
    }

    // View Action Buttons: Fit Sheet, Zoom In, Zoom Out
    if (fitSheetBtn) {
        fitSheetBtn.addEventListener('click', () => fitToView());
    }

    if (zoomInBtn) {
        zoomInBtn.addEventListener('click', () => {
            const newZoom = Math.min(3.0, zoom * 1.25);
            panX = canvas.width / 2 - (canvas.width / 2 - panX) * (newZoom / zoom);
            panY = canvas.height / 2 - (canvas.height / 2 - panY) * (newZoom / zoom);
            zoom = newZoom;
            draw();
        });
    }

    if (zoomOutBtn) {
        zoomOutBtn.addEventListener('click', () => {
            const newZoom = Math.max(0.2, zoom * 0.8);
            panX = canvas.width / 2 - (canvas.width / 2 - panX) * (newZoom / zoom);
            panY = canvas.height / 2 - (canvas.height / 2 - panY) * (newZoom / zoom);
            zoom = newZoom;
            draw();
        });
    }

    // Fast <25ms greedy repack preserving locked parts & updating HUD/Devis/Canvas immediately
    function repackLayoutInstant() {
        try {
            const result = nester.packGreedyRespectingLocks
                ? nester.packGreedyRespectingLocks()
                : null;
            updateSheetPagination();
            if (result) {
                updateDevis(result);
                if (hudEfficiency) hudEfficiency.innerHTML = `${result.compactEfficiency}<span>%</span>`;
                if (hudPlaced) hudPlaced.textContent = `${result.totalPlaced} / ${result.totalItems}`;
                if (hudSharedCut) hudSharedCut.innerHTML = `${result.sharedCutMm || 0} mm`;
            } else {
                updateDevis(null);
                if (hudEfficiency) hudEfficiency.innerHTML = `0<span>%</span>`;
                if (hudPlaced) hudPlaced.textContent = '0 / 0';
                if (hudSharedCut) hudSharedCut.innerHTML = `0 mm`;
            }
            renderInspector();
            draw();
        } catch (err) {
            console.warn('Instant repack warning:', err);
        }
    }

    // Sheet Preset Size Buttons
    document.querySelectorAll('.preset-size-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const w = parseInt(btn.dataset.w);
            const h = parseInt(btn.dataset.h);
            if (w && h) {
                if (sheetWidthInput) sheetWidthInput.value = w;
                if (sheetHeightInput) sheetHeightInput.value = h;
                nester.setConfig({ sheetWidth: w, sheetHeight: h });
                document.querySelectorAll('.preset-size-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                repackLayoutInstant();
                fitToView();
            }
        });
    });

    // Left Sidebar: Add Design Button
    if (addDesignBtn) {
        addDesignBtn.addEventListener('click', () => {
            const fileInput = document.getElementById('fileInput');
            if (fileInput) fileInput.click();
        });
    }

    // Left Sidebar: Search Filter
    if (partSearchInput) {
        partSearchInput.addEventListener('input', (e) => {
            partSearchQuery = e.target.value.toLowerCase().trim();
            if (clearSearchBtn) {
                clearSearchBtn.style.display = partSearchQuery ? 'block' : 'none';
            }
            renderPartsList();
        });
    }

    if (clearSearchBtn) {
        clearSearchBtn.addEventListener('click', () => {
            if (partSearchInput) partSearchInput.value = '';
            partSearchQuery = '';
            clearSearchBtn.style.display = 'none';
            renderPartsList();
        });
    }

    // Workflow Stepper Interactive Guidance
    const step1 = document.getElementById('step1Indicator');
    const step2 = document.getElementById('step2Indicator');
    const step3 = document.getElementById('step3Indicator');
    const step4 = document.getElementById('step4Indicator');
    const step5 = document.getElementById('step5Indicator');

    function setWorkflowStep(stepNum) {
        [step1, step2, step3, step4, step5].forEach((st, idx) => {
            if (st) st.classList.toggle('active', idx + 1 === stepNum);
        });
    }

    if (step1) step1.addEventListener('click', () => {
        setWorkflowStep(1);
        if (addDesignBtn) addDesignBtn.click();
    });
    if (step2) step2.addEventListener('click', () => {
        setWorkflowStep(2);
        deselectCurrentPart();
        if (sheetWidthInput) sheetWidthInput.focus();
    });
    if (step3) step3.addEventListener('click', () => {
        setWorkflowStep(3);
        if (startBtn && !startBtn.disabled) startBtn.click();
    });
    if (step4) step4.addEventListener('click', () => {
        setWorkflowStep(4);
        deselectCurrentPart();
        const card = document.querySelector('.efficiency-summary-card');
        if (card) card.scrollIntoView({ behavior: 'smooth' });
    });
    if (step5) step5.addEventListener('click', () => {
        setWorkflowStep(5);
        if (exportBtn) exportBtn.click();
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
        // Prevent shortcuts when typing in an input
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;

        if (e.key === 'Delete' || e.key === 'Backspace') {
            if (selectedSheetPlacementIndex >= 0) {
                e.preventDefault();
                deleteSelectedPlacement();
            }
        } else if (e.key === 'r' || e.key === 'R') {
            if (selectedSheetPlacementIndex >= 0) {
                e.preventDefault();
                rotateSelectedPart(90);
            }
        } else if (e.key === 'Escape') {
            deselectCurrentPart();
        } else if (e.key === 'f' || e.key === 'F') {
            fitToView();
        } else if (e.key === '1') {
            if (toolSelectBtn) toolSelectBtn.click();
        } else if (e.key === '2') {
            if (toolPanBtn) toolPanBtn.click();
        }
    });

    // Parse URL Search Parameters from 0machine App Nesting Yield launcher
    try {
        const urlParams = new URLSearchParams(window.location.search);
        const pSw = parseInt(urlParams.get('sw'));
        const pSh = parseInt(urlParams.get('sh'));
        const pSp = parseFloat(urlParams.get('sp'));
        const pMg = parseFloat(urlParams.get('margin') || urlParams.get('mg'));
        const pPw = parseFloat(urlParams.get('pw'));
        const pPh = parseFloat(urlParams.get('ph'));
        const rawQty = (urlParams.get('qty') || '').trim();
        const pQty = /^\d+$/.test(rawQty) ? Number.parseInt(rawQty, 10) : NaN;

        if (pSw && pSw > 0) {
            nester.config.sheetWidth = pSw;
            if (sheetWidthInput) sheetWidthInput.value = pSw;
        }
        if (pSh && pSh > 0) {
            nester.config.sheetHeight = pSh;
            if (sheetHeightInput) sheetHeightInput.value = pSh;
        }
        // Keep preset button highlight in sync with effective sheet dimensions
        document.querySelectorAll('.preset-size-btn').forEach(btn => {
            const bw = parseInt(btn.getAttribute('data-w'), 10);
            const bh = parseInt(btn.getAttribute('data-h'), 10);
            btn.classList.toggle('active', bw === nester.config.sheetWidth && bh === nester.config.sheetHeight);
        });
        if (!isNaN(pSp) && pSp >= 0) {
            nester.config.spacing = pSp;
            if (spacingSlider) spacingSlider.value = pSp;
            if (spacingVal) spacingVal.textContent = `${pSp} mm`;
        }
        if (!isNaN(pMg) && pMg >= 0) {
            nester.config.margin = pMg;
            if (marginSlider) marginSlider.value = pMg;
            if (marginVal) marginVal.textContent = `${pMg} mm`;
        }
        if (pPw > 0 && pPh > 0 && pQty > 0) {
            nester.clearParts();
            const color = colorPalette[0];
            nester.addPart({
                name: `Part ${pPw}x${pPh}mm`,
                polygon: [
                    { x: 0, y: 0 }, { x: pPw, y: 0 }, { x: pPw, y: pPh }, { x: 0, y: pPh }
                ],
                quantity: pQty,
                color: color
            });
        }
    } catch (e) {
        // Ignore URL parsing errors
    }

    // Resize Canvas to fit container
    function resizeCanvas() {
        const rect = container.getBoundingClientRect();
        canvas.width = rect.width;
        canvas.height = rect.height;
        fitToView();
    }
    window.addEventListener('resize', resizeCanvas);
    setTimeout(resizeCanvas, 80);

    // Pan & Zoom handlers
    container.addEventListener('wheel', (e) => {
        e.preventDefault();
        const zoomFactor = e.deltaY < 0 ? 1.12 : 0.88;
        const newZoom = Math.max(0.15, Math.min(3.5, zoom * zoomFactor));

        // Zoom relative to mouse position
        const rect = canvas.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        panX = mouseX - (mouseX - panX) * (newZoom / zoom);
        panY = mouseY - (mouseY - panY) * (newZoom / zoom);
        zoom = newZoom;
        draw();
    }, { passive: false });

    // Interactive Mouse Handlers on Canvas (Select & Drag vs Pan)
    container.addEventListener('mousedown', (e) => {
        const isMiddleClick = (e.button === 1);
        const isSpaceDown = e.spaceKey;

        if (activeTool === 'pan' || isMiddleClick || isSpaceDown) {
            isPanning = true;
            startX = e.clientX - panX;
            startY = e.clientY - panY;
            return;
        }

        // Tool is 'select': perform Hit-testing on sheet placements
        const sheetPt = screenToSheet(e.clientX, e.clientY);
        const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];

        if (sheet && sheet.placements && sheet.placements.length > 0) {
            // Test from top to bottom (reverse order)
            let hitIdx = -1;
            for (let i = sheet.placements.length - 1; i >= 0; i--) {
                const p = sheet.placements[i];
                if (GeometryUtil.pointInPolygon(sheetPt, p.polygon)) {
                    hitIdx = i;
                    break;
                }
            }

            if (hitIdx >= 0) {
                selectedSheetPlacementIndex = hitIdx;
                const hitPart = sheet.placements[hitIdx];
                isDraggingPart = !(hitPart && hitPart.locked);
                if (hitPart && hitPart.locked && statusText) {
                    statusText.textContent = 'Part position is locked on sheet';
                }
                dragStartSheetPt = { x: sheetPt.x, y: sheetPt.y };
                hasCollision = false;
                if (hitPart) checkPlacementCollision(hitPart, sheet);
                renderInspector();
                renderPartsList();
                draw();
                return;
            }
        }

        // Clicked outside any part: deselect and fallback to canvas pan
        selectedSheetPlacementIndex = -1;
        hasCollision = false;
        const collisionBadge = document.getElementById('canvasCollisionWarning');
        if (collisionBadge) collisionBadge.style.display = 'none';
        renderInspector();
        renderPartsList();

        isPanning = true;
        startX = e.clientX - panX;
        startY = e.clientY - panY;
        draw();
    });

    window.addEventListener('mousemove', (e) => {
        if (isDraggingPart && selectedSheetPlacementIndex >= 0) {
            const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];
            const p = sheet ? sheet.placements[selectedSheetPlacementIndex] : null;
            if (p) {
                const currentSheetPt = screenToSheet(e.clientX, e.clientY);
                const dx = currentSheetPt.x - dragStartSheetPt.x;
                const dy = currentSheetPt.y - dragStartSheetPt.y;
                dragStartSheetPt = currentSheetPt;

                p.x += dx;
                p.y += dy;
                p.polygon.forEach(pt => { pt.x += dx; pt.y += dy; });
                if (p.polygon.holes) {
                    p.polygon.holes.forEach(hole => hole.forEach(pt => { pt.x += dx; pt.y += dy; }));
                }
                if (p.bounds) {
                    p.bounds.minX += dx; p.bounds.maxX += dx;
                    p.bounds.minY += dy; p.bounds.maxY += dy;
                }

                // Real-time Collision & Boundary Check
                checkPlacementCollision(p, sheet);

                // Update Inspector inputs live
                if (selectedPartX) selectedPartX.value = Math.round(p.x);
                if (selectedPartY) selectedPartY.value = Math.round(p.y);

                draw();
            }
        } else if (isPanning) {
            panX = e.clientX - startX;
            panY = e.clientY - startY;
            draw();
        }
    });

    window.addEventListener('mouseup', () => {
        if (isDraggingPart) {
            isDraggingPart = false;
            if (nester.bestResult) {
                updateDevis();
            }
            draw();
        }
        isPanning = false;
    });

    // Render Parts List in Left Sidebar
    function renderPartsList() {
        if (!partsListEl) return;
        partsListEl.innerHTML = '';

        let displayedCount = 0;
        let totalItems = 0;

        nester.parts.forEach((part, index) => {
            totalItems += (part.quantity || 1);

            // Filter by search query if present
            if (partSearchQuery && !part.name.toLowerCase().includes(partSearchQuery)) {
                return;
            }
            displayedCount++;

            const itemEl = document.createElement('div');
            itemEl.className = 'part-item';
            const hasHoles = part.holes && part.holes.length > 0;

            // Check if this part matches currently selected placement
            const sheet = nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets[currentSheetIndex];
            const selPl = (sheet && sheet.placements && selectedSheetPlacementIndex >= 0) ? sheet.placements[selectedSheetPlacementIndex] : null;
            if (selPl && selPl.name === part.name) {
                itemEl.classList.add('selected');
            }

            const safePartColor = /^#[0-9a-fA-F]{3,8}$|^rgba?\([0-9.,\s%]+\)$/.test(String(part.color || ''))
                ? part.color
                : '#FE7733';
            const svgNs = 'http://www.w3.org/2000/svg';

            const previewDiv = document.createElement('div');
            previewDiv.className = 'part-preview';
            const previewSvg = document.createElementNS(svgNs, 'svg');
            previewSvg.setAttribute('width', '32');
            previewSvg.setAttribute('height', '32');
            previewSvg.setAttribute('viewBox', `0 0 ${part.bounds.width || 50} ${part.bounds.height || 50}`);
            const previewPoly = document.createElementNS(svgNs, 'polygon');
            previewPoly.setAttribute('points', (part.polygon || []).map(p => `${p.x},${p.y}`).join(' '));
            previewPoly.setAttribute('fill', safePartColor);
            previewPoly.setAttribute('fill-opacity', '0.35');
            previewPoly.setAttribute('stroke', safePartColor);
            previewPoly.setAttribute('stroke-width', '2');
            previewSvg.appendChild(previewPoly);
            previewDiv.appendChild(previewSvg);

            const infoDiv = document.createElement('div');
            infoDiv.className = 'part-info';
            const nameDiv = document.createElement('div');
            nameDiv.className = 'part-name';
            nameDiv.title = String(part.name || '');
            nameDiv.textContent = String(part.name || '');
            if (hasHoles) {
                const hollowSpan = document.createElement('span');
                hollowSpan.style.cssText = 'color:var(--accent);font-size:10px;font-weight:700;margin-left:4px;';
                hollowSpan.textContent = '[Hollow]';
                nameDiv.appendChild(hollowSpan);
            }
            const metaDiv = document.createElement('div');
            metaDiv.className = 'part-meta';
            metaDiv.textContent = `${Math.round(part.bounds.width)} × ${Math.round(part.bounds.height)} mm`;
            infoDiv.appendChild(nameDiv);
            infoDiv.appendChild(metaDiv);

            const qtyCtrl = document.createElement('div');
            qtyCtrl.className = 'quantity-control';
            const decBtn = document.createElement('button');
            decBtn.className = 'qty-btn';
            decBtn.dataset.action = 'dec';
            decBtn.dataset.index = String(index);
            decBtn.title = 'Decrease quantity';
            decBtn.textContent = '-';
            const qtySpan = document.createElement('span');
            qtySpan.className = 'qty-val';
            qtySpan.textContent = String(part.quantity);
            const incBtn = document.createElement('button');
            incBtn.className = 'qty-btn';
            incBtn.dataset.action = 'inc';
            incBtn.dataset.index = String(index);
            incBtn.title = 'Increase quantity';
            incBtn.textContent = '+';
            qtyCtrl.appendChild(decBtn);
            qtyCtrl.appendChild(qtySpan);
            qtyCtrl.appendChild(incBtn);

            const delBtn = document.createElement('button');
            delBtn.className = 'part-delete-btn';
            delBtn.dataset.index = String(index);
            delBtn.title = 'Delete design layer';
            delBtn.setAttribute('aria-label', 'Delete design layer');
            const trashSvg = document.createElementNS(svgNs, 'svg');
            trashSvg.setAttribute('width', '13');
            trashSvg.setAttribute('height', '13');
            trashSvg.setAttribute('viewBox', '0 0 24 24');
            trashSvg.setAttribute('fill', 'none');
            trashSvg.setAttribute('stroke', 'currentColor');
            trashSvg.setAttribute('stroke-width', '2');
            trashSvg.setAttribute('stroke-linecap', 'round');
            trashSvg.setAttribute('stroke-linejoin', 'round');
            const pl = document.createElementNS(svgNs, 'polyline');
            pl.setAttribute('points', '3 6 5 6 21 6');
            const pa = document.createElementNS(svgNs, 'path');
            pa.setAttribute('d', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2');
            trashSvg.appendChild(pl);
            trashSvg.appendChild(pa);
            delBtn.appendChild(trashSvg);

            itemEl.replaceChildren(previewDiv, infoDiv, qtyCtrl, delBtn);

            // Click part card to select its placed counterpart on canvas or place it
            itemEl.addEventListener('click', (e) => {
                if (e.target.closest('.qty-btn') || e.target.closest('.part-delete-btn')) return;

                if (!nester.bestResult) {
                    nester.bestResult = {
                        sheets: [{
                            id: 1,
                            width: nester.config.sheetWidth,
                            height: nester.config.sheetHeight,
                            placements: [],
                            availableHoles: [],
                            bounds: { minX: nester.config.sheetWidth, minY: nester.config.sheetHeight, maxX: 0, maxY: 0 }
                        }],
                        totalPlaced: 0,
                        totalItems: nester.expandInstances().length,
                        compactEfficiency: 0,
                        globalEfficiency: 0
                    };
                    currentSheetIndex = 0;
                }

                const currentSheet = nester.bestResult.sheets[currentSheetIndex];
                if (currentSheet) {
                    const foundIdx = currentSheet.placements.findIndex(p => p.name === part.name);
                    if (foundIdx >= 0) {
                        selectedSheetPlacementIndex = foundIdx;
                    } else {
                        // Place a new instance on the active sheet
                        const m = nester.config.margin || 8;
                        const posX = m + (currentSheet.placements.length * 20) % Math.max(100, (nester.config.sheetWidth - 200));
                        const posY = m + (currentSheet.placements.length * 20) % Math.max(100, (nester.config.sheetHeight - 200));
                        const translatedPoly = GeometryUtil.translatePolygon(part.polygon, posX, posY);
                        const newPlacement = {
                            instanceId: `manual_${Date.now()}_${Math.random()}`,
                            partId: part.id || `p_${Date.now()}`,
                            name: part.name,
                            color: part.color,
                            polygon: translatedPoly,
                            offsetPolygon: translatedPoly,
                            rotation: 0,
                            x: posX,
                            y: posY,
                            area: part.area || (part.bounds.width * part.bounds.height),
                            bounds: GeometryUtil.getBounds(translatedPoly),
                            isInsideHole: false
                        };
                        currentSheet.placements.push(newPlacement);
                        selectedSheetPlacementIndex = currentSheet.placements.length - 1;
                        nester.bestResult.totalPlaced = currentSheet.placements.length;
                    }
                    renderInspector();
                    renderPartsList();
                    draw();
                }
            });

            partsListEl.appendChild(itemEl);
        });

        // Update badge and summary counters
        if (designsCountBadge) designsCountBadge.textContent = nester.parts.length;
        if (totalItemsSummary) {
            totalItemsSummary.textContent = nestingEntitlement.plan === 'starter'
                ? `${totalItems} / ${STARTER_MAX_PARTS} parts (Starter)`
                : `${totalItems} total parts`;
        }
        if (emptyPartsState) {
            emptyPartsState.style.display = (nester.parts.length === 0) ? 'flex' : 'none';
        }

        // Qty buttons (immediately sync canvas layout)
        partsListEl.querySelectorAll('.qty-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(btn.dataset.index);
                const action = btn.dataset.action;
                if (action === 'inc') {
                    if (!canAddPartsToNest(1)) return;
                    nester.parts[idx].quantity++;
                } else if (action === 'dec' && nester.parts[idx].quantity > 0) {
                    nester.parts[idx].quantity--;
                }
                selectedSheetPlacementIndex = -1;
                renderPartsList();
                repackLayoutInstant();
            });
        });

        // Delete buttons (remove only the deleted part and immediately re-pack remaining parts)
        partsListEl.querySelectorAll('.part-delete-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(btn.dataset.index);
                if (idx >= 0 && idx < nester.parts.length) {
                    const removedPart = nester.parts[idx];
                    nester.parts.splice(idx, 1);
                    nester.stopNesting();
                    // Also remove any locked placements belonging to the deleted design
                    if (removedPart && nester.bestResult && Array.isArray(nester.bestResult.sheets)) {
                        nester.bestResult.sheets.forEach(sh => {
                            if (sh && Array.isArray(sh.placements)) {
                                sh.placements = sh.placements.filter(
                                    pl => pl.partId !== removedPart.id && pl.name !== removedPart.name
                                );
                            }
                        });
                    }
                    selectedSheetPlacementIndex = -1;
                    hasCollision = false;
                    const collisionBadge = document.getElementById('canvasCollisionWarning');
                    if (collisionBadge) collisionBadge.style.display = 'none';
                    renderPartsList();
                    repackLayoutInstant();
                }
            });
        });
    }

    // Canvas Drawing Function — Dark CAD Laser Bed with Crisp Vector Geometry
    function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.save();

        // Apply pan and zoom
        ctx.translate(panX, panY);
        ctx.scale(zoom, zoom);

        const sw = nester.config.sheetWidth;
        const sh = nester.config.sheetHeight;

        // Draw Material Sheet Surface (Anodized Dark Slate Sheet on #0C0C0E Bed)
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = '#16161A';
        ctx.fillRect(0, 0, sw, sh);
        ctx.restore();

        // Draw Sheet Grid (50mm hairline steps)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
        ctx.lineWidth = 1;
        for (let x = 0; x <= sw; x += 50) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, sh);
            ctx.stroke();
        }
        for (let y = 0; y <= sh; y += 50) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(sw, y);
            ctx.stroke();
        }

        // Draw Margin boundary (Hairline Dashed Orange)
        const m = nester.config.margin;
        ctx.strokeStyle = 'rgba(254, 119, 51, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 5]);
        ctx.strokeRect(m, m, sw - 2 * m, sh - 2 * m);
        ctx.setLineDash([]);

        // Draw Outer Sheet Boundary
        ctx.strokeStyle = 'rgba(254, 119, 51, 0.85)';
        ctx.lineWidth = 1.75;
        ctx.strokeRect(0, 0, sw, sh);

        // Draw Sheet Dimension Callouts
        ctx.fillStyle = '#A1A1AA';
        ctx.font = '500 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${sw} mm`, sw / 2, -10);
        ctx.save();
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${sh} mm`, -10, sh / 2);
        ctx.restore();

        // Draw Placed Parts if available
        if (nester.bestResult && nester.bestResult.sheets.length > 0) {
            const sheetIdx = Math.min(currentSheetIndex, nester.bestResult.sheets.length - 1);
            const sheet = nester.bestResult.sheets[sheetIdx]; // Active sheet

            sheet.placements.forEach((p, idx) => {
                ctx.save();
                const isSelected = (idx === selectedSheetPlacementIndex);

                // Part Fill
                ctx.fillStyle = isSelected && hasCollision ? 'rgba(239, 68, 68, 0.28)' :
                    isSelected ? 'rgba(254, 119, 51, 0.22)' : p.color;
                ctx.globalAlpha = isSelected ? 1 : 0.16;

                ctx.beginPath();
                // Outer polygon
                ctx.moveTo(p.polygon[0].x, p.polygon[0].y);
                for (let i = 1; i < p.polygon.length; i++) {
                    ctx.lineTo(p.polygon[i].x, p.polygon[i].y);
                }
                ctx.closePath();

                // Cutout holes
                if (p.polygon.holes && p.polygon.holes.length > 0) {
                    p.polygon.holes.forEach(hole => {
                        ctx.moveTo(hole[0].x, hole[0].y);
                        for (let i = 1; i < hole.length; i++) {
                            ctx.lineTo(hole[i].x, hole[i].y);
                        }
                        ctx.closePath();
                    });
                }
                ctx.fill('evenodd');

                // Part Stroke
                ctx.globalAlpha = isSelected ? 1 : 0.9;
                ctx.strokeStyle = isSelected && hasCollision ? '#EF4444' :
                    isSelected ? '#FE7733' : p.color;
                ctx.lineWidth = isSelected ? 2 : 1.5;
                ctx.beginPath();
                ctx.moveTo(p.polygon[0].x, p.polygon[0].y);
                for (let i = 1; i < p.polygon.length; i++) {
                    ctx.lineTo(p.polygon[i].x, p.polygon[i].y);
                }
                ctx.closePath();
                ctx.stroke();

                // Draw hole outlines with subtle dashed neutral line
                if (p.polygon.holes && p.polygon.holes.length > 0) {
                    ctx.save();
                    ctx.strokeStyle = 'rgba(250, 250, 250, 0.45)';
                    ctx.lineWidth = 1;
                    ctx.setLineDash([3, 3]);
                    p.polygon.holes.forEach(hole => {
                        ctx.beginPath();
                        ctx.moveTo(hole[0].x, hole[0].y);
                        for (let i = 1; i < hole.length; i++) {
                            ctx.lineTo(hole[i].x, hole[i].y);
                        }
                        ctx.closePath();
                        ctx.stroke();
                    });
                    ctx.restore();
                }

                // Part label & index
                ctx.fillStyle = '#FAFAFA';
                ctx.font = '500 11px "JetBrains Mono", monospace';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'alphabetic';
                const lockTag = p.locked ? ' · L' : '';
                const labelText = p.isInsideHole ? `#${idx + 1} · IN${lockTag}` : `#${idx + 1}${lockTag}`;
                ctx.fillText(labelText, p.x + 8, p.y + 16);

                // If SELECTED: Draw CAD Bounding Contour, Sizing Corners & Rotation Handle
                if (isSelected && p.bounds) {
                    ctx.save();
                    const b = p.bounds;
                    const selColor = hasCollision ? '#EF4444' : '#FE7733';

                    // Bounding Box Rectangle
                    ctx.strokeStyle = selColor;
                    ctx.lineWidth = 1.25;
                    ctx.setLineDash([4, 4]);
                    ctx.strokeRect(b.minX, b.minY, b.width, b.height);
                    ctx.setLineDash([]);

                    // 4 Corner Square Handles
                    ctx.fillStyle = '#111113';
                    ctx.strokeStyle = selColor;
                    ctx.lineWidth = 1.75;
                    const handleSize = 6;
                    [
                        { x: b.minX, y: b.minY },
                        { x: b.maxX, y: b.minY },
                        { x: b.maxX, y: b.maxY },
                        { x: b.minX, y: b.maxY }
                    ].forEach(pt => {
                        ctx.fillRect(pt.x - handleSize / 2, pt.y - handleSize / 2, handleSize, handleSize);
                        ctx.strokeRect(pt.x - handleSize / 2, pt.y - handleSize / 2, handleSize, handleSize);
                    });

                    // Top Rotation Stem & Circular Handle
                    const topCenterX = (b.minX + b.maxX) / 2;
                    const rotHandleY = b.minY - 18;
                    ctx.beginPath();
                    ctx.moveTo(topCenterX, b.minY);
                    ctx.lineTo(topCenterX, rotHandleY);
                    ctx.strokeStyle = selColor;
                    ctx.lineWidth = 1.25;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(topCenterX, rotHandleY, 4.5, 0, Math.PI * 2);
                    ctx.fillStyle = '#111113';
                    ctx.fill();
                    ctx.stroke();

                    // Dimension Tag on Bounding Box (pill backing so label stays readable)
                    const dims = getPlacementDimensions(p);
                    const dimText = `${Math.round(dims.width)} × ${Math.round(dims.height)} mm`;
                    ctx.font = '500 10px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    const tw = ctx.measureText(dimText).width + 8;
                    const tagY = b.maxY + 12;
                    ctx.fillStyle = 'rgba(17, 17, 19, 0.92)';
                    ctx.fillRect(topCenterX - tw / 2, tagY - 7, tw, 14);
                    ctx.fillStyle = '#FAFAFA';
                    ctx.fillText(dimText, topCenterX, tagY);

                    ctx.restore();
                }

                ctx.restore();
            });

            // Highlight Common-Line Shared Laser Cuts (Crisp Lime, zero glow)
            if (nester.config.commonLine !== false && sheet.sharedSegments && sheet.sharedSegments.length > 0) {
                ctx.save();
                ctx.strokeStyle = '#B1FA63';
                ctx.lineWidth = 2.5;
                ctx.lineCap = 'round';
                sheet.sharedSegments.forEach(seg => {
                    ctx.beginPath();
                    ctx.moveTo(seg.p1.x, seg.p1.y);
                    ctx.lineTo(seg.p2.x, seg.p2.y);
                    ctx.stroke();
                });
                ctx.restore();
            }
        }

        ctx.restore();
    }

    // Real-time Devis Quotation Updater
    function updateDevis(currentResult) {
        const result = currentResult || nester.bestResult;
        const materialId = materialSelect ? materialSelect.value : 'steel';
        const thickness = thicknessSelect ? parseFloat(thicknessSelect.value) : 2.0;

        const sheetWidth = nester.config.sheetWidth || 1000;
        const sheetHeight = nester.config.sheetHeight || 600;
        const sheetCount = result && result.sheets ? Math.max(1, result.sheets.length) : 1;
        const totalPlacedArea = result ? (result.totalPlacedArea || 0) : 0;
        const totalPartsCount = result ? (result.totalPlaced || 0) : 0;
        const totalPerimeterMm = result ? (result.totalPerimeterMm || 0) : 0;
        const sharedCutMm = (nester.config.commonLine !== false && result) ? (result.sharedCutMm || 0) : 0;

        const quote = costCalc.calculate({
            materialId,
            thickness,
            sheetWidth,
            sheetHeight,
            sheetCount,
            totalPlacedArea,
            totalPartsCount,
            totalPerimeterMm,
            sharedCutMm,
            currency: activeCurrency
        });

        if (devisSavingsPill) devisSavingsPill.textContent = `Saved: ${quote.formattedSaved}`;
        if (devisTotalMAD) devisTotalMAD.textContent = quote.formattedTotal;
        if (devisUnitPart) devisUnitPart.textContent = `${quote.formattedUnit} / part`;
    }

    // Real-time Progress Callback
    nester.onProgress = (result, generation) => {
        if (hudEfficiency) hudEfficiency.innerHTML = `${result.compactEfficiency}<span>%</span>`;
        if (hudPlaced) hudPlaced.textContent = `${result.totalPlaced} / ${result.totalItems}`;
        if (hudSharedCut) hudSharedCut.innerHTML = `${result.sharedCutMm || 0} mm`;
        updateSheetPagination();
        updateDevis(result);
        draw();
    };

    // Controls Event Listeners
    if (spacingSlider) {
        spacingSlider.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            if (spacingVal) spacingVal.textContent = `${val} mm`;
            nester.setConfig({ spacing: val });
        });
    }

    if (marginSlider) {
        marginSlider.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            if (marginVal) marginVal.textContent = `${val} mm`;
            nester.setConfig({ margin: val });
            draw();
        });
    }

    if (sheetWidthInput) {
        sheetWidthInput.addEventListener('change', (e) => {
            nester.setConfig({ sheetWidth: parseInt(e.target.value) || 1000 });
            repackLayoutInstant();
            fitToView();
        });
    }

    if (sheetHeightInput) {
        sheetHeightInput.addEventListener('change', (e) => {
            nester.setConfig({ sheetHeight: parseInt(e.target.value) || 600 });
            repackLayoutInstant();
            fitToView();
        });
    }

    if (rotationsSelect) {
        rotationsSelect.addEventListener('change', (e) => {
            nester.setConfig({ rotations: parseInt(e.target.value) || 4 });
        });
    }

    if (useHolesToggle) {
        useHolesToggle.addEventListener('change', (e) => {
            nester.setConfig({ useHoles: e.target.checked });
        });
    }

    if (commonLineToggle) {
        commonLineToggle.addEventListener('change', (e) => {
            nester.setConfig({ commonLine: e.target.checked });
            if (nester.bestResult) {
                updateDevis();
                draw();
            }
        });
    }

    // Material & Thickness Selectors
    if (materialSelect) {
        materialSelect.addEventListener('change', () => updateDevis());
    }
    if (thicknessSelect) {
        thicknessSelect.addEventListener('change', () => updateDevis());
    }

    // Print Official Devis
    if (printDevisBtn) {
        printDevisBtn.addEventListener('click', () => {
            window.print();
        });
    }

    // Start / Stop Nesting
    if (startBtn) {
        startBtn.addEventListener('click', async () => {
            await entitlementPromise;
            const totalPartsNow = getTotalPartsCount();
            if (nestingEntitlement.plan === 'free') {
                showPlanLimitNotice('True-Shape Sheet Nesting requires Starter ($9/mo, up to 25 parts) or Workshop Pro ($19/mo, unlimited).');
                return;
            }
            if (totalPartsNow < 1) {
                showPlanLimitNotice('Add at least 1 valid part before starting nesting optimization.');
                return;
            }
            if (nestingEntitlement.plan === 'starter' && totalPartsNow > STARTER_MAX_PARTS) {
                showPlanLimitNotice(`Starter plan supports up to ${STARTER_MAX_PARTS} parts per nest (currently ${totalPartsNow}). Remove ${totalPartsNow - STARTER_MAX_PARTS} part(s) or upgrade to Workshop Pro ($19/mo).`);
                return;
            }
            startBtn.disabled = true;
            if (stopBtn) stopBtn.disabled = false;
            if (statusPill) statusPill.querySelector('.pulse-dot').classList.add('working');
            if (statusText) statusText.textContent = 'Optimizing Layout...';
            setWorkflowStep(3);

            await nester.startNesting();

            startBtn.disabled = false;
            if (stopBtn) stopBtn.disabled = true;
            if (statusPill) statusPill.querySelector('.pulse-dot').classList.remove('working');
            if (statusText) statusText.textContent = 'Nesting Ready';
            setWorkflowStep(4);
            updateSheetPagination();
            renderInspector();
            draw();
        });
    }

    if (stopBtn) {
        stopBtn.addEventListener('click', () => {
            nester.stopNesting();
            if (startBtn) startBtn.disabled = false;
            stopBtn.disabled = true;
            if (statusPill) statusPill.querySelector('.pulse-dot').classList.remove('working');
            if (statusText) statusText.textContent = 'Paused';
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            nester.stopNesting();
            nester.bestResult = null;
            currentSheetIndex = 0;
            selectedSheetPlacementIndex = -1;
            hasCollision = false;
            const collisionBadge = document.getElementById('canvasCollisionWarning');
            if (collisionBadge) collisionBadge.style.display = 'none';
            updateSheetPagination();
            if (hudEfficiency) hudEfficiency.innerHTML = `0<span>%</span>`;
            if (hudPlaced) hudPlaced.textContent = '0 / 0';
            if (hudSharedCut) hudSharedCut.innerHTML = `0<span>mm</span>`;
            updateDevis(null);
            renderInspector();
            renderPartsList();
            fitToView();
        });
    }

    // Sheet Pagination Buttons
    if (prevSheetBtn) {
        prevSheetBtn.addEventListener('click', () => {
            if (currentSheetIndex > 0) {
                currentSheetIndex--;
                selectedSheetPlacementIndex = -1;
                updateSheetPagination();
                renderInspector();
                draw();
            }
        });
    }

    if (nextSheetBtn) {
        nextSheetBtn.addEventListener('click', () => {
            const totalSheets = (nester.bestResult && nester.bestResult.sheets && nester.bestResult.sheets.length) || 1;
            if (currentSheetIndex < totalSheets - 1) {
                currentSheetIndex++;
                selectedSheetPlacementIndex = -1;
                updateSheetPagination();
                renderInspector();
                draw();
            }
        });
    }

    // Export Hairline Production SVG
    exportBtn.addEventListener('click', () => {
        if (!nester.bestResult || !nester.bestResult.sheets || nester.bestResult.sheets.length === 0) {
            alert('Please run nesting before exporting.');
            return;
        }
        const sheetIdx = Math.min(currentSheetIndex, nester.bestResult.sheets.length - 1);
        const svgContent = nester.exportSVG(sheetIdx);
        if (!svgContent) {
            alert('Please run nesting before exporting.');
            return;
        }
        const blob = new Blob([svgContent], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `0machine_nest_sheet${sheetIdx + 1}_${Date.now()}.svg`;
        a.click();
        URL.revokeObjectURL(url);
    });

    // Export Full Nested Sheet as AutoCAD/Ruida DXF (1:1 mm)
    if (exportDxfBtn) {
        exportDxfBtn.addEventListener('click', () => {
            if (!nester.bestResult || !nester.bestResult.sheets || nester.bestResult.sheets.length === 0) {
                alert('Please run nesting before exporting.');
                return;
            }
            const sheetIdx = Math.min(currentSheetIndex, nester.bestResult.sheets.length - 1);
            const dxfContent = nester.exportDXF ? nester.exportDXF(sheetIdx) : null;
            if (!dxfContent) {
                alert('Please run nesting before exporting.');
                return;
            }
            const blob = new Blob([dxfContent], { type: 'application/dxf' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `0machine_nest_sheet${sheetIdx + 1}_${Date.now()}.dxf`;
            a.click();
            URL.revokeObjectURL(url);
        });
    }

    // SVG Drag & Drop File Upload
    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('fileInput');

    dropzone.addEventListener('click', () => fileInput.click());

    dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.style.borderColor = '#FE7733';
    });

    dropzone.addEventListener('dragleave', () => {
        dropzone.style.borderColor = '';
    });

    dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.style.borderColor = '';
        if (e.dataTransfer.files.length > 0) {
            handleFileUpload(e.dataTransfer.files[0]);
        }
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            handleFileUpload(e.target.files[0]);
        }
    });

    function handleFileUpload(file) {
        const lowerName = file.name.toLowerCase();
        if (!lowerName.endsWith('.svg') && !lowerName.endsWith('.dxf')) {
            alert('Please upload an SVG or DXF file.');
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            const content = e.target.result;
            const baseName = file.name.replace(/\.[^/.]+$/, '');
            if (lowerName.endsWith('.dxf')) {
                parseAndAddDxf(content, baseName);
            } else {
                parseAndAddSvg(content, baseName);
            }
        };
        reader.readAsText(file);
    }

    function parseAndAddDxf(dxfContent, baseName) {
        const dxfParser = new DxfParser();
        const extracted = dxfParser.parse(dxfContent, baseName);
        if (extracted.length === 0) {
            alert('No closed 2D polylines or contours found in this DXF.');
            return;
        }
        const incomingCount = extracted.length * 2;
        if (!canAddPartsToNest(incomingCount)) {
            return;
        }

        extracted.forEach((p) => {
            const color = colorPalette[nester.parts.length % colorPalette.length];
            nester.addPart({
                name: p.name,
                polygon: p.polygon,
                holes: p.holes || [],
                quantity: 2,
                color: color
            });
        });

        renderPartsList();
        repackLayoutInstant();
        fitToView();
    }

    function parseAndAddSvg(svgContent, baseName) {
        if (typeof SvgImporter !== 'undefined' && SvgImporter.parseSvgString) {
            try {
                const result = SvgImporter.parseSvgString(svgContent, baseName);
                if (result && result.parts && result.parts.length > 0) {
                    const candidateParts = [];
                    result.parts.forEach((p) => {
                        const contours = (p.contours && p.contours.length > 0) ? p.contours :
                            (p.geometry && p.geometry.contours && p.geometry.contours.length > 0) ? p.geometry.contours :
                                p.polygon ? [p.polygon] : [];
                        if (contours.length === 0) return;

                        const allHoles = p.holes || (p.geometry && p.geometry.holes) || [];

                        if (contours.length === 1) {
                            const poly = contours[0];
                            if (!poly || !Array.isArray(poly) || poly.length < 3) return;
                            candidateParts.push({
                                name: p.name || baseName,
                                polygon: poly,
                                holes: allHoles,
                                quantity: 2,
                            });
                        } else {
                            // Multiple disjoint outer contours: add each so no shape is silently dropped
                            contours.forEach((cPoly, cIdx) => {
                                if (!cPoly || !Array.isArray(cPoly) || cPoly.length < 3) return;
                                const subHoles = allHoles.filter(h => {
                                    return h.length > 0 && GeometryUtil.pointInPolygon(h[0], cPoly);
                                });
                                candidateParts.push({
                                    name: `${p.name || baseName} #${cIdx + 1}`,
                                    polygon: cPoly,
                                    holes: subHoles,
                                    quantity: 2,
                                });
                            });
                        }
                    });

                    if (candidateParts.length > 0) {
                        const incomingCount = candidateParts.reduce((s, cp) => s + cp.quantity, 0);
                        if (!canAddPartsToNest(incomingCount)) return;
                        candidateParts.forEach((cp) => {
                            const color = colorPalette[nester.parts.length % colorPalette.length];
                            nester.addPart({ ...cp, color });
                        });
                        renderPartsList();
                        repackLayoutInstant();
                        fitToView();
                        return;
                    }
                }
                if (result && result.errors && result.errors.length > 0) {
                    console.warn('[SVG Importer] Errors:', result.errors);
                }
            } catch (err) {
                console.warn('[SVG Importer] Advanced parser fallback triggered:', err);
            }
        }

        const parser = new DOMParser();
        const doc = parser.parseFromString(svgContent, 'image/svg+xml');
        const paths = doc.querySelectorAll('path, polygon, rect');

        const candidateFallbackParts = [];
        paths.forEach((el, i) => {
            let poly = [];
            if (el.tagName.toLowerCase() === 'path') {
                const d = el.getAttribute('d');
                poly = GeometryUtil.svgPathToPolygon(d);
            } else if (el.tagName.toLowerCase() === 'polygon') {
                const pts = el.getAttribute('points').trim().split(/\s+|,/);
                for (let p = 0; p < pts.length; p += 2) {
                    poly.push({ x: parseFloat(pts[p]), y: parseFloat(pts[p + 1]) });
                }
            } else if (el.tagName.toLowerCase() === 'rect') {
                const w = parseFloat(el.getAttribute('width'));
                const h = parseFloat(el.getAttribute('height'));
                poly = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
            }

            if (poly && poly.length >= 3) {
                candidateFallbackParts.push({
                    name: `${baseName} #${i + 1}`,
                    polygon: poly,
                    quantity: 2,
                });
            }
        });

        if (candidateFallbackParts.length > 0) {
            const incomingCount = candidateFallbackParts.reduce((s, cp) => s + cp.quantity, 0);
            if (!canAddPartsToNest(incomingCount)) return;
            candidateFallbackParts.forEach((cp) => {
                const color = colorPalette[nester.parts.length % colorPalette.length];
                nester.addPart({ ...cp, color });
            });
            renderPartsList();
            repackLayoutInstant();
            fitToView();
        } else {
            alert('No valid 2D shapes found in this SVG.');
        }
    }

    // Load Sample DXF Button
    const loadSampleDxfBtn = document.getElementById('loadSampleDxfBtn');
    if (loadSampleDxfBtn) {
        loadSampleDxfBtn.addEventListener('click', async () => {
            try {
                const [r1, r2] = await Promise.all([
                    fetch('samples/sample_bracket.dxf').then(r => r.text()),
                    fetch('samples/sample_flange.dxf').then(r => r.text())
                ]);
                parseAndAddDxf(r1, 'DXF Bracket');
                parseAndAddDxf(r2, 'DXF Motor Flange');
            } catch (err) {
                console.error('Failed to load sample DXF:', err);
            }
        });
    }

    // Load Sample SVG Button
    const loadSampleSvgBtn = document.getElementById('loadSampleSvgBtn');
    if (loadSampleSvgBtn) {
        loadSampleSvgBtn.addEventListener('click', async () => {
            try {
                const [s1, s2] = await Promise.all([
                    fetch('samples/sample_gears.svg').then(r => r.text()),
                    fetch('samples/sample_enclosure.svg').then(r => r.text())
                ]);
                parseAndAddSvg(s1, 'Spur Gear');
                parseAndAddSvg(s2, 'Enclosure Mount');
            } catch (err) {
                console.error('Failed to load sample SVG:', err);
            }
        });
    }

    // ==========================================
    // 0machine LaserAI Studio Controller
    // ==========================================
    const laserAiEngine = new LaserAiEngine();
    let currentLaserPart = null;
    let currentUploadedImage = null;
    let currentActivePreset = 'eagle';
    let activeAiMode = 'standard';

    const laserAiModal = document.getElementById('laserAiModal');
    const openLaserAiBtn = document.getElementById('openLaserAiBtn');
    const openLaserAiSidebarBtn = document.getElementById('openLaserAiSidebarBtn');
    const closeLaserAiModalBtn = document.getElementById('closeLaserAiModalBtn');

    const tabPromptBtn = document.getElementById('tabPromptBtn');
    const tabTraceBtn = document.getElementById('tabTraceBtn');
    const aiPromptSection = document.getElementById('aiPromptSection');
    const aiTraceSection = document.getElementById('aiTraceSection');

    const aiPromptInput = document.getElementById('aiPromptInput');
    const targetSizeSlider = document.getElementById('targetSizeSlider');
    const targetSizeVal = document.getElementById('targetSizeVal');
    const generateLaserBtn = document.getElementById('generateLaserBtn');

    const tracerDropzone = document.getElementById('tracerDropzone');
    const tracerFileInput = document.getElementById('tracerFileInput');
    const thresholdSlider = document.getElementById('thresholdSlider');
    const thresholdVal = document.getElementById('thresholdVal');
    const smoothingSlider = document.getElementById('smoothingSlider');
    const smoothingVal = document.getElementById('smoothingVal');
    const speckleSlider = document.getElementById('speckleSlider');
    const speckleVal = document.getElementById('speckleVal');
    const invertColorsCheck = document.getElementById('invertColorsCheck');
    const retraceBtn = document.getElementById('retraceBtn');

    const studioPreviewCanvas = document.getElementById('studioPreviewCanvas');
    const studioLoadingOverlay = document.getElementById('studioLoadingOverlay');
    const studioLoadingText = document.getElementById('studioLoadingText');
    const studioErrorOverlay = document.getElementById('studioErrorOverlay');
    const studioErrorText = document.getElementById('studioErrorText');
    const retryAiBtn = document.getElementById('retryAiBtn');

    const statDim = document.getElementById('statDim');
    const statPerimeter = document.getElementById('statPerimeter');
    const statHoles = document.getElementById('statHoles');
    const statScoreLength = document.getElementById('statScoreLength');
    const statContours = document.getElementById('statContours');
    const statCost = document.getElementById('statCost');

    const apiKeyStatus = document.getElementById('apiKeyStatus');

    // CAM Layer Toggles
    const toggleCutLayer = document.getElementById('toggleCutLayer');
    const toggleScoreLayer = document.getElementById('toggleScoreLayer');
    const toggleEngraveLayer = document.getElementById('toggleEngraveLayer');
    let showCutLayer = true;
    let showScoreLayer = true;
    let showEngraveLayer = true;

    if (toggleCutLayer) {
        toggleCutLayer.addEventListener('click', () => {
            showCutLayer = !showCutLayer;
            toggleCutLayer.style.opacity = showCutLayer ? '1' : '0.35';
            if (currentLaserPart) renderStudioPreview(currentLaserPart);
        });
    }
    if (toggleScoreLayer) {
        toggleScoreLayer.addEventListener('click', () => {
            showScoreLayer = !showScoreLayer;
            toggleScoreLayer.style.opacity = showScoreLayer ? '1' : '0.35';
            if (currentLaserPart) renderStudioPreview(currentLaserPart);
        });
    }
    if (toggleEngraveLayer) {
        toggleEngraveLayer.addEventListener('click', () => {
            showEngraveLayer = !showEngraveLayer;
            toggleEngraveLayer.style.opacity = showEngraveLayer ? '1' : '0.35';
            if (currentLaserPart) renderStudioPreview(currentLaserPart);
        });
    }

    const addToNestBtn = document.getElementById('addToNestBtn');
    const exportLaserSvgBtn = document.getElementById('exportLaserSvgBtn');
    const exportLaserDxfBtn = document.getElementById('exportLaserDxfBtn');

    // Open/Close Modal (Loads instant free CAD preset on first open — NEVER burns paid AI credits on open!)
    function openLaserAiModal() {
        if (!laserAiModal) return;
        laserAiModal.classList.add('active');
        if (!currentLaserPart) {
            currentActivePreset = 'eagle';
            triggerAiGeneration({ preset: 'eagle' });
        } else {
            renderStudioPreview(currentLaserPart);
        }
    }

    function closeLaserAiModal() {
        if (!laserAiModal) return;
        laserAiModal.classList.remove('active');
    }

    if (openLaserAiBtn) openLaserAiBtn.addEventListener('click', openLaserAiModal);
    if (openLaserAiSidebarBtn) openLaserAiSidebarBtn.addEventListener('click', openLaserAiModal);
    if (closeLaserAiModalBtn) {
        closeLaserAiModalBtn.addEventListener('click', () => {
            if (laserAiModal && laserAiModal.classList.contains('standalone-mode')) {
                laserAiModal.classList.remove('standalone-mode');
            }
            closeLaserAiModal();
        });
    }

    // Auto-open LaserAI modal if URL parameter ?tool=laserai or ?modal=ai is present
    try {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('tool') === 'laserai' || urlParams.get('modal') === 'ai') {
            if (laserAiModal) {
                laserAiModal.classList.add('standalone-mode');
                openLaserAiModal();
            }
        }
    } catch (e) {
        // Ignore URL parsing errors in non-browser environments
    }

    // Close on escape or outside click
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && laserAiModal && laserAiModal.classList.contains('active')) {
            if (!laserAiModal.classList.contains('standalone-mode')) {
                closeLaserAiModal();
            }
        }
    });

    laserAiModal.addEventListener('click', (e) => {
        if (e.target === laserAiModal && !laserAiModal.classList.contains('standalone-mode')) {
            closeLaserAiModal();
        }
    });

    // Tab Navigation
    tabPromptBtn.addEventListener('click', () => {
        tabPromptBtn.classList.add('active');
        tabTraceBtn.classList.remove('active');
        aiPromptSection.style.display = 'flex';
        aiTraceSection.style.display = 'none';
    });

    tabTraceBtn.addEventListener('click', () => {
        tabTraceBtn.classList.add('active');
        tabPromptBtn.classList.remove('active');
        aiPromptSection.style.display = 'none';
        aiTraceSection.style.display = 'flex';
    });

    // Laser Mode Selection (Re-renders local image trace or free offline preset; NEVER auto-bills paid AI endpoint)
    document.querySelectorAll('.mode-card').forEach(card => {
        card.addEventListener('click', () => {
            document.querySelectorAll('.mode-card').forEach(c => c.classList.remove('active'));
            card.classList.add('active');
            activeAiMode = card.getAttribute('data-mode') || 'standard';
            if (currentUploadedImage) {
                triggerImageTrace();
            } else if (currentActivePreset) {
                triggerAiGeneration({ preset: currentActivePreset });
            }
        });
    });

    // Preset Pills (Free instant offline parametric CAD presets — 0 credits)
    document.querySelectorAll('.preset-pill').forEach(pill => {
        pill.addEventListener('click', () => {
            const preset = pill.getAttribute('data-preset');
            currentActivePreset = preset || 'eagle';
            currentUploadedImage = null;
            if (preset === 'eagle') {
                aiPromptInput.value = 'Imperial eagle woodcut emblem';
                setMode('standard');
            } else if (preset === 'wolf') {
                aiPromptInput.value = 'Geometric wolf head stencil';
                setMode('connected-stencil');
            } else if (preset === 'gear') {
                aiPromptInput.value = 'Precision industrial gear medallion';
                setMode('keychain-medallion');
            } else if (preset === 'plaque') {
                aiPromptInput.value = '0machine lab family sign established 2026';
                setMode('standard');
            } else if (preset === 'mountain') {
                aiPromptInput.value = 'Three peaks mountain layered scene';
                setMode('layered-scene');
            }
            triggerAiGeneration({ preset: preset });
        });
    });

    function setMode(modeName) {
        activeAiMode = modeName;
        document.querySelectorAll('.mode-card').forEach(c => {
            if (c.getAttribute('data-mode') === modeName) {
                c.classList.add('active');
            } else {
                c.classList.remove('active');
            }
        });
    }

    // Sliders
    targetSizeSlider.addEventListener('input', () => {
        targetSizeVal.textContent = `${targetSizeSlider.value} mm`;
    });
    targetSizeSlider.addEventListener('change', () => {
        if (currentUploadedImage) {
            triggerImageTrace();
        } else if (currentActivePreset) {
            triggerAiGeneration({ preset: currentActivePreset });
        }
    });

    thresholdSlider.addEventListener('input', () => {
        thresholdVal.textContent = thresholdSlider.value;
    });

    smoothingSlider.addEventListener('input', () => {
        smoothingVal.textContent = smoothingSlider.value;
    });

    speckleSlider.addEventListener('input', () => {
        speckleVal.textContent = `${speckleSlider.value} px`;
    });

    // Image Upload & Tracing
    tracerDropzone.addEventListener('click', () => tracerFileInput.click());
    tracerFileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) {
            handleTracerImage(e.target.files[0]);
        }
    });

    tracerDropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        tracerDropzone.style.borderColor = 'var(--accent)';
    });

    tracerDropzone.addEventListener('dragleave', () => {
        tracerDropzone.style.borderColor = '';
    });

    tracerDropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        tracerDropzone.style.borderColor = '';
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            handleTracerImage(e.dataTransfer.files[0]);
        }
    });

    function handleTracerImage(file) {
        currentUploadedImage = file;
        currentActivePreset = null;
        triggerImageTrace();
    }

    if (retraceBtn) {
        retraceBtn.addEventListener('click', () => {
            if (currentUploadedImage) {
                triggerImageTrace();
            } else {
                triggerAiGeneration({ preset: currentActivePreset || null });
            }
        });
    }

    function showStudioError(text) {
        if (studioErrorText) studioErrorText.textContent = text || "Unable to synthesize vector design.";
        if (studioErrorOverlay) studioErrorOverlay.style.display = 'flex';
    }

    function hideStudioError() {
        if (studioErrorOverlay) studioErrorOverlay.style.display = 'none';
    }

    if (retryAiBtn) {
        retryAiBtn.addEventListener('click', () => {
            hideStudioError();
            triggerAiGeneration({ preset: currentActivePreset || null });
        });
    }

    // AI Generation Runner
    async function triggerAiGeneration(opts = {}) {
        hideStudioError();
        showStudioLoading(opts.preset ? "Loading CAD template..." : "Synthesizing CAD vectors with 0Machine AI...");
        const prompt = aiPromptInput.value || "Imperial eagle woodcut emblem";
        const targetWidth = parseFloat(targetSizeSlider.value) || 120;

        try {
            const result = await laserAiEngine.generateFromPrompt(prompt, activeAiMode, {
                targetWidthMm: targetWidth,
                smoothing: parseFloat(smoothingSlider.value) || 1.5,
                speckleFilter: parseInt(speckleSlider.value) || 12,
                preset: opts.preset || null
            });
            currentLaserPart = result;
            renderStudioPreview(result);
        } catch (err) {
            console.error("AI Generation failed:", err);
            showStudioError(err.message);
        } finally {
            hideStudioLoading();
        }
    }

    // Image Trace Runner
    async function triggerImageTrace() {
        if (!currentUploadedImage) return;
        hideStudioError();
        showStudioLoading("Extracting vector contours & holes...");
        try {
            const result = await laserAiEngine.traceImage(currentUploadedImage, {
                threshold: parseInt(thresholdSlider.value) || 128,
                smoothing: parseFloat(smoothingSlider.value) || 1.5,
                speckleFilter: parseInt(speckleSlider.value) || 12,
                invert: invertColorsCheck.checked,
                targetWidthMm: parseFloat(targetSizeSlider.value) || 120,
                mode: activeAiMode,
                name: currentUploadedImage.name.replace(/\.[^/.]+$/, "")
            });
            currentLaserPart = result;
            renderStudioPreview(result);
        } catch (err) {
            console.error("Trace failed:", err);
            showStudioError(err.message);
        } finally {
            hideStudioLoading();
        }
    }

    if (generateLaserBtn) {
        generateLaserBtn.addEventListener('click', () => {
            currentActivePreset = null;
            currentUploadedImage = null;
            triggerAiGeneration({ preset: null });
        });
    }

    // Animated Typewriter Prompts inside Chat Input + Enter-to-Generate
    const STUDIO_TYPED_PROMPTS = [
        "Star Wars TIE fighter with intricate hexagonal wing cutouts",
        "Geometric wolf emblem — 3-layer Baltic birch wall art",
        "Celtic six-fold mandala coaster with crisp filigree",
        "Wooden family sign plaque 'EST. 2026' with floral border",
        "Mechanical clockwork owl stencil with connected ribs",
        "Minimalist stag head keychain medallion with top hole"
    ];

    if (aiPromptInput) {
        try {
            const urlObj = new URL(window.location.href);
            const urlPrompt = urlObj.searchParams.get('prompt');
            if (urlPrompt && urlPrompt.trim().length > 0) {
                aiPromptInput.value = urlPrompt.trim();
                aiPromptInput.focus();
                urlObj.searchParams.delete('prompt');
                urlObj.searchParams.delete('t');
                window.history.replaceState({}, document.title, `${urlObj.pathname}${urlObj.search}${urlObj.hash}`);
            }
        } catch (err) {
            // ignore URL parsing errors
        }

        aiPromptInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                currentActivePreset = null;
                currentUploadedImage = null;
                triggerAiGeneration({ preset: null });
            }
        });

        const prefersReducedMotion =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        if (!prefersReducedMotion) {
            let promptIdx = 0;
            let charIdx = STUDIO_TYPED_PROMPTS[0].length;
            let isDeleting = true;
            let typewriterTimer = null;

            const scheduleTypewriter = (delay) => {
                if (typewriterTimer) clearTimeout(typewriterTimer);
                typewriterTimer = setTimeout(stepTypewriter, delay);
            };

            const stepTypewriter = () => {
                if (aiPromptInput.value.trim().length > 0) {
                    scheduleTypewriter(600);
                    return;
                }
                const full = STUDIO_TYPED_PROMPTS[promptIdx];
                if (!isDeleting) {
                    charIdx += 1;
                    aiPromptInput.placeholder = `${full.slice(0, charIdx)}|`;
                    if (charIdx >= full.length) {
                        isDeleting = true;
                        scheduleTypewriter(1700);
                        return;
                    }
                    scheduleTypewriter(48);
                } else {
                    charIdx = Math.max(0, charIdx - 1);
                    aiPromptInput.placeholder = charIdx > 0 ? `${full.slice(0, charIdx)}|` : '|';
                    if (charIdx === 0) {
                        isDeleting = false;
                        promptIdx = (promptIdx + 1) % STUDIO_TYPED_PROMPTS.length;
                        scheduleTypewriter(320);
                        return;
                    }
                    scheduleTypewriter(26);
                }
            };

            scheduleTypewriter(1700);
        }
    }

    function showStudioLoading(text) {
        if (studioLoadingText) studioLoadingText.textContent = text;
        if (studioLoadingOverlay) studioLoadingOverlay.style.display = 'flex';
    }

    function hideStudioLoading() {
        if (studioLoadingOverlay) studioLoadingOverlay.style.display = 'none';
    }

    // Render CAD Vector Preview
    function renderStudioPreview(part) {
        if (!part || !studioPreviewCanvas) return;
        const ctx = studioPreviewCanvas.getContext('2d');
        const cw = studioPreviewCanvas.width = 600;
        const ch = studioPreviewCanvas.height = 460;

        ctx.clearRect(0, 0, cw, ch);

        // Obsidian CAD Background
        ctx.fillStyle = '#09090B';
        ctx.fillRect(0, 0, cw, ch);

        // Draw Millimeter Engineering Grid
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.lineWidth = 1;
        const gridStep = 25;
        for (let x = 0; x < cw; x += gridStep) {
            ctx.beginPath();
            ctx.moveTo(x, 0); ctx.lineTo(x, ch);
            ctx.stroke();
        }
        for (let y = 0; y < ch; y += gridStep) {
            ctx.beginPath();
            ctx.moveTo(0, y); ctx.lineTo(cw, y);
            ctx.stroke();
        }

        const poly = part.polygon;
        const holes = part.holes || [];
        const scoreLines = part.scoreLines || part.scores || [];
        const engravePolys = part.engravePolys || [];
        if (!poly || poly.length < 3) return;

        // Bounding Box
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        poly.forEach(p => {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
        });

        const partW = maxX - minX || 1;
        const partH = maxY - minY || 1;

        // Auto-scale with 50px margin
        const margin = 50;
        const scale = Math.min((cw - margin * 2) / partW, (ch - margin * 2) / partH);
        const offsetX = (cw - partW * scale) / 2 - minX * scale;
        const offsetY = (ch - partH * scale) / 2 - minY * scale;

        const toScreen = (p) => ({
            x: p.x * scale + offsetX,
            y: p.y * scale + offsetY
        });

        // 1. LAYER 02: ENGRAVE (Black / Solid Fill Silhouette)
        if (showEngraveLayer) {
            ctx.save();
            ctx.beginPath();
            const p0 = toScreen(poly[0]);
            ctx.moveTo(p0.x, p0.y);
            poly.slice(1).forEach(p => {
                const sp = toScreen(p);
                ctx.lineTo(sp.x, sp.y);
            });
            ctx.closePath();

            // Cutout holes in fill using evenodd rule
            holes.forEach(hole => {
                if (hole.length > 2) {
                    const hp0 = toScreen(hole[0]);
                    ctx.moveTo(hp0.x, hp0.y);
                    hole.slice(1).forEach(p => {
                        const sp = toScreen(p);
                        ctx.lineTo(sp.x, sp.y);
                    });
                    ctx.closePath();
                }
            });

            ctx.fillStyle = 'rgba(254, 119, 51, 0.08)';
            ctx.fill('evenodd');

            // Draw any explicit raster/engrave geometry
            if (engravePolys && engravePolys.length > 0) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
                engravePolys.forEach(ep => {
                    if (ep.length > 2) {
                        ctx.beginPath();
                        const ep0 = toScreen(ep[0]);
                        ctx.moveTo(ep0.x, ep0.y);
                        ep.slice(1).forEach(p => {
                            const sp = toScreen(p);
                            ctx.lineTo(sp.x, sp.y);
                        });
                        ctx.closePath();
                        ctx.fill();
                    }
                });
            }
            ctx.restore();
        }

        // 2. LAYER 01: SCORE (Blue #3B82F6 - LightBurn Layer 01 / DXF SCORE)
        if (showScoreLayer && scoreLines && scoreLines.length > 0) {
            ctx.save();
            ctx.shadowColor = 'rgba(59, 130, 246, 0.5)';
            ctx.shadowBlur = 6;
            ctx.strokeStyle = '#3B82F6';
            ctx.lineWidth = 1.8;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            scoreLines.forEach(line => {
                if (line && line.length > 1) {
                    ctx.beginPath();
                    const sp0 = toScreen(line[0]);
                    ctx.moveTo(sp0.x, sp0.y);
                    line.slice(1).forEach(p => {
                        const sp = toScreen(p);
                        ctx.lineTo(sp.x, sp.y);
                    });
                    ctx.stroke();
                }
            });
            ctx.restore();
        }

        // 3. LAYER 00: CUT (Neon Red #EF4444 - LightBurn Layer 00 / DXF CUT)
        if (showCutLayer) {
            ctx.save();
            ctx.shadowColor = 'rgba(239, 68, 68, 0.6)';
            ctx.shadowBlur = 8;
            ctx.strokeStyle = '#EF4444';
            ctx.lineWidth = 2.4;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            // Outer cut perimeter
            ctx.beginPath();
            const p0 = toScreen(poly[0]);
            ctx.moveTo(p0.x, p0.y);
            poly.slice(1).forEach(p => {
                const sp = toScreen(p);
                ctx.lineTo(sp.x, sp.y);
            });
            ctx.closePath();
            ctx.stroke();

            // Inner cutouts (Holes)
            ctx.strokeStyle = '#F87171';
            ctx.lineWidth = 1.8;
            holes.forEach(hole => {
                if (hole.length > 2) {
                    ctx.beginPath();
                    const hp0 = toScreen(hole[0]);
                    ctx.moveTo(hp0.x, hp0.y);
                    hole.slice(1).forEach(p => {
                        const sp = toScreen(p);
                        ctx.lineTo(sp.x, sp.y);
                    });
                    ctx.closePath();
                    ctx.stroke();
                }
            });
            ctx.restore();
        }

        // 4. Draw CAD Dimension Callouts
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';

        // Bottom width dimension
        const botY = maxY * scale + offsetY + 22;
        ctx.fillText(`W: ${part.stats.width} mm`, cw / 2, Math.min(botY, ch - 8));

        // Left height dimension
        ctx.save();
        ctx.translate(Math.max(minX * scale + offsetX - 18, 12), ch / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText(`H: ${part.stats.height} mm`, 0, 0);
        ctx.restore();

        ctx.restore();

        // Update Telemetry HUD
        if (statDim) statDim.textContent = `${part.stats.width} × ${part.stats.height} mm`;
        if (statPerimeter) statPerimeter.textContent = `${part.stats.cutPerimeterMm || 0} mm`;
        if (statScoreLength) statScoreLength.textContent = `${part.stats.scoreLengthMm || 0} mm`;
        if (statContours) statContours.textContent = `${part.stats.closedContours || 1} Closed Loop${(part.stats.closedContours || 1) === 1 ? '' : 's'}`;
        if (statHoles) statHoles.textContent = `${part.stats.holesCount || 0} Cutout${(part.stats.holesCount || 0) === 1 ? '' : 's'}`;
        if (statCost) {
            const rawMad = Number(part.stats.estCostMad) || 0;
            statCost.textContent = costCalc.formatMoney(rawMad * 0.10, 'USD');
        }
    }

    // Add to Active Nesting Inventory & Auto-Pack
    if (addToNestBtn) {
        addToNestBtn.addEventListener('click', () => {
            if (!currentLaserPart) return;
            if (!canAddPartsToNest(2)) return;

            const color = colorPalette[nester.parts.length % colorPalette.length];
            const partName = currentLaserPart.name || 'Laser_AI_Part';

            nester.addPart({
                name: partName,
                polygon: currentLaserPart.polygon,
                holes: currentLaserPart.holes || [],
                scoreLines: currentLaserPart.scoreLines || currentLaserPart.scores || [],
                quantity: 2,
                color: color
            });

            renderPartsList();

            // Auto-pack so user immediately sees their part placed on the sheet
            try {
                const instances = nester.expandInstances().sort((a, b) => b.area - a.area);
                if (instances.length > 0) {
                    nester.bestResult = nester.evaluateSequence(instances);
                    nester.finalizeBestResult(nester.bestResult);
                    updateSheetPagination();
                    updateDevis(nester.bestResult);
                    if (hudEfficiency) hudEfficiency.innerHTML = `${nester.bestResult.compactEfficiency}<span>%</span>`;
                    if (hudPlaced) hudPlaced.textContent = `${nester.bestResult.totalPlaced} / ${nester.bestResult.totalItems}`;
                    if (hudSharedCut) hudSharedCut.innerHTML = `${nester.bestResult.sharedCutMm || 0} mm`;
                }
            } catch (e) {
                console.warn('Auto-pack layout error:', e);
            }

            fitToView();
            draw();
            closeLaserAiModal();

            // Status message
            const statusText = document.getElementById('statusText');
            if (statusText) statusText.textContent = `✓ Added "${partName}" to sheet & optimized layout!`;
        });
    }

    // Export Laser SVG
    if (exportLaserSvgBtn) {
        exportLaserSvgBtn.addEventListener('click', () => {
            if (!currentLaserPart || !currentLaserPart.svgString) return;
            downloadFile(currentLaserPart.svgString, `${currentLaserPart.name || 'laser_part'}.svg`, 'image/svg+xml');
        });
    }

    // Export CAD DXF
    if (exportLaserDxfBtn) {
        exportLaserDxfBtn.addEventListener('click', () => {
            if (!currentLaserPart || !currentLaserPart.dxfString) return;
            downloadFile(currentLaserPart.dxfString, `${currentLaserPart.name || 'laser_part'}.dxf`, 'application/dxf');
        });
    }

    function downloadFile(content, fileName, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // Initial render: greedy solution for instant visualization (<25ms)
    try {
        const instances = nester.expandInstances().sort((a, b) => b.area - a.area);
        if (instances.length > 0) {
            nester.bestResult = nester.evaluateSequence(instances);
            nester.finalizeBestResult(nester.bestResult);
            updateSheetPagination();
            updateDevis(nester.bestResult);
            if (hudEfficiency) hudEfficiency.innerHTML = `${nester.bestResult.compactEfficiency}<span>%</span>`;
            if (hudPlaced) hudPlaced.textContent = `${nester.bestResult.totalPlaced} / ${nester.bestResult.totalItems}`;
            if (hudSharedCut) hudSharedCut.innerHTML = `${nester.bestResult.sharedCutMm || 0} mm`;
        }
    } catch (e) {
        console.warn('Initial layout generation error:', e);
    }

    // ==========================================
    // 0machine AI Recharge Wallet Controller
    // ==========================================
    const aiWalletBalanceText = document.getElementById('aiWalletBalanceText');
    const rechargeAiWalletBtn = document.getElementById('rechargeAiWalletBtn');
    const aiRechargeModal = document.getElementById('aiRechargeModal');
    const closeRechargeModalBtn = document.getElementById('closeRechargeModalBtn');
    const confirmRechargeBtn = document.getElementById('confirmRechargeBtn');
    let selectedRechargePack = 'pack_300';

    function getLoggedSessionInfo() {
        try {
            const sbKey = Object.keys(localStorage).find(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
            if (sbKey) {
                const parsed = JSON.parse(localStorage.getItem(sbKey) || '{}');
                const sessionObj = parsed?.currentSession || parsed;
                const userObj = sessionObj?.user || parsed?.user || null;
                const accessToken = sessionObj?.access_token || parsed?.access_token || null;
                const refreshToken = sessionObj?.refresh_token || parsed?.refresh_token || null;
                const expiresAt = typeof sessionObj?.expires_at === 'number'
                    ? sessionObj.expires_at
                    : (typeof parsed?.expires_at === 'number' ? parsed.expires_at : null);
                return {
                    userId: userObj?.id || null,
                    userEmail: userObj?.email || null,
                    accessToken,
                    refreshToken,
                    expiresAt,
                    sbKey
                };
            }
        } catch (_) { }
        return { userId: null, userEmail: null, accessToken: null, refreshToken: null, expiresAt: null, sbKey: null };
    }

    async function getValidNestAccessToken(forceRefresh = false) {
        const info = getLoggedSessionInfo();
        const nowSec = Math.floor(Date.now() / 1000);
        const isExpiringSoon = typeof info.expiresAt === 'number' && info.expiresAt <= nowSec + 60;

        if (!forceRefresh && info.accessToken && !isExpiringSoon) {
            return info.accessToken;
        }

        if (!info.refreshToken || !info.sbKey) {
            return forceRefresh ? null : info.accessToken;
        }

        try {
            const refreshRes = await fetch(`${SUPABASE_REST_URL}/auth/v1/token?grant_type=refresh_token`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_PUBLIC_ANON_KEY,
                },
                body: JSON.stringify({ refresh_token: info.refreshToken })
            });
            if (!refreshRes.ok) {
                return null;
            }
            const refreshed = await refreshRes.json();
            if (refreshed && refreshed.access_token) {
                const existing = JSON.parse(localStorage.getItem(info.sbKey) || '{}');
                const updated = existing && existing.currentSession
                    ? { ...existing, currentSession: { ...existing.currentSession, ...refreshed } }
                    : { ...existing, ...refreshed };
                localStorage.setItem(info.sbKey, JSON.stringify(updated));
                return refreshed.access_token;
            }
        } catch (err) {
            console.warn('[Nest Auth] Token refresh failed:', err);
        }
        return null;
    }

    function resolveBillingApiBase() {
        const configuredApiBase = typeof runtimeCfg.billingApiUrl === 'string' ? runtimeCfg.billingApiUrl.trim().replace(/\/+$/, '') : '';
        if (isStagingNestRuntime) {
            if (!configuredApiBase) {
                throw new Error('Staging isolation error: missing billingApiUrl in /nest runtime config.');
            }
            let apiHost = '';
            try {
                apiHost = new URL(configuredApiBase).hostname.toLowerCase();
            } catch (_) {
                throw new Error('Staging isolation error: invalid billingApiUrl in /nest runtime config.');
            }
            if (apiHost === '0machine.com' || apiHost === 'www.0machine.com' || apiHost === 'app.0machine.com') {
                throw new Error(`Staging isolation error: /nest billingApiUrl cannot target production (${apiHost}).`);
            }
            return configuredApiBase;
        }
        if (configuredApiBase) {
            return configuredApiBase;
        }
        const host = window.location.hostname;
        if (host === 'localhost' || host === '127.0.0.1') {
            return window.location.port === '3000' ? '' : 'http://localhost:3000';
        }
        if (host === 'www.0machine.com') {
            return '';
        }
        return 'https://www.0machine.com';
    }

    async function fetchAiWalletBalance() {
        const { userId, accessToken } = getLoggedSessionInfo();
        if (!userId || !accessToken) {
            if (aiWalletBalanceText) aiWalletBalanceText.textContent = '0';
            return;
        }

        try {
            const apiUrl = `${resolveBillingApiBase()}/api/ai-wallet`;
            const res = await fetch(apiUrl, {
                headers: {
                    'Authorization': `Bearer ${accessToken}`
                }
            });
            if (res.ok) {
                const data = await res.json();
                const bal = data.wallet?.balance ?? 0;
                if (aiWalletBalanceText) aiWalletBalanceText.textContent = String(bal);
            }
        } catch (err) {
            console.warn('[AI Wallet] Could not fetch balance:', err);
        }
    }

    if (rechargeAiWalletBtn && aiRechargeModal) {
        rechargeAiWalletBtn.addEventListener('click', () => {
            aiRechargeModal.style.display = 'flex';
        });
    }

    if (closeRechargeModalBtn && aiRechargeModal) {
        closeRechargeModalBtn.addEventListener('click', () => {
            aiRechargeModal.style.display = 'none';
        });
    }

    document.querySelectorAll('.recharge-pack-card').forEach(card => {
        card.addEventListener('click', () => {
            document.querySelectorAll('.recharge-pack-card').forEach(c => {
                c.classList.remove('active');
            });
            card.classList.add('active');
            selectedRechargePack = card.getAttribute('data-pack') || 'pack_300';
        });
    });

    if (confirmRechargeBtn) {
        confirmRechargeBtn.addEventListener('click', async () => {
            confirmRechargeBtn.disabled = true;
            confirmRechargeBtn.textContent = 'Initializing Stripe Checkout...';
            try {
                let accessToken = await getValidNestAccessToken(false);
                if (!accessToken) {
                    const goLogin = confirm('Your session has expired. Please sign in again before purchasing AI credits. Go to sign-in page now?');
                    if (goLogin) window.location.href = '/';
                    confirmRechargeBtn.disabled = false;
                    confirmRechargeBtn.textContent = 'Proceed to Secure Stripe Checkout ↗';
                    return;
                }
                const apiUrl = `${resolveBillingApiBase()}/api/checkout-session`;
                const requestInit = (token) => ({
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        type: 'ai_recharge',
                        mode: 'payment',
                        packageId: selectedRechargePack,
                        redirectOrigin: window.location.origin
                    })
                });
                let res = await fetch(apiUrl, requestInit(accessToken));
                if (res.status === 401) {
                    const refreshedToken = await getValidNestAccessToken(true);
                    if (refreshedToken) {
                        accessToken = refreshedToken;
                        res = await fetch(apiUrl, requestInit(accessToken));
                    }
                }

                const data = await res.json().catch(() => ({}));
                if (res.status === 401) {
                    const goLogin = confirm('Your session has expired. Please sign in again to continue to checkout. Go to sign-in page now?');
                    if (goLogin) window.location.href = '/';
                    confirmRechargeBtn.disabled = false;
                    confirmRechargeBtn.textContent = 'Proceed to Secure Stripe Checkout ↗';
                    return;
                }
                if (res.ok && data && data.url) {
                    window.location.href = data.url;
                } else {
                    alert(data.error || 'Unable to open Stripe checkout session.');
                    confirmRechargeBtn.disabled = false;
                    confirmRechargeBtn.textContent = 'Proceed to Secure Stripe Checkout ↗';
                }
            } catch (err) {
                alert('Connection error: ' + err.message);
                confirmRechargeBtn.disabled = false;
                confirmRechargeBtn.textContent = 'Proceed to Secure Stripe Checkout ↗';
            }
        });
    }

    window.addEventListener('ai-credits-updated', (e) => {
        if (e.detail && e.detail.remainingCredits !== undefined && aiWalletBalanceText) {
            aiWalletBalanceText.textContent = String(e.detail.remainingCredits);
        }
    });

    window.addEventListener('ai-credits-insufficient', () => {
        if (aiRechargeModal) aiRechargeModal.style.display = 'flex';
    });

    // Initial wallet balance check
    fetchAiWalletBalance();

    renderPartsList();
    renderInspector();
    fitToView();
    draw();
});

