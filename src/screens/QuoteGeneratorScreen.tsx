import React, { useState, useMemo } from 'react';
import {
    View, Text, StyleSheet, SafeAreaView, ScrollView,
    TouchableOpacity, TextInput, Modal, Platform, Alert, Linking,
} from 'react-native';
import { FileText, Plus, X, Check, Trash2, MessageSquare } from 'lucide-react-native';
import { useSubscription } from '../hooks/useSubscription';
import { ProUpgradeModal } from '../components/ProUpgradeModal';
import { useRequireVerification } from '../context/VerificationContext';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { ResponsiveContainer } from '../components/ResponsiveContainer';
import { WT, TABULAR_NUMS } from '../theme/workshopTokens';

interface LineItem {
    id: string;
    description: string;
    qty: number;
    unit: number;
}

interface Quote {
    id: string;
    quoteNumber: string;
    clientName: string;
    projectDescription: string;
    items: LineItem[];
    vatPct: number;
    validDays: number;
    deliveryDate: string;
    notes: string;
    createdAt: string;
    status: 'draft' | 'sent' | 'accepted' | 'declined';
}

const STATUS_COLORS: Record<Quote['status'], string> = {
    draft: WT.muted,
    sent: WT.warning,
    accepted: WT.positive,
    declined: WT.danger,
};

function nextQuoteNum(quotes: Quote[]) {
    const max = quotes.reduce((m, q) => {
        const n = parseInt(q.quoteNumber.split('-')[1] ?? '0', 10);
        return n > m ? n : m;
    }, 0);
    return `QT-${String(max + 1).padStart(3, '0')}`;
}

const BLANK_ITEM = (): LineItem => ({ id: Date.now().toString(), description: '', qty: 1, unit: 0 });

export default function QuoteGeneratorScreen() {
    const { isPro } = useSubscription();
    const { requireVerification } = useRequireVerification();
    const [quotes, setQuotes] = useState<Quote[]>([]);
    const [showModal, setShowModal] = useState(false);
    const [showProModal, setShowProModal] = useState(false);
    const [quoteToDelete, setQuoteToDelete] = useState<Quote | null>(null);
    const [editing, setEditing] = useState<Quote | null>(null);

    const [clientName, setClientName] = useState('');
    const [projectDesc, setProjectDesc] = useState('');
    const [items, setItems] = useState<LineItem[]>([BLANK_ITEM()]);
    const [vatPct, setVatPct] = useState('0');
    const [validDays, setValidDays] = useState('30');
    const [deliveryDate, setDeliveryDate] = useState('');
    const [notes, setNotes] = useState('');

    const totals = useMemo(() => {
        const subtotal = items.reduce((s, i) => s + i.qty * i.unit, 0);
        const vat = subtotal * (parseFloat(vatPct) || 0) / 100;
        return { subtotal, vat, total: subtotal + vat };
    }, [items, vatPct]);

    const resetForm = () => {
        setClientName(''); setProjectDesc(''); setItems([BLANK_ITEM()]);
        setVatPct('0'); setValidDays('30'); setDeliveryDate(''); setNotes('');
    };

    const openNew = () => { setEditing(null); resetForm(); setShowModal(true); };
    const openEdit = (q: Quote) => {
        setEditing(q);
        setClientName(q.clientName); setProjectDesc(q.projectDescription);
        setItems(q.items.length ? q.items.map(i => ({ ...i })) : [BLANK_ITEM()]);
        setVatPct(q.vatPct.toString());
        setValidDays(q.validDays.toString()); setDeliveryDate(q.deliveryDate); setNotes(q.notes);
        setShowModal(true);
    };

    const executeSaveQuote = () => {
        const validItems = items.filter(i => i.description.trim());
        if (editing) {
            setQuotes(prev => prev.map(q => q.id === editing.id ? {
                ...editing, clientName, projectDescription: projectDesc,
                items: validItems, vatPct: parseFloat(vatPct) || 0,
                validDays: parseInt(validDays, 10) || 30, deliveryDate, notes,
            } : q));
        } else {
            setQuotes(prev => [...prev, {
                id: Date.now().toString(),
                quoteNumber: nextQuoteNum(prev),
                clientName, projectDescription: projectDesc,
                items: validItems, vatPct: parseFloat(vatPct) || 0,
                validDays: parseInt(validDays, 10) || 30, deliveryDate, notes,
                status: 'draft', createdAt: new Date().toISOString().split('T')[0],
            }]);
        }
        setShowModal(false);
    };

    const saveQuote = () => {
        if (!clientName.trim()) return;
        const allowed = requireVerification(editing ? 'Editing quote' : 'Saving quote', () => {
            executeSaveQuote();
        });
        if (allowed) executeSaveQuote();
    };

    const delQuote = (q: Quote) => {
        setQuoteToDelete(q);
    };

    const handleConfirmDeleteQuote = () => {
        if (!quoteToDelete) return;
        setQuotes(prev => prev.filter(item => item.id !== quoteToDelete.id));
        setQuoteToDelete(null);
    };

    const setStatus = (id: string, status: Quote['status']) =>
        setQuotes(prev => prev.map(q => q.id === id ? { ...q, status } : q));

    const executeSendWhatsAppQuote = (q: Quote) => {
        const sub = q.items.reduce((s, i) => s + i.qty * i.unit, 0);
        const total = sub * (1 + q.vatPct / 100);

        let text = `*QUOTATION: ${q.quoteNumber}*\n`;
        text += `Hello *${q.clientName}*,\n\n`;
        text += `Here is your requested quotation for: *${q.projectDescription || 'Laser Cutting & Engraving'}*\n\n`;
        text += `*ITEMS:*\n`;
        q.items.forEach((item, idx) => {
            text += `${idx + 1}. ${item.description || 'Job item'} (x${item.qty}) - $${(item.qty * item.unit).toFixed(2)}\n`;
        });
        text += `\n*Subtotal:* $${sub.toFixed(2)}\n`;
        if (q.vatPct > 0) {
            text += `*VAT (${q.vatPct}%):* $${(sub * (q.vatPct / 100)).toFixed(2)}\n`;
        }
        text += `*TOTAL:* *$${total.toFixed(2)}*\n\n`;
        if (q.deliveryDate) text += `*Est. Delivery:* ${q.deliveryDate}\n`;
        if (q.notes) text += `*Notes:* ${q.notes}\n`;
        text += `\nThank you for choosing us.\n_Sent via 0Machine_`;

        const encoded = encodeURIComponent(text);
        const url = `https://wa.me/?text=${encoded}`;
        Linking.openURL(url).catch(() => {
            Alert.alert('Error', 'Unable to launch WhatsApp');
        });
    };

    const sendWhatsAppQuote = (q: Quote) => {
        if (!isPro) {
            setShowProModal(true);
            return;
        }
        const allowed = requireVerification('Sending WhatsApp notification', () => {
            executeSendWhatsAppQuote(q);
        });
        if (allowed) executeSendWhatsAppQuote(q);
    };

    const updItem = (id: string, k: keyof LineItem, v: any) =>
        setItems(prev => prev.map(i => i.id === id ? { ...i, [k]: v } : i));
    const delItem = (id: string) => setItems(prev => prev.filter(i => i.id !== id));

    const acceptedTotal = quotes
        .filter(q => q.status === 'accepted')
        .reduce((s, q) => s + q.items.reduce((si, i) => si + i.qty * i.unit, 0) * (1 + q.vatPct / 100), 0);

    return (
        <SafeAreaView style={styles.safe}>
            <ResponsiveContainer padded={false} horizontalInset>
                <View style={styles.header}>
                    <View>
                        <Text style={styles.title}>Quote generator</Text>
                        <Text style={styles.subtitle}>
                            {quotes.length} quotes · ${acceptedTotal.toFixed(2)} accepted
                        </Text>
                    </View>
                    <TouchableOpacity style={styles.addBtn} onPress={openNew}>
                        <Plus color={WT.accentInk} size={16} strokeWidth={1.75} />
                        <Text style={styles.addBtnText}>New quote</Text>
                    </TouchableOpacity>
                </View>

                <ScrollView contentContainerStyle={styles.scroll}>
                    {quotes.length === 0 ? (
                        <View style={styles.emptyState}>
                            <FileText color={WT.muted} size={24} strokeWidth={1.5} />
                            <Text style={styles.emptyTitle}>No quotes yet</Text>
                            <Text style={styles.emptyText}>Create client quotes with line items, VAT, and WhatsApp dispatch</Text>
                            <TouchableOpacity style={styles.addBtnLg} onPress={openNew}>
                                <Plus color={WT.accentInk} size={16} strokeWidth={1.75} />
                                <Text style={styles.addBtnText}>Create first quote</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        quotes.map(q => {
                            const sub = q.items.reduce((s, i) => s + i.qty * i.unit, 0);
                            const total = sub * (1 + q.vatPct / 100);
                            const dotColor = STATUS_COLORS[q.status];
                            return (
                                <View key={q.id} style={styles.quoteRow}>
                                    <View style={styles.quoteMain}>
                                        <View style={{ flex: 1, paddingRight: 16 }}>
                                            <Text style={styles.quoteNum}>{q.quoteNumber}</Text>
                                            <Text style={styles.quoteName}>{q.clientName}</Text>
                                            {q.projectDescription ? (
                                                <Text style={styles.quoteDesc} numberOfLines={1}>{q.projectDescription}</Text>
                                            ) : null}
                                        </View>
                                        <View style={styles.quoteRight}>
                                            <Text style={styles.quoteTotal}>${total.toFixed(2)}</Text>
                                            <View style={styles.statusInline}>
                                                <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                                                <Text style={styles.statusText}>{q.status}</Text>
                                            </View>
                                            <Text style={styles.quoteDate}>{q.createdAt}</Text>
                                        </View>
                                    </View>
                                    <View style={styles.quoteActions}>
                                        <TouchableOpacity style={styles.whatsAppBtn} onPress={() => sendWhatsAppQuote(q)}>
                                            <MessageSquare color={WT.text} size={16} strokeWidth={1.5} />
                                            <Text style={styles.whatsAppBtnText}>Send via WhatsApp</Text>
                                        </TouchableOpacity>
                                        {(['draft', 'sent', 'accepted', 'declined'] as Quote['status'][])
                                            .filter(s => s !== q.status)
                                            .map(s => (
                                                <TouchableOpacity key={s} style={styles.statusBtn} onPress={() => setStatus(q.id, s)}>
                                                    <View style={[styles.statusDot, { backgroundColor: STATUS_COLORS[s] }]} />
                                                    <Text style={styles.statusBtnText}>{s}</Text>
                                                </TouchableOpacity>
                                            ))}
                                        <TouchableOpacity style={styles.editBtn} onPress={() => openEdit(q)}>
                                            <Text style={styles.editBtnText}>Edit</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity style={styles.delBtn} onPress={() => delQuote(q)}>
                                            <Text style={styles.delBtnText}>Delete</Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            );
                        })
                    )}
                </ScrollView>
            </ResponsiveContainer>

            <Modal visible={showModal} transparent animationType="fade">
                <View style={styles.overlay}>
                    <View style={styles.modal}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>{editing ? `Edit ${editing.quoteNumber}` : 'New quote'}</Text>
                            <TouchableOpacity onPress={() => setShowModal(false)} style={styles.iconBtn}>
                                <X color={WT.muted} size={16} strokeWidth={1.5} />
                            </TouchableOpacity>
                        </View>
                        <ScrollView style={styles.modalBody}>
                            <View style={styles.mrow}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Client name</Text>
                                    <TextInput style={styles.minput} value={clientName} onChangeText={setClientName} placeholder="John Smith" placeholderTextColor={WT.muted} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.label}>Delivery date</Text>
                                    <TextInput style={[styles.minput, TABULAR_NUMS]} value={deliveryDate} onChangeText={setDeliveryDate} placeholder="2026-05-01" placeholderTextColor={WT.muted} />
                                </View>
                            </View>
                            <Text style={styles.label}>Project description</Text>
                            <TextInput style={styles.minput} value={projectDesc} onChangeText={setProjectDesc} placeholder="Custom laser-cut coasters" placeholderTextColor={WT.muted} />

                            <Text style={[styles.label, { marginTop: 16 }]}>Line items</Text>
                            <View style={styles.itemsHeader}>
                                <Text style={[styles.itemHeaderText, { flex: 3 }]}>Description</Text>
                                <Text style={[styles.itemHeaderText, { flex: 1 }]}>Qty</Text>
                                <Text style={[styles.itemHeaderText, { flex: 1 }]}>Unit ($)</Text>
                                <Text style={[styles.itemHeaderText, { flex: 1, textAlign: 'right' }]}>Total</Text>
                                <View style={{ width: 32 }} />
                            </View>
                            {items.map(item => (
                                <View key={item.id} style={styles.itemRow}>
                                    <TextInput
                                        style={[styles.itemInput, { flex: 3 }]}
                                        value={item.description}
                                        onChangeText={v => updItem(item.id, 'description', v)}
                                        placeholder="Description"
                                        placeholderTextColor={WT.muted}
                                    />
                                    <TextInput
                                        style={[styles.itemInput, TABULAR_NUMS, { flex: 1 }]}
                                        value={item.qty.toString()}
                                        onChangeText={v => updItem(item.id, 'qty', parseInt(v, 10) || 0)}
                                        keyboardType="number-pad"
                                        placeholder="1"
                                        placeholderTextColor={WT.muted}
                                    />
                                    <TextInput
                                        style={[styles.itemInput, TABULAR_NUMS, { flex: 1 }]}
                                        value={item.unit.toString()}
                                        onChangeText={v => updItem(item.id, 'unit', parseFloat(v) || 0)}
                                        keyboardType="decimal-pad"
                                        placeholder="0.00"
                                        placeholderTextColor={WT.muted}
                                    />
                                    <Text style={[styles.itemTotal, { flex: 1 }]}>${(item.qty * item.unit).toFixed(2)}</Text>
                                    <TouchableOpacity onPress={() => delItem(item.id)} style={styles.iconBtn}>
                                        <Trash2 color={WT.muted} size={16} strokeWidth={1.5} />
                                    </TouchableOpacity>
                                </View>
                            ))}
                            <TouchableOpacity style={styles.addItemBtn} onPress={() => setItems(p => [...p, BLANK_ITEM()])}>
                                <Plus color={WT.accent} size={16} strokeWidth={1.5} />
                                <Text style={styles.addItemText}>Add line item</Text>
                            </TouchableOpacity>

                            <View style={styles.totalsBox}>
                                <View style={styles.mrow}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.label}>VAT (%)</Text>
                                        <TextInput
                                            style={[styles.minput, TABULAR_NUMS]}
                                            value={vatPct}
                                            onChangeText={setVatPct}
                                            keyboardType="decimal-pad"
                                            placeholder="0"
                                            placeholderTextColor={WT.muted}
                                        />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.label}>Valid for (days)</Text>
                                        <TextInput
                                            style={[styles.minput, TABULAR_NUMS]}
                                            value={validDays}
                                            onChangeText={setValidDays}
                                            keyboardType="number-pad"
                                            placeholder="30"
                                            placeholderTextColor={WT.muted}
                                        />
                                    </View>
                                </View>
                                <View style={styles.totalRows}>
                                    <TotalRow label="Subtotal" value={`$${totals.subtotal.toFixed(2)}`} />
                                    {totals.vat > 0 && <TotalRow label={`VAT (${vatPct}%)`} value={`$${totals.vat.toFixed(2)}`} />}
                                    <TotalRow label="Total" value={`$${totals.total.toFixed(2)}`} emphasis />
                                </View>
                            </View>

                            <Text style={styles.label}>Notes (optional)</Text>
                            <TextInput
                                style={[styles.minput, { height: 72, paddingTop: 12 }]}
                                value={notes}
                                onChangeText={setNotes}
                                placeholder="Payment terms or delivery info"
                                placeholderTextColor={WT.muted}
                                multiline
                            />
                        </ScrollView>

                        <View style={styles.modalActions}>
                            <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowModal(false)}>
                                <Text style={styles.cancelBtnText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.saveBtn} onPress={saveQuote}>
                                <Check color={WT.accentInk} size={16} strokeWidth={1.75} />
                                <Text style={styles.saveBtnText}>{editing ? 'Update quote' : 'Save quote'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            <ProUpgradeModal
                visible={showProModal}
                onClose={() => setShowProModal(false)}
                featureName="1-click WhatsApp dispatch"
                actionTitle="Send quotes and invoices via WhatsApp"
                description="Upgrade to Pro ($19/mo) to send quotes and invoices directly to clients via WhatsApp."
            />

            <ConfirmDeleteModal
                visible={quoteToDelete !== null}
                title="Delete quote"
                itemName={quoteToDelete ? `${quoteToDelete.quoteNumber} — ${quoteToDelete.clientName}` : undefined}
                message="Delete this quote estimate permanently? This cannot be undone."
                confirmText="Delete quote"
                onConfirm={handleConfirmDeleteQuote}
                onCancel={() => setQuoteToDelete(null)}
            />
        </SafeAreaView>
    );
}

function TotalRow({ label, value, emphasis }: { label: string; value: string; emphasis?: boolean }) {
    return (
        <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, emphasis && { fontWeight: '600', color: WT.text }]}>{label}</Text>
            <Text style={[styles.totalValue, emphasis && { fontSize: 18, fontWeight: '600', color: WT.accent }]}>{value}</Text>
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
    scroll: { padding: 16, paddingTop: 0, paddingBottom: 40 },
    emptyState: {
        alignItems: 'center',
        paddingVertical: 64,
        paddingHorizontal: 24,
        backgroundColor: WT.surface,
        borderRadius: WT.radius.card,
        borderWidth: 1,
        borderColor: WT.border,
    },
    emptyTitle: { fontSize: 15, fontWeight: '500', color: WT.text, marginTop: 12 },
    emptyText: { fontSize: 13, color: WT.sub, marginTop: 4, textAlign: 'center', maxWidth: 340 },
    quoteRow: {
        backgroundColor: WT.surface,
        borderRadius: WT.radius.card,
        borderWidth: 1,
        borderColor: WT.border,
        marginBottom: 12,
        overflow: 'hidden',
    },
    quoteMain: { flexDirection: 'row', justifyContent: 'space-between', padding: 16 },
    quoteNum: { fontSize: 12, fontWeight: '500', color: WT.muted, marginBottom: 4, ...TABULAR_NUMS },
    quoteName: { fontSize: 15, fontWeight: '500', color: WT.text },
    quoteDesc: { fontSize: 13, color: WT.sub, marginTop: 4 },
    quoteRight: { alignItems: 'flex-end', gap: 4 },
    quoteTotal: { fontSize: 18, fontWeight: '600', color: WT.text, ...TABULAR_NUMS },
    statusInline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    statusDot: { width: 6, height: 6, borderRadius: 3 },
    statusText: { fontSize: 12, fontWeight: '500', color: WT.sub, textTransform: 'capitalize' },
    quoteDate: { fontSize: 12, color: WT.muted, ...TABULAR_NUMS },
    quoteActions: {
        flexDirection: 'row',
        gap: 8,
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderTopWidth: 1,
        borderTopColor: WT.border,
        flexWrap: 'wrap',
    },
    whatsAppBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderRadius: WT.radius.chip,
        borderWidth: 1,
        borderColor: WT.borderStrong,
        backgroundColor: WT.surfaceRaised,
        paddingHorizontal: 12,
        height: 32,
    },
    whatsAppBtnText: { color: WT.text, fontSize: 12, fontWeight: '500' },
    statusBtn: {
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
    statusBtnText: { fontSize: 12, fontWeight: '500', color: WT.sub, textTransform: 'capitalize' },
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
        maxWidth: 560,
        maxHeight: '95%',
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
    modalBody: { padding: 20, maxHeight: 520 },
    modalActions: {
        flexDirection: 'row',
        gap: 12,
        padding: 20,
        borderTopWidth: 1,
        borderTopColor: WT.border,
    },
    label: { fontSize: 12, fontWeight: '500', color: WT.sub, marginBottom: 8, marginTop: 8 },
    mrow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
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
    itemsHeader: { flexDirection: 'row', gap: 8, marginBottom: 4 },
    itemHeaderText: { fontSize: 12, fontWeight: '500', color: WT.muted },
    itemRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8, alignItems: 'center' },
    itemInput: {
        height: 36,
        borderWidth: 1,
        borderColor: WT.border,
        borderRadius: WT.radius.chip,
        paddingHorizontal: 8,
        backgroundColor: WT.surfaceRaised,
        color: WT.text,
        fontSize: 13,
        ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
    },
    itemTotal: { fontSize: 13, fontWeight: '500', color: WT.text, textAlign: 'right', ...TABULAR_NUMS },
    addItemBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
    addItemText: { color: WT.accent, fontSize: 13, fontWeight: '500' },
    totalsBox: {
        backgroundColor: WT.surfaceRaised,
        borderRadius: WT.radius.card,
        padding: 16,
        marginTop: 12,
        borderWidth: 1,
        borderColor: WT.border,
    },
    totalRows: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: WT.border },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    totalLabel: { fontSize: 13, color: WT.sub, fontWeight: '500' },
    totalValue: { fontSize: 13, fontWeight: '500', color: WT.text, ...TABULAR_NUMS },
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
