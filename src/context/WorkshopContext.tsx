import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';

export type WorkshopType = 'Laser Cutting' | 'CNC Fabrication' | '3D Printing' | 'Engraving' | 'Mixed Workshop';

export interface MachineInfo {
    name: string;
    brand: string;
    model: string;
    powerWatts: number;
    workingArea: string; // e.g. "600x400 mm"
}

export interface WorkshopProfile {
    logoUrl: string;
    workshopName: string;
    ownerName: string;
    companyName: string;
    email: string;
    phone: string;
    country: string;
    city: string;
    address: string;
    taxId: string;
    currency: string;
    workshopType: WorkshopType;
    machine: MachineInfo;
}

export interface MaterialItem {
    id: string;
    name: string;
    type: string;
    thickness: string;
    costPerUnit: number;
    sheetWidth: number;
    sheetHeight: number;
    stock: number;
}

export type OrderStatus = 'pending' | 'in-progress' | 'completed' | 'delivered' | 'cancelled';

export interface OrderItem {
    id: string;
    orderNumber: string;
    clientName: string;
    projectName: string;
    dueDate: string;
    price: number;
    status: OrderStatus;
    notes: string;
    createdAt: string;
}

export type InvoiceStatus = 'Paid' | 'Pending' | 'Draft' | 'Overdue';

export interface InvoiceItem {
    id: string;
    invoiceNumber: string;
    clientName: string;
    clientEmail?: string;
    amount: number;
    status: InvoiceStatus;
    date: string;
    dueDate?: string;
}

export interface ClientItem {
    id: string;
    name: string;
    email: string;
    phone: string;
    createdAt: string;
}

export interface WorkshopStats {
    totalProjects: number;
    inProgressProjects: number;
    completedProjects: number;
    deliveredProjects: number;

    totalMaterials: number;
    inventoryValue: number;
    lowStockCount: number;

    totalInvoices: number;
    paidInvoicesCount: number;
    pendingInvoicesCount: number;
    unpaidInvoicesAmount: number;
    totalRevenue: number;

    totalClients: number;
    newClientsThisMonth: number;

    monthlyRevenue: number;
    weeklyRevenue: number;
    averageOrderValue: number;
}

interface WorkshopContextType {
    profile: WorkshopProfile;
    updateProfile: (updates: Partial<WorkshopProfile>) => void;

    materials: MaterialItem[];
    addMaterial: (m: Omit<MaterialItem, 'id'>) => void;
    updateMaterial: (id: string, updates: Partial<MaterialItem>) => void;
    deleteMaterial: (id: string) => void;

    orders: OrderItem[];
    addOrder: (o: Omit<OrderItem, 'id' | 'orderNumber' | 'createdAt'>) => void;
    updateOrder: (id: string, updates: Partial<OrderItem>) => void;
    deleteOrder: (id: string) => void;

    invoices: InvoiceItem[];
    addInvoice: (inv: Omit<InvoiceItem, 'id' | 'invoiceNumber'>) => void;
    updateInvoice: (id: string, updates: Partial<InvoiceItem>) => void;
    deleteInvoice: (id: string) => void;

    clients: ClientItem[];
    addClient: (c: Omit<ClientItem, 'id' | 'createdAt'>) => void;

    stats: WorkshopStats;
    isSampleData: boolean;
    clearSampleData: () => void;
    lastLensCleanDate: string | null;
    logLensCleaned: () => void;
    exportBackupData: () => string;
    importBackupData: (jsonData: string) => boolean;
}

const DEFAULT_PROFILE: WorkshopProfile = {
    logoUrl: '',
    workshopName: 'Apex Precision Fab',
    ownerName: 'Ethan Vance',
    companyName: 'Apex Precision Fabrication LLC',
    email: 'contact@apexprecisionfab.com',
    phone: '+1 (512) 890-3421',
    country: 'United States',
    city: 'Austin, TX',
    address: '1042 Industrial Parkway, Suite 100',
    taxId: 'US-987654321',
    currency: '$',
    workshopType: 'Laser Cutting',
    machine: {
        name: 'Thunder Laser Nova 51',
        brand: 'Thunder Laser',
        model: 'Nova 51 (130W)',
        powerWatts: 130,
        workingArea: '1300x900 mm',
    },
};

const SEED_MATERIALS: MaterialItem[] = [
    { id: '1', name: 'Birch Plywood 3mm', type: 'Wood', thickness: '3', costPerUnit: 18, sheetWidth: 600, sheetHeight: 400, stock: 12 },
    { id: '2', name: 'Clear Acrylic 4mm', type: 'Acrylic', thickness: '4', costPerUnit: 24, sheetWidth: 600, sheetHeight: 300, stock: 5 },
    { id: '3', name: 'MDF Sheet 6mm', type: 'Wood', thickness: '6', costPerUnit: 35, sheetWidth: 1200, sheetHeight: 600, stock: 8 },
    { id: '4', name: 'Anodized Aluminum 1.5mm', type: 'Metal', thickness: '1.5', costPerUnit: 48, sheetWidth: 500, sheetHeight: 300, stock: 2 },
];

const SEED_ORDERS: OrderItem[] = [
    { id: '1', orderNumber: 'ORD-001', clientName: 'John Smith', projectName: 'Custom Coaster Set (x50)', dueDate: '2026-08-05', price: 185, status: 'in-progress', notes: 'Birch 3mm, engraved logos', createdAt: '2026-07-20' },
    { id: '2', orderNumber: 'ORD-002', clientName: 'Sarah Lee', projectName: 'Acrylic Signage Box', dueDate: '2026-08-10', price: 340, status: 'pending', notes: 'Clear acrylic 4mm with LED housing', createdAt: '2026-07-24' },
    { id: '3', orderNumber: 'ORD-003', clientName: 'David Miller', projectName: 'Architectural Model Components', dueDate: '2026-07-28', price: 520, status: 'completed', notes: 'MDF 6mm precision cut', createdAt: '2026-07-15' },
    { id: '4', orderNumber: 'ORD-004', clientName: 'Elena Rostova', projectName: 'Custom Leather Badges (x200)', dueDate: '2026-07-25', price: 290, status: 'delivered', notes: 'Laser engraved brown leather', createdAt: '2026-07-10' },
];

const SEED_INVOICES: InvoiceItem[] = [
    { id: '1', invoiceNumber: 'INV-1001', clientName: 'John Smith', amount: 185, status: 'Paid', date: '2026-07-20' },
    { id: '2', invoiceNumber: 'INV-1002', clientName: 'Sarah Lee', amount: 340, status: 'Pending', date: '2026-07-24' },
    { id: '3', invoiceNumber: 'INV-1003', clientName: 'David Miller', amount: 520, status: 'Paid', date: '2026-07-15' },
    { id: '4', invoiceNumber: 'INV-1004', clientName: 'Elena Rostova', amount: 290, status: 'Paid', date: '2026-07-10' },
];

const SEED_CLIENTS: ClientItem[] = [
    { id: '1', name: 'John Smith', email: 'john@smithdesign.com', phone: '+1 415-555-0192', createdAt: '2026-07-20' },
    { id: '2', name: 'Sarah Lee', email: 'sarah@leestudio.co', phone: '+1 212-555-0144', createdAt: '2026-07-24' },
    { id: '3', name: 'David Miller', email: 'david@archmodels.org', phone: '+44 20-7946-0912', createdAt: '2026-07-15' },
    { id: '4', name: 'Elena Rostova', email: 'elena@rostovadesign.com', phone: '+33 1-4268-5500', createdAt: '2026-07-10' },
];

const WorkshopContext = createContext<WorkshopContextType>({} as WorkshopContextType);

export const WorkshopProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { user } = useAuth();
    const userId = user?.id ?? null;
    const scopeKey = useCallback(
        (base: string) => (userId ? `0machine_u_${userId}_${base}` : `0machine_${base}`),
        [userId]
    );
    const [profile, setProfile] = useState<WorkshopProfile>(DEFAULT_PROFILE);
    const [materials, setMaterials] = useState<MaterialItem[]>(SEED_MATERIALS);
    const [orders, setOrders] = useState<OrderItem[]>(SEED_ORDERS);
    const [invoices, setInvoices] = useState<InvoiceItem[]>(SEED_INVOICES);
    const [clients, setClients] = useState<ClientItem[]>(SEED_CLIENTS);
    const [sampleCleared, setSampleCleared] = useState<boolean>(false);
    const [lastLensCleanDate, setLastLensCleanDate] = useState<string | null>(null);

    const persistKey = useCallback((key: string, value: string) => {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            try {
                window.localStorage.setItem(key, value);
            } catch (err) {
                console.warn('localStorage save error:', err);
            }
            return;
        }
        AsyncStorage.setItem(key, value).catch((err) => {
            console.warn('AsyncStorage save error:', err);
        });
    }, []);

    // Initialize from user-scoped storage (localStorage on web, AsyncStorage on Android/iOS)
    useEffect(() => {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            try {
                const readScoped = (base: string, legacyKey: string): string | null => {
                    const scopedKey = scopeKey(base);
                    const scopedVal = localStorage.getItem(scopedKey);
                    if (scopedVal !== null) return scopedVal;

                    if (!userId) return localStorage.getItem(legacyKey);

                    const legacyOwner = localStorage.getItem('0machine_legacy_owner_id');
                    if (legacyOwner && legacyOwner !== userId) {
                        return null;
                    }
                    const legacyVal = localStorage.getItem(legacyKey);
                    if (legacyVal !== null) {
                        localStorage.setItem(scopedKey, legacyVal);
                        if (!legacyOwner) {
                            localStorage.setItem('0machine_legacy_owner_id', userId);
                        }
                        return legacyVal;
                    }
                    return null;
                };

                const storedProfile = readScoped('workshop_profile', '0machine_workshop_profile');
                if (storedProfile) {
                    const parsed = JSON.parse(storedProfile);
                    if (
                        parsed.ownerName?.includes('Anouar') ||
                        parsed.workshopName?.includes('Atlas')
                    ) {
                        const migrated = {
                            ...parsed,
                            workshopName: 'Apex Precision Fab',
                            ownerName: 'Ethan Vance',
                            companyName: 'Apex Precision Fabrication LLC',
                            email: 'contact@apexprecisionfab.com',
                            phone: '+1 (512) 890-3421',
                            country: 'United States',
                            city: 'Austin, TX',
                            address: '1042 Industrial Parkway, Suite 100',
                            taxId: 'US-987654321',
                        };
                        setProfile(migrated);
                        localStorage.setItem(scopeKey('workshop_profile'), JSON.stringify(migrated));
                    } else {
                        setProfile(parsed);
                    }
                } else {
                    setProfile(DEFAULT_PROFILE);
                }

                const storedMats = readScoped('materials', '0machine_materials');
                setMaterials(storedMats ? JSON.parse(storedMats) : SEED_MATERIALS);

                const storedOrders = readScoped('orders', '0machine_orders');
                setOrders(storedOrders ? JSON.parse(storedOrders) : SEED_ORDERS);

                const storedInvoices = readScoped('invoices', '0machine_invoices');
                setInvoices(storedInvoices ? JSON.parse(storedInvoices) : SEED_INVOICES);

                const storedClients = readScoped('clients', '0machine_clients');
                setClients(storedClients ? JSON.parse(storedClients) : SEED_CLIENTS);

                const cleared = readScoped('sample_cleared', '0machine_sample_cleared');
                setSampleCleared(cleared === 'true');

                const storedLens = readScoped('last_lens_clean', '0machine_last_lens_clean');
                setLastLensCleanDate(storedLens || null);
            } catch (err) {
                console.error('Failed loading workshop local storage cache:', err);
            }
            return undefined;
        }

        if (Platform.OS === 'web') return undefined;

        let cancelled = false;
        const safeParse = <T,>(raw: string | null | undefined, fallback: T): T => {
            if (!raw) return fallback;
            try {
                return JSON.parse(raw) as T;
            } catch {
                return fallback;
            }
        };

        (async () => {
            try {
                const keys = [
                    scopeKey('workshop_profile'),
                    scopeKey('materials'),
                    scopeKey('orders'),
                    scopeKey('invoices'),
                    scopeKey('clients'),
                    scopeKey('sample_cleared'),
                    scopeKey('last_lens_clean'),
                ];
                const entries = await AsyncStorage.multiGet(keys);
                if (cancelled) return;
                const map = new Map(entries);
                const rawProfile = map.get(keys[0]);
                const rawMats = map.get(keys[1]);
                const rawOrders = map.get(keys[2]);
                const rawInvoices = map.get(keys[3]);
                const rawClients = map.get(keys[4]);
                const rawCleared = map.get(keys[5]);
                const rawLens = map.get(keys[6]);

                setProfile(safeParse<WorkshopProfile>(rawProfile, DEFAULT_PROFILE));
                setMaterials(safeParse<MaterialItem[]>(rawMats, SEED_MATERIALS));
                setOrders(safeParse<OrderItem[]>(rawOrders, SEED_ORDERS));
                setInvoices(safeParse<InvoiceItem[]>(rawInvoices, SEED_INVOICES));
                setClients(safeParse<ClientItem[]>(rawClients, SEED_CLIENTS));
                setSampleCleared(rawCleared === 'true');
                setLastLensCleanDate(rawLens || null);
            } catch (err) {
                console.error('Failed loading workshop AsyncStorage cache:', err);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [userId, scopeKey]);

    // Save helpers
    const updateProfile = useCallback((updates: Partial<WorkshopProfile>) => {
        setProfile(prev => {
            const next = { ...prev, ...updates };
            persistKey(scopeKey('workshop_profile'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    const addMaterial = useCallback((m: Omit<MaterialItem, 'id'>) => {
        setMaterials(prev => {
            const next = [{ id: Date.now().toString(), ...m }, ...prev];
            persistKey(scopeKey('materials'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    const updateMaterial = useCallback((id: string, updates: Partial<MaterialItem>) => {
        setMaterials(prev => {
            const next = prev.map(m => m.id === id ? { ...m, ...updates } : m);
            persistKey(scopeKey('materials'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    const deleteMaterial = useCallback((id: string) => {
        setMaterials(prev => {
            const next = prev.filter(m => m.id !== id);
            persistKey(scopeKey('materials'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    const addOrder = useCallback((o: Omit<OrderItem, 'id' | 'orderNumber' | 'createdAt'>) => {
        setOrders(prev => {
            const nextNum = `ORD-${String(prev.length + 1).padStart(3, '0')}`;
            const newItem: OrderItem = {
                id: Date.now().toString(),
                orderNumber: nextNum,
                createdAt: new Date().toISOString().slice(0, 10),
                ...o,
            };
            const next = [newItem, ...prev];
            persistKey(scopeKey('orders'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    const updateOrder = useCallback((id: string, updates: Partial<OrderItem>) => {
        setOrders(prev => {
            const next = prev.map(o => o.id === id ? { ...o, ...updates } : o);
            persistKey(scopeKey('orders'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    const deleteOrder = useCallback((id: string) => {
        setOrders(prev => {
            const next = prev.filter(o => o.id !== id);
            persistKey(scopeKey('orders'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    const addInvoice = useCallback((inv: Omit<InvoiceItem, 'id' | 'invoiceNumber'>) => {
        setInvoices(prev => {
            const nextNum = `INV-${1000 + prev.length + 1}`;
            const newItem: InvoiceItem = {
                id: Date.now().toString(),
                invoiceNumber: nextNum,
                ...inv,
            };
            const next = [newItem, ...prev];
            persistKey(scopeKey('invoices'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    const updateInvoice = useCallback((id: string, updates: Partial<InvoiceItem>) => {
        setInvoices(prev => {
            const next = prev.map(inv => inv.id === id ? { ...inv, ...updates } : inv);
            persistKey(scopeKey('invoices'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    const deleteInvoice = useCallback((id: string) => {
        setInvoices(prev => {
            const next = prev.filter(inv => inv.id !== id);
            persistKey(scopeKey('invoices'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    const addClient = useCallback((c: Omit<ClientItem, 'id' | 'createdAt'>) => {
        setClients(prev => {
            const newItem: ClientItem = {
                id: Date.now().toString(),
                createdAt: new Date().toISOString().slice(0, 10),
                ...c,
            };
            const next = [newItem, ...prev];
            persistKey(scopeKey('clients'), JSON.stringify(next));
            return next;
        });
    }, [scopeKey, persistKey]);

    // Real-Time Statistics Calculations
    const stats: WorkshopStats = useMemo(() => {
        // Projects / Orders
        const totalProjects = orders.length;
        const inProgressProjects = orders.filter(o => o.status === 'in-progress').length;
        const completedProjects = orders.filter(o => o.status === 'completed').length;
        const deliveredProjects = orders.filter(o => o.status === 'delivered').length;

        // Inventory
        const totalMaterials = materials.length;
        const inventoryValue = materials.reduce((sum, m) => sum + m.costPerUnit * m.stock, 0);
        const lowStockCount = materials.filter(m => m.stock <= 2).length;

        // Invoices & Revenue
        const totalInvoices = invoices.length;
        const paidInvoicesCount = invoices.filter(inv => inv.status === 'Paid').length;
        const pendingInvoicesCount = invoices.filter(inv => inv.status === 'Pending' || inv.status === 'Overdue').length;
        const unpaidInvoicesAmount = invoices
            .filter(inv => inv.status === 'Pending' || inv.status === 'Overdue')
            .reduce((sum, inv) => sum + inv.amount, 0);
        const totalRevenue = invoices.filter(inv => inv.status === 'Paid').reduce((sum, inv) => sum + inv.amount, 0);

        // Unique Clients
        const clientSet = new Set<string>();
        clients.forEach(c => clientSet.add(c.name.toLowerCase()));
        orders.forEach(o => clientSet.add(o.clientName.toLowerCase()));
        invoices.forEach(inv => clientSet.add(inv.clientName.toLowerCase()));
        const totalClients = Math.max(clientSet.size, clients.length);

        const now = new Date();
        const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const newClientsThisMonth = clients.filter(c => c.createdAt.startsWith(currentMonthPrefix)).length;

        // Revenue Breakdown
        const monthlyRevenue = totalRevenue;
        const weeklyRevenue = Math.round(monthlyRevenue / 4);
        const totalOrderPriceSum = orders.reduce((sum, o) => sum + o.price, 0);
        const averageOrderValue = totalProjects > 0 ? Math.round(totalOrderPriceSum / totalProjects) : 0;

        return {
            totalProjects,
            inProgressProjects,
            completedProjects,
            deliveredProjects,
            totalMaterials,
            inventoryValue,
            lowStockCount,
            totalInvoices,
            paidInvoicesCount,
            pendingInvoicesCount,
            unpaidInvoicesAmount,
            totalRevenue,
            totalClients,
            newClientsThisMonth,
            monthlyRevenue,
            weeklyRevenue,
            averageOrderValue,
        };
    }, [orders, materials, invoices, clients]);

    // Data Export & Import
    const exportBackupData = useCallback(() => {
        const payload = {
            profile,
            materials,
            orders,
            invoices,
            clients,
            exportedAt: new Date().toISOString(),
        };
        return JSON.stringify(payload, null, 2);
    }, [profile, materials, orders, invoices, clients]);

    const importBackupData = useCallback((jsonData: string): boolean => {
        try {
            const parsed = JSON.parse(jsonData);
            if (parsed.profile) updateProfile(parsed.profile);
            if (Array.isArray(parsed.materials)) {
                setMaterials(parsed.materials);
                persistKey(scopeKey('materials'), JSON.stringify(parsed.materials));
            }
            if (Array.isArray(parsed.orders)) {
                setOrders(parsed.orders);
                persistKey(scopeKey('orders'), JSON.stringify(parsed.orders));
            }
            if (Array.isArray(parsed.invoices)) {
                setInvoices(parsed.invoices);
                persistKey(scopeKey('invoices'), JSON.stringify(parsed.invoices));
            }
            if (Array.isArray(parsed.clients)) {
                setClients(parsed.clients);
                persistKey(scopeKey('clients'), JSON.stringify(parsed.clients));
            }
            return true;
        } catch (err) {
            console.error('Backup import error:', err);
            return false;
        }
    }, [updateProfile, scopeKey, persistKey]);

    const isSampleData = useMemo(() => {
        if (sampleCleared) return false;
        return orders.some(o => o.orderNumber === 'ORD-001' && o.clientName === 'John Smith');
    }, [sampleCleared, orders]);

    const clearSampleData = useCallback(() => {
        setOrders([]);
        setInvoices([]);
        setClients([]);
        setSampleCleared(true);
        persistKey(scopeKey('orders'), '[]');
        persistKey(scopeKey('invoices'), '[]');
        persistKey(scopeKey('clients'), '[]');
        persistKey(scopeKey('sample_cleared'), 'true');
    }, [scopeKey, persistKey]);

    const logLensCleaned = useCallback(() => {
        const nowIso = new Date().toISOString();
        setLastLensCleanDate(nowIso);
        persistKey(scopeKey('last_lens_clean'), nowIso);
    }, [scopeKey, persistKey]);

    return (
        <WorkshopContext.Provider value={{
            profile,
            updateProfile,
            materials,
            addMaterial,
            updateMaterial,
            deleteMaterial,
            orders,
            addOrder,
            updateOrder,
            deleteOrder,
            invoices,
            addInvoice,
            updateInvoice,
            deleteInvoice,
            clients,
            addClient,
            stats,
            isSampleData,
            clearSampleData,
            lastLensCleanDate,
            logLensCleaned,
            exportBackupData,
            importBackupData,
        }}>
            {children}
        </WorkshopContext.Provider>
    );
};

export const useWorkshop = () => useContext(WorkshopContext);
