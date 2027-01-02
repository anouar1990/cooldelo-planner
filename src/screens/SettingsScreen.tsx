import React, { useState, useEffect } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, SafeAreaView,
    ScrollView, TextInput, ActivityIndicator, Alert, Linking, Modal, Image, Platform,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ResponsiveContainer } from '../components/ResponsiveContainer';
import { ArrowLeft, User, CreditCard, Landmark, Trash2, Save, ExternalLink, Sun, Moon, Download, Upload, Cpu, Globe, Shield, AlertTriangle, Lock, Eye, EyeOff, CheckCircle2 } from 'lucide-react-native';
import { useAuth } from '../hooks/useAuth';
import { useSubscription } from '../hooks/useSubscription';
import { getBillingApiBaseUrl } from '../hooks/usePaymentGateways';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { useWorkshop, WorkshopType } from '../context/WorkshopContext';
import { ProUpgradeModal } from '../components/ProUpgradeModal';
import { supabase } from '../lib/supabase';
import { downloadCsv } from '../lib/exportCsv';
import { isAndroidCompanionMode, COMPANION_COPY } from '../lib/platformBilling';
import { WT, TABULAR_NUMS } from '../theme/workshopTokens';

const WORKSHOP_TYPES: WorkshopType[] = [
    'Laser Cutting',
    'CNC Fabrication',
    '3D Printing',
    'Engraving',
    'Mixed Workshop',
];

export default function SettingsScreen() {
    const navigation = useNavigation<any>();
    const { user, displayName, signOut, updatePassword } = useAuth();
    const { subscription, isFree, isStarter, isPro, openCustomerPortal, checkoutLoading, refetch } = useSubscription();
    const [refreshingAccount, setRefreshingAccount] = useState(false);
    const { theme } = useTheme();
    const { language, setLanguage } = useLanguage();
    const { profile, updateProfile, exportBackupData, importBackupData } = useWorkshop();

    const [showProModal, setShowProModal] = useState(false);
    const [saving, setSaving] = useState(false);
    const [importInput, setImportInput] = useState('');
    const [showImportModal, setShowImportModal] = useState(false);

    // Form fields mapped to WorkshopProfile
    const [workshopName, setWorkshopName] = useState(profile.workshopName);
    const [ownerName, setOwnerName] = useState(profile.ownerName);
    const [companyName, setCompanyName] = useState(profile.companyName);
    const [email, setEmail] = useState(profile.email);
    const [phone, setPhone] = useState(profile.phone);
    const [country, setCountry] = useState(profile.country);
    const [city, setCity] = useState(profile.city);
    const [address, setAddress] = useState(profile.address);
    const [taxId, setTaxId] = useState(profile.taxId);
    const [currency, setCurrency] = useState(profile.currency);
    const [workshopType, setWorkshopType] = useState<WorkshopType>(profile.workshopType);
    const [logoUrl, setLogoUrl] = useState(profile.logoUrl);

    // Machine fields
    const [machineName, setMachineName] = useState(profile.machine.name);
    const [machineBrand, setMachineBrand] = useState(profile.machine.brand);
    const [machineModel, setMachineModel] = useState(profile.machine.model);
    const [machinePower, setMachinePower] = useState(profile.machine.powerWatts.toString());
    const [machineArea, setMachineArea] = useState(profile.machine.workingArea);

    const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
    const [disclaimerChecked, setDisclaimerChecked] = useState(false);

    // Account security / password state (useful after 1-click Magic Link or Google sign-in)
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPasswords, setShowPasswords] = useState(false);
    const [updatingPassword, setUpdatingPassword] = useState(false);
    const [passwordError, setPasswordError] = useState('');
    const [passwordSuccess, setPasswordSuccess] = useState('');

    useEffect(() => {
        setWorkshopName(profile.workshopName);
        setOwnerName(profile.ownerName);
        setCompanyName(profile.companyName);
        setEmail(profile.email);
        setPhone(profile.phone);
        setCountry(profile.country);
        setCity(profile.city);
        setAddress(profile.address);
        setTaxId(profile.taxId);
        setCurrency(profile.currency);
        setWorkshopType(profile.workshopType);
        setLogoUrl(profile.logoUrl);
        setMachineName(profile.machine.name);
        setMachineBrand(profile.machine.brand);
        setMachineModel(profile.machine.model);
        setMachinePower(profile.machine.powerWatts.toString());
        setMachineArea(profile.machine.workingArea);
    }, [profile]);

    const handleSave = () => {
        setSaving(true);
        updateProfile({
            workshopName: workshopName.trim(),
            ownerName: ownerName.trim(),
            companyName: companyName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            country: country.trim(),
            city: city.trim(),
            address: address.trim(),
            taxId: taxId.trim(),
            currency: currency.trim() || '$',
            workshopType,
            logoUrl: logoUrl.trim(),
            machine: {
                name: machineName.trim(),
                brand: machineBrand.trim(),
                model: machineModel.trim(),
                powerWatts: parseFloat(machinePower) || 0,
                workingArea: machineArea.trim(),
            },
        });

        setTimeout(() => {
            setSaving(false);
            if (Platform.OS === 'web') window.alert('Workshop settings saved');
            else Alert.alert('Saved', 'Workshop settings saved');
        }, 300);
    };

    const handleExportBackup = () => {
        const jsonData = exportBackupData();
        downloadCsv(`0Machine_Full_Backup_${new Date().toISOString().slice(0, 10)}.json`, jsonData);
    };

    const handleImportBackup = () => {
        if (!importInput.trim()) return;
        const success = importBackupData(importInput);
        if (success) {
            setShowImportModal(false);
            setImportInput('');
            if (Platform.OS === 'web') window.alert('Backup data imported successfully.');
            else Alert.alert('Import Success', 'Backup data imported successfully.');
        } else {
            if (Platform.OS === 'web') window.alert('Invalid JSON backup file format.');
            else Alert.alert('Import Error', 'Invalid JSON backup file format.');
        }
    };

    const accountId = user?.id ? `ACC-${user.id.substring(0, 8).toUpperCase()}` : 'N/A';

    const [deletingAccount, setDeletingAccount] = useState(false);

    const handleUpdatePassword = async () => {
        if (!user || updatingPassword) return;
        setPasswordError('');
        setPasswordSuccess('');

        if (newPassword.length < 8) {
            setPasswordError('Password must be at least 8 characters');
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordError('Passwords do not match');
            return;
        }

        try {
            setUpdatingPassword(true);
            const { error } = await updatePassword(newPassword);
            if (error) {
                setPasswordError(error.message || 'Could not update password');
                return;
            }
            setNewPassword('');
            setConfirmPassword('');
            setPasswordSuccess('Password saved — you can now sign in with your email and password anytime');
        } catch (err: any) {
            setPasswordError(err?.message || 'Could not update password');
        } finally {
            setUpdatingPassword(false);
        }
    };

    const executeAccountDeletion = async () => {
        if (!user || deletingAccount) return;
        try {
            setDeletingAccount(true);
            setIsDeleteModalVisible(false);

            const { data: sessionData } = await supabase.auth.getSession();
            const accessToken = sessionData?.session?.access_token;
            if (!accessToken) {
                const msg = 'Please sign in again before deleting your account.';
                if (Platform.OS === 'web') window.alert(msg);
                else Alert.alert('Authentication Required', msg);
                return;
            }

            const deleteUrl = `${getBillingApiBaseUrl()}/api/account/delete`;
            const res = await fetch(deleteUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`,
                },
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok || !data?.deleted) {
                const msg =
                    data?.error ||
                    'Unable to delete your account right now. Please cancel any active subscription or contact support@0machine.com.';
                if (Platform.OS === 'web') window.alert(msg);
                else Alert.alert('Deletion Failed', msg);
                return;
            }

            await signOut();
            if (Platform.OS === 'web') window.alert('Your account, active subscriptions, and data have been removed.');
            else Alert.alert('Account Deleted', 'Your account, active subscriptions, and data have been removed.');
        } catch (err: any) {
            const msg = err?.message || 'Unable to delete your account right now.';
            if (Platform.OS === 'web') window.alert(msg);
            else Alert.alert('Deletion Failed', msg);
        } finally {
            setDeletingAccount(false);
        }
    };

    return (
        <SafeAreaView style={styles.safe}>
            <ResponsiveContainer>
                {/* Header */}
                <View style={styles.header}>
                    <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()} accessibilityLabel="Go back">
                        <ArrowLeft color={WT.text} size={16} strokeWidth={1.5} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Workshop settings</Text>
                    <TouchableOpacity style={styles.saveHeaderBtn} onPress={handleSave} disabled={saving}>
                        {saving ? <ActivityIndicator color={WT.accentInk} size="small" /> : <Save color={WT.accentInk} size={16} strokeWidth={1.75} />}
                        <Text style={styles.saveHeaderBtnText}>{saving ? 'Saving...' : 'Save'}</Text>
                    </TouchableOpacity>
                </View>

                <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
                    {/* General Information */}
                    <View style={styles.card}>
                        <View style={styles.cardHeader}>
                            <User color={WT.muted} size={16} strokeWidth={1.5} />
                            <Text style={styles.cardTitle}>General workshop profile</Text>
                        </View>

                        {/* Logo Preview & Input */}
                        <Text style={styles.label}>Workshop logo URL</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                            {logoUrl ? (
                                <Image source={{ uri: logoUrl }} style={{ width: 48, height: 48, borderRadius: WT.radius.card, borderWidth: 1, borderColor: WT.border }} accessibilityLabel="Workshop logo preview" />
                            ) : (
                                <View style={{ width: 48, height: 48, borderRadius: WT.radius.card, backgroundColor: WT.surfaceRaised, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: WT.border }}>
                                    <Text style={{ color: WT.text, fontWeight: '600', fontSize: 16 }}>{workshopName ? workshopName.charAt(0) : 'W'}</Text>
                                </View>
                            )}
                            <TextInput
                                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                                value={logoUrl}
                                onChangeText={setLogoUrl}
                                placeholder="https://example.com/logo.png"
                                placeholderTextColor={WT.muted}
                            />
                        </View>

                        <Text style={styles.label}>Workshop name</Text>
                        <TextInput style={styles.input} value={workshopName} onChangeText={setWorkshopName} placeholder="Apex Precision Fab" placeholderTextColor={WT.muted} />

                        <Text style={styles.label}>Owner or managing engineer</Text>
                        <TextInput style={styles.input} value={ownerName} onChangeText={setOwnerName} placeholder="John Doe" placeholderTextColor={WT.muted} />

                        <Text style={styles.label}>Workshop type</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                            {WORKSHOP_TYPES.map(type => {
                                const active = workshopType === type;
                                return (
                                    <TouchableOpacity
                                        key={type}
                                        onPress={() => setWorkshopType(type)}
                                        style={{
                                            paddingHorizontal: 12, height: 32, justifyContent: 'center', borderRadius: WT.radius.chip, borderWidth: 1,
                                            backgroundColor: active ? WT.surfaceActive : WT.surfaceRaised,
                                            borderColor: active ? WT.borderStrong : WT.border,
                                        }}
                                    >
                                        <Text style={{ fontSize: 12, fontWeight: '500', color: active ? WT.text : WT.sub }}>{type}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <Text style={styles.label}>Primary currency</Text>
                        <TextInput style={styles.input} value={currency} onChangeText={setCurrency} placeholder="$ / € / DH / £" placeholderTextColor={WT.muted} />
                    </View>

                    {/* Company Details */}
                    <View style={styles.card}>
                        <View style={styles.cardHeader}>
                            <Landmark color={WT.muted} size={16} strokeWidth={1.5} />
                            <Text style={styles.cardTitle}>Company & billing info</Text>
                        </View>

                        <Text style={styles.label}>Company legal name</Text>
                        <TextInput style={styles.input} value={companyName} onChangeText={setCompanyName} placeholder="Atlas Technologies SARL" placeholderTextColor={WT.muted} />

                        <Text style={styles.label}>VAT or tax ID</Text>
                        <TextInput style={[styles.input, TABULAR_NUMS]} value={taxId} onChangeText={setTaxId} placeholder="MA-987654321" placeholderTextColor={WT.muted} />

                        <View style={{ flexDirection: 'row', gap: 12 }}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.label}>Email</Text>
                                <TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" placeholder="contact@fab.com" placeholderTextColor={WT.muted} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.label}>Phone number</Text>
                                <TextInput style={[styles.input, TABULAR_NUMS]} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+212 600-000000" placeholderTextColor={WT.muted} />
                            </View>
                        </View>

                        <View style={{ flexDirection: 'row', gap: 12 }}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.label}>City</Text>
                                <TextInput style={styles.input} value={city} onChangeText={setCity} placeholder="Casablanca" placeholderTextColor={WT.muted} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.label}>Country</Text>
                                <TextInput style={styles.input} value={country} onChangeText={setCountry} placeholder="Morocco" placeholderTextColor={WT.muted} />
                            </View>
                        </View>

                        <Text style={styles.label}>Street address</Text>
                        <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="Boulevard Mohamed V" placeholderTextColor={WT.muted} />
                    </View>

                    {/* Machine Specs */}
                    <View style={styles.card}>
                        <View style={styles.cardHeader}>
                            <Cpu color={WT.muted} size={16} strokeWidth={1.5} />
                            <Text style={styles.cardTitle}>Primary laser & CNC machine</Text>
                        </View>

                        <View style={{ flexDirection: 'row', gap: 12 }}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.label}>Machine name</Text>
                                <TextInput style={styles.input} value={machineName} onChangeText={setMachineName} placeholder="Nova 51" placeholderTextColor={WT.muted} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.label}>Brand</Text>
                                <TextInput style={styles.input} value={machineBrand} onChangeText={setMachineBrand} placeholder="Thunder Laser" placeholderTextColor={WT.muted} />
                            </View>
                        </View>

                        <View style={{ flexDirection: 'row', gap: 12 }}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.label}>Laser power (watts)</Text>
                                <TextInput style={[styles.input, TABULAR_NUMS]} value={machinePower} onChangeText={setMachinePower} keyboardType="numeric" placeholder="130" placeholderTextColor={WT.muted} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.label}>Working area</Text>
                                <TextInput style={[styles.input, TABULAR_NUMS]} value={machineArea} onChangeText={setMachineArea} placeholder="1300x900 mm" placeholderTextColor={WT.muted} />
                            </View>
                        </View>
                    </View>

                    {/* Preferences & Languages */}
                    <View style={styles.card}>
                        <View style={styles.cardHeader}>
                            <Globe color={WT.muted} size={16} strokeWidth={1.5} />
                            <Text style={styles.cardTitle}>Preferences & language</Text>
                        </View>

                        <Text style={styles.label}>Application language</Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                            {[
                                { code: 'en', label: 'English' },
                                { code: 'fr', label: 'Français' },
                                { code: 'es', label: 'Español' },
                            ].map(item => {
                                const active = language === item.code;
                                return (
                                    <TouchableOpacity
                                        key={item.code}
                                        onPress={() => setLanguage(item.code as any)}
                                        style={{
                                            flex: 1, height: 36, borderRadius: WT.radius.control, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
                                            backgroundColor: active ? WT.surfaceActive : WT.surfaceRaised,
                                            borderColor: active ? WT.borderStrong : WT.border,
                                        }}
                                    >
                                        <Text style={{ fontSize: 13, fontWeight: '500', color: active ? WT.text : WT.sub }}>{item.label}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </View>

                    {/* Backup & Restore */}
                    <View style={styles.card}>
                        <View style={styles.cardHeader}>
                            <Download color={WT.muted} size={16} strokeWidth={1.5} />
                            <Text style={styles.cardTitle}>Backup & restore data</Text>
                        </View>
                        <Text style={{ fontSize: 13, color: WT.sub, marginBottom: 12, lineHeight: 19 }}>
                            Export JSON backups of your materials, orders, invoices, and profile to restore anytime.
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 12 }}>
                            <TouchableOpacity onPress={handleExportBackup} style={{ flex: 1, backgroundColor: WT.surfaceRaised, borderWidth: 1, borderColor: WT.border, borderRadius: WT.radius.control, height: 36, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
                                <Download color={WT.muted} size={16} strokeWidth={1.5} />
                                <Text style={{ color: WT.text, fontWeight: '500', fontSize: 13 }}>Export backup JSON</Text>
                            </TouchableOpacity>

                            <TouchableOpacity onPress={() => setShowImportModal(true)} style={{ flex: 1, backgroundColor: WT.surfaceRaised, borderWidth: 1, borderColor: WT.border, borderRadius: WT.radius.control, height: 36, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
                                <Upload color={WT.muted} size={16} strokeWidth={1.5} />
                                <Text style={{ color: WT.text, fontWeight: '500', fontSize: 13 }}>Restore backup</Text>
                            </TouchableOpacity>
                        </View>
                    </View>

                    {/* Subscription Details */}
                    <View style={styles.card}>
                        <View style={styles.cardHeader}>
                            <CreditCard color={WT.muted} size={16} strokeWidth={1.5} />
                            <Text style={styles.cardTitle}>Subscription details</Text>
                        </View>
                        <View style={styles.subInfo}>
                            <View>
                                <Text style={styles.subPlanLabel}>Active plan</Text>
                                <Text style={styles.subPlanValue}>
                                    {subscription.plan === 'pro'
                                        ? 'Workshop Pro'
                                        : subscription.plan === 'starter'
                                        ? 'Starter Plan'
                                        : 'Free Plan'}
                                </Text>
                            </View>
                            <View style={{ alignItems: 'flex-end' }}>
                                <Text style={styles.subPlanLabel}>
                                    {isAndroidCompanionMode() ? 'Status' : 'Billing'}
                                </Text>
                                <Text style={[styles.subPlanValue, TABULAR_NUMS]}>
                                    {isAndroidCompanionMode()
                                        ? subscription.plan === 'pro'
                                            ? 'Pro'
                                            : subscription.plan === 'starter'
                                            ? 'Starter'
                                            : 'Free'
                                        : subscription.plan === 'pro'
                                        ? subscription.billingCycle === 'annual'
                                            ? '$149/yr'
                                            : '$19/mo'
                                        : subscription.plan === 'starter'
                                        ? subscription.billingCycle === 'annual'
                                            ? '$59/yr'
                                            : '$9/mo'
                                        : '$0 Free'}
                                </Text>
                            </View>
                        </View>
                        <Text style={{ fontSize: 12, color: WT.sub, marginTop: 12, lineHeight: 18 }}>
                            {isAndroidCompanionMode()
                                ? COMPANION_COPY.planSyncNote
                                : 'AI Vector Studio generations use separate pay-as-you-go AI Wallet Credit Packs and are not included in monthly subscription allowances.'}
                        </Text>
                        {isAndroidCompanionMode() ? (
                            <TouchableOpacity
                                onPress={async () => {
                                    try {
                                        setRefreshingAccount(true);
                                        await refetch();
                                    } finally {
                                        setRefreshingAccount(false);
                                    }
                                }}
                                disabled={refreshingAccount}
                                style={{
                                    marginTop: 16,
                                    backgroundColor: WT.surfaceRaised,
                                    borderWidth: 1,
                                    borderColor: WT.borderStrong,
                                    borderRadius: WT.radius.control,
                                    height: 40,
                                    paddingHorizontal: 16,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 8,
                                    opacity: refreshingAccount ? 0.65 : 1,
                                }}
                                accessibilityRole="button"
                                accessibilityLabel={COMPANION_COPY.refreshLabel}
                            >
                                {refreshingAccount ? (
                                    <ActivityIndicator color={WT.text} size="small" />
                                ) : (
                                    <Text style={{ color: WT.text, fontWeight: '600', fontSize: 13 }}>
                                        {COMPANION_COPY.refreshLabel}
                                    </Text>
                                )}
                            </TouchableOpacity>
                        ) : (
                            <TouchableOpacity
                                onPress={() => {
                                    if (isPro || isStarter) {
                                        openCustomerPortal();
                                    } else {
                                        navigation.navigate('Paywall');
                                    }
                                }}
                                disabled={checkoutLoading}
                                style={{
                                    marginTop: 16,
                                    backgroundColor: isPro || isStarter ? WT.surfaceRaised : WT.accent,
                                    borderWidth: 1,
                                    borderColor: isPro || isStarter ? WT.borderStrong : WT.accent,
                                    borderRadius: WT.radius.control,
                                    height: 40,
                                    paddingHorizontal: 16,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 8,
                                    opacity: checkoutLoading ? 0.65 : 1,
                                }}
                                accessibilityRole="button"
                                accessibilityLabel={isPro || isStarter ? 'Manage Subscription and Cancel' : 'Upgrade to Starter or Pro'}
                            >
                                {checkoutLoading ? (
                                    <ActivityIndicator color={isPro || isStarter ? WT.text : WT.accentInk} size="small" />
                                ) : (
                                    <>
                                        <ExternalLink color={isPro || isStarter ? WT.sub : WT.accentInk} size={16} strokeWidth={1.5} />
                                        <Text style={{ color: isPro || isStarter ? WT.text : WT.accentInk, fontWeight: '600', fontSize: 13 }}>
                                            {isPro || isStarter ? 'Manage subscription & cancel' : 'Upgrade to Starter or Pro'}
                                        </Text>
                                    </>
                                )}
                            </TouchableOpacity>
                        )}
                    </View>

                    {/* Account Security — Set / Change Password */}
                    {user && (
                        <View style={styles.card}>
                            <View style={styles.cardHeader}>
                                <Lock color="#A1A1AA" size={16} strokeWidth={1.5} />
                                <Text style={styles.cardTitle}>Account Security</Text>
                            </View>
                            <Text style={styles.securityDesc}>
                                Signed in as {user.email}. Set or update a password so you can also sign in with email and password anytime.
                            </Text>

                            <View style={styles.fieldGroup}>
                                <Text style={styles.label}>New password</Text>
                                <View style={styles.passwordInputRow}>
                                    <TextInput
                                        style={styles.passwordInput}
                                        value={newPassword}
                                        onChangeText={(text) => {
                                            setNewPassword(text);
                                            if (passwordError) setPasswordError('');
                                            if (passwordSuccess) setPasswordSuccess('');
                                        }}
                                        secureTextEntry={!showPasswords}
                                        autoCapitalize="none"
                                        autoCorrect={false}
                                        placeholder="At least 8 characters"
                                        placeholderTextColor="#71717A"
                                    />
                                    <TouchableOpacity
                                        style={styles.eyeToggleBtn}
                                        onPress={() => setShowPasswords((prev) => !prev)}
                                        accessibilityRole="button"
                                        accessibilityLabel={showPasswords ? 'Hide passwords' : 'Show passwords'}
                                    >
                                        {showPasswords ? (
                                            <EyeOff color="#85858B" size={16} strokeWidth={1.5} />
                                        ) : (
                                            <Eye color="#85858B" size={16} strokeWidth={1.5} />
                                        )}
                                    </TouchableOpacity>
                                </View>
                            </View>

                            <View style={styles.fieldGroup}>
                                <Text style={styles.label}>Confirm new password</Text>
                                <TextInput
                                    style={styles.input}
                                    value={confirmPassword}
                                    onChangeText={(text) => {
                                        setConfirmPassword(text);
                                        if (passwordError) setPasswordError('');
                                        if (passwordSuccess) setPasswordSuccess('');
                                    }}
                                    secureTextEntry={!showPasswords}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    placeholder="Re-enter password"
                                    placeholderTextColor="#71717A"
                                />
                            </View>

                            {passwordError ? (
                                <Text style={styles.passwordErrorText}>{passwordError}</Text>
                            ) : null}

                            {passwordSuccess ? (
                                <View style={styles.passwordSuccessRow}>
                                    <CheckCircle2 color="#4CC38A" size={16} strokeWidth={1.5} />
                                    <Text style={styles.passwordSuccessText}>{passwordSuccess}</Text>
                                </View>
                            ) : null}

                            <TouchableOpacity
                                style={[
                                    styles.passwordSaveBtn,
                                    (updatingPassword || !newPassword || !confirmPassword) && styles.passwordSaveBtnDisabled,
                                ]}
                                onPress={handleUpdatePassword}
                                disabled={updatingPassword || !newPassword || !confirmPassword}
                                accessibilityRole="button"
                                accessibilityLabel="Set or Update Password"
                            >
                                {updatingPassword ? (
                                    <ActivityIndicator color="#111113" size="small" />
                                ) : (
                                    <>
                                        <Lock color="#111113" size={16} strokeWidth={1.5} />
                                        <Text style={styles.passwordSaveBtnText}>Set / Update Password</Text>
                                    </>
                                )}
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* Danger Zone */}
                    <View style={[styles.card, { borderColor: 'rgba(229,72,77,0.28)' }]}>
                        <View style={styles.cardHeader}>
                            <Trash2 color={WT.danger} size={16} strokeWidth={1.5} />
                            <Text style={[styles.cardTitle, { color: WT.danger }]}>Danger zone</Text>
                        </View>
                        <Text style={styles.dangerText}>
                            Deleting your account permanently removes all data from our database. Settings and projects cannot be recovered.
                        </Text>
                        <TouchableOpacity
                            style={styles.deleteBtn}
                            onPress={() => {
                                setDisclaimerChecked(false);
                                setIsDeleteModalVisible(true);
                            }}
                        >
                            <Trash2 color="#FFF" size={16} strokeWidth={1.5} />
                            <Text style={styles.deleteBtnText}>Delete my account</Text>
                        </TouchableOpacity>
                    </View>
                </ScrollView>

                {/* Custom Delete Confirmation Modal */}
                <Modal
                    visible={isDeleteModalVisible}
                    transparent={true}
                    animationType="fade"
                    onRequestClose={() => setIsDeleteModalVisible(false)}
                >
                    <View style={styles.modalOverlay}>
                        <View style={styles.modalCard}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <AlertTriangle color={WT.danger} size={16} strokeWidth={1.5} />
                                <Text style={styles.modalTitle}>Permanent account deletion</Text>
                            </View>

                            <Text style={styles.modalWarningText}>
                                This action is permanent. All projects, materials, clients, invoices, machine profiles, templates, and settings will be deleted.
                                {"\n\n"}
                                Deleted profiles are not backed up and your data <Text style={{ fontWeight: '600', color: WT.text }}>cannot be recovered</Text>.
                            </Text>

                            <TouchableOpacity
                                style={styles.checkboxContainer}
                                onPress={() => setDisclaimerChecked(!disclaimerChecked)}
                                activeOpacity={0.8}
                            >
                                <View style={[styles.checkbox, disclaimerChecked && styles.checkboxActive]}>
                                    {disclaimerChecked && <View style={styles.checkboxCheck} />}
                                </View>
                                <Text style={styles.checkboxLabel}>
                                    I understand my data will be deleted forever, and I release 0Machine from any liability.
                                </Text>
                            </TouchableOpacity>

                            <View style={styles.modalActions}>
                                <TouchableOpacity 
                                    style={styles.modalCancelBtn} 
                                    onPress={() => setIsDeleteModalVisible(false)}
                                >
                                    <Text style={styles.modalCancelText}>Cancel</Text>
                                </TouchableOpacity>

                                <TouchableOpacity 
                                    style={[
                                        styles.modalDeleteBtn, 
                                        !disclaimerChecked && { opacity: 0.4 }
                                    ]} 
                                    onPress={executeAccountDeletion}
                                    disabled={!disclaimerChecked}
                                >
                                    <Text style={styles.modalDeleteText}>Delete Permanently</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>

                <ProUpgradeModal
                    visible={showProModal}
                    onClose={() => setShowProModal(false)}
                    featureName="CSV & Excel data export"
                    actionTitle="Export projects, materials & clients"
                    description="Upgrade to Pro ($19/mo) to download your full workshop data in Excel or CSV format."
                />

            </ResponsiveContainer>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: WT.bg },
    loadingWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    header: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: WT.border,
        height: 56,
    },
    backBtn: {
        width: 36, height: 36, borderRadius: WT.radius.control,
        backgroundColor: WT.surface, justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: WT.border,
    },
    headerTitle: { fontSize: 16, fontWeight: '600', color: WT.text },
    saveHeaderBtn: {
        backgroundColor: WT.accent, paddingHorizontal: 14, height: 36, borderRadius: WT.radius.control,
        flexDirection: 'row', alignItems: 'center', gap: 6,
    },
    saveHeaderBtnText: { color: WT.accentInk, fontWeight: '600', fontSize: 13 },
    scroll: { padding: 16, gap: 16, paddingBottom: 40 },
    card: {
        backgroundColor: WT.surface, borderRadius: WT.radius.card,
        borderWidth: 1, borderColor: WT.border, padding: 20,
    },
    cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
    cardTitle: { fontSize: 15, fontWeight: '500', color: WT.text },
    label: { fontSize: 12, fontWeight: '500', color: WT.sub, marginBottom: 8 },
    input: {
        backgroundColor: WT.surfaceRaised, borderWidth: 1, borderColor: WT.border,
        borderRadius: WT.radius.control, height: 40, paddingHorizontal: 12, color: WT.text,
        fontSize: 13, marginBottom: 12,
    },
    textArea: { height: 64, textAlignVertical: 'top' },
    saveBtn: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        backgroundColor: WT.accent, borderRadius: WT.radius.control, height: 40, marginTop: 8,
    },
    saveBtnText: { color: WT.accentInk, fontWeight: '600', fontSize: 13 },

    subInfo: {
        flexDirection: 'row', justifyContent: 'space-between',
        backgroundColor: WT.surfaceRaised, padding: 12, borderRadius: WT.radius.control,
        borderWidth: 1, borderColor: WT.border,
    },
    subPlanLabel: { fontSize: 12, color: WT.muted, fontWeight: '400' },
    subPlanValue: { fontSize: 15, fontWeight: '600', color: WT.text, marginTop: 4 },

    securityDesc: { fontSize: 13, color: WT.sub, lineHeight: 19, marginBottom: 12 },
    fieldGroup: { marginBottom: 12 },
    passwordInputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: WT.surfaceRaised,
        borderWidth: 1,
        borderColor: WT.border,
        borderRadius: WT.radius.control,
    },
    passwordInput: {
        flex: 1,
        paddingHorizontal: 12,
        height: 40,
        fontSize: 13,
        color: WT.text,
    },
    eyeToggleBtn: {
        paddingHorizontal: 12,
        height: 40,
        justifyContent: 'center',
        alignItems: 'center',
    },
    passwordErrorText: {
        fontSize: 12,
        color: WT.danger,
        marginBottom: 8,
    },
    passwordSuccessRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 12,
    },
    passwordSuccessText: {
        flex: 1,
        fontSize: 12,
        color: WT.positive,
        lineHeight: 18,
    },
    passwordSaveBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: WT.accent,
        borderRadius: WT.radius.control,
        height: 40,
        marginTop: 4,
    },
    passwordSaveBtnDisabled: {
        opacity: 0.5,
    },
    passwordSaveBtnText: {
        color: WT.accentInk,
        fontWeight: '600',
        fontSize: 13,
    },

    dangerText: { fontSize: 13, color: WT.sub, lineHeight: 19, marginBottom: 12 },
    deleteBtn: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
        backgroundColor: WT.danger, borderRadius: WT.radius.control, height: 40,
    },
    deleteBtnText: { color: '#FFF', fontWeight: '600', fontSize: 13 },

    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    modalCard: {
        backgroundColor: WT.surface,
        borderRadius: WT.radius.modal,
        borderWidth: 1,
        borderColor: WT.border,
        padding: 24,
        width: '100%',
        maxWidth: 440,
        gap: 16,
    },
    modalTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: WT.text,
    },
    modalWarningText: {
        fontSize: 13,
        color: WT.sub,
        lineHeight: 19,
    },
    checkboxContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: WT.surfaceRaised,
        borderWidth: 1,
        borderColor: WT.border,
        borderRadius: WT.radius.control,
        padding: 12,
    },
    checkbox: {
        width: 16,
        height: 16,
        borderRadius: 4,
        borderWidth: 1.5,
        borderColor: WT.muted,
        justifyContent: 'center',
        alignItems: 'center',
    },
    checkboxActive: {
        borderColor: WT.accent,
        backgroundColor: WT.accent,
    },
    checkboxCheck: {
        width: 8,
        height: 8,
        backgroundColor: WT.accentInk,
        borderRadius: 2,
    },
    checkboxLabel: {
        flex: 1,
        fontSize: 12,
        color: WT.text,
        lineHeight: 16,
    },
    modalActions: {
        flexDirection: 'row',
        gap: 12,
        marginTop: 4,
    },
    modalCancelBtn: {
        flex: 1,
        borderWidth: 1,
        borderColor: WT.border,
        backgroundColor: WT.surfaceRaised,
        borderRadius: WT.radius.control,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalCancelText: {
        color: WT.text,
        fontWeight: '500',
        fontSize: 13,
    },
    modalDeleteBtn: {
        flex: 2,
        backgroundColor: WT.danger,
        borderRadius: WT.radius.control,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalDeleteText: {
        color: '#FFF',
        fontWeight: '600',
        fontSize: 13,
    },
});
