import React, { useState } from 'react';
import {
    View, Text, StyleSheet, SafeAreaView, ScrollView,
    TouchableOpacity, TextInput, Modal, Platform,
} from 'react-native';
import { Package, Plus, Pencil, Trash2, X, Check } from 'lucide-react-native';

import { useWorkshop, MaterialItem as Material } from '../context/WorkshopContext';
import { useRequireVerification } from '../context/VerificationContext';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { ResponsiveContainer } from '../components/ResponsiveContainer';
import { WT, TABULAR_NUMS } from '../theme/workshopTokens';

const TYPES = ['Wood', 'Acrylic', 'Metal', 'Leather', 'Fabric', 'Cardboard', 'Other'];

const BLANK: Omit<Material, 'id'> = {
    name: '', type: 'Wood', thickness: '3', costPerUnit: 0,
    sheetWidth: 600, sheetHeight: 400, stock: 0,
};

export default function MaterialsScreen() {
    const { materials, addMaterial, updateMaterial, deleteMaterial } = useWorkshop();
    const { requireVerification } = useRequireVerification();
    const [showModal, setShowModal] = useState(false);
    const [materialToDelete, setMaterialToDelete] = useState<Material | null>(null);
    const [editing, setEditing] = useState<Material | null>(null);
    const [form, setForm] = useState<Omit<Material, 'id'>>(BLANK);

    const openAdd = () => {
        setEditing(null);
        setForm(BLANK);
        setShowModal(true);
    };

    const openEdit = (m: Material) => {
        setEditing(m);
        setForm({
            name: m.name, type: m.type, thickness: m.thickness,
            costPerUnit: m.costPerUnit, sheetWidth: m.sheetWidth,
            sheetHeight: m.sheetHeight, stock: m.stock,
        });
        setShowModal(true);
    };

    const save = () => {
        if (!form.name.trim()) return;
        const allowed = requireVerification(editing ? 'Editing material inventory' : 'Adding material to inventory', () => {
            if (editing) updateMaterial(editing.id, form);
            else addMaterial(form);
            setShowModal(false);
        });
        if (allowed) {
            if (editing) updateMaterial(editing.id, form);
            else addMaterial(form);
            setShowModal(false);
        }
    };

    const del = (m: Material) => {
        setMaterialToDelete(m);
    };

    const handleConfirmDeleteMaterial = () => {
        if (!materialToDelete) return;
        deleteMaterial(materialToDelete.id);
        setMaterialToDelete(null);
    };

    const upd = (k: keyof typeof form) => (v: any) => setForm(p => ({ ...p, [k]: v }));

    const totalValue = materials.reduce((s, m) => s + m.costPerUnit * m.stock, 0);
    const lowStockCount = materials.filter(m => m.stock <= 2).length;

    return (
        <SafeAreaView style={styles.safe}>
            <ResponsiveContainer padded={false} horizontalInset>
                <View style={styles.header}>
                    <View>
                        <Text style={styles.title}>Material inventory</Text>
                        <Text style={styles.subtitle}>
                            {materials.length} SKUs · ${totalValue.toFixed(2)} total value
                        </Text>
                    </View>
                    <TouchableOpacity style={styles.addBtn} onPress={openAdd}>
                        <Plus color={WT.accentInk} size={16} strokeWidth={1.75} />
                        <Text style={styles.addBtnText}>Add material</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.statsBar}>
                    <StatCard label="Total SKUs" value={materials.length.toString()} dotColor={WT.sub} />
                    <StatCard label="Low stock" value={lowStockCount.toString()} dotColor={lowStockCount > 0 ? WT.warning : WT.positive} />
                    <StatCard label="Inventory value" value={`$${totalValue.toFixed(2)}`} dotColor={WT.positive} />
                </View>

                <ScrollView contentContainerStyle={styles.scroll}>
                    {materials.length === 0 ? (
                        <View style={styles.emptyState}>
                            <Package color={WT.muted} size={24} strokeWidth={1.5} />
                            <Text style={styles.emptyTitle}>No materials yet</Text>
                            <Text style={styles.emptyText}>Add sheet materials to track stock levels and job costs</Text>
                            <TouchableOpacity style={styles.addBtnLg} onPress={openAdd}>
                                <Plus color={WT.accentInk} size={16} strokeWidth={1.75} />
                                <Text style={styles.addBtnText}>Add first material</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <View style={styles.grid}>
                            {materials.map(m => (
                                <MaterialCard key={m.id} material={m} onEdit={() => openEdit(m)} onDelete={() => del(m)} />
                            ))}
                        </View>
                    )}
                </ScrollView>
            </ResponsiveContainer>

            <Modal visible={showModal} transparent animationType="fade">
                <View style={styles.overlay}>
                    <View style={styles.modal}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>{editing ? 'Edit material' : 'Add material'}</Text>
                            <TouchableOpacity onPress={() => setShowModal(false)} style={styles.iconBtn}>
                                <X color={WT.muted} size={16} strokeWidth={1.5} />
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={styles.modalBody}>
                            <ModalField label="Material name" value={form.name} onChange={upd('name')} placeholder="Birch plywood 3mm" />

                            <Text style={styles.label}>Type</Text>
                            <View style={styles.typeRow}>
                                {TYPES.map(t => {
                                    const active = form.type === t;
                                    return (
                                        <TouchableOpacity
                                            key={t}
                                            onPress={() => upd('type')(t)}
                                            style={[styles.typeChip, active && styles.typeChipActive]}
                                        >
                                            <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>{t}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <View style={styles.mrow}>
                                <View style={{ flex: 1 }}>
                                    <ModalField label="Thickness (mm)" value={form.thickness} onChange={upd('thickness')} placeholder="3" numeric />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <ModalField label="Cost per sheet ($)" value={form.costPerUnit.toString()} onChange={v => upd('costPerUnit')(parseFloat(v) || 0)} placeholder="18.00" numeric />
                                </View>
                            </View>
                            <View style={styles.mrow}>
                                <View style={{ flex: 1 }}>
                                    <ModalField label="Sheet width (mm)" value={form.sheetWidth.toString()} onChange={v => upd('sheetWidth')(parseFloat(v) || 0)} placeholder="600" numeric />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <ModalField label="Sheet height (mm)" value={form.sheetHeight.toString()} onChange={v => upd('sheetHeight')(parseFloat(v) || 0)} placeholder="400" numeric />
                                </View>
                            </View>
                            <ModalField label="Stock (sheets)" value={form.stock.toString()} onChange={v => upd('stock')(parseInt(v, 10) || 0)} placeholder="10" numeric />
                        </ScrollView>

                        <View style={styles.modalActions}>
                            <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowModal(false)}>
                                <Text style={styles.cancelBtnText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.saveBtn} onPress={save}>
                                <Check color={WT.accentInk} size={16} strokeWidth={1.75} />
                                <Text style={styles.saveBtnText}>{editing ? 'Update' : 'Add material'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            <ConfirmDeleteModal
                visible={materialToDelete !== null}
                title="Delete material"
                itemName={materialToDelete ? `${materialToDelete.name} (${materialToDelete.thickness}mm)` : undefined}
                message="Delete this sheet material from inventory? Linked estimates will keep their saved cost."
                confirmText="Delete material"
                onConfirm={handleConfirmDeleteMaterial}
                onCancel={() => setMaterialToDelete(null)}
            />
        </SafeAreaView>
    );
}

function MaterialCard({ material: m, onEdit, onDelete }: { material: Material; onEdit: () => void; onDelete: () => void }) {
    const lowStock = m.stock <= 2;
    return (
        <View style={styles.card}>
            <View style={styles.cardTop}>
                <View style={styles.typeTag}>
                    <Text style={styles.typeTagText}>{m.type}</Text>
                </View>
                <View style={styles.cardActions}>
                    <TouchableOpacity onPress={onEdit} style={styles.iconBtn} accessibilityLabel={`Edit ${m.name}`}>
                        <Pencil color={WT.muted} size={16} strokeWidth={1.5} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={onDelete} style={styles.iconBtn} accessibilityLabel={`Delete ${m.name}`}>
                        <Trash2 color={WT.muted} size={16} strokeWidth={1.5} />
                    </TouchableOpacity>
                </View>
            </View>
            <Text style={styles.cardName}>{m.name}</Text>
            <View style={styles.cardMeta}>
                <Text style={styles.metaText}>{m.thickness} mm</Text>
                <Text style={styles.metaDot}>·</Text>
                <Text style={styles.metaText}>{m.sheetWidth}×{m.sheetHeight} mm</Text>
            </View>
            <Text style={styles.priceText}>${m.costPerUnit.toFixed(2)} / sheet</Text>
            <View style={styles.cardBottom}>
                <Text style={styles.stockLabel}>Stock</Text>
                <View style={styles.stockStatus}>
                    <View style={[styles.statusDot, { backgroundColor: lowStock ? WT.danger : WT.positive }]} />
                    <Text style={[styles.stockValue, { color: lowStock ? WT.danger : WT.text }]}>
                        {m.stock} sheets{lowStock ? ' · low' : ''}
                    </Text>
                </View>
            </View>
        </View>
    );
}

function StatCard({ label, value, dotColor }: { label: string; value: string; dotColor: string }) {
    return (
        <View style={styles.statCard}>
            <View style={styles.statLabelRow}>
                <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                <Text style={styles.statLabel}>{label}</Text>
            </View>
            <Text style={styles.statValue}>{value}</Text>
        </View>
    );
}

function ModalField({ label, value, onChange, placeholder, numeric }: {
    label: string; value: string; onChange: (v: string) => void; placeholder?: string; numeric?: boolean;
}) {
    return (
        <View style={styles.mField}>
            <Text style={styles.label}>{label}</Text>
            <TextInput
                style={[styles.minput, numeric && TABULAR_NUMS]}
                value={value}
                onChangeText={onChange}
                placeholder={placeholder}
                placeholderTextColor={WT.muted}
                keyboardType={numeric ? 'decimal-pad' : 'default'}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: WT.bg },
    header: {
        padding: 16,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12,
    },
    title: { fontSize: 22, fontWeight: '600', color: WT.text, letterSpacing: -0.3 },
    subtitle: { fontSize: 13, color: WT.sub, marginTop: 4, ...TABULAR_NUMS },
    addBtn: {
        backgroundColor: WT.accent,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 16,
        height: 36,
        borderRadius: WT.radius.control,
    },
    addBtnLg: {
        backgroundColor: WT.accent,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 20,
        height: 40,
        borderRadius: WT.radius.control,
        marginTop: 16,
    },
    addBtnText: { color: WT.accentInk, fontSize: 13, fontWeight: '600' },
    statsBar: {
        flexDirection: 'row',
        gap: 12,
        paddingHorizontal: 16,
        paddingBottom: 16,
        flexWrap: 'wrap',
    },
    statCard: {
        flex: 1,
        minWidth: 140,
        backgroundColor: WT.surface,
        borderColor: WT.border,
        borderWidth: 1,
        borderRadius: WT.radius.card,
        padding: 16,
        gap: 8,
    },
    statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    statusDot: { width: 6, height: 6, borderRadius: 3 },
    statLabel: { fontSize: 12, fontWeight: '500', color: WT.sub },
    statValue: { fontSize: 24, fontWeight: '500', color: WT.text, ...TABULAR_NUMS },
    scroll: { padding: 16, paddingTop: 0, paddingBottom: 40 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
    emptyState: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 64,
        backgroundColor: WT.surface,
        borderRadius: WT.radius.card,
        borderWidth: 1,
        borderColor: WT.border,
    },
    emptyTitle: { fontSize: 15, fontWeight: '500', color: WT.text, marginTop: 12 },
    emptyText: { fontSize: 13, color: WT.sub, marginTop: 4, textAlign: 'center' },
    card: {
        width: 256,
        backgroundColor: WT.surface,
        borderRadius: WT.radius.card,
        padding: 20,
        borderWidth: 1,
        borderColor: WT.border,
    },
    cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    typeTag: {
        borderRadius: WT.radius.chip,
        borderWidth: 1,
        borderColor: WT.border,
        backgroundColor: WT.surfaceRaised,
        paddingHorizontal: 8,
        paddingVertical: 4,
    },
    typeTagText: { fontSize: 12, fontWeight: '500', color: WT.sub },
    cardActions: { flexDirection: 'row', gap: 4 },
    iconBtn: {
        width: 32,
        height: 32,
        borderRadius: WT.radius.chip,
        justifyContent: 'center',
        alignItems: 'center',
    },
    cardName: { fontSize: 15, fontWeight: '500', color: WT.text, marginBottom: 8 },
    cardMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
    metaText: { color: WT.sub, fontSize: 13, ...TABULAR_NUMS },
    metaDot: { color: WT.muted, fontSize: 13 },
    priceText: { fontSize: 13, fontWeight: '500', color: WT.text, marginBottom: 16, ...TABULAR_NUMS },
    cardBottom: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderTopWidth: 1,
        borderTopColor: WT.border,
        paddingTop: 12,
    },
    stockLabel: { fontSize: 12, color: WT.muted, fontWeight: '400' },
    stockStatus: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    stockValue: { fontSize: 12, fontWeight: '500', ...TABULAR_NUMS },
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center', padding: 24 },
    modal: {
        backgroundColor: WT.surface,
        borderRadius: WT.radius.modal,
        borderWidth: 1,
        borderColor: WT.border,
        width: '100%',
        maxWidth: 480,
        maxHeight: '90%',
        overflow: 'hidden',
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 20,
        borderBottomWidth: 1,
        borderBottomColor: WT.border,
    },
    modalTitle: { fontSize: 16, fontWeight: '600', color: WT.text },
    modalBody: { padding: 20, maxHeight: 400 },
    modalActions: {
        flexDirection: 'row',
        gap: 12,
        padding: 20,
        borderTopWidth: 1,
        borderTopColor: WT.border,
    },
    label: { fontSize: 12, fontWeight: '500', color: WT.sub, marginBottom: 8, marginTop: 12 },
    mField: { marginBottom: 4 },
    mrow: { flexDirection: 'row', gap: 12 },
    minput: {
        height: 40,
        borderWidth: 1,
        borderColor: WT.border,
        borderRadius: WT.radius.control,
        paddingHorizontal: 12,
        backgroundColor: WT.surfaceRaised,
        color: WT.text,
        fontSize: 13,
        ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
    },
    typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
    typeChip: {
        borderRadius: WT.radius.chip,
        borderWidth: 1,
        borderColor: WT.border,
        backgroundColor: WT.surfaceRaised,
        paddingHorizontal: 12,
        paddingVertical: 8,
    },
    typeChipActive: { backgroundColor: WT.surfaceActive, borderColor: WT.borderStrong },
    typeChipText: { fontSize: 12, fontWeight: '500', color: WT.sub },
    typeChipTextActive: { color: WT.text },
    cancelBtn: {
        flex: 1,
        height: 40,
        borderRadius: WT.radius.control,
        borderWidth: 1,
        borderColor: WT.border,
        backgroundColor: WT.surfaceRaised,
        justifyContent: 'center',
        alignItems: 'center',
    },
    cancelBtnText: { fontSize: 13, fontWeight: '500', color: WT.text },
    saveBtn: {
        flex: 2,
        height: 40,
        borderRadius: WT.radius.control,
        backgroundColor: WT.accent,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 8,
    },
    saveBtnText: { color: WT.accentInk, fontSize: 13, fontWeight: '600' },
});
