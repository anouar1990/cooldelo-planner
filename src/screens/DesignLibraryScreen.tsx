import React, { useEffect, useState } from 'react';
import {
    View, Text, StyleSheet, TextInput, FlatList,
    TouchableOpacity, Image, ActivityIndicator, useWindowDimensions,
    Modal, ScrollView, Platform
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, Download, FileType2, X, Lock, Heart } from 'lucide-react-native';
import { useDesignLibrary, Design, isFreeSampleDesign } from '../hooks/useDesignLibrary';
import { AssetDetailsModal } from '../components/AssetDetailsModal';
import { useAuth } from '../hooks/useAuth';
import { useSubscription } from '../hooks/useSubscription';
import { useLanguage } from '../context/LanguageContext';
import { ProUpgradeModal } from '../components/ProUpgradeModal';
import { trackEvent } from '../lib/analytics';
import AdminUploadScreen from './AdminUploadScreen';
import { ResponsiveContainer } from '../components/ResponsiveContainer';

const COLORS = {
    bg: '#09090B',
    card: '#0E0E11',
    surface: '#131316',
    surface2: '#18181D',
    border: 'rgba(255,255,255,0.08)',
    borderStrong: 'rgba(255,255,255,0.14)',
    primary: '#FE7733',
    textSub: '#A1A1AA',
    textDim: '#71717A',
    text: '#FAFAFA',
};

const DISPLAY_FONT = Platform.select({
    web: { fontFamily: "'Outfit', 'Inter', sans-serif" } as any,
    default: {},
});

const MONO_FONT = Platform.select({
    web: { fontFamily: "'JetBrains Mono', ui-monospace, monospace" } as any,
    default: {},
});

const ADMIN_EMAILS = new Set([
    'admin@0machine.com',
    'anouarkharbache@gmail.com',
    'cooldelodxf@gmail.com',
    'jocasisto@gmail.com',
    'anwarreal120@gmail.com',
    'admin@cooldelo.com',
    'anouar@cooldelo.com',
    'anouar.kharbache@gmail.com',
]);

const CATEGORIES = [
    'All',
    '★ Free Samples',
    '3D Layered Art',
    'Home Decor & Signs',
    'Seasonal & Occasions',
    'Jewelry & Earrings',
    'Boxes & Living Hinges',
    'General Laser Packs',
];

const FILE_TYPES = ['All', 'svg', 'dxf', 'pdf', 'ai'];

export default function DesignLibraryScreen() {
    const { width } = useWindowDimensions();
    const { isFree } = useSubscription();
    const { t } = useLanguage();
    const isDesktop = width > 768;
    const numColumns = isDesktop ? 4 : 2;

    const {
        designs, loading, hasMore, searchQuery,
        selectedCategory, selectedFileType,
        setSearchQuery, cancelPendingSearch, setSelectedCategory, setSelectedFileType,
        fetchDesigns
    } = useDesignLibrary();

    const [selectedDesign, setSelectedDesign] = useState<Design | null>(null);
    const [showProModal, setShowProModal] = useState(false);
    const [favorites, setFavorites] = useState<Set<string>>(new Set());
    const { session } = useAuth();
    const isAdmin = Boolean(
        session?.user?.app_metadata?.is_admin === true ||
        (session?.user?.email && ADMIN_EMAILS.has(session.user.email.toLowerCase().trim()))
    );
    const [showAdminModal, setShowAdminModal] = useState(false);

    useEffect(() => {
        fetchDesigns(true);
        trackEvent('pro_feature_viewed', { feature: 'design_library' });
        return () => {
            cancelPendingSearch();
        };
    }, []);

    const toggleFavorite = (id: string) => {
        setFavorites(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const handleSelectDesign = (design: Design) => {
        const isFreeSample = isFreeSampleDesign(design);
        if (isFree && !isFreeSample) {
            setShowProModal(true);
            return;
        }
        setSelectedDesign(design);
    };

    const handleResetFilters = () => {
        setSearchQuery('');
        setSelectedCategory(null);
        setSelectedFileType(null);
    };

    const renderDesignCard = ({ item }: { item: Design }) => {
        const isFav = favorites.has(item.id);
        const hasDownloadsCount = typeof item.downloads_count === 'number';
        const isFreeSample = isFreeSampleDesign(item);
        const isLocked = isFree && !isFreeSample;

        return (
            <TouchableOpacity
                style={styles.card}
                onPress={() => handleSelectDesign(item)}
                activeOpacity={0.8}
            >
                <View style={styles.thumbnailContainer}>
                    {item.thumbnail_url ? (
                        <Image source={{ uri: item.thumbnail_url }} style={styles.thumbnail} resizeMode="contain" accessibilityLabel={item.title || 'Design preview'} />
                    ) : (
                        <View style={styles.placeholderThumbnail}>
                            <FileType2 color={COLORS.textDim} size={30} />
                        </View>
                    )}

                    <TouchableOpacity
                        style={styles.favBtn}
                        onPress={() => toggleFavorite(item.id)}
                        activeOpacity={0.8}
                    >
                        <Heart
                            size={14}
                            color={isFav ? COLORS.primary : COLORS.text}
                            fill={isFav ? COLORS.primary : 'transparent'}
                        />
                    </TouchableOpacity>

                    {isFreeSample ? (
                        <View style={styles.freeSampleBadge}>
                            <Text style={[styles.freeSampleText, MONO_FONT]}>★ FREE SAMPLE</Text>
                        </View>
                    ) : isLocked ? (
                        <View style={styles.lockBadge}>
                            <Lock size={10} color={COLORS.text} />
                            <Text style={[styles.lockText, MONO_FONT]}>PRO</Text>
                        </View>
                    ) : (
                        <View style={styles.fileTypeBadge}>
                            <Text style={[styles.fileTypeText, MONO_FONT]}>
                                {(item.file_type || 'VECTOR').toUpperCase()}
                            </Text>
                        </View>
                    )}
                </View>

                <View style={styles.cardInfo}>
                    <Text style={[styles.cardTitle, DISPLAY_FONT]} numberOfLines={1}>
                        {item.title}
                    </Text>
                    <View style={styles.cardMeta}>
                        <Text style={styles.categoryBadge} numberOfLines={1}>
                            {item.category || 'Vector'}
                        </Text>
                        {hasDownloadsCount ? (
                            <View style={styles.downloadStat}>
                                <Download size={11} color={COLORS.textDim} />
                                <Text style={[styles.downloadStatText, MONO_FONT]}>
                                    {item.downloads_count}
                                </Text>
                            </View>
                        ) : (
                            <Text style={[styles.downloadStatText, MONO_FONT]}>
                                {(item.file_type || 'SVG').toUpperCase()}
                            </Text>
                        )}
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView style={styles.container}>
            <ResponsiveContainer padded={false} horizontalInset>
                {/* Header */}
                <View style={styles.header}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.title, DISPLAY_FONT]}>{t('design_title')}</Text>
                        <Text style={styles.subtitle}>{t('design_subtitle')}</Text>
                    </View>
                    {isAdmin && (
                        <TouchableOpacity
                            style={styles.adminBtn}
                            onPress={() => setShowAdminModal(true)}
                            activeOpacity={0.85}
                        >
                            <Text style={styles.adminBtnText}>+ Upload Design</Text>
                        </TouchableOpacity>
                    )}
                </View>

                {/* Search + Format Filter Toolbar */}
                <View style={styles.searchSection}>
                    <View style={styles.searchBar}>
                        <Search color={COLORS.textDim} size={16} />
                        <TextInput
                            style={styles.searchInput}
                            placeholder={t('design_search')}
                            placeholderTextColor={COLORS.textDim}
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                        />
                        {searchQuery.length > 0 && (
                            <TouchableOpacity onPress={() => setSearchQuery('')}>
                                <X color={COLORS.textSub} size={15} />
                            </TouchableOpacity>
                        )}
                    </View>

                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.formatRow}
                    >
                        {FILE_TYPES.map((ft) => {
                            const val = ft === 'All' ? null : ft;
                            const active = (ft === 'All' && !selectedFileType) || selectedFileType === val;
                            return (
                                <TouchableOpacity
                                    key={ft}
                                    onPress={() => setSelectedFileType(val)}
                                    style={[styles.formatPill, active && styles.formatPillActive]}
                                    activeOpacity={0.8}
                                >
                                    <Text style={[styles.formatPillText, MONO_FONT, active && styles.formatPillTextActive]}>
                                        {ft === 'All' ? 'ALL' : ft.toUpperCase()}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </View>

                {/* Categories Horizontal Selector */}
                <View style={styles.categoriesContainer}>
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.categoriesScroll}
                    >
                        {CATEGORIES.map(cat => {
                            const catValue = cat === 'All' ? null : cat === '★ Free Samples' ? '__free__' : cat;
                            const isSelected = (cat === 'All' && !selectedCategory) || selectedCategory === catValue;
                            const isFreeChip = cat === '★ Free Samples';
                            return (
                                <TouchableOpacity
                                    key={cat}
                                    style={[
                                        styles.catChip,
                                        isFreeChip && !isSelected && styles.freeCatChip,
                                        isSelected && styles.activeCatChip,
                                    ]}
                                    onPress={() => setSelectedCategory(catValue)}
                                    activeOpacity={0.8}
                                >
                                    <Text
                                        style={[
                                            styles.catChipText,
                                            isFreeChip && !isSelected && styles.freeCatChipText,
                                            isSelected && styles.activeCatChipText,
                                        ]}
                                    >
                                        {cat}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </View>

                {/* Designs Grid */}
                {loading && designs.length === 0 ? (
                    <View style={styles.centerContainer}>
                        <ActivityIndicator size="large" color={COLORS.primary} />
                    </View>
                ) : (
                    <FlatList
                        data={designs}
                        renderItem={renderDesignCard}
                        keyExtractor={item => item.id}
                        numColumns={numColumns}
                        key={numColumns}
                        contentContainerStyle={styles.listContent}
                        showsVerticalScrollIndicator={false}
                        onEndReached={() => {
                            if (hasMore && !loading) fetchDesigns(false);
                        }}
                        onEndReachedThreshold={0.4}
                        ListEmptyComponent={
                            <View style={styles.emptyState}>
                                <View style={styles.emptyIconCircle}>
                                    <FileType2 color={COLORS.textSub} size={22} />
                                </View>
                                <Text style={[styles.emptyTitle, DISPLAY_FONT]}>
                                    No designs match your filters
                                </Text>
                                <Text style={styles.emptySub}>
                                    Try clearing your search term or switching category/format filters.
                                </Text>
                                <TouchableOpacity
                                    style={styles.resetFiltersBtn}
                                    onPress={handleResetFilters}
                                    activeOpacity={0.85}
                                >
                                    <Text style={styles.resetFiltersText}>Reset Filters</Text>
                                </TouchableOpacity>
                            </View>
                        }
                        ListFooterComponent={
                            hasMore ? (
                                <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                                    {loading ? (
                                        <ActivityIndicator size="small" color={COLORS.primary} />
                                    ) : (
                                        <TouchableOpacity
                                            style={styles.loadMoreBtn}
                                            onPress={() => fetchDesigns(false)}
                                            activeOpacity={0.82}
                                        >
                                            <Text style={styles.loadMoreText}>Load More Designs</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                            ) : null
                        }
                    />
                )}
            </ResponsiveContainer>

            {/* Design Asset Modal */}
            {selectedDesign && (
                <AssetDetailsModal
                    visible={!!selectedDesign}
                    design={selectedDesign}
                    onClose={() => setSelectedDesign(null)}
                    onRefresh={() => fetchDesigns(true)}
                />
            )}

            {/* Pro Upgrade Modal */}
            <ProUpgradeModal
                visible={showProModal}
                onClose={() => setShowProModal(false)}
                featureName="Vector Design Library"
                actionTitle="Unlock Premium Design Files"
                description="Upgrade to Starter ($9/mo) or Pro ($19/mo) to download production-ready DXF, SVG, and AI design vectors!"
            />

            {/* Admin Upload Modal */}
            {isAdmin && (
                <Modal visible={showAdminModal} animationType="slide">
                    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
                        <View style={styles.adminModalHeader}>
                            <Text style={[styles.adminModalTitle, DISPLAY_FONT]}>Admin Upload</Text>
                            <TouchableOpacity onPress={() => setShowAdminModal(false)}>
                                <X color={COLORS.textSub} size={22} />
                            </TouchableOpacity>
                        </View>
                        <AdminUploadScreen />
                    </SafeAreaView>
                </Modal>
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bg },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingTop: 14,
        paddingBottom: 12,
        gap: 12,
    },
    title: { fontSize: 22, fontWeight: '700', color: COLORS.text, letterSpacing: -0.3 },
    subtitle: { fontSize: 12, color: COLORS.textDim, marginTop: 3 },
    adminBtn: {
        backgroundColor: COLORS.text,
        paddingHorizontal: 13,
        paddingVertical: 8,
        borderRadius: 9,
    },
    adminBtnText: { color: COLORS.bg, fontWeight: '700', fontSize: 12 },

    searchSection: { paddingHorizontal: 16, gap: 10, marginBottom: 10 },
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderRadius: 11,
        paddingHorizontal: 12,
        height: 42,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.09)',
    },
    searchInput: { flex: 1, color: COLORS.text, marginLeft: 9, fontSize: 13 },
    formatRow: { gap: 6, alignItems: 'center' },
    formatPill: {
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 7,
        paddingHorizontal: 10,
        paddingVertical: 5,
    },
    formatPillActive: {
        backgroundColor: COLORS.text,
        borderColor: COLORS.text,
    },
    formatPillText: { fontSize: 10, fontWeight: '700', color: COLORS.textSub, letterSpacing: 0.5 },
    formatPillTextActive: { color: COLORS.bg },

    categoriesContainer: { marginBottom: 12 },
    categoriesScroll: { paddingHorizontal: 16, gap: 8 },
    catChip: {
        backgroundColor: COLORS.card,
        borderRadius: 999,
        paddingHorizontal: 13,
        paddingVertical: 6,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    freeCatChip: {
        backgroundColor: 'rgba(254, 119, 51, 0.08)',
        borderColor: 'rgba(254, 119, 51, 0.35)',
    },
    activeCatChip: {
        backgroundColor: COLORS.text,
        borderColor: COLORS.text,
    },
    catChipText: { fontSize: 12, color: COLORS.textSub, fontWeight: '600' },
    freeCatChipText: { color: COLORS.primary, fontWeight: '700' },
    activeCatChipText: { color: COLORS.bg, fontWeight: '700' },

    listContent: { paddingHorizontal: 10, paddingBottom: 40 },
    card: {
        flex: 1,
        margin: 6,
        backgroundColor: COLORS.card,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: COLORS.border,
        overflow: 'hidden',
    },
    thumbnailContainer: {
        aspectRatio: 4 / 3,
        width: '100%',
        backgroundColor: COLORS.bg,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(255,255,255,0.06)',
        padding: 10,
        position: 'relative',
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
    },
    thumbnail: { width: '100%', height: '100%' },
    placeholderThumbnail: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    favBtn: {
        position: 'absolute',
        top: 8,
        right: 8,
        backgroundColor: 'rgba(9,9,11,0.78)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
        borderRadius: 999,
        padding: 6,
    },
    fileTypeBadge: {
        position: 'absolute',
        bottom: 8,
        left: 8,
        backgroundColor: 'rgba(9,9,11,0.86)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        borderRadius: 5,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    fileTypeText: { fontSize: 9, fontWeight: '700', color: COLORS.textSub, letterSpacing: 0.4 },
    lockBadge: {
        position: 'absolute',
        bottom: 8,
        left: 8,
        backgroundColor: 'rgba(9,9,11,0.86)',
        borderWidth: 1,
        borderColor: COLORS.borderStrong,
        borderRadius: 5,
        paddingHorizontal: 6,
        paddingVertical: 2,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    lockText: { fontSize: 9, fontWeight: '700', color: COLORS.text, letterSpacing: 0.4 },
    freeSampleBadge: {
        position: 'absolute',
        bottom: 8,
        left: 8,
        backgroundColor: 'rgba(9,9,11,0.88)',
        borderWidth: 1,
        borderColor: 'rgba(254,119,51,0.42)',
        borderRadius: 5,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    freeSampleText: { fontSize: 9, fontWeight: '700', color: COLORS.primary, letterSpacing: 0.4 },

    cardInfo: { padding: 12, gap: 6 },
    cardTitle: { fontSize: 13, fontWeight: '700', color: COLORS.text },
    cardMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    categoryBadge: { fontSize: 11, color: COLORS.textDim, flex: 1 },
    downloadStat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    downloadStatText: { fontSize: 10, color: COLORS.textDim, fontWeight: '600' },
    centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },

    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 16,
        paddingVertical: 40,
        paddingHorizontal: 20,
        marginHorizontal: 6,
        marginTop: 12,
        gap: 8,
    },
    emptyIconCircle: {
        width: 44,
        height: 44,
        borderRadius: 12,
        backgroundColor: COLORS.surface2,
        borderWidth: 1,
        borderColor: COLORS.border,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 4,
    },
    emptyTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
    emptySub: { fontSize: 12, color: COLORS.textDim, textAlign: 'center', maxWidth: 320, lineHeight: 18 },
    resetFiltersBtn: {
        marginTop: 6,
        backgroundColor: COLORS.text,
        borderRadius: 9,
        paddingHorizontal: 14,
        paddingVertical: 8,
    },
    resetFiltersText: { fontSize: 12, fontWeight: '700', color: COLORS.bg },
    loadMoreBtn: {
        backgroundColor: COLORS.card,
        borderColor: COLORS.borderStrong,
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 18,
        paddingVertical: 10,
    },
    loadMoreText: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
    adminModalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 16,
        borderBottomWidth: 1,
        borderColor: COLORS.border,
    },
    adminModalTitle: { color: COLORS.text, fontWeight: '700', fontSize: 18 },
});
