import React, { useState, useEffect } from 'react';
import { 
    View, Text, StyleSheet, Modal, TouchableOpacity, 
    Image, ActivityIndicator, Linking, Platform, ScrollView, useWindowDimensions,
    Alert
} from 'react-native';
import { X, Download, FileType2, Tag, Calendar, LayoutGrid, Edit3, Trash2 } from 'lucide-react-native';
import { Design, useDesignLibrary, isFreeSampleDesign } from '../hooks/useDesignLibrary';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { useSubscription } from '../hooks/useSubscription';
import { getBillingApiBaseUrl } from '../hooks/usePaymentGateways';
import { ProUpgradeModal } from './ProUpgradeModal';
import AdminUploadScreen from '../screens/AdminUploadScreen';
import { getDownloadUrl } from '../lib/driveUtils';

interface Props {
    design: Design;
    visible: boolean;
    onClose: () => void;
    onRefresh?: () => void; // Optional refresh list callback
}

const COLORS = {
    bg: '#09090B',
    surface: '#0E0E11',
    surfaceHover: '#131316',
    border: 'rgba(255,255,255,0.09)',
    primary: '#FE7733',
    textSub: '#A1A1AA',
    text: '#FAFAFA',
};

const DISPLAY_FONT = Platform.select({
    web: { fontFamily: "'Outfit', 'Inter', sans-serif" } as any,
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

export function AssetDetailsModal({ design, visible, onClose, onRefresh }: Props) {
    const { bumpLocalDownloadCount } = useDesignLibrary();
    const { isPro, isStarter, isTrial } = useSubscription();
    const isFreeSample = isFreeSampleDesign(design);
    const canDownloadDesign = isFreeSample || ((isPro || isStarter) && !isTrial);
    const [downloading, setDownloading] = useState(false);
    const [resolvedLinks, setResolvedLinks] = useState<Array<{ provider: string; url: string }> | null>(null);
    const [resolvedFileSize, setResolvedFileSize] = useState<number | null>(design.file_size ?? null);
    const [adminDesignForEdit, setAdminDesignForEdit] = useState<Design>(design);
    const [loadingAdminEdit, setLoadingAdminEdit] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [showProModal, setShowProModal] = useState(false);
    const { session } = useAuth();
    const isAdmin = Boolean(
        session?.user?.app_metadata?.is_admin === true ||
        (session?.user?.email && ADMIN_EMAILS.has(session.user.email.toLowerCase().trim()))
    );
    const { width } = useWindowDimensions();
    const isDesktop = width > 768;

    useEffect(() => {
        setResolvedLinks(null);
        setResolvedFileSize(design.file_size ?? null);
        setAdminDesignForEdit(design);
        setDownloading(false);
        setLoadingAdminEdit(false);
        setShowEditModal(false);
    }, [design.id, visible]);

    const showModalNotice = (title: string, message: string) => {
        if (Platform.OS === 'web') {
            window.alert(message);
        } else {
            Alert.alert(title, message);
        }
    };

    const openResolvedLink = async (rawUrl: string, sizeHint?: number | null) => {
        const finalUrl = getDownloadUrl(rawUrl, sizeHint ?? resolvedFileSize ?? design.file_size);
        if (Platform.OS === 'web') {
            window.open(finalUrl, '_blank', 'noopener,noreferrer');
        } else {
            await Linking.openURL(finalUrl);
        }
    };

    const handleDirectDownload = async (url: string) => {
        if (!canDownloadDesign && !isAdmin) {
            setShowProModal(true);
            return;
        }
        try {
            setDownloading(true);
            await openResolvedLink(url);
            bumpLocalDownloadCount(design.id);
            const { data: sessionData } = await supabase.auth.getSession();
            const accessToken = sessionData?.session?.access_token;
            if (accessToken) {
                fetch(`${getBillingApiBaseUrl()}/api/design-download`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${accessToken}`,
                    },
                    body: JSON.stringify({ designId: design.id, recordOnly: true }),
                }).catch(() => {});
            }
        } catch (err) {
            console.error('Error downloading:', err);
            showModalNotice('Download Error', 'Failed to open link.');
        } finally {
            setDownloading(false);
        }
    };

    const handleDelete = async () => {
        if (Platform.OS === 'web') {
            const confirmed = window.confirm('Are you sure you want to permanently delete this design?');
            if (confirmed) {
                try {
                    const { error } = await supabase.from('designs').delete().eq('id', design.id);
                    if (error) throw error;
                    window.alert('Design deleted successfully!');
                    onClose();
                    if (onRefresh) onRefresh();
                } catch (err: any) {
                    window.alert('Error: ' + (err.message || 'Failed to delete'));
                }
            }
            return;
        }

        Alert.alert(
            'Confirm Delete',
            'Are you sure you want to permanently delete this design?',
            [
                { text: 'Cancel', style: 'cancel' },
                { 
                    text: 'Delete', 
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            const { error } = await supabase.from('designs').delete().eq('id', design.id);
                            if (error) throw error;
                            Alert.alert('Success', 'Design deleted successfully!');
                            onClose();
                            if (onRefresh) onRefresh();
                        } catch (err: any) {
                            Alert.alert('Error', err.message || 'Failed to delete');
                        }
                    }
                }
            ]
        );
    };

    const handleDownload = async () => {
        if (!canDownloadDesign && !isAdmin) {
            setShowProModal(true);
            return;
        }

        try {
            setDownloading(true);
            const { data: sessionData } = await supabase.auth.getSession();
            const accessToken = sessionData?.session?.access_token;
            if (!accessToken) {
                alert('Please sign in to download vector files.');
                return;
            }

            const res = await fetch(`${getBillingApiBaseUrl()}/api/design-download`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({ designId: design.id }),
            });

            const payload = await res.json().catch(() => ({}));
            if (res.status === 403 || payload?.upgradeRequired) {
                setShowProModal(true);
                return;
            }
            if (!res.ok || !Array.isArray(payload?.links) || payload.links.length === 0) {
                throw new Error(payload?.error || 'Failed to authorize download.');
            }

            const nextFileSize = typeof payload.fileSize === 'number' ? payload.fileSize : design.file_size;
            if (typeof nextFileSize === 'number') {
                setResolvedFileSize(nextFileSize);
            }

            if (payload.downloadLogged === true) {
                bumpLocalDownloadCount(design.id);
            }

            if (payload.links.length === 1) {
                await openResolvedLink(payload.links[0].url, nextFileSize);
            } else {
                setResolvedLinks(payload.links);
            }
        } catch (err: any) {
            console.error('Error downloading file:', err);
            showModalNotice('Download Error', err?.message || 'Failed to download file. Please try again.');
        } finally {
            setDownloading(false);
        }
    };

    const handleOpenAdminEdit = async () => {
        if (!isAdmin) return;
        try {
            setLoadingAdminEdit(true);
            const { data: sessionData } = await supabase.auth.getSession();
            const accessToken = sessionData?.session?.access_token;
            if (!accessToken) {
                showModalNotice('Session Expired', 'Please sign in again before editing this design.');
                return;
            }
            const res = await fetch(`${getBillingApiBaseUrl()}/api/design-download`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({ designId: design.id, inspectOnly: true }),
            });
            const payload = await res.json().catch(() => ({}));
            if (!res.ok || typeof payload?.rawFileUrl !== 'string') {
                showModalNotice('Load Failed', payload?.error || 'Could not load design file URL for editing.');
                return;
            }
            setAdminDesignForEdit({ ...design, file_url: payload.rawFileUrl });
            setShowEditModal(true);
        } catch (err: any) {
            showModalNotice('Load Failed', err?.message || 'Could not load design file URL for editing.');
        } finally {
            setLoadingAdminEdit(false);
        }
    };

    const formatDate = (dateString: string) => {
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    };

    return (
        <Modal
            visible={visible}
            animationType="fade"
            transparent={true}
            onRequestClose={onClose}
        >
            <View style={styles.overlay}>
                <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
                
                <View style={[styles.modalContent, isDesktop && styles.modalContentDesktop]}>
                    <TouchableOpacity style={styles.closeButton} onPress={onClose}>
                        <X color={COLORS.textSub} size={24} />
                    </TouchableOpacity>

                    <ScrollView contentContainerStyle={isDesktop ? styles.scrollContentDesktop : styles.scrollContentMobile}>
                        {/* Preview Area */}
                        <View style={[styles.previewArea, isDesktop && { flex: 1.5 }]}>
                            {design.thumbnail_url ? (
                                <Image 
                                    source={{ uri: design.thumbnail_url }} 
                                    style={styles.previewImage} 
                                    resizeMode="contain" 
                                    accessibilityLabel={design.title || 'Design preview'}
                                />
                            ) : (
                                <View style={styles.placeholderPreview}>
                                    <FileType2 color={COLORS.textSub} size={64} />
                                    <Text style={styles.placeholderText}>No preview available</Text>
                                </View>
                            )}
                        </View>

                        {/* Details Area */}
                        <View style={[styles.detailsArea, isDesktop && { flex: 1, paddingLeft: 32 }]}>
                            <View style={styles.titleSection}>
                                {isFreeSample && (
                                    <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(254,119,51,0.12)', borderColor: 'rgba(254,119,51,0.35)', borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 8 }}>
                                        <Text style={{ color: '#FE7733', fontSize: 10, fontWeight: '800', letterSpacing: 0.4 }}>★ FREE COMMERCIAL SAMPLE — READY TO CUT</Text>
                                    </View>
                                )}
                                <Text style={[styles.title, DISPLAY_FONT]}>{design.title}</Text>
                                {design.description && (
                                    <Text style={styles.description}>{design.description}</Text>
                                )}
                            </View>

                            <View style={styles.metadataGrid}>
                                <View style={styles.metaItem}>
                                    <FileType2 size={16} color={COLORS.textSub} />
                                    <View style={styles.metaTextContainer}>
                                        <Text style={styles.metaLabel}>File Type</Text>
                                        <Text style={styles.metaValue}>{design.file_type.toUpperCase()}</Text>
                                    </View>
                                </View>

                                <View style={styles.metaItem}>
                                    <LayoutGrid size={16} color={COLORS.textSub} />
                                    <View style={styles.metaTextContainer}>
                                        <Text style={styles.metaLabel}>Category</Text>
                                        <Text style={styles.metaValue}>{design.category || 'Uncategorized'}</Text>
                                    </View>
                                </View>

                                <View style={styles.metaItem}>
                                    <Download size={16} color={COLORS.textSub} />
                                    <View style={styles.metaTextContainer}>
                                        <Text style={styles.metaLabel}>Downloads</Text>
                                        <Text style={styles.metaValue}>{design.downloads_count.toLocaleString()}</Text>
                                    </View>
                                </View>

                                <View style={styles.metaItem}>
                                    <Calendar size={16} color={COLORS.textSub} />
                                    <View style={styles.metaTextContainer}>
                                        <Text style={styles.metaLabel}>Added On</Text>
                                        <Text style={styles.metaValue}>{formatDate(design.created_at)}</Text>
                                    </View>
                                </View>
                            </View>

                            {design.tags && design.tags.length > 0 && (
                                <View style={styles.tagsSection}>
                                    <View style={styles.tagsHeader}>
                                        <Tag size={16} color={COLORS.textSub} />
                                        <Text style={styles.tagsTitle}>Tags</Text>
                                    </View>
                                    <View style={styles.tagsList}>
                                        {design.tags.map((tag, idx) => (
                                            <View key={idx} style={styles.tagBadge}>
                                                <Text style={styles.tagText}>{tag}</Text>
                                            </View>
                                        ))}
                                    </View>
                                </View>
                            )}

                            <View style={styles.actionSection}>
                                {resolvedLinks && resolvedLinks.length > 1 ? (
                                    <View style={{ gap: 12, width: '100%', marginBottom: 12 }}>
                                        {resolvedLinks.map((link) => (
                                            <TouchableOpacity
                                                key={`${link.provider}-${link.url}`}
                                                style={[
                                                    link.provider === 'mega'
                                                        ? styles.secondaryDownloadButton
                                                        : styles.downloadButton,
                                                    downloading && styles.downloadButtonDisabled,
                                                ]}
                                                onPress={() => handleDirectDownload(link.url)}
                                                disabled={downloading}
                                            >
                                                <Download color={link.provider === 'mega' ? '#FAFAFA' : '#09090B'} size={18} />
                                                <Text
                                                    style={
                                                        link.provider === 'mega'
                                                            ? styles.secondaryDownloadButtonText
                                                            : styles.downloadButtonText
                                                    }
                                                >
                                                    {link.provider === 'mega'
                                                        ? 'Download from Mega'
                                                        : link.provider === 'drive'
                                                        ? 'Download from Google Drive'
                                                        : `Download ${design.file_type.toUpperCase()}`}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                ) : (
                                    <TouchableOpacity
                                        style={[styles.downloadButton, downloading && styles.downloadButtonDisabled]}
                                        onPress={handleDownload}
                                        disabled={downloading}
                                    >
                                        {downloading ? (
                                            <ActivityIndicator color="#09090B" size="small" />
                                        ) : (
                                            <>
                                                <Download color="#09090B" size={18} />
                                                <Text style={styles.downloadButtonText}>Download {design.file_type.toUpperCase()}</Text>
                                            </>
                                        )}
                                    </TouchableOpacity>
                                )}

                                {isAdmin && (
                                    <View style={styles.adminActions}>
                                        <TouchableOpacity
                                            style={styles.editButton}
                                            onPress={handleOpenAdminEdit}
                                            disabled={loadingAdminEdit}
                                        >
                                            <Edit3 color="#FAFAFA" size={16} />
                                            <Text style={styles.editButtonText}>
                                                {loadingAdminEdit ? 'Loading...' : 'Edit Design'}
                                            </Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={styles.deleteButton}
                                            onPress={handleDelete}
                                        >
                                            <Trash2 color="#F87171" size={16} />
                                            <Text style={styles.deleteButtonText}>Delete</Text>
                                        </TouchableOpacity>
                                    </View>
                                )}

                                <Text style={styles.licenseText}>
                                    By downloading this file, you agree to our standard licensing terms.
                                </Text>
                            </View>
                        </View>
                    </ScrollView>
                </View>
            </View>

            <Modal 
                visible={showEditModal} 
                animationType="slide"
                onRequestClose={() => setShowEditModal(false)}
            >
                <AdminUploadScreen 
                    design={adminDesignForEdit} 
                    onClose={() => {
                        setShowEditModal(false);
                        onClose();
                        if (onRefresh) onRefresh();
                    }} 
                />
            </Modal>

            <ProUpgradeModal
                visible={showProModal}
                onClose={() => setShowProModal(false)}
                featureName="Design Library"
                actionTitle="Download Vector File"
                description="Download is a Pro feature ($19/mo). Upgrade to Pro to download ready-to-cut vector files (.dxf, .svg, .zip)."
            />
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.8)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    backdrop: {
        ...StyleSheet.absoluteFillObject,
    },
    modalContent: {
        width: '90%',
        maxWidth: 400,
        maxHeight: '90%',
        backgroundColor: COLORS.surface,
        borderRadius: 24,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: COLORS.border,
        position: 'relative',
    },
    modalContentDesktop: {
        maxWidth: 1000,
        height: '85%',
    },
    scrollContentMobile: {
        flexDirection: 'column',
    },
    scrollContentDesktop: {
        flexDirection: 'row',
        flex: 1,
        padding: 32,
    },
    closeButton: {
        position: 'absolute',
        top: 16,
        right: 16,
        zIndex: 10,
        backgroundColor: 'rgba(0,0,0,0.5)',
        borderRadius: 20,
        padding: 8,
    },
    previewArea: {
        width: '100%',
        aspectRatio: 4 / 3,
        maxHeight: 540,
        backgroundColor: '#09090B',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    previewImage: {
        width: '100%',
        height: '100%',
    },
    placeholderPreview: {
        alignItems: 'center',
        gap: 12,
    },
    placeholderText: {
        color: COLORS.textSub,
        fontSize: 14,
    },
    detailsArea: {
        padding: 24,
        paddingBottom: 48,
    },
    titleSection: {
        marginBottom: 24,
    },
    title: {
        fontSize: 24,
        fontWeight: '800',
        color: COLORS.text,
        marginBottom: 8,
    },
    description: {
        fontSize: 14,
        color: COLORS.textSub,
        lineHeight: 20,
    },
    metadataGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 16,
        marginBottom: 24,
    },
    metaItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        width: '45%',
        backgroundColor: COLORS.surfaceHover,
        padding: 12,
        borderRadius: 12,
    },
    metaTextContainer: {
        flex: 1,
    },
    metaLabel: {
        fontSize: 11,
        color: COLORS.textSub,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        marginBottom: 2,
    },
    metaValue: {
        fontSize: 14,
        fontWeight: '600',
        color: COLORS.text,
    },
    tagsSection: {
        marginBottom: 32,
    },
    tagsHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 12,
    },
    tagsTitle: {
        fontSize: 14,
        fontWeight: '600',
        color: COLORS.text,
    },
    tagsList: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    tagBadge: {
        backgroundColor: 'rgba(255,255,255,0.05)',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    tagText: {
        fontSize: 12,
        color: COLORS.textSub,
    },
    actionSection: {
        marginTop: 'auto',
    },
    downloadButton: {
        backgroundColor: '#FAFAFA',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        paddingVertical: 15,
        borderRadius: 12,
        marginBottom: 12,
    },
    downloadButtonDisabled: {
        opacity: 0.7,
    },
    downloadButtonText: {
        color: '#09090B',
        fontSize: 15,
        fontWeight: '700',
    },
    secondaryDownloadButton: {
        backgroundColor: '#131316',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.14)',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        paddingVertical: 14,
        borderRadius: 12,
        marginBottom: 12,
    },
    secondaryDownloadButtonText: {
        color: '#FAFAFA',
        fontSize: 15,
        fontWeight: '700',
    },
    licenseText: {
        fontSize: 11,
        color: COLORS.textSub,
        textAlign: 'center',
    },
    adminActions: {
        flexDirection: 'row',
        gap: 12,
        marginTop: 12,
        marginBottom: 16,
        width: '100%',
    },
    editButton: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.14)',
        paddingVertical: 11,
        borderRadius: 11,
        backgroundColor: '#131316',
    },
    editButtonText: {
        color: '#FAFAFA',
        fontSize: 13,
        fontWeight: '700',
    },
    deleteButton: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        borderWidth: 1,
        borderColor: 'rgba(239,68,68,0.35)',
        paddingVertical: 11,
        borderRadius: 11,
        backgroundColor: 'rgba(239,68,68,0.1)',
    },
    deleteButtonText: {
        color: '#F87171',
        fontSize: 13,
        fontWeight: '700',
    },
});
