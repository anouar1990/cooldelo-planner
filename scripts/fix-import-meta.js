const fs = require('fs');
const path = require('path');

const jsDir = path.join(__dirname, '../web-build/_expo/static/js/web');

if (fs.existsSync(jsDir)) {
    const files = fs.readdirSync(jsDir).filter(f => f.endsWith('.js'));
    for (const file of files) {
        const filePath = path.join(jsDir, file);
        let code = fs.readFileSync(filePath, 'utf8');
        
        // Replace import.meta with a safe dummy object to prevent SyntaxError in non-module scripts
        const newCode = code.replace(/import\.meta/g, '({url: ""})');
        
        if (code !== newCode) {
            fs.writeFileSync(filePath, newCode);
            console.log(`Fixed import.meta in ${file}`);
        }
    }
} else {
    console.log('No web-build JS directory found.');
}

// Ensure auth/callback route exists in web-build for OAuth redirects
const callbackSource = path.join(__dirname, '../public/auth/callback.html');
if (fs.existsSync(callbackSource)) {
    const webBuildAuthDir = path.join(__dirname, '../web-build/auth');
    const webBuildAuthCallbackDir = path.join(__dirname, '../web-build/auth/callback');
    
    if (!fs.existsSync(webBuildAuthDir)) fs.mkdirSync(webBuildAuthDir, { recursive: true });
    if (!fs.existsSync(webBuildAuthCallbackDir)) fs.mkdirSync(webBuildAuthCallbackDir, { recursive: true });
    
    fs.copyFileSync(callbackSource, path.join(webBuildAuthDir, 'callback.html'));
    fs.copyFileSync(callbackSource, path.join(webBuildAuthCallbackDir, 'index.html'));
    console.log('Successfully generated auth/callback/index.html and auth/callback.html');
}


// Ensure public/nest is copied into web-build/nest
const nestSource = path.join(__dirname, '../public/nest');
const nestDest = path.join(__dirname, '../web-build/nest');
if (fs.existsSync(nestSource)) {
    if (fs.cpSync) {
        fs.cpSync(nestSource, nestDest, { recursive: true });
    } else {
        const { execSync } = require('child_process');
        execSync(`cp -r "${nestSource}" "${nestDest}"`);
    }
    console.log('Successfully copied public/nest to web-build/nest');

    // Emit public client runtime configuration for /nest (no secrets — public URLs/anon key only).
    // Fail closed during preview/staging builds if staging points to production or lacks explicit config.
    const resolvedAppEnv = (
        process.env.EXPO_PUBLIC_APP_ENV ||
        (process.env.VERCEL_ENV === 'preview' ? 'staging' : process.env.VERCEL_ENV || 'production')
    ).toLowerCase().trim();
    const isStagingBuild = resolvedAppEnv === 'staging' || resolvedAppEnv === 'preview';
    const publicSupabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').trim();
    const publicSupabaseAnonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '').trim();
    const publicBillingApiUrl = (process.env.EXPO_PUBLIC_BILLING_API_URL || '').trim().replace(/\/+$/, '');

    if (isStagingBuild) {
        if (!publicSupabaseUrl || publicSupabaseUrl.includes('kfydsuuelaxaffntdjxh')) {
            throw new Error(
                '[fix-import-meta] Staging build blocked: EXPO_PUBLIC_SUPABASE_URL must be set to staging Supabase (not kfydsuuelaxaffntdjxh).'
            );
        }
        if (!publicSupabaseAnonKey) {
            throw new Error(
                '[fix-import-meta] Staging build blocked: EXPO_PUBLIC_SUPABASE_ANON_KEY must be configured.'
            );
        }
        let parsedBillingHost = '';
        try {
            parsedBillingHost = new URL(publicBillingApiUrl).hostname.toLowerCase();
        } catch {
            throw new Error(
                '[fix-import-meta] Staging build blocked: EXPO_PUBLIC_BILLING_API_URL must be a valid staging http(s) URL.'
            );
        }
        if (['0machine.com', 'www.0machine.com', 'app.0machine.com'].includes(parsedBillingHost)) {
            throw new Error(
                `[fix-import-meta] Staging build blocked: EXPO_PUBLIC_BILLING_API_URL cannot target production (${parsedBillingHost}).`
            );
        }
    }

    const runtimeConfigPayload = {
        appEnv: resolvedAppEnv,
        supabaseUrl: publicSupabaseUrl || '',
        supabaseAnonKey: publicSupabaseAnonKey || '',
        billingApiUrl: publicBillingApiUrl || '',
    };
    fs.writeFileSync(
        path.join(nestDest, 'runtime-config.js'),
        `window.__OMACHINE_RUNTIME_CONFIG__ = ${JSON.stringify(runtimeConfigPayload)};\n`
    );
    console.log('Generated web-build/nest/runtime-config.js');
}

// Copy icon and favicon assets to web-build root
const publicFiles = ['icon.svg', 'favicon.svg', 'favicon.png', 'favicon.ico', 'icon-192.png', 'icon-512.png', 'apple-icon.png', 'manifest.json', 'logo.png', 'paywall_hero.png', 'paywall_hero.webp', 'refund.html'];
for (const file of publicFiles) {
    const src = path.join(__dirname, '../public', file);
    const dest = path.join(__dirname, '../web-build', file);
    if (fs.existsSync(src)) {
        fs.copyFileSync(src, dest);
        console.log(`Successfully copied public/${file} to web-build/${file}`);
    }
}

// Copy Android App Links Digital Asset Links (.well-known/assetlinks.json) to web-build
const wellKnownSource = path.join(__dirname, '../public/.well-known');
const wellKnownDest = path.join(__dirname, '../web-build/.well-known');
if (fs.existsSync(wellKnownSource)) {
    fs.cpSync(wellKnownSource, wellKnownDest, { recursive: true });
    console.log('Successfully copied public/.well-known to web-build/.well-known');
}

// Copy layered logo parts used by AnimatedLogo
const logoPartsSource = path.join(__dirname, '../public/logo-parts');
const logoPartsDest = path.join(__dirname, '../web-build/logo-parts');
if (fs.existsSync(logoPartsSource)) {
    if (fs.cpSync) {
        fs.cpSync(logoPartsSource, logoPartsDest, { recursive: true });
    } else {
        const { execSync } = require('child_process');
        execSync(`cp -r "${logoPartsSource}" "${logoPartsDest}"`);
    }
    console.log('Successfully copied public/logo-parts to web-build/logo-parts');
}

// Replace %PUBLIC_URL% in web-build/index.html
const indexHtmlPath = path.join(__dirname, '../web-build/index.html');
if (fs.existsSync(indexHtmlPath)) {
    let indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
    indexHtml = indexHtml.replace(/%PUBLIC_URL%\//g, '/').replace(/%PUBLIC_URL%/g, '');
    fs.writeFileSync(indexHtmlPath, indexHtml);
    console.log('Successfully normalized %PUBLIC_URL% in web-build/index.html');

    // Belt-and-suspenders SPA route entry files for Vercel cleanUrls: true
    // Guarantees Stripe /success, AI recharge /dashboard, and /paywall always
    // return HTTP 200 with full SPA HTML + query params preserved.
    const { execSync } = require('child_process');
    const safeGit = (cmd) => {
        try {
            return execSync(cmd, { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'ignore'] })
                .toString()
                .trim();
        } catch {
            return '';
        }
    };
    const pkRaw = (process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY || '').trim();
    const stripeModeHint = /^pk_test_/i.test(pkRaw)
        ? 'test'
        : /^pk_live_/i.test(pkRaw)
        ? 'live'
        : 'unknown';
    const envMetaPayload = {
        deploymentEnv: (
            process.env.VERCEL_ENV ||
            process.env.EXPO_PUBLIC_APP_ENV ||
            process.env.NODE_ENV ||
            ''
        ).toLowerCase().trim(),
        gitBranch: (process.env.VERCEL_GIT_COMMIT_REF || safeGit('git rev-parse --abbrev-ref HEAD') || '').trim(),
        commitSha: (process.env.VERCEL_GIT_COMMIT_SHA || safeGit('git rev-parse --short HEAD') || '').trim().slice(0, 12),
        stripeMode: stripeModeHint,
        billingApiUrl: (process.env.EXPO_PUBLIC_BILLING_API_URL || '').trim(),
    };
    const envMetaScript = `<script id="0machine-env-meta">window.__OMACHINE_ENV_META__ = ${JSON.stringify(envMetaPayload)};</script>`;
    if (indexHtml.includes('</head>') && !indexHtml.includes('id="0machine-env-meta"')) {
        indexHtml = indexHtml.replace('</head>', `  ${envMetaScript}\n  </head>`);
        fs.writeFileSync(indexHtmlPath, indexHtml);
        console.log('Injected safe window.__OMACHINE_ENV_META__ into web-build/index.html');
    }

    const spaAliasFiles = ['success.html', 'dashboard.html', 'paywall.html'];
    for (const aliasFile of spaAliasFiles) {
        fs.copyFileSync(indexHtmlPath, path.join(__dirname, '../web-build', aliasFile));
        console.log(`Generated SPA entry web-build/${aliasFile}`);
    }
}
