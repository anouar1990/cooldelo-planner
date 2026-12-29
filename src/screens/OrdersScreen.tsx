import React, { useState, useMemo } from 'react';
import {
    View, Text, StyleSheet, SafeAreaView, ScrollView,
    TouchableOpacity, TextInput, Modal, Platform,
} from 'react-native';
import { Calendar, Plus, X, Check, User, Clock, Search } from 'lucide-react-native';

import { useWorkshop, OrderItem as Order } from '../context/WorkshopContext';
import { useRequireVerification } from '../context/VerificationContext';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { ResponsiveContainer } from '../components/ResponsiveContainer';
import { WT, TABULAR_NUMS } from '../theme/workshopTokens';

type Status = Order['status'];

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
    pending: { label: 'Pending', color: WT.warning },
    'in-progress': { label: 'In progress', color: WT.info },
    completed: { label: 'Completed', color: WT.positive },
    delivered: { label: 'Delivered', color: WT.positive },
    cancelled: { label: 'Cancelled', color: WT.danger },
};

const STATUSES: string[] = ['pending', 'in-progress', 'completed', 'delivered', 'cancelled'];

const BLANK = { clientName: '', projectName: '', dueDate: '', price: '', status: 'pending' as Status, notes: '' };

export default function OrdersScreen() {
    const { orders, addOrder, updateOrder, deleteOrder } = useWorkshop();
    const { requireVerification } = useRequireVerification();
    const [showModal, setShowModal] = useState(false);
    const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
    const [editing, setEditing] = useState<Order | null>(null);
    const [form, setForm] = useState(BLANK);
    const [filterStatus, setFilterStatus] = useState<string>('all');
    const [search, setSearch] = useState('');

    const upd = (k: keyof typeof form) => (v: any) => setForm(p => ({ ...p, [k]: v }));

    const openAdd = () => { setEditing(null); setForm(BLANK); setShowModal(true); };
    const openEdit = (o: Order) => {
        setEditing(o);
        setForm({
            clientName: o.clientName, projectName: o.projectName,
            dueDate: o.dueDate, price: o.price.toString(),
            status: o.status, notes: o.notes,
        });
        setShowModal(true);
    };

    const executeSave = () => {
        const price = parseFloat(form.price) || 0;
        if (editing) updateOrder(editing.id, { ...form, price });
        else addOrder({ ...form, price });
        setShowModal(false);
    };

    const save = () => {
        if (!form.clientName.trim() || !form.projectName.trim()) return;
        const allowed = requireVerification(editing ? 'Editing order' : 'Creating new order', () => {
            executeSave();
        });
        if (allowed) executeSave();
    };

    const del = (order: Order) => {
        setOrderToDelete(order);
    };

    const handleConfirmDeleteOrder = () => {
        if (!orderToDelete) return;
        deleteOrder(orderToDelete.id);
        setOrderToDelete(null);
    };

    const changeStatus = (id: string, s: Status) => updateOrder(id, { status: s });

    const filtered = useMemo(() => orders.filter(o => {
        const matchStatus = filterStatus === 'all' || o.status === filterStatus;
        const q = search.toLowerCase();
        const matchSearch =
            !q ||
            o.clientName.toLowerCase().includes(q) ||
            o.projectName.toLowerCase().includes(q) ||
            o.orderNumber.toLowerCase().includes(q);
        return matchStatus && matchSearch;
    }), [orders, filterStatus, search]);

    const totalRevenue = orders.filter(o => o.status === 'completed').reduce((s, o) => s + o.price, 0);
    const pendingTotal = orders.filter(o => o.status === 'pending' || o.status === 'in-progress').reduce((s, o) => s + o.price, 0);

    return (
        <SafeAreaView style={styles.safe}>
            <ResponsiveContainer padded={false} horizontalInset>
                <View style={styles.header}>
                    <View>
                        <Text style={styles.title}>Orders</Text>
                        <Text style={styles.subtitle}>{orders.length} total orders</Text>
                    </View>
                    <TouchableOpacity style={styles.addBtn} onPress={openAdd}>
                        <Plus color={WT.accentInk} size={16} strokeWidth={1.75} />
                        <Text style={styles.addBtnText}>New order</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.revenueBar}>
                    <StatCard label="Earned" value={`$${totalRevenue.toFixed(2)}`} dotColor={WT.positive} />
                    <StatCard label="Pending & active" value={`$${pendingTotal.toFixed(2)}`} dotColor={WT.warning} />
                </View>

                <View style={styles.statsBar}>
                    {(['all', ...STATUSES] as const).map(s => {
                        const count = s === 'all' ? orders.length : orders.filter(o => o.status === s).length;
                        const active = filterStatus === s;
                        return (
                            <TouchableOpacity
                                key={s}
                                onPress={() => setFilterStatus(s)}
                                style={[styles.filterChip, active && styles.filterChipActive]}
                            >
                                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                                    {s === 'all' ? 'All' : STATUS_CONFIG[s].label} ({count})
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                <View style={styles.searchBar}>
                    <Search color={WT.muted} size={16} strokeWidth={1.5} />
                    <TextInput
                        style={styles.searchInput}
                        value={search}
                        onChangeText={setSearch}
                        placeholder="Search orders"
                        placeholderTextColor={WT.muted}
                    />
                </View>

                <ScrollView contentContainerStyle={styles.scroll}>
                    {filtered.length === 0 ? (
                        <View style={styles.emptyState}>
                            <Calendar color={WT.muted} size={24} strokeWidth={1.5} />
                            <Text style={styles.emptyTitle}>No orders found</Text>
                        </View>
                    ) : (
                        filtered.map(o => (
                            <OrderRow
                                key={o.id}
                                order={o}
                                onEdit={() => openEdit(o)}
                                onDelete={() => del(o)}
                                onStatusChange={(s) => changeStatus(o.id, s)}
                            />
                        ))
                    )}
                </ScrollView>
            </ResponsiveContainer>

            <Modal visible={showModal} transparent animationType="fade">
                <View style={styles.overlay}>
                    <View style={styles.modal}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>{editing ? 'Edit order' : 'New order'}</Text>
                            <TouchableOpacity onPress={() => setShowModal(false)} style={styles.iconBtn}>
                                <X color={WT.muted} size={16} strokeWidth={1.5} />
                            </TouchableOpacity>
                        </View>
                        <ScrollView style={styles.modalBody}>
                            <ModalField label="Client name" value={form.clientName} onChange={upd('clientName')} placeholder="John Smith" />
                            <ModalField label="Project description" value={form.projectName} onChange={upd('projectName')} placeholder="Custom coaster set x12" />
                            <View style={styles.mrow}>
                                <View style={{ flex: 1 }}>
                                    <ModalField label="Price ($)" value={form.price} onChange={upd('price')} placeholder="85.00" numeric />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <ModalField label="Due date" value={form.dueDate} onChange={upd('dueDate')} placeholder="2026-04-30" />
                                </View>
                            </View>
                            <Text style={styles.label}>Status</Text>
                            <View style={styles.statusRow}>
                                {STATUSES.map(s => {
                                    const conf = STATUS_CONFIG[s];
                                    const active = form.status === s;
                                    return (
                                        <TouchableOpacity
                                            key={s}
                                            onPress={() => upd('status')(s)}
                                            style={[styles.statusChip, active && styles.statusChipActive]}
                                        >
                                            <View style={[styles.statusDot, { backgroundColor: conf.color }]} />
                                            <Text style={[styles.statusChipText, active && styles.statusChipTextActive]}>{conf.label}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                            <ModalField label="Notes (optional)" value={form.notes} onChange={upd('notes')} placeholder="Material or delivery details" multiline />
                        </ScrollView>
                        <View style={styles.modalActions}>
                            <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowModal(false)}>
                                <Text style={styles.cancelBtnText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.saveBtn} onPress={save}>
                                <Check color={WT.accentInk} size={16} strokeWidth={1.75} />
                                <Text style={styles.saveBtnText}>{editing ? 'Update' : 'Create order'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            <ConfirmDeleteModal
                visible={orderToDelete !== null}
                title="Delete order"
                itemName={orderToDelete ? `${orderToDelete.orderNumber} — ${orderToDelete.projectName}` : undefined}
                message="Delete this customer order? Status notes and price records will be removed."
                confirmText="Delete order"
                onConfirm={handleConfirmDeleteOrder}
                onCancel={() => setOrderToDelete(null)}
            />
        </SafeAreaView>
    );
}

function OrderRow({ order: o, onEdit, onDelete, onStatusChange }: {
    order: Order; onEdit: () => void; onDelete: () => void; onStatusChange: (s: Status) => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const conf = STATUS_CONFIG[o.status] || { label: o.status, color: WT.muted };
    return (
        <TouchableOpacity activeOpacity={0.85} onPress={() => setExpanded(p => !p)} style={styles.orderRow}>
            <View style={[styles.orderBar, { backgroundColor: conf.color }]} />
            <View style={styles.orderBody}>
                <View style={styles.orderTop}>
                    <View style={{ flex: 1, paddingRight: 12 }}>
                        <Text style={styles.orderNum}>{o.orderNumber}</Text>
                        <Text style={styles.orderName}>{o.projectName}</Text>
                    </View>
                    <View style={styles.orderRight}>
                        <Text style={styles.orderPrice}>${o.price.toFixed(2)}</Text>
                        <View style={styles.statusInline}>
                            <View style={[styles.statusDot, { backgroundColor: conf.color }]} />
                            <Text style={styles.statusText}>{conf.label}</Text>
                        </View>
                    </View>
                </View>
                <View style={styles.orderMeta}>
                    <View style={styles.metaItem}>
                        <User color={WT.muted} size={16} strokeWidth={1.5} />
                        <Text style={styles.metaText}>{o.clientName}</Text>
                    </View>
                    {o.dueDate ? (
                        <View style={styles.metaItem}>
                            <Clock color={WT.muted} size={16} strokeWidth={1.5} />
                            <Text style={[styles.metaText, TABULAR_NUMS]}>Due {o.dueDate}</Text>
                        </View>
                    ) : null}
                </View>
                {expanded && (
                    <View style={styles.expanded}>
                        {o.notes ? <Text style={styles.expandedNotes}>{o.notes}</Text> : null}
                        <View style={styles.expandedActions}>
                            <View style={styles.statusQuick}>
                                {STATUSES.filter(s => s !== o.status).map(s => (
                                    <TouchableOpacity key={s} style={styles.quickBtn} onPress={() => onStatusChange(s as Status)}>
                                        <View style={[styles.statusDot, { backgroundColor: STATUS_CONFIG[s].color }]} />
                                        <Text style={styles.quickBtnText}>{STATUS_CONFIG[s].label}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                            <View style={styles.rowActions}>
                                <TouchableOpacity style={styles.editBtn} onPress={onEdit}>
                                    <Text style={styles.editBtnText}>Edit</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.delBtn} onPress={onDelete}>
                                    <Text style={styles.delBtnText}>Delete</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                )}
            </View>
        </TouchableOpacity>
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

function ModalField({ label, value, onChange, placeholder, numeric, multiline }: {
    label: string; value: string; onChange: (v: string) => void; placeholder?: string; numeric?: boolean; multiline?: boolean;
}) {
    return (
        <View style={styles.mField}>
            <Text style={styles.label}>{label}</Text>
            <TextInput
                style={[styles.minput, numeric && TABULAR_NUMS, multiline && { height: 80, paddingTop: 12 }]}
                value={value}
                onChangeText={onChange}
                placeholder={placeholder}
                placeholderTextColor={WT.muted}
                keyboardType={numeric ? 'decimal-pad' : 'default'}
                multiline={multiline}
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
    addBtnText: { color: WT.accentInk, fontSize: 13, fontWeight: '600' },
    revenueBar: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingBottom: 12, flexWrap: 'wrap' },
    statCard: {
        flex: 1,
        minWidth: 160,
        backgroundColor: WT.surface,
        borderWidth: 1,
        borderColor: WT.border,
        borderRadius: WT.radius.card,
        padding: 16,
        gap: 8,
    },
    statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    statusDot: { width: 6, height: 6, borderRadius: 3 },
    statLabel: { fontSize: 12, fontWeight: '500', color: WT.sub },
    statValue: { fontSize: 24, fontWeight: '500', color: WT.text, ...TABULAR_NUMS },
    statsBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12, flexWrap: 'wrap' },
    filterChip: {
        borderRadius: WT.radius.chip,
        borderWidth: 1,
        borderColor: WT.border,
        paddingHorizontal: 12,
        height: 32,
        justifyContent: 'center',
        backgroundColor: WT.surface,
    },
    filterChipActive: { backgroundColor: WT.surfaceActive, borderColor: WT.borderStrong },
    filterChipText: { fontSize: 12, fontWeight: '500', color: WT.sub, ...TABULAR_NUMS },
    filterChipTextActive: { color: WT.text },
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginHorizontal: 16,
        marginBottom: 16,
        backgroundColor: WT.surfaceRaised,
        borderRadius: WT.radius.control,
        borderWidth: 1,
        borderColor: WT.border,
        paddingHorizontal: 12,
        height: 40,
    },
    searchInput: {
        flex: 1,
        color: WT.text,
        fontSize: 13,
        ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
    },
    scroll: { paddingHorizontal: 16, paddingBottom: 40 },
    emptyState: {
        alignItems: 'center',
        paddingVertical: 64,
        backgroundColor: WT.surface,
        borderRadius: WT.radius.card,
        borderWidth: 1,
        borderColor: WT.border,
    },
    emptyTitle: { fontSize: 14, fontWeight: '500', color: WT.sub, marginTop: 12 },
    orderRow: {
        flexDirection: 'row',
        backgroundColor: WT.surface,
        borderRadius: WT.radius.card,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: WT.border,
        overflow: 'hidden',
    },
    orderBar: { width: 3, alignSelf: 'stretch' },
    orderBody: { flex: 1, padding: 16 },
    orderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
    orderNum: { fontSize: 12, fontWeight: '500', color: WT.muted, marginBottom: 4, ...TABULAR_NUMS },
    orderName: { fontSize: 15, fontWeight: '500', color: WT.text },
    orderRight: { alignItems: 'flex-end', gap: 4 },
    orderPrice: { fontSize: 16, fontWeight: '600', color: WT.text, ...TABULAR_NUMS },
    statusInline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    statusText: { fontSize: 12, fontWeight: '500', color: WT.sub },
    orderMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
    metaItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    metaText: { color: WT.sub, fontSize: 13 },
    expanded: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: WT.border },
    expandedNotes: { fontSize: 13, color: WT.sub, marginBottom: 12, lineHeight: 19 },
    expandedActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    statusQuick: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    quickBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderRadius: WT.radius.chip,
        borderWidth: 1,
        borderColor: WT.border,
        backgroundColor: WT.surfaceRaised,
        paddingHorizontal: 10,
        height: 32,
    },
    quickBtnText: { fontSize: 12, fontWeight: '500', color: WT.text },
    rowActions: { flexDirection: 'row', gap: 8 },
    editBtn: {
        borderRadius: WT.radius.chip,
        borderWidth: 1,
        borderColor: WT.border,
        backgroundColor: WT.surfaceRaised,
        paddingHorizontal: 12,
        height: 32,
        justifyContent: 'center',
    },
    editBtnText: { fontSize: 12, fontWeight: '500', color: WT.text },
    delBtn: {
        borderRadius: WT.radius.chip,
        borderWidth: 1,
        borderColor: 'rgba(229,72,77,0.32)',
        backgroundColor: 'rgba(229,72,77,0.1)',
        paddingHorizontal: 12,
        height: 32,
        justifyContent: 'center',
    },
    delBtnText: { fontSize: 12, fontWeight: '500', color: WT.danger },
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
    iconBtn: { width: 32, height: 32, borderRadius: WT.radius.chip, justifyContent: 'center', alignItems: 'center' },
    modalBody: { padding: 20, maxHeight: 420 },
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
    statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
    statusChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderRadius: WT.radius.chip,
        borderWidth: 1,
        borderColor: WT.border,
        backgroundColor: WT.surfaceRaised,
        paddingHorizontal: 12,
        height: 32,
    },
    statusChipActive: { backgroundColor: WT.surfaceActive, borderColor: WT.borderStrong },
    statusChipText: { fontSize: 12, fontWeight: '500', color: WT.sub },
    statusChipTextActive: { color: WT.text },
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
