import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertOctagon,
  AlertTriangle,
  Info,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react-native';
import { ACTIVE_SUPABASE_URL } from '../lib/supabase';
import {
  EnvironmentIdentity,
  EnvironmentStatus,
  resolveEnvironmentIdentity,
} from '../lib/environmentIdentity';
import { getBillingApiBaseUrl } from '../hooks/usePaymentGateways';

interface EnvMetaGlobal {
  deploymentEnv?: string;
  gitBranch?: string;
  commitSha?: string;
  stripeMode?: string;
  billingApiUrl?: string;
}

function getRuntimeIdentity(stripeGatewayMode?: string | null): EnvironmentIdentity {
  const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
  const meta: EnvMetaGlobal = isWeb
    ? ((window as any).__OMACHINE_ENV_META__ || {})
    : {};

  let billingApiUrl = meta.billingApiUrl || process.env.EXPO_PUBLIC_BILLING_API_URL || '';
  if (!billingApiUrl) {
    try {
      billingApiUrl = getBillingApiBaseUrl();
    } catch {
      billingApiUrl = '';
    }
  }

  return resolveEnvironmentIdentity({
    hostname: isWeb ? window.location.hostname : '',
    origin: isWeb ? window.location.origin : '',
    deploymentEnv:
      meta.deploymentEnv ||
      process.env.EXPO_PUBLIC_APP_ENV ||
      (typeof __DEV__ !== 'undefined' && __DEV__ ? 'development' : ''),
    supabaseUrl: ACTIVE_SUPABASE_URL,
    billingApiUrl,
    stripePublishableKey: process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY || '',
    stripeModeHint: meta.stripeMode || '',
    stripeGatewayMode: stripeGatewayMode || '',
    gitBranch: meta.gitBranch || '',
    commitSha: meta.commitSha || '',
  });
}

function getStatusPalette(status: EnvironmentStatus) {
  if (status === 'production') {
    return {
      barBg: 'rgba(127, 29, 29, 0.42)',
      barBorder: 'rgba(239, 68, 68, 0.35)',
      pillBg: '#EF4444',
      pillText: '#FFFFFF',
      subText: '#FECACA',
      dot: '🔴',
      Icon: ShieldAlert,
      titleColor: '#FCA5A5',
    };
  }
  if (status === 'mismatch') {
    return {
      barBg: '#991B1B',
      barBorder: '#F87171',
      pillBg: '#FFFFFF',
      pillText: '#991B1B',
      subText: '#FEE2E2',
      dot: '🚨',
      Icon: AlertOctagon,
      titleColor: '#FEE2E2',
    };
  }
  if (status === 'unknown') {
    return {
      barBg: 'rgba(146, 64, 14, 0.48)',
      barBorder: 'rgba(245, 158, 11, 0.45)',
      pillBg: '#F59E0B',
      pillText: '#09090B',
      subText: '#FDE68A',
      dot: '🟡',
      Icon: AlertTriangle,
      titleColor: '#FCD34D',
    };
  }
  return {
    barBg: 'rgba(254, 119, 51, 0.14)',
    barBorder: 'rgba(254, 119, 51, 0.36)',
    pillBg: '#FE7733',
    pillText: '#09090B',
    subText: '#FED7AA',
    dot: '🟠',
    Icon: ShieldCheck,
    titleColor: '#FDBA74',
  };
}

function formatStripeModeLabel(mode: EnvironmentIdentity['stripeMode']): string {
  if (mode === 'test') return 'Test Mode (Sandbox)';
  if (mode === 'live') return 'Live Mode (Real Payments)';
  return 'Unverified';
}

export function useEnvironmentIdentity(): EnvironmentIdentity {
  const [liveStripeMode, setLiveStripeMode] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof fetch !== 'function') return;
    let active = true;
    let url = '';
    try {
      const base = getBillingApiBaseUrl();
      url = `${base}/api/payment-gateways`;
    } catch {
      return;
    }

    // Best-effort read of non-secret stripeMode from the public gateways endpoint.
    fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return;
        if (typeof json.stripeMode === 'string') {
          setLiveStripeMode(json.stripeMode);
        }
      })
      .catch(() => {
        // Keep unverified if billing API is unavailable locally
      });

    return () => {
      active = false;
    };
  }, []);

  return useMemo(() => getRuntimeIdentity(liveStripeMode), [liveStripeMode]);
}

export function EnvironmentBanner({
  compact = false,
  desktopOffset = 0,
  respectTopInset = false,
}: {
  compact?: boolean;
  desktopOffset?: number;
  respectTopInset?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const identity = useEnvironmentIdentity();
  const palette = getStatusPalette(identity.status);
  const StatusIcon = palette.Icon;

  return (
    <>
      <View
        nativeID={compact ? undefined : 'zero-machine-env-banner'}
        style={[
          compact ? styles.compactWrapper : styles.bannerWrapper,
          !compact && {
            marginLeft: desktopOffset,
            paddingTop: respectTopInset ? Math.max(insets.top, 4) : 4,
            backgroundColor: palette.barBg,
            borderBottomColor: palette.barBorder,
          },
          compact && {
            backgroundColor: palette.barBg,
            borderColor: palette.barBorder,
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => setDetailsOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Environment indicator: ${identity.badgeLabel}. Tap for details.`}
          style={[styles.bannerInner, compact && styles.compactInner]}
        >
          <View style={[styles.badgePill, { backgroundColor: palette.pillBg }]}>
            <Text style={[styles.badgePillText, { color: palette.pillText }]} numberOfLines={1}>
              {`${palette.dot} ${compact ? identity.shortLabel : identity.badgeLabel}`}
            </Text>
          </View>

          <Text
            style={[
              styles.warningLabel,
              { color: palette.subText },
              compact && styles.compactWarningLabel,
            ]}
            numberOfLines={1}
          >
            {compact
              ? identity.supabaseRef === 'Unverified'
                ? 'Unverified DB'
                : identity.status === 'production'
                ? 'Real data'
                : identity.status === 'mismatch'
                ? 'STOP — mismatch'
                : 'Test data only'
              : identity.warningText}
          </Text>

          <Info size={13} color={palette.subText} strokeWidth={2.1} />
        </TouchableOpacity>
      </View>

      <Modal
        visible={detailsOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setDetailsOpen(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setDetailsOpen(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[styles.modalCard, { borderColor: palette.barBorder }]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderLeft}>
                <StatusIcon size={18} color={palette.titleColor} strokeWidth={2.2} />
                <Text style={styles.modalTitle}>Environment Details</Text>
              </View>
              <TouchableOpacity
                onPress={() => setDetailsOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close environment details"
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                style={styles.closeBtn}
              >
                <X size={16} color="#A1A1AA" strokeWidth={2.2} />
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.statusBox,
                { backgroundColor: palette.barBg, borderColor: palette.barBorder },
              ]}
            >
              <Text style={[styles.statusBoxTitle, { color: palette.titleColor }]}>
                {`${palette.dot} ${identity.badgeLabel}`}
              </Text>
              <Text style={styles.statusBoxText}>{identity.warningText}</Text>
            </View>

            {identity.mismatchReasons.length > 0 && (
              <View style={styles.mismatchBox}>
                <Text style={styles.mismatchTitle}>SAFETY VIOLATIONS DETECTED</Text>
                {identity.mismatchReasons.map((reason, idx) => (
                  <Text key={idx} style={styles.mismatchItem}>
                    {`• ${reason}`}
                  </Text>
                ))}
              </View>
            )}

            <ScrollView style={styles.rowsWrap} showsVerticalScrollIndicator={false}>
              <DetailRow label="Environment" value={identity.status.replace('_', ' ').toUpperCase()} />
              <DetailRow label="Application URL" value={identity.appUrl} />
              <DetailRow label="Supabase Project Ref" value={identity.supabaseRef} mono />
              <DetailRow label="Deployment Branch" value={identity.deploymentBranch} mono />
              <DetailRow label="Commit SHA" value={identity.commitSha} mono />
              <DetailRow
                label="Stripe Mode"
                value={formatStripeModeLabel(identity.stripeMode)}
                highlight={
                  identity.stripeMode === 'live'
                    ? '#FCA5A5'
                    : identity.stripeMode === 'test'
                    ? '#B1FA63'
                    : '#FCD34D'
                }
              />
            </ScrollView>

            <Text style={styles.securityNote}>
              Public diagnostic metadata only — no API keys, tokens, or secrets are displayed.
            </Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
  highlight,
}: {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: string;
}) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text
        style={[
          styles.detailValue,
          mono && styles.detailValueMono,
          highlight ? { color: highlight } : null,
        ]}
        numberOfLines={2}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bannerWrapper: {
    borderBottomWidth: 1,
    paddingHorizontal: 10,
    paddingBottom: 4,
    zIndex: 995,
    ...Platform.select({
      web: {
        transition: 'margin-left 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
      } as any,
    }),
  },
  compactWrapper: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 10,
  },
  bannerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 26,
  },
  compactInner: {
    justifyContent: 'space-between',
    minHeight: 24,
  },
  badgePill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  badgePillText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  warningLabel: {
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  compactWarningLabel: {
    fontSize: 10.5,
    flex: 1,
    textAlign: 'right',
    marginRight: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#131316',
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(20px)',
        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65)',
      } as any,
    }),
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    color: '#FAFAFA',
    fontSize: 15,
    fontWeight: '800',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  statusBoxTitle: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  statusBoxText: {
    color: '#E4E4E7',
    fontSize: 12,
    lineHeight: 17,
  },
  mismatchBox: {
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
    borderColor: 'rgba(248, 113, 113, 0.5)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
    gap: 4,
  },
  mismatchTitle: {
    color: '#FCA5A5',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  mismatchItem: {
    color: '#FEE2E2',
    fontSize: 11.5,
    lineHeight: 16,
  },
  rowsWrap: {
    maxHeight: 260,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  detailLabel: {
    color: '#A1A1AA',
    fontSize: 11.5,
    fontWeight: '600',
  },
  detailValue: {
    color: '#FAFAFA',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'right',
    flexShrink: 1,
  },
  detailValueMono: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 11,
  },
  securityNote: {
    color: '#71717A',
    fontSize: 10.5,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 14,
  },
});
