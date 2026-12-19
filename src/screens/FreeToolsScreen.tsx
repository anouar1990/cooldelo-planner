import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    SafeAreaView,
    ScrollView,
    TouchableOpacity,
    Platform,
    Linking,
    ActivityIndicator,
    useWindowDimensions,
} from 'react-native';
import {
    Box,
    Home,
    Grid,
    Layers,
    Image as ImageIcon,
    Cpu,
    CircleDot,
    Mountain,
    Puzzle,
    Grid2x2,
    ExternalLink,
} from 'lucide-react-native';
import {
    FREE_WORKSHOP_TOOLS,
    DEFAULT_FREE_TOOL_SLUG,
    FreeToolIconName,
    getFreeToolBySlug,
    buildFreeToolUrl,
} from '../lib/freeToolsCatalog';

const COLORS = {
    bg: '#09090B',
    surface: '#0E0E11',
    surface2: '#131316',
    activeBg: '#18181D',
    border: 'rgba(255,255,255,0.08)',
    borderSubtle: 'rgba(255,255,255,0.06)',
    primary: '#FE7733',
    primaryBorder: 'rgba(254,119,51,0.45)',
    text: '#FAFAFA',
    textSub: '#A1A1AA',
    textMuted: '#71717A',
};

const TOOL_ICONS: Record<FreeToolIconName, any> = {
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

export default function FreeToolsScreen({ route, navigation }: any) {
    const { width } = useWindowDimensions();
    const isWide = width >= 900;

    const routeSlug = typeof route?.params?.toolSlug === 'string'
        ? route.params.toolSlug
        : undefined;
    const resolvedFromRoute = getFreeToolBySlug(routeSlug || DEFAULT_FREE_TOOL_SLUG).slug;

    const [activeSlug, setActiveSlug] = useState<string>(resolvedFromRoute);
    const [isLoading, setIsLoading] = useState<boolean>(true);

    useEffect(() => {
        if (resolvedFromRoute !== activeSlug) {
            setActiveSlug(resolvedFromRoute);
            setIsLoading(true);
        }
    }, [resolvedFromRoute]);

    const activeTool = getFreeToolBySlug(activeSlug);
    const embedUrl = buildFreeToolUrl(activeTool.slug, true);
    const externalUrl = buildFreeToolUrl(activeTool.slug, false);

    const handleSelectTool = (slug: string) => {
        const nextSlug = getFreeToolBySlug(slug).slug;
        if (nextSlug !== activeSlug) {
            setIsLoading(true);
            setActiveSlug(nextSlug);
        }
        if (navigation && typeof navigation.setParams === 'function') {
            navigation.setParams({ toolSlug: nextSlug });
        }
    };

    const handleOpenExternal = () => {
        Linking.openURL(externalUrl).catch(() => {});
    };

    return (
        <SafeAreaView style={styles.safe}>
            {/* Compact Obsidian Top Bar */}
            <View style={styles.topBar}>
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.pillsRow}
                    style={styles.pillsScroll}
                >
                    {FREE_WORKSHOP_TOOLS.map((tool) => {
                        const isActive = tool.slug === activeTool.slug;
                        const Icon = TOOL_ICONS[tool.icon] || Box;
                        return (
                            <TouchableOpacity
                                key={tool.slug}
                                onPress={() => handleSelectTool(tool.slug)}
                                activeOpacity={0.75}
                                style={[
                                    styles.pill,
                                    isActive && styles.pillActive,
                                ]}
                                accessibilityRole="button"
                                accessibilityState={{ selected: isActive }}
                                accessibilityLabel={tool.title}
                            >
                                <Icon
                                    size={14}
                                    color={isActive ? COLORS.primary : COLORS.textMuted}
                                    strokeWidth={isActive ? 2.1 : 1.8}
                                />
                                <Text
                                    style={[
                                        styles.pillText,
                                        isActive && styles.pillTextActive,
                                    ]}
                                    numberOfLines={1}
                                >
                                    {tool.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>

                <TouchableOpacity
                    onPress={handleOpenExternal}
                    activeOpacity={0.75}
                    style={styles.openBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${activeTool.title} in new tab`}
                >
                    <ExternalLink size={14} color={COLORS.textSub} strokeWidth={1.9} />
                    {isWide && <Text style={styles.openBtnText}>Open</Text>}
                </TouchableOpacity>
            </View>

            {/* Full-bleed Tool Viewport */}
            <View style={styles.viewport}>
                {Platform.OS === 'web' ? (
                    <>
                        {/* @ts-ignore react-native-web renders native iframe */}
                        <iframe
                            key={activeTool.slug}
                            src={embedUrl}
                            title={activeTool.title}
                            onLoad={() => setIsLoading(false)}
                            style={{
                                width: '100%',
                                height: '100%',
                                border: 'none',
                                backgroundColor: COLORS.bg,
                                display: 'block',
                            }}
                        />
                        {isLoading && (
                            <View style={styles.loadingOverlay} pointerEvents="none">
                                <ActivityIndicator size="small" color={COLORS.primary} />
                                <Text style={styles.loadingText}>
                                    Loading {activeTool.title}...
                                </Text>
                            </View>
                        )}
                    </>
                ) : (
                    <ScrollView
                        style={styles.nativeScroll}
                        contentContainerStyle={styles.nativeContent}
                    >
                        <Text style={styles.nativeHeading}>CAD &amp; Tools</Text>
                        <Text style={styles.nativeSubheading}>
                            Tap any tool below to open it in your browser.
                        </Text>
                        <View style={styles.nativeList}>
                            {FREE_WORKSHOP_TOOLS.map((tool) => {
                                const Icon = TOOL_ICONS[tool.icon] || Box;
                                return (
                                    <TouchableOpacity
                                        key={tool.slug}
                                        style={styles.nativeCard}
                                        activeOpacity={0.75}
                                        onPress={() => {
                                            Linking.openURL(buildFreeToolUrl(tool.slug, false)).catch(() => {});
                                        }}
                                    >
                                        <View style={styles.nativeIconWrap}>
                                            <Icon size={18} color={COLORS.primary} strokeWidth={1.9} />
                                        </View>
                                        <View style={styles.nativeCardMeta}>
                                            <Text style={styles.nativeCardTitle}>{tool.title}</Text>
                                            <Text style={styles.nativeCardCat}>{tool.category}</Text>
                                        </View>
                                        <ExternalLink size={15} color={COLORS.textMuted} strokeWidth={1.8} />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </ScrollView>
                )}
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: COLORS.bg,
    },
    topBar: {
        height: 52,
        backgroundColor: COLORS.surface,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.border,
        flexDirection: 'row',
        alignItems: 'center',
        paddingLeft: 12,
        paddingRight: 10,
        gap: 8,
    },
    pillsScroll: {
        flex: 1,
    },
    pillsRow: {
        alignItems: 'center',
        gap: 6,
        paddingRight: 8,
    },
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 32,
        paddingHorizontal: 10,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: COLORS.borderSubtle,
        backgroundColor: 'transparent',
    },
    pillActive: {
        backgroundColor: COLORS.activeBg,
        borderColor: COLORS.primaryBorder,
    },
    pillText: {
        fontSize: 12,
        fontWeight: '600',
        color: COLORS.textSub,
    },
    pillTextActive: {
        color: COLORS.text,
    },
    openBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        height: 32,
        paddingHorizontal: 9,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: COLORS.border,
        backgroundColor: COLORS.surface2,
    },
    openBtnText: {
        fontSize: 12,
        fontWeight: '600',
        color: COLORS.textSub,
    },
    viewport: {
        flex: 1,
        backgroundColor: COLORS.bg,
        position: 'relative',
    },
    loadingOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: COLORS.bg,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
    },
    loadingText: {
        fontSize: 13,
        fontWeight: '500',
        color: COLORS.textSub,
    },
    nativeScroll: {
        flex: 1,
        backgroundColor: COLORS.bg,
    },
    nativeContent: {
        padding: 16,
        paddingBottom: 32,
    },
    nativeHeading: {
        fontSize: 20,
        fontWeight: '700',
        color: COLORS.text,
        marginBottom: 4,
    },
    nativeSubheading: {
        fontSize: 13,
        color: COLORS.textSub,
        marginBottom: 16,
    },
    nativeList: {
        gap: 10,
    },
    nativeCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 14,
        borderRadius: 12,
        backgroundColor: COLORS.surface,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    nativeIconWrap: {
        width: 36,
        height: 36,
        borderRadius: 9,
        backgroundColor: 'rgba(254,119,51,0.1)',
        borderWidth: 1,
        borderColor: 'rgba(254,119,51,0.22)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    nativeCardMeta: {
        flex: 1,
        minWidth: 0,
    },
    nativeCardTitle: {
        fontSize: 14,
        fontWeight: '600',
        color: COLORS.text,
    },
    nativeCardCat: {
        fontSize: 11,
        color: COLORS.textMuted,
        marginTop: 2,
    },
});
