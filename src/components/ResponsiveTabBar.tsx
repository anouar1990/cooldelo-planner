import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions, Platform, Image, ScrollView, Linking, Modal, AccessibilityInfo, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { 
    LayoutDashboard, LogOut, Calculator, Package, Calendar, Zap, 
    FileText, Grid, Library, HelpCircle, Receipt, Factory, 
    Bot, Sliders, Sparkles, Menu, X, Settings,
    PanelLeftClose, PanelLeftOpen, Monitor, Crown,
    Wrench, ChevronRight, ChevronDown, Box, Home, Layers,
    Image as ImageIcon, Cpu, CircleDot, Puzzle, Grid2x2, Mountain,
    FlaskConical, Users, Eye, ShieldCheck, Link2
} from 'lucide-react-native';
import {
    FREE_WORKSHOP_TOOLS,
    DEFAULT_FREE_TOOL_SLUG,
    type FreeToolIconName,
} from '../lib/freeToolsCatalog';
import { useAuth } from '../hooks/useAuth';
import { useSubscription } from '../hooks/useSubscription';
import { useAiWallet } from '../hooks/useAiWallet';
import { useLanguage } from '../context/LanguageContext';
import { useRequireVerification } from '../context/VerificationContext';
import { useSidebar } from '../context/SidebarContext';
import { useWorkshop } from '../context/WorkshopContext';
import { AnimatedLogo } from './AnimatedLogo';
import Svg, { Circle, Path } from 'react-native-svg';

const COLORS = {
    bg: '#09090B',
    surface: '#0E0E11',
    border: 'rgba(255,255,255,0.08)',
    primary: '#FE7733',
    neonLime: '#B1FA63',
    textSub: '#A1A1AA',
    text: '#FAFAFA',
};

const ICONS: Record<string, any> = {
    Dashboard: LayoutDashboard,
    'LaserAI Studio': Sparkles,
    'Cost Calculator': Calculator,
    'Laser Tools': Sliders,
    Materials: Package,
    Orders: Calendar,
    'Production': Factory,
    'Laser Presets': Zap,
    'Quote Generator': FileText,
    'Invoice Generator': Receipt,
    'Design Library': Library,
    'Nesting Estimator': Grid,
    'Laser Expert': Bot,
    'Free Tools': Wrench,
    'Beta Lab': FlaskConical,
};

const BETA_LAB_ITEMS = [
    { id: 'batch', label: 'Batch Names', icon: Users, anim: 'beta-batch' },
    { id: 'proof', label: 'Client Proof', icon: Eye, anim: 'beta-proof' },
    { id: 'cleaner', label: 'SVG Cleaner', icon: ShieldCheck, anim: 'beta-cleaner' },
    { id: 'quotelink', label: 'Quote Link', icon: Link2, anim: 'beta-link' },
];

const ICON_ANIM_KEYS: Record<string, string> = {
    'Dashboard': 'dashboard',
    'Design Library': 'vault',
    'LaserAI Studio': 'laserai',
    'Laser Tools': 'sliders',
    'Nesting Estimator': 'nesting',
    'Invoice Generator': 'invoice',
    'Cost Calculator': 'calculator',
    'Free Tools': 'wrench',
    'Beta Lab': 'prolab',
    'Materials': 'materials',
    'Orders': 'orders',
    'Production': 'production',
    'Laser Presets': 'presets',
    'Quote Generator': 'quote',
    'Laser Expert': 'bot',
};

const FREE_TOOL_ICONS: Record<FreeToolIconName, any> = {
    box: Box,
    home: Home,
    grid: Grid,
    layers: Layers,
    image: ImageIcon,
    cpu: Cpu,
    'circle-dot': CircleDot,
    mountain: Mountain,
    puzzle: Puzzle,
    'grid-2x2': Grid2x2,
};

export function ResponsiveTabBar({ state, descriptors, navigation }: any) {
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const { signOut, displayName, avatarUrl, isEmailVerified } = useAuth();
    const { openVerificationModal } = useRequireVerification();
    const { isPro, isStarter } = useSubscription();
    const { wallet, balance, loading: walletLoading } = useAiWallet();
    const creditsPool = Math.max(balance + wallet.lifetimeUsed, wallet.lifetimePurchased, balance, isPro ? 100 : 10);
    const creditsPct = creditsPool > 0
        ? Math.max(0, Math.min(100, Math.round((balance / creditsPool) * 100)))
        : 0;
    const creditsFillPct = balance > 0 ? Math.max(4, creditsPct) : 0;
    const isCreditsLow = !walletLoading && balance > 0 && creditsPct <= 15;
    const { t } = useLanguage();
    const { isCollapsed, isHovered, isOpen, setHovered, toggleSidebar } = useSidebar();
    const { orders, isSampleData } = useWorkshop();
    const [showMobileMore, setShowMobileMore] = useState(false);
    const [freeToolsExpanded, setFreeToolsExpanded] = useState(false);
    const [betaLabExpanded, setBetaLabExpanded] = useState(false);
    const prevRouteNameRef = useRef<string | undefined>(state.routes[state.index]?.name);
    const [reduceMotion, setReduceMotion] = useState(false);
    const activeTabScale = useRef(new Animated.Value(1)).current;

    const currentRouteName = state.routes[state.index]?.name;
    useEffect(() => {
        if (currentRouteName === 'Free Tools' && prevRouteNameRef.current !== 'Free Tools') {
            setFreeToolsExpanded(true);
        }
        if (currentRouteName === 'Beta Lab' && prevRouteNameRef.current !== 'Beta Lab') {
            setBetaLabExpanded(true);
        }
        prevRouteNameRef.current = currentRouteName;
    }, [currentRouteName]);

    useEffect(() => {
        let mounted = true;
        if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
            setReduceMotion(mq.matches);
            const listener = (e: MediaQueryListEvent) => { if (mounted) setReduceMotion(e.matches); };
            if (typeof mq.addEventListener === 'function') {
                mq.addEventListener('change', listener);
                return () => { mounted = false; mq.removeEventListener('change', listener); };
            }
            return () => { mounted = false; };
        }
        AccessibilityInfo.isReduceMotionEnabled()
            .then((enabled) => { if (mounted) setReduceMotion(Boolean(enabled)); })
            .catch(() => {});
        const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
            if (mounted) setReduceMotion(Boolean(enabled));
        });
        return () => { mounted = false; sub.remove(); };
    }, []);

    useEffect(() => {
        if (reduceMotion) {
            activeTabScale.setValue(1);
            return;
        }
        activeTabScale.setValue(0.92);
        Animated.spring(activeTabScale, {
            toValue: 1,
            friction: 7,
            tension: 180,
            useNativeDriver: Platform.OS !== 'web',
        }).start();
    }, [state.index, reduceMotion, activeTabScale]);

    const activeOrdersCount = !isSampleData
        ? orders.filter((o) => o.status === 'pending' || o.status === 'in-progress').length
        : 0;
    const initials = displayName.includes(' ')
        ? displayName.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
        : displayName.charAt(0).toUpperCase();

    const isDesktop = width > 768;
    const PRO_TABS = ['Design Library', 'LaserAI Studio', 'Nesting Estimator', 'Invoice Generator'];
    const PRIMARY_MOBILE_TABS = ['Dashboard', 'Design Library', 'Cost Calculator', 'Orders'];
    const DESKTOP_FIRST_TABS = ['LaserAI Studio', 'Nesting Estimator'];

    const routeTitleMap: Record<string, string> = {
        'Dashboard': 'nav_dashboard',
        'LaserAI Studio': 'nav_laser_ai',
        'Cost Calculator': 'nav_calculator',
        'Laser Tools': 'nav_laser_tools',
        'Materials': 'nav_materials',
        'Orders': 'nav_orders',
        'Production': 'nav_production',
        'Laser Presets': 'nav_presets',
        'Quote Generator': 'nav_quotes',
        'Invoice Generator': 'nav_invoices',
        'Design Library': 'nav_designs',
        'Nesting Estimator': 'nav_nesting',
        'Free Tools': 'CAD & Tools',
        'Beta Lab': 'Pro Lab',
    };

    const getRouteTitle = (name: string) => {
        if (name === 'Free Tools') return 'CAD & Tools';
        if (name === 'Beta Lab') return 'Pro Lab';
        const key = routeTitleMap[name];
        return key ? t(key) : name;
    };

    const handlePress = (route: any, isFocused: boolean) => {
        const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
        });

        if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
        }
    };

    if (isDesktop) {
        // DESKTOP RAIL / EXPANDABLE SIDEBAR
        return (
            <View 
                nativeID="zero-machine-sidebar"
                {...({ 
                    id: 'zero-machine-sidebar',
                    dataSet: { pinned: String(!isCollapsed) } 
                } as any)}
                style={[
                    styles.sidebar, 
                    { 
                        paddingTop: Math.max(insets.top, 20),
                    } as any
                ]}
            >
                {/* Brand Header */}
                <View style={styles.brandContainer}>
                    {/* Compact logo button shown when collapsed & not hovered */}
                    <TouchableOpacity
                        onPress={toggleSidebar}
                        style={styles.compactLogoBtn}
                        // @ts-ignore
                        dataSet={{ sidebarShow: 'true' }}
                        accessibilityLabel="Pin sidebar open (Ctrl+B)"
                        activeOpacity={0.7}
                    >
                        <PanelLeftOpen color={COLORS.text} size={20} strokeWidth={2} />
                    </TouchableOpacity>

                    {/* Full header shown on hover or when pinned */}
                    <View 
                        // @ts-ignore
                        dataSet={{ sidebarHide: 'true' }}
                        style={styles.fullHeaderRow}
                    >
                        <AnimatedLogo size={28} />
                        <TouchableOpacity
                            onPress={toggleSidebar}
                            style={styles.collapseToggleBtn}
                            accessibilityLabel={!isCollapsed ? "Unpin to auto-rail" : "Pin sidebar open"}
                            activeOpacity={0.7}
                        >
                            <PanelLeftClose color={!isCollapsed ? COLORS.text : COLORS.textSub} size={18} strokeWidth={2} />
                        </TouchableOpacity>
                    </View>
                </View>

                {/* Scrollable nav links */}
                <ScrollView
                    style={styles.sidebarScrollArea}
                    contentContainerStyle={styles.sidebarLinks}
                    showsVerticalScrollIndicator={false}
                    bounces={false}
                >
                    {state.routes.map((route: any, index: number) => {
                        const isFocused = state.index === index;
                        const Icon = ICONS[route.name] || LayoutDashboard;
                        const isProTab = PRO_TABS.includes(route.name);
                        const isWhatsAppTab = route.name === 'Quote Generator' || route.name === 'Invoice Generator';
                        const isStudioHeader = route.name === 'LaserAI Studio';
                        const isWorkshopHeader = route.name === 'Orders';
                        const isSalesHeader = route.name === 'Cost Calculator';
                        const isOrdersTab = route.name === 'Orders';
                        const isFreeToolsGroup = route.name === 'Free Tools';
                        const isBetaLabGroup = route.name === 'Beta Lab';
                        const activeFreeToolSlug =
                            isFreeToolsGroup && typeof route.params?.toolSlug === 'string'
                                ? route.params.toolSlug
                                : DEFAULT_FREE_TOOL_SLUG;
                        const activeBetaTab =
                            isBetaLabGroup && typeof route.params?.betaTab === 'string'
                                ? route.params.betaTab
                                : 'batch';

                        return (
                            <React.Fragment key={route.key}>
                                {/* Subtle compact dividers between workflow groups in collapsed rail */}
                                {(isStudioHeader || isWorkshopHeader || isSalesHeader) && (
                                    <View 
                                        // @ts-ignore
                                        dataSet={{ sidebarShow: 'true' }} 
                                        style={styles.miniDivider} 
                                    />
                                )}

                                {/* Workflow section titles visible ONLY when expanded */}
                                {isStudioHeader && (
                                    <View 
                                        // @ts-ignore
                                        dataSet={{ sidebarBlockHide: 'true' }} 
                                        style={styles.sectionHeader}
                                    >
                                        <Text style={styles.sectionHeaderText}>STUDIO & TOOLS</Text>
                                    </View>
                                )}
                                {isWorkshopHeader && (
                                    <View 
                                        // @ts-ignore
                                        dataSet={{ sidebarBlockHide: 'true' }} 
                                        style={styles.sectionHeader}
                                    >
                                        <Text style={styles.sectionHeaderText}>WORKSHOP</Text>
                                    </View>
                                )}
                                {isSalesHeader && (
                                    <View 
                                        // @ts-ignore
                                        dataSet={{ sidebarBlockHide: 'true' }} 
                                        style={styles.sectionHeader}
                                    >
                                        <Text style={styles.sectionHeaderText}>SALES & PRICING</Text>
                                    </View>
                                )}

                                <TouchableOpacity
                                    onPress={() => {
                                        if (isFreeToolsGroup) {
                                            if (!isFocused) {
                                                navigation.navigate('Free Tools');
                                                setFreeToolsExpanded(true);
                                            } else {
                                                setFreeToolsExpanded((prev) => !prev);
                                            }
                                            return;
                                        }
                                        if (isBetaLabGroup) {
                                            if (!isFocused) {
                                                navigation.navigate('Beta Lab');
                                                setBetaLabExpanded(true);
                                            } else {
                                                setBetaLabExpanded((prev) => !prev);
                                            }
                                            return;
                                        }
                                        handlePress(route, isFocused);
                                    }}
                                    style={[
                                        styles.sidebarLink, 
                                        isFocused && styles.sidebarLinkActive
                                    ]}
                                    activeOpacity={0.7}
                                    {...({
                                        title: getRouteTitle(route.name),
                                        dataSet: { sidebarItem: 'true', active: String(isFocused) },
                                    } as any)}
                                >
                                    <View
                                        // @ts-ignore
                                        dataSet={{ iconAnim: ICON_ANIM_KEYS[route.name] || 'default' }}
                                        style={styles.sidebarLinkIconWrap}
                                    >
                                        <Icon 
                                            color={isFocused ? COLORS.primary : COLORS.textSub} 
                                            size={20} 
                                            strokeWidth={isFocused ? 2.2 : 1.9} 
                                        />
                                    </View>
                                    <View 
                                        // @ts-ignore
                                        dataSet={{ sidebarHide: 'true', sidebarGap: 'true' }}
                                        style={styles.sidebarLabelContainer}
                                    >
                                        <Text 
                                            style={[styles.sidebarLabel, isFocused && styles.sidebarLabelActive, { flex: 1 }]}
                                            numberOfLines={1}
                                        >
                                            {getRouteTitle(route.name)}
                                        </Text>
                                        {isOrdersTab && activeOrdersCount > 0 && (
                                            <View style={styles.ordersSidebarBadge}>
                                                <Text style={styles.ordersSidebarBadgeText}>{activeOrdersCount}</Text>
                                            </View>
                                        )}
                                        {isWhatsAppTab && (
                                            <View style={{ backgroundColor: 'rgba(37,211,102,0.15)', borderColor: 'rgba(37,211,102,0.35)', borderWidth: 1, borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1, marginRight: isProTab ? 4 : 0 }}>
                                                <Text style={{ color: '#25D366', fontSize: 9, fontWeight: '800' }}>WA</Text>
                                            </View>
                                        )}
                                        {isProTab && (
                                            <View
                                                // @ts-ignore
                                                dataSet={{ iconAnim: 'crown' }}
                                                style={styles.proCrownWrap}
                                                accessibilityLabel="Pro feature"
                                            >
                                                <Crown size={14} color="#F5B841" strokeWidth={2.1} />
                                            </View>
                                        )}
                                        {isFreeToolsGroup && (
                                            <View style={styles.freeToolsRightMeta}>
                                                <View style={styles.freeCountBadge}>
                                                    <Text style={styles.freeCountText}>{FREE_WORKSHOP_TOOLS.length}</Text>
                                                </View>
                                                <TouchableOpacity
                                                    onPress={(e) => {
                                                        e.stopPropagation();
                                                        setFreeToolsExpanded((prev) => !prev);
                                                    }}
                                                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                                    accessibilityLabel={freeToolsExpanded ? 'Collapse CAD & Tools' : 'Expand CAD & Tools'}
                                                >
                                                    {freeToolsExpanded ? (
                                                        <ChevronDown size={14} color={isFocused ? COLORS.primary : '#71717A'} strokeWidth={2} />
                                                    ) : (
                                                        <ChevronRight size={14} color={isFocused ? COLORS.primary : '#71717A'} strokeWidth={2} />
                                                    )}
                                                </TouchableOpacity>
                                            </View>
                                        )}
                                        {isBetaLabGroup && (
                                            <View style={styles.freeToolsRightMeta}>
                                                <View style={styles.betaSidebarBadge}>
                                                    <Text style={styles.betaSidebarBadgeText}>BETA</Text>
                                                </View>
                                                <TouchableOpacity
                                                    onPress={(e) => {
                                                        e.stopPropagation();
                                                        setBetaLabExpanded((prev) => !prev);
                                                    }}
                                                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                                    accessibilityLabel={betaLabExpanded ? 'Collapse Pro Lab' : 'Expand Pro Lab'}
                                                >
                                                    {betaLabExpanded ? (
                                                        <ChevronDown size={14} color={isFocused ? COLORS.neonLime : '#71717A'} strokeWidth={2} />
                                                    ) : (
                                                        <ChevronRight size={14} color={isFocused ? COLORS.neonLime : '#71717A'} strokeWidth={2} />
                                                    )}
                                                </TouchableOpacity>
                                            </View>
                                        )}
                                    </View>
                                </TouchableOpacity>

                                {isFreeToolsGroup && freeToolsExpanded && (
                                    <View
                                        // @ts-ignore
                                        dataSet={{ sidebarBlockHide: 'true' }}
                                        style={styles.freeToolsTree}
                                    >
                                        {FREE_WORKSHOP_TOOLS.map((tool) => {
                                            const ToolIcon = FREE_TOOL_ICONS[tool.icon] || Box;
                                            const isToolActive = isFocused && activeFreeToolSlug === tool.slug;
                                            return (
                                                <TouchableOpacity
                                                    key={tool.slug}
                                                    onPress={() => navigation.navigate('Free Tools', { toolSlug: tool.slug })}
                                                    activeOpacity={0.75}
                                                    style={[
                                                        styles.freeToolItem,
                                                        isToolActive && styles.freeToolItemActive,
                                                    ]}
                                                    {...({
                                                        title: tool.title,
                                                        dataSet: { sidebarItem: 'true', active: String(isToolActive) },
                                                    } as any)}
                                                >
                                                    <View
                                                        // @ts-ignore
                                                        dataSet={{ iconAnim: `free-${tool.icon}` }}
                                                        style={styles.freeToolIconWrap}
                                                    >
                                                        <ToolIcon
                                                            size={14}
                                                            color={isToolActive ? COLORS.primary : '#71717A'}
                                                            strokeWidth={isToolActive ? 2.1 : 1.8}
                                                        />
                                                    </View>
                                                    <Text
                                                        style={[
                                                            styles.freeToolLabel,
                                                            isToolActive && styles.freeToolLabelActive,
                                                        ]}
                                                        numberOfLines={1}
                                                    >
                                                        {tool.label}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                )}

                                {isBetaLabGroup && betaLabExpanded && (
                                    <View
                                        // @ts-ignore
                                        dataSet={{ sidebarBlockHide: 'true' }}
                                        style={styles.freeToolsTree}
                                    >
                                        {BETA_LAB_ITEMS.map((item) => {
                                            const BetaIcon = item.icon;
                                            const isBetaActive = isFocused && activeBetaTab === item.id;
                                            return (
                                                <TouchableOpacity
                                                    key={item.id}
                                                    onPress={() => navigation.navigate('Beta Lab', { betaTab: item.id })}
                                                    activeOpacity={0.75}
                                                    style={[
                                                        styles.freeToolItem,
                                                        isBetaActive && styles.freeToolItemActive,
                                                    ]}
                                                    {...({
                                                        title: `${item.label} (BETA)`,
                                                        dataSet: { sidebarItem: 'true', active: String(isBetaActive) },
                                                    } as any)}
                                                >
                                                    <View
                                                        // @ts-ignore
                                                        dataSet={{ iconAnim: item.anim }}
                                                        style={styles.freeToolIconWrap}
                                                    >
                                                        <BetaIcon
                                                            size={14}
                                                            color={isBetaActive ? COLORS.primary : '#71717A'}
                                                            strokeWidth={isBetaActive ? 2.1 : 1.8}
                                                        />
                                                    </View>
                                                    <Text
                                                        style={[
                                                            styles.freeToolLabel,
                                                            isBetaActive && styles.freeToolLabelActive,
                                                        ]}
                                                        numberOfLines={1}
                                                    >
                                                        {item.label}
                                                    </Text>
                                                    <View style={styles.betaSubBadge}>
                                                        <Text style={styles.betaSubBadgeText}>BETA</Text>
                                                    </View>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                )}
                            </React.Fragment>
                        );
                    })}
                </ScrollView>

                {/* Unified Compact Bottom Section */}
                <View style={styles.sidebarBottom}>
                    {/* Expanded: Single Obsidian card combining Profile + Quick Actions + AI Credits */}
                    <View
                        // @ts-ignore
                        dataSet={{ sidebarBlockHide: 'true' }}
                        style={styles.bottomUnifiedCard}
                    >
                        <View style={styles.bottomProfileRow}>
                            <TouchableOpacity
                                style={styles.bottomProfileMain}
                                onPress={() => navigation.navigate('Dashboard', { screen: 'Settings' })}
                                activeOpacity={0.8}
                                {...({ title: displayName } as any)}
                            >
                                {avatarUrl ? (
                                    <Image source={{ uri: avatarUrl }} style={styles.bottomAvatar} />
                                ) : (
                                    <View style={styles.bottomAvatarFallback}>
                                        <Text style={styles.bottomAvatarInitial}>{initials}</Text>
                                    </View>
                                )}
                                <View style={styles.userInfo}>
                                    <Text style={styles.bottomUserName} numberOfLines={1}>{displayName}</Text>
                                    {!isEmailVerified ? (
                                        <TouchableOpacity
                                            onPress={(e) => {
                                                e.stopPropagation();
                                                openVerificationModal('0machine profile');
                                            }}
                                            style={styles.unverifiedTag}
                                        >
                                            <Text style={styles.unverifiedTagText}>Verify email</Text>
                                        </TouchableOpacity>
                                    ) : (
                                        <Text style={styles.bottomUserRole}>{isPro ? 'Pro Member' : isStarter ? 'Starter Plan' : 'Free Plan'}</Text>
                                    )}
                                </View>
                            </TouchableOpacity>

                            <View style={styles.bottomQuickActions}>
                                <TouchableOpacity
                                    onPress={() => Linking.openURL('https://0machine.com/privacy')}
                                    style={styles.bottomActionBtn}
                                    activeOpacity={0.75}
                                    accessibilityLabel="Privacy & Support"
                                    {...({
                                        title: 'Privacy & Support',
                                        dataSet: { sidebarItem: 'true', active: 'false' },
                                    } as any)}
                                >
                                    <View
                                        // @ts-ignore
                                        dataSet={{ iconAnim: 'help' }}
                                    >
                                        <HelpCircle color={COLORS.textSub} size={15} strokeWidth={1.9} />
                                    </View>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={signOut}
                                    style={styles.bottomActionBtn}
                                    activeOpacity={0.75}
                                    accessibilityLabel="Sign Out"
                                    {...({
                                        title: 'Sign Out',
                                        dataSet: { sidebarItem: 'true', active: 'false' },
                                    } as any)}
                                >
                                    <View
                                        // @ts-ignore
                                        dataSet={{ iconAnim: 'logout' }}
                                    >
                                        <LogOut color={COLORS.textSub} size={15} strokeWidth={1.9} />
                                    </View>
                                </TouchableOpacity>
                            </View>
                        </View>

                        <View style={styles.bottomCardDivider} />

                        <TouchableOpacity
                            style={styles.bottomCreditsBtn}
                            onPress={() => navigation.navigate('LaserAI Studio')}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityLabel={`AI Credits: ${walletLoading ? 'loading' : `${balance} left`}`}
                            {...({
                                title: 'AI Credits — click to open LaserAI Studio',
                                dataSet: { sidebarItem: 'true', active: 'false' },
                            } as any)}
                        >
                            <View style={styles.creditsStripHeader}>
                                <View style={styles.creditsStripLabelRow}>
                                    <View
                                        // @ts-ignore
                                        dataSet={{ iconAnim: 'laserai' }}
                                    >
                                        <Sparkles size={12} color={COLORS.primary} strokeWidth={2.1} />
                                    </View>
                                    <Text style={styles.creditsStripLabel}>AI Credits</Text>
                                </View>
                                {!walletLoading && balance === 0 ? (
                                    <Text style={styles.creditsStripTopUp}>+ Top up</Text>
                                ) : (
                                    <Text style={styles.creditsStripValue}>
                                        {walletLoading ? '—' : `${balance.toLocaleString()} left`}
                                    </Text>
                                )}
                            </View>
                            <View style={styles.creditsTrack}>
                                <View
                                    style={[
                                        styles.creditsFill,
                                        {
                                            width: `${creditsFillPct}%` as any,
                                            backgroundColor: isCreditsLow ? '#EF4444' : COLORS.primary,
                                        },
                                    ]}
                                />
                            </View>
                        </TouchableOpacity>
                    </View>

                    {/* Collapsed 68px rail: clean Avatar + Sign Out icon stack */}
                    <View
                        // @ts-ignore
                        dataSet={{ sidebarShow: 'true' }}
                        style={styles.bottomCompactStack}
                    >
                        <TouchableOpacity
                            onPress={() => navigation.navigate('Dashboard', { screen: 'Settings' })}
                            style={styles.bottomCompactAvatarBtn}
                            activeOpacity={0.8}
                            accessibilityLabel={displayName}
                            {...({ title: displayName } as any)}
                        >
                            {avatarUrl ? (
                                <Image source={{ uri: avatarUrl }} style={styles.bottomAvatar} />
                            ) : (
                                <View style={styles.bottomAvatarFallback}>
                                    <Text style={styles.bottomAvatarInitial}>{initials}</Text>
                                </View>
                            )}
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={signOut}
                            style={styles.bottomCompactIconBtn}
                            activeOpacity={0.75}
                            accessibilityLabel="Sign Out"
                            {...({
                                title: 'Sign Out',
                                dataSet: { sidebarItem: 'true', active: 'false' },
                            } as any)}
                        >
                            <View
                                // @ts-ignore
                                dataSet={{ iconAnim: 'logout' }}
                            >
                                <LogOut color={COLORS.textSub} size={17} strokeWidth={1.9} />
                            </View>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        );
    }

    // MOBILE FLOATING GLASS BOTTOM NAVIGATION
    const activeRoute = state.routes[state.index];
    const isSecondaryActive = !PRIMARY_MOBILE_TABS.includes(activeRoute?.name);
    const primaryRoutes = state.routes.filter((r: any) => PRIMARY_MOBILE_TABS.includes(r.name));
    const isNarrowMobile = width < 380;
    const getMobileTabLabel = (name: string) => {
        if (name === 'Design Library') return 'Vault';
        if (name === 'LaserAI Studio') return 'LaserAI';
        if (name === 'Cost Calculator') return isNarrowMobile ? 'Calc' : 'Calculator';
        if (name === 'Orders') return 'Orders';
        return getRouteTitle(name);
    };

    const moreActiveLabel = (() => {
        if (!isSecondaryActive) return 'More';
        const title = getRouteTitle(activeRoute?.name) || 'More';
        return title.length > 9 ? 'More' : title;
    })();

    return (
        <>
            {/* Subtle ambient bottom edge fade so content scrolls softly under the floating pill */}
            <View
                pointerEvents="none"
                style={[
                    styles.ambientScrim,
                    { height: 74 + Math.max(insets.bottom, 12) },
                ]}
            />

            <View
                nativeID="zero-machine-mobile-nav-shell"
                {...({ id: 'zero-machine-mobile-nav-shell' } as any)}
                pointerEvents="box-none"
                style={[
                    styles.floatingShell,
                    {
                        bottom: Math.max(insets.bottom, 12),
                        paddingHorizontal: isNarrowMobile ? 10 : 14,
                    },
                ]}
            >
                <View
                    nativeID="zero-machine-mobile-nav"
                    {...({ id: 'zero-machine-mobile-nav' } as any)}
                    accessibilityRole="tablist"
                    style={[
                        styles.floatingPill,
                        { gap: isNarrowMobile ? 2 : 4 },
                    ]}
                >
                    {primaryRoutes.map((route: any) => {
                        const isFocused = activeRoute?.name === route.name;
                        const Icon = ICONS[route.name] || LayoutDashboard;
                        const isProTab = PRO_TABS.includes(route.name);
                        const showProBadge = isProTab && !isPro;
                        const showOrdersBadge = route.name === 'Orders' && activeOrdersCount > 0;
                        const label = getMobileTabLabel(route.name);

                        return (
                            <TouchableOpacity
                                key={route.key}
                                onPress={() => handlePress(route, isFocused)}
                                style={[
                                    styles.bottomTab,
                                    isFocused && styles.bottomTabActive,
                                ]}
                                activeOpacity={0.78}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: isFocused }}
                                accessibilityLabel={
                                    showOrdersBadge
                                        ? `${label}, ${activeOrdersCount} active`
                                        : label
                                }
                                {...({ dataSet: { mobileTab: isFocused ? 'active' : 'inactive' } } as any)}
                            >
                                <Animated.View
                                    style={[
                                        styles.iconBadgeWrapper,
                                        isFocused && !reduceMotion && { transform: [{ scale: activeTabScale }] },
                                    ]}
                                >
                                    <Icon
                                        color={isFocused ? COLORS.primary : COLORS.textSub}
                                        size={20}
                                        strokeWidth={isFocused ? 2.25 : 1.8}
                                    />
                                    {showProBadge && (
                                        <View style={styles.mobileProBadge}>
                                            <Text style={styles.mobileProBadgeText}>PRO</Text>
                                        </View>
                                    )}
                                    {showOrdersBadge && (
                                        <View style={styles.orderCountBadge}>
                                            <Text style={styles.orderCountBadgeText}>
                                                {activeOrdersCount > 99 ? '99+' : String(activeOrdersCount)}
                                            </Text>
                                        </View>
                                    )}
                                </Animated.View>
                                <Text
                                    style={[
                                        styles.bottomLabel,
                                        { fontSize: isNarrowMobile ? 9.5 : 10.5 },
                                        isFocused && styles.bottomLabelActive,
                                    ]}
                                    numberOfLines={1}
                                >
                                    {label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}

                    {/* More Tools Button */}
                    <TouchableOpacity
                        onPress={() => setShowMobileMore(true)}
                        style={[
                            styles.bottomTab,
                            isSecondaryActive && styles.bottomTabActive,
                        ]}
                        activeOpacity={0.78}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: isSecondaryActive }}
                        accessibilityLabel="More workshop tools"
                        {...({ dataSet: { mobileTab: isSecondaryActive ? 'active' : 'inactive' } } as any)}
                    >
                        <Animated.View
                            style={[
                                styles.iconBadgeWrapper,
                                isSecondaryActive && !reduceMotion && { transform: [{ scale: activeTabScale }] },
                            ]}
                        >
                            <Menu
                                color={isSecondaryActive ? COLORS.primary : COLORS.textSub}
                                size={20}
                                strokeWidth={isSecondaryActive ? 2.25 : 1.8}
                            />
                            {isSecondaryActive && <View style={styles.activeDot} />}
                        </Animated.View>
                        <Text
                            style={[
                                styles.bottomLabel,
                                { fontSize: isNarrowMobile ? 9.5 : 10.5 },
                                isSecondaryActive && styles.bottomLabelActive,
                            ]}
                            numberOfLines={1}
                        >
                            {moreActiveLabel}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>

            {/* Mobile "More Tools" Sheet Modal */}
            <Modal
                visible={showMobileMore}
                animationType="slide"
                transparent
                onRequestClose={() => setShowMobileMore(false)}
            >
                <TouchableOpacity
                    style={styles.modalBackdrop}
                    activeOpacity={1}
                    onPress={() => setShowMobileMore(false)}
                >
                    <TouchableOpacity
                        nativeID="zero-machine-mobile-sheet"
                        {...({ id: 'zero-machine-mobile-sheet' } as any)}
                        activeOpacity={1}
                        style={[styles.sheetContainer, { paddingBottom: Math.max(insets.bottom, 20) }]}
                    >
                        {/* Drag Handle & Header */}
                        <View style={styles.sheetHandle} />
                        <View style={styles.sheetHeader}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Grid size={18} color={COLORS.primary} strokeWidth={2} />
                                <Text style={styles.sheetTitle}>All Workshop Tools</Text>
                            </View>
                            <TouchableOpacity
                                onPress={() => setShowMobileMore(false)}
                                style={styles.sheetCloseBtn}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                                <X size={18} color={COLORS.textSub} strokeWidth={2} />
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={styles.sheetScroll} showsVerticalScrollIndicator={false}>
                            {/* Management Tools Section (Mobile Optimized) */}
                            <Text style={styles.sheetSectionTitle}>WORKSHOP MANAGEMENT (MOBILE OPTIMIZED)</Text>
                            <View style={styles.sheetGrid}>
                                {state.routes
                                    .filter((r: any) => !DESKTOP_FIRST_TABS.includes(r.name) && r.name !== 'Dashboard')
                                    .map((route: any) => {
                                        const isFocused = activeRoute?.name === route.name;
                                        const Icon = ICONS[route.name] || LayoutDashboard;
                                        const isWhatsApp = route.name === 'Quote Generator' || route.name === 'Invoice Generator';

                                        return (
                                            <TouchableOpacity
                                                key={route.key}
                                                style={[styles.sheetCard, isFocused && styles.sheetCardActive]}
                                                onPress={() => {
                                                    setShowMobileMore(false);
                                                    navigation.navigate(route.name);
                                                }}
                                                activeOpacity={0.7}
                                            >
                                                <View style={[styles.sheetIconWrap, { backgroundColor: isFocused ? COLORS.primary + '20' : 'rgba(255,255,255,0.05)' }]}>
                                                    <Icon size={18} color={isFocused ? COLORS.primary : '#FFFFFF'} strokeWidth={1.9} />
                                                </View>
                                                <Text style={[styles.sheetCardLabel, isFocused && { color: COLORS.primary }]} numberOfLines={1}>
                                                    {getRouteTitle(route.name)}
                                                </Text>
                                                {isWhatsApp && (
                                                    <View style={styles.sheetWaBadge}>
                                                        <Text style={styles.sheetWaText}>WA</Text>
                                                    </View>
                                                )}
                                            </TouchableOpacity>
                                        );
                                    })}
                            </View>

                            {/* Desktop First CAD / CAM Section */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 18, marginBottom: 8 }}>
                                <Monitor size={13} color={COLORS.neonLime} strokeWidth={2.2} />
                                <Text style={styles.sheetSectionTitle}>DESKTOP CAD & ENGINES (PC RECOMMENDED)</Text>
                            </View>
                            <View style={styles.sheetGrid}>
                                {state.routes
                                    .filter((r: any) => DESKTOP_FIRST_TABS.includes(r.name))
                                    .map((route: any) => {
                                        const isFocused = activeRoute?.name === route.name;
                                        const Icon = ICONS[route.name] || LayoutDashboard;

                                        return (
                                            <TouchableOpacity
                                                key={route.key}
                                                style={[styles.sheetCard, isFocused && styles.sheetCardActive]}
                                                onPress={() => {
                                                    setShowMobileMore(false);
                                                    navigation.navigate(route.name);
                                                }}
                                                activeOpacity={0.7}
                                            >
                                                <View style={[styles.sheetIconWrap, { backgroundColor: isFocused ? COLORS.primary + '20' : 'rgba(255,255,255,0.05)' }]}>
                                                    <Icon size={18} color={isFocused ? COLORS.primary : '#FFFFFF'} strokeWidth={1.9} />
                                                </View>
                                                <Text style={[styles.sheetCardLabel, isFocused && { color: COLORS.primary }]} numberOfLines={1}>
                                                    {getRouteTitle(route.name)}
                                                </Text>
                                                <View style={styles.sheetPcBadge}>
                                                    <Text style={styles.sheetPcText}>PC</Text>
                                                </View>
                                            </TouchableOpacity>
                                        );
                                    })}
                            </View>

                            {/* Settings & Account */}
                            <View style={styles.sheetFooter}>
                                <TouchableOpacity
                                    style={styles.sheetFooterBtn}
                                    onPress={() => {
                                        setShowMobileMore(false);
                                        navigation.navigate('Dashboard', { screen: 'Settings' });
                                    }}
                                >
                                    <Settings size={16} color={COLORS.textSub} strokeWidth={1.8} />
                                    <Text style={styles.sheetFooterText}>Settings & Profile</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.sheetFooterBtn}
                                    onPress={() => {
                                        setShowMobileMore(false);
                                        signOut();
                                    }}
                                >
                                    <LogOut size={16} color={COLORS.textSub} strokeWidth={1.8} />
                                    <Text style={styles.sheetFooterText}>Sign Out</Text>
                                </TouchableOpacity>
                            </View>
                        </ScrollView>
                    </TouchableOpacity>
                </TouchableOpacity>
            </Modal>
        </>
    );
}

const styles = StyleSheet.create({
    // Desktop
    sidebar: {
        ...Platform.select({
            web: { 
                position: 'fixed' as any,
                transition: 'width 0.22s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.22s ease',
                overflow: 'hidden',
            },
            default: { position: 'absolute' },
        }),
        top: 0,
        bottom: 0,
        left: 0,
        backgroundColor: COLORS.surface,
        borderRightWidth: 1,
        borderRightColor: COLORS.border,
        paddingHorizontal: 12,
        zIndex: 1000,
    },
    fullHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        paddingHorizontal: 2,
    },
    sidebarLabelContainer: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        minWidth: 0,
        gap: 8,
    },
    userPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        borderRadius: 12,
        padding: 4,
        marginBottom: 6,
        minHeight: 40,
    },
    userPillCompact: {
        padding: 0,
        width: 44,
        height: 44,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        alignSelf: 'center',
        backgroundColor: 'transparent',
        borderWidth: 0,
        marginBottom: 10,
    },
    sidebarAvatar: {
        width: 36,
        height: 36,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.16)',
    },
    sidebarAvatarFallback: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: '#18181D',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.16)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    sidebarAvatarInitial: {
        fontSize: 13,
        fontWeight: '800',
        color: COLORS.text,
    },
    userInfo: { flex: 1, minWidth: 0 },
    userName: {
        fontSize: 13,
        fontWeight: '700',
        color: COLORS.text,
    },
    userRole: {
        fontSize: 11,
        color: COLORS.textSub,
        fontWeight: '600',
        marginTop: 1,
    },
    brandContainer: { 
        minHeight: 40,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 8,
    },
    brandContainerCompact: {
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 0,
    },
    compactLogoBtn: {
        width: 40,
        height: 40,
        borderRadius: 10,
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.1)',
        justifyContent: 'center',
        alignItems: 'center',
        alignSelf: 'center',
    },
    collapseToggleBtn: {
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.08)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    miniDivider: {
        width: 24,
        height: 1,
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        alignSelf: 'center',
        marginVertical: 6,
    },
    brandIconWrap: { width: 36, height: 36, borderRadius: 10, backgroundColor: COLORS.primary, justifyContent: 'center', alignItems: 'center' },
    brandLogoText: { fontSize: 18, fontWeight: '800', color: COLORS.text, letterSpacing: -0.2 },
    brandSub: { fontSize: 10, fontWeight: '700', color: COLORS.textSub, letterSpacing: 1.5 },
    sidebarScrollArea: {
        flex: 1,
    },
    sidebarLinks: {
        gap: 3,
        paddingBottom: 6,
    },
    sidebarBottom: {
        borderTopWidth: 1,
        borderTopColor: 'rgba(255, 255, 255, 0.06)',
        paddingTop: 8,
        paddingBottom: 8,
    },
    sidebarBottomCompact: {
        alignItems: 'center',
        paddingTop: 10,
    },
    sidebarLink: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 36,
        paddingHorizontal: 10,
        borderRadius: 9,
        width: '100%',
    },
    sidebarLinkCompact: {
        paddingHorizontal: 0,
        paddingVertical: 0,
        width: 44,
        height: 44,
        justifyContent: 'center',
        alignItems: 'center',
        alignSelf: 'center',
        gap: 0,
    },
    sidebarLinkIconWrap: {
        width: 24,
        height: 24,
        justifyContent: 'center',
        alignItems: 'center',
    },
    sidebarLinkActive: {
        backgroundColor: '#18181D',
        borderColor: 'rgba(254, 119, 51, 0.35)',
        borderWidth: 1,
    },
    sidebarLabel: {
        fontSize: 14,
        fontWeight: '600',
        color: COLORS.textSub,
    },
    sidebarLabelActive: {
        color: COLORS.text,
        fontWeight: '700',
    },
    sidebarSignOut: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 40,
        paddingHorizontal: 10,
        borderRadius: 10,
        marginBottom: 8,
    },
    sidebarSignOutCompact: {
        paddingHorizontal: 0,
        paddingVertical: 0,
        width: 44,
        height: 44,
        justifyContent: 'center',
        alignItems: 'center',
        alignSelf: 'center',
        marginBottom: 16,
    },

    // Mobile Floating Glass Dock
    ambientScrim: {
        ...Platform.select({
            web: {
                position: 'fixed' as any,
                background: 'linear-gradient(180deg, rgba(9, 9, 11, 0) 0%, rgba(9, 9, 11, 0.72) 100%)',
            } as any,
            default: {
                position: 'absolute',
                backgroundColor: 'transparent',
            },
        }),
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 980,
    },
    floatingShell: {
        ...Platform.select({
            web: {
                position: 'fixed' as any,
            } as any,
            default: {
                position: 'absolute',
            },
        }),
        left: 0,
        right: 0,
        bottom: 12,
        alignItems: 'center',
        zIndex: 990,
    },
    floatingPill: {
        width: '100%',
        maxWidth: 460,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'rgba(18, 18, 22, 0.86)',
        borderRadius: 32,
        paddingVertical: 6,
        paddingHorizontal: 6,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.11)',
        ...Platform.select({
            default: {
                shadowColor: '#000000',
                shadowOffset: { width: 0, height: 10 },
                shadowOpacity: 0.55,
                shadowRadius: 20,
                elevation: 18,
            },
        }),
    },
    bottomTab: {
        flex: 1,
        minWidth: 44,
        minHeight: 50,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
        paddingVertical: 6,
        paddingHorizontal: 2,
    },
    bottomTabActive: {
        backgroundColor: 'rgba(254, 119, 51, 0.15)',
        borderColor: 'rgba(254, 119, 51, 0.34)',
    },
    bottomLabel: {
        fontSize: 10.5,
        fontWeight: '600',
        color: COLORS.textSub,
        textAlign: 'center',
        letterSpacing: 0.1,
    },
    bottomLabelActive: {
        color: COLORS.text,
        fontWeight: '700',
    },
    activeDot: {
        position: 'absolute',
        top: -2,
        right: -5,
        width: 7,
        height: 7,
        borderRadius: 3.5,
        backgroundColor: COLORS.primary,
        borderWidth: 1.5,
        borderColor: 'rgba(18, 18, 22, 0.95)',
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.68)',
        justifyContent: 'flex-end',
    },
    sheetContainer: {
        backgroundColor: 'rgba(17, 17, 21, 0.94)',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        maxHeight: '82%',
        paddingHorizontal: 16,
    },
    sheetHandle: {
        width: 40,
        height: 4,
        backgroundColor: 'rgba(255,255,255,0.2)',
        borderRadius: 2,
        alignSelf: 'center',
        marginTop: 10,
        marginBottom: 12,
    },
    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingBottom: 14,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(255,255,255,0.06)',
    },
    sheetTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#FFFFFF',
        letterSpacing: 0.2,
    },
    sheetCloseBtn: {
        padding: 6,
        borderRadius: 8,
        backgroundColor: 'rgba(255,255,255,0.06)',
    },
    sheetScroll: {
        marginTop: 14,
    },
    sheetSectionTitle: {
        fontSize: 10,
        fontWeight: '800',
        color: '#64748B',
        letterSpacing: 1.2,
        marginBottom: 8,
    },
    sheetGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    sheetCard: {
        width: '48.5%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: '#1E2228',
        borderRadius: 12,
        paddingVertical: 12,
        paddingHorizontal: 10,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.06)',
        minHeight: 48,
    },
    sheetCardActive: {
        borderColor: COLORS.primary,
        backgroundColor: 'rgba(254,119,51,0.08)',
    },
    sheetIconWrap: {
        width: 30,
        height: 30,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
    },
    sheetCardLabel: {
        flex: 1,
        fontSize: 12,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    sheetWaBadge: {
        backgroundColor: 'rgba(37,211,102,0.15)',
        borderColor: 'rgba(37,211,102,0.3)',
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 4,
        paddingVertical: 1,
    },
    sheetWaText: {
        color: '#25D366',
        fontSize: 8,
        fontWeight: '900',
    },
    sheetPcBadge: {
        backgroundColor: 'rgba(177, 250, 99, 0.12)',
        borderColor: 'rgba(177, 250, 99, 0.3)',
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 5,
        paddingVertical: 1,
    },
    sheetPcText: {
        color: '#B1FA63',
        fontSize: 8,
        fontWeight: '800',
        letterSpacing: 0.3,
    },
    sheetFooter: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 20,
        marginBottom: 10,
        paddingTop: 14,
        borderTopWidth: 1,
        borderTopColor: 'rgba(255,255,255,0.06)',
    },
    sheetFooterBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(255,255,255,0.04)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.07)',
        minHeight: 46,
    },
    sheetFooterText: {
        fontSize: 12,
        fontWeight: '600',
        color: COLORS.textSub,
    },
    proCrownWrap: {
        width: 22,
        height: 22,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 4,
    },
    freeToolsRightMeta: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    freeCountBadge: {
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderColor: 'rgba(255,255,255,0.09)',
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 5,
        paddingVertical: 1,
    },
    freeCountText: {
        color: COLORS.textSub,
        fontSize: 10,
        fontWeight: '700',
    },
    betaSidebarBadge: {
        backgroundColor: 'rgba(177,250,99,0.12)',
        borderColor: 'rgba(177,250,99,0.32)',
        borderWidth: 1,
        borderRadius: 5,
        paddingHorizontal: 4.5,
        paddingVertical: 1,
    },
    betaSidebarBadgeText: {
        color: COLORS.neonLime,
        fontSize: 8.5,
        fontWeight: '800',
        letterSpacing: 0.5,
    },
    betaSubBadge: {
        backgroundColor: 'rgba(177,250,99,0.1)',
        borderColor: 'rgba(177,250,99,0.24)',
        borderWidth: 1,
        borderRadius: 4,
        paddingHorizontal: 3.5,
        paddingVertical: 0.5,
    },
    betaSubBadgeText: {
        color: COLORS.neonLime,
        fontSize: 7.5,
        fontWeight: '800',
        letterSpacing: 0.4,
    },
    freeToolsTree: {
        marginLeft: 21,
        paddingLeft: 12,
        marginTop: 2,
        marginBottom: 4,
        borderLeftWidth: 1,
        borderLeftColor: 'rgba(255,255,255,0.08)',
        gap: 2,
    },
    freeToolItem: {
        height: 32,
        borderRadius: 8,
        paddingHorizontal: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        borderWidth: 1,
        borderColor: 'transparent',
    },
    freeToolItemActive: {
        backgroundColor: 'rgba(254, 119, 51, 0.11)',
        borderColor: 'rgba(254, 119, 51, 0.25)',
    },
    freeToolIconWrap: {
        width: 16,
        height: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    freeToolLabel: {
        flex: 1,
        fontSize: 12.5,
        fontWeight: '500',
        color: COLORS.textSub,
    },
    freeToolLabelActive: {
        color: COLORS.text,
        fontWeight: '600',
    },
    sectionHeader: {
        paddingHorizontal: 10,
        paddingTop: 10,
        paddingBottom: 4,
    },
    ordersSidebarBadge: {
        backgroundColor: 'rgba(254, 119, 51, 0.14)',
        borderColor: 'rgba(254, 119, 51, 0.32)',
        borderWidth: 1,
        borderRadius: 6,
        minWidth: 18,
        paddingHorizontal: 5,
        paddingVertical: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    ordersSidebarBadgeText: {
        color: COLORS.primary,
        fontSize: 10,
        fontWeight: '700',
    },
    sectionHeaderText: {
        color: '#64748B',
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 1.2,
    },
    iconBadgeWrapper: {
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center',
        width: 24,
        height: 22,
    },
    mobileProBadge: {
        position: 'absolute',
        top: -5,
        right: -15,
        backgroundColor: COLORS.neonLime,
        borderRadius: 999,
        paddingHorizontal: 3.5,
        paddingVertical: 1,
        borderWidth: 1,
        borderColor: 'rgba(9, 9, 11, 0.85)',
    },
    mobileProBadgeText: {
        color: '#09090B',
        fontSize: 7,
        fontWeight: '900',
        letterSpacing: 0.2,
    },
    orderCountBadge: {
        position: 'absolute',
        top: -5,
        right: -10,
        minWidth: 16,
        height: 16,
        borderRadius: 8,
        paddingHorizontal: 3.5,
        backgroundColor: COLORS.primary,
        borderWidth: 1.5,
        borderColor: 'rgba(18, 18, 22, 0.92)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    orderCountBadgeText: {
        color: '#09090B',
        fontSize: 8.5,
        fontWeight: '900',
        lineHeight: 10,
    },
    unverifiedTag: {
        backgroundColor: 'rgba(239, 68, 68, 0.15)',
        borderColor: 'rgba(239, 68, 68, 0.3)',
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 6,
        paddingVertical: 2,
        marginTop: 2,
        alignSelf: 'flex-start',
    },
    unverifiedTagText: {
        color: '#EF4444',
        fontSize: 10,
        fontWeight: '700',
    },
    bottomUnifiedCard: {
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        borderRadius: 12,
        padding: 10,
        flexDirection: 'column',
        gap: 8,
    },
    bottomProfileRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    bottomProfileMain: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        minWidth: 0,
    },
    bottomAvatar: {
        width: 32,
        height: 32,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.16)',
    },
    bottomAvatarFallback: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#18181D',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.16)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    bottomAvatarInitial: {
        fontSize: 11.5,
        fontWeight: '800',
        color: COLORS.text,
    },
    bottomUserName: {
        fontSize: 12.5,
        fontWeight: '700',
        color: COLORS.text,
    },
    bottomUserRole: {
        fontSize: 10.5,
        fontWeight: '600',
        color: COLORS.textSub,
        marginTop: 1,
    },
    bottomQuickActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    bottomActionBtn: {
        width: 28,
        height: 28,
        borderRadius: 7,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.06)',
        backgroundColor: 'rgba(255,255,255,0.02)',
    },
    bottomCardDivider: {
        height: 1,
        backgroundColor: 'rgba(255,255,255,0.06)',
        width: '100%',
    },
    bottomCreditsBtn: {
        borderRadius: 8,
        paddingVertical: 2,
        paddingHorizontal: 2,
    },
    bottomCompactStack: {
        flexDirection: 'column',
        alignItems: 'center',
        gap: 6,
    },
    bottomCompactAvatarBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bottomCompactIconBtn: {
        width: 36,
        height: 36,
        borderRadius: 9,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.06)',
        backgroundColor: '#131316',
    },
    creditsStripHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
    },
    creditsStripLabelRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
    },
    creditsStripLabel: {
        fontSize: 11,
        fontWeight: '600',
        color: COLORS.textSub,
    },
    creditsStripValue: {
        fontSize: 11.5,
        fontWeight: '700',
        color: COLORS.text,
    },
    creditsStripTopUp: {
        fontSize: 10.5,
        fontWeight: '700',
        color: COLORS.primary,
    },
    creditsTrack: {
        width: '100%',
        height: 4,
        borderRadius: 999,
        backgroundColor: 'rgba(255,255,255,0.08)',
        overflow: 'hidden',
        marginTop: 7,
    },
    creditsFill: {
        height: '100%',
        borderRadius: 999,
        backgroundColor: COLORS.primary,
    },
});
