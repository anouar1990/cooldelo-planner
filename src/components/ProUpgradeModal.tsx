import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Check, ChevronRight, Lock, ShieldCheck, Tag, X } from 'lucide-react-native';
import { useSubscription, BillingCycle } from '../hooks/useSubscription';
import { usePaymentGateways } from '../hooks/usePaymentGateways';
import { PaymentGatewaySelector } from './PaymentGatewaySelector';
import { consumeIntendedPlanSelection } from '../lib/authHandoff';
import { isAndroidCompanionMode, COMPANION_COPY } from '../lib/platformBilling';

interface ProUpgradeModalProps {
  visible: boolean;
  onClose: () => void;
  featureName?: string;
  actionTitle?: string;
  description?: string;
}

interface PaywallContextConfig {
  eyebrow: string;
  headline: string;
  subheadline: string;
  freeLine: string;
  proLine: string;
  ctaText: string;
}

function getPaywallContext(
  featureName?: string,
  defaultAction?: string,
  defaultDesc?: string
): PaywallContextConfig {
  const f = (featureName || defaultAction || defaultDesc || '').toLowerCase();

  if (f.includes('nest')) {
    return {
      eyebrow: '0Machine Nesting',
      headline: 'Pack more parts onto every sheet',
      subheadline:
        'True-shape nesting arranges irregular SVG and DXF parts across sheets and off-cuts with LightBurn-ready export.',
      freeLine: 'Manual part arrangement takes longer on multi-part batches',
      proLine: 'Unlimited parts on Workshop Pro, 25 parts on Starter',
      ctaText: 'Continue with Workshop Pro',
    };
  }

  if (f.includes('ai') || f.includes('studio') || f.includes('vector') || f.includes('prompt')) {
    return {
      eyebrow: 'LaserAI Studio',
      headline: 'Turn prompts and photos into cut-ready vectors',
      subheadline:
        'Generate clean SVG and DXF artwork ready for LightBurn, Ruida and xTool. AI generations use separate pay-as-you-go Credit Packs.',
      freeLine: 'Subscriptions do not include monthly AI credit allowances',
      proLine: 'Buy AI Credit Packs only when you generate new designs',
      ctaText: 'Continue with Workshop Pro',
    };
  }

  if (f.includes('design') || f.includes('vault') || f.includes('library') || f.includes('pack')) {
    return {
      eyebrow: 'Design Vault',
      headline: 'Commercial laser-ready DXF and SVG library',
      subheadline:
        'Living hinge boxes, layered mandalas, home decor, signage and seasonal gifts with rights to sell physical products.',
      freeLine: 'Free plan includes 3 sample design packs',
      proLine: 'Starter and Pro include the full commercial Design Vault',
      ctaText: 'Continue with Workshop Pro',
    };
  }

  if (f.includes('quote') || f.includes('invoice') || f.includes('whatsapp')) {
    return {
      eyebrow: 'Quotes and invoices',
      headline: 'Send itemized PDF quotes and invoices faster',
      subheadline:
        'Create itemized PDF quotes and invoices and share them with clients directly over WhatsApp from your workshop.',
      freeLine: 'Manual spreadsheets and formatting slow down client quotes',
      proLine: 'PDF quotes, invoices and WhatsApp dispatch on Workshop Pro',
      ctaText: 'Continue with Workshop Pro',
    };
  }

  return {
    eyebrow: 'Workshop Pro',
    headline: 'Run your laser workshop in one place',
    subheadline:
      'True-shape nesting, commercial Design Vault, cost calculator, orders and WhatsApp invoicing. AI Credit Packs are sold separately.',
    freeLine: 'Calculators, CAD tools and 3 sample design packs',
    proLine: 'Unlimited nesting, Design Vault and WhatsApp invoicing',
    ctaText: 'Continue with Workshop Pro',
  };
}

const C = {
  deepest: '#0F0F10',
  bg: '#141415',
  card: '#19191B',
  raised: '#232325',
  border: 'rgba(237,237,237,0.08)',
  borderStrong: 'rgba(237,237,237,0.14)',
  text: '#EDEDED',
  sub: '#A1A1A6',
  muted: '#85858B',
  accent: '#FE7733',
  accentSoft: 'rgba(254,119,51,0.12)',
  accentBorder: 'rgba(254,119,51,0.36)',
  positive: '#4CC38A',
};

const MONO_FONT = Platform.select({
  web: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  default: undefined,
});

const WEB_TRANSITION = Platform.select({
  web: {
    transition:
      'background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1)',
  } as any,
  default: {},
});

const HERO_IMAGE_SOURCE =
  Platform.OS === 'web'
    ? { uri: '/paywall_hero.png' }
    : require('../../assets/paywall_hero.png');

const PRO_BENEFITS = [
  'LaserAI Vector Studio access (Credit Packs Separate)',
  'Unlimited true-shape sheet nesting',
  'Commercial DXF and SVG Design Vault',
  'PDF quotes and invoices with WhatsApp dispatch',
  'LightBurn, Ruida and xTool ready SVG/DXF export',
  'Laser presets, cost calculator and production tracker',
];

const STARTER_BENEFITS = [
  'Pay-as-you-go AI Credit Packs',
  'Commercial DXF and SVG Design Vault',
  'True-shape nesting (up to 25 parts)',
  'PDF quotes and material inventory',
  'Laser presets and production tracker',
];

const REFUND_SECTIONS = [
  {
    title: '1. No refunds on digital plans',
    body: 'All paid plans (Starter and Workshop Pro, Monthly and Annual) and AI Credit Packs grant instant access to digital software tools and downloadable commercial DXF/SVG files. Because digital resources are delivered immediately, all sales are final and non-refundable.',
  },
  {
    title: '2. Evaluate free before purchasing',
    body: '0Machine provides a Free Plan with the laser cost calculator, parametric CAD tools, and 3 sample design packs so you can evaluate the platform thoroughly before purchasing a paid plan.',
  },
  {
    title: '3. Cancel anytime to stop renewals',
    body: 'Subscriptions renew automatically unless cancelled. Cancel in one click anytime from Settings to stop future renewals. Your access continues through the end of the current paid billing period.',
  },
  {
    title: '4. Duplicate or erroneous charges',
    body: 'If you experience a verified duplicate charge or technical billing error, email support@0machine.com within 7 days of the charge with your account email and receipt so we can investigate and refund the erroneous charge.',
  },
];

export function ProUpgradeModal({
  visible,
  onClose,
  featureName = 'Premium feature',
  actionTitle = 'Workshop Pro',
  description = 'Access nesting, laser presets, DXF design downloads, and PDF invoice generation.',
}: ProUpgradeModalProps) {
  const { width } = useWindowDimensions();
  const { createCheckoutSession, checkoutLoading, refetch } = useSubscription();
  const { gateways, selectedGateway, setSelectedGateway } = usePaymentGateways();
  const isDesktop = width >= 768;

  const [intendedDefaults] = useState(() => consumeIntendedPlanSelection());
  const [cycle, setCycle] = useState<BillingCycle>(intendedDefaults.cycle || 'annual');
  const [selectedPlan, setSelectedPlan] = useState<'pro' | 'starter'>(
    intendedDefaults.plan || 'pro'
  );
  const [activeTab, setActiveTab] = useState<'plans' | 'refund'>('plans');
  const [acceptedRefundPolicy, setAcceptedRefundPolicy] = useState(false);
  const [policyError, setPolicyError] = useState(false);

  const contextConfig = getPaywallContext(featureName, actionTitle, description);

  const [restoring, setRestoring] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);

  const handleRestorePurchase = async () => {
    setRestoring(true);
    setRestoreStatus(null);
    try {
      await refetch();
      setRestoreStatus('Subscription restored');
      setTimeout(() => setRestoreStatus(null), 3000);
    } catch {
      setRestoreStatus('No active subscription found');
      setTimeout(() => setRestoreStatus(null), 3000);
    } finally {
      setRestoring(false);
    }
  };

  const handleCheckout = () => {
    if (!acceptedRefundPolicy) {
      setPolicyError(true);
      return;
    }
    setPolicyError(false);
    createCheckoutSession(selectedPlan, cycle, selectedGateway);
  };

  if (!visible) return null;

  if (isAndroidCompanionMode()) {
    return (
      <Modal visible={visible} animationType="fade" transparent={true} onRequestClose={onClose}>
        <View style={styles.overlay}>
          <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
          <View style={[styles.modalCard, styles.companionCard]}>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <X color={C.sub} size={16} strokeWidth={1.5} />
            </TouchableOpacity>

            <View style={styles.companionBody}>
              <View style={styles.lockBox}>
                <Lock color={C.sub} size={16} strokeWidth={1.5} />
              </View>
              <Text style={styles.eyebrow}>{contextConfig.eyebrow}</Text>
              <Text style={styles.companionTitle}>{featureName}</Text>
              <Text style={styles.companionNote}>{COMPANION_COPY.lockedFeatureNote}</Text>
              <Text style={styles.companionSubNote}>{COMPANION_COPY.planSyncNote}</Text>
            </View>

            {restoreStatus ? (
              <Text style={styles.companionStatus}>{restoreStatus}</Text>
            ) : null}

            <View style={styles.companionActions}>
              <TouchableOpacity
                onPress={handleRestorePurchase}
                disabled={restoring}
                activeOpacity={0.85}
                style={[styles.mainCtaBtn, restoring && styles.disabledCtaBtn]}
                accessibilityRole="button"
                accessibilityLabel={COMPANION_COPY.refreshLabel}
              >
                {restoring ? (
                  <ActivityIndicator color={C.deepest} size="small" />
                ) : (
                  <Text style={styles.mainCtaText}>{COMPANION_COPY.refreshLabel}</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={onClose}
                activeOpacity={0.8}
                style={styles.secondaryBtn}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} animationType="fade" transparent={true} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

        <View style={[styles.modalCard, isDesktop && styles.modalCardDesktop]}>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Close upgrade modal"
          >
            <X color={C.sub} size={16} strokeWidth={1.5} />
          </TouchableOpacity>

          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            {/* View Tab Switcher (Plans vs Refund policy) */}
            <View style={styles.pageTabRow}>
              <View style={styles.pageTabWrap}>
                <TouchableOpacity
                  style={[styles.pageTabBtn, activeTab === 'plans' && styles.pageTabBtnActive]}
                  onPress={() => setActiveTab('plans')}
                  activeOpacity={0.85}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'plans' }}
                >
                  <Text
                    style={[
                      styles.pageTabText,
                      activeTab === 'plans' && styles.pageTabTextActive,
                    ]}
                  >
                    Plans
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.pageTabBtn, activeTab === 'refund' && styles.pageTabBtnActive]}
                  onPress={() => setActiveTab('refund')}
                  activeOpacity={0.85}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'refund' }}
                >
                  <Text
                    style={[
                      styles.pageTabText,
                      activeTab === 'refund' && styles.pageTabTextActive,
                    ]}
                  >
                    Refund policy
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {activeTab === 'refund' ? (
              <View style={styles.refundCard}>
                <View style={styles.refundHeader}>
                  <Text style={styles.eyebrow}>Digital sales policy</Text>
                  <Text style={styles.refundTitle}>Refund policy</Text>
                  <Text style={styles.refundSubtitle}>
                    All 0Machine plans and design resources are digital and delivered immediately
                    upon purchase
                  </Text>
                  <Text style={styles.refundMeta}>
                    Last updated: January 2, 2027 · COOLDELO LABS LLC
                  </Text>
                </View>

                <View style={styles.refundList}>
                  {REFUND_SECTIONS.map((section) => (
                    <View key={section.title} style={styles.refundItem}>
                      <Text style={styles.refundItemTitle}>{section.title}</Text>
                      <Text style={styles.refundItemBody}>{section.body}</Text>
                    </View>
                  ))}
                </View>

                <View style={styles.refundFooterRow}>
                  <TouchableOpacity
                    style={styles.backToPlansBtn}
                    onPress={() => setActiveTab('plans')}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                  >
                    <Text style={styles.backToPlansText}>Back to plans</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <>
            {/* Hero image blended into modal background */}
            <View style={[styles.heroContainer, isDesktop && styles.heroContainerDesktop]}>
              <Image
                source={HERO_IMAGE_SOURCE}
                style={styles.heroImage}
                resizeMode="cover"
                accessibilityLabel="Laser-cut birch and walnut box beside a caliper on a dark honeycomb bed"
              />
              {Platform.OS === 'web' ? <View style={styles.heroFadeOverlay} /> : null}
            </View>

            {/* Context Heading */}
            <View style={styles.titleSection}>
              <Text style={styles.eyebrow}>{contextConfig.eyebrow}</Text>
              <Text style={styles.mainTitle}>{contextConfig.headline}</Text>
              <Text style={styles.subtitle}>{contextConfig.subheadline}</Text>
            </View>

            {/* Quiet 2-line comparison strip */}
            <View style={[styles.comparisonStrip, isDesktop && styles.comparisonStripRow]}>
              <View style={styles.comparisonCell}>
                <Text style={styles.comparisonLabel}>Current</Text>
                <Text style={styles.comparisonValue}>{contextConfig.freeLine}</Text>
              </View>
              <View
                style={[
                  styles.comparisonDivider,
                  isDesktop && styles.comparisonDividerVertical,
                ]}
              />
              <View style={styles.comparisonCell}>
                <Text style={[styles.comparisonLabel, styles.comparisonLabelPro]}>
                  With Pro
                </Text>
                <Text style={styles.comparisonValuePrimary}>{contextConfig.proLine}</Text>
              </View>
            </View>

            {/* Billing cycle segmented control */}
            <View style={styles.cycleToggleWrap}>
              <TouchableOpacity
                style={[styles.cycleBtn, cycle === 'monthly' && styles.activeCycleBtn]}
                onPress={() => setCycle('monthly')}
                activeOpacity={0.85}
              >
                <Text
                  style={[styles.cycleBtnText, cycle === 'monthly' && styles.activeCycleText]}
                >
                  Monthly
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.cycleBtn, cycle === 'annual' && styles.activeCycleBtn]}
                onPress={() => setCycle('annual')}
                activeOpacity={0.85}
              >
                <Text
                  style={[styles.cycleBtnText, cycle === 'annual' && styles.activeCycleText]}
                >
                  Annual <Text style={styles.saveText}>Save 35%</Text>
                </Text>
              </TouchableOpacity>
            </View>

            {/* Plans */}
            <View style={[styles.plansContainer, isDesktop && styles.plansRow]}>
              <TouchableOpacity
                style={[
                  styles.planCard,
                  isDesktop && styles.planCardHalf,
                  selectedPlan === 'pro' && styles.selectedPlanCard,
                ]}
                onPress={() => setSelectedPlan('pro')}
                activeOpacity={0.9}
                accessibilityRole="radio"
                accessibilityState={{ selected: selectedPlan === 'pro' }}
              >
                {selectedPlan === 'pro' ? <View style={styles.activeRail} /> : null}
                <View style={styles.planHeaderTop}>
                  <View style={styles.planTitleGroup}>
                    <Text style={styles.planTitle}>Workshop Pro</Text>
                    <Text style={styles.recommendedTag}>Recommended</Text>
                  </View>
                  <View
                    style={[
                      styles.radioOuter,
                      selectedPlan === 'pro' && styles.radioOuterActive,
                    ]}
                  >
                    {selectedPlan === 'pro' ? <View style={styles.radioInner} /> : null}
                  </View>
                </View>
                <Text style={styles.planSubtext}>Full workshop OS and nesting engine</Text>

                <View style={styles.priceBlock}>
                  <Text style={styles.priceNumber}>
                    {cycle === 'annual' ? '$12.42' : '$19'}
                  </Text>
                  <Text style={styles.pricePeriod}>
                    {cycle === 'annual' ? '/mo · $149/yr' : '/mo'}
                  </Text>
                </View>

                <View style={styles.benefitList}>
                  {PRO_BENEFITS.map((item) => (
                    <BenefitRow key={item} text={item} active={selectedPlan === 'pro'} />
                  ))}
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.planCard,
                  isDesktop && styles.planCardHalf,
                  selectedPlan === 'starter' && styles.selectedPlanCard,
                ]}
                onPress={() => setSelectedPlan('starter')}
                activeOpacity={0.9}
                accessibilityRole="radio"
                accessibilityState={{ selected: selectedPlan === 'starter' }}
              >
                {selectedPlan === 'starter' ? <View style={styles.activeRail} /> : null}
                <View style={styles.planHeaderTop}>
                  <View style={styles.planTitleGroup}>
                    <Text style={styles.planTitle}>Starter</Text>
                  </View>
                  <View
                    style={[
                      styles.radioOuter,
                      selectedPlan === 'starter' && styles.radioOuterActive,
                    ]}
                  >
                    {selectedPlan === 'starter' ? <View style={styles.radioInner} /> : null}
                  </View>
                </View>
                <Text style={styles.planSubtext}>Essential tools for solo makers</Text>

                <View style={styles.priceBlock}>
                  <Text style={styles.priceNumber}>
                    {cycle === 'annual' ? '$4.92' : '$9'}
                  </Text>
                  <Text style={styles.pricePeriod}>
                    {cycle === 'annual' ? '/mo · $59/yr' : '/mo'}
                  </Text>
                </View>

                <View style={styles.benefitList}>
                  {STARTER_BENEFITS.map((item) => (
                    <BenefitRow key={item} text={item} active={selectedPlan === 'starter'} />
                  ))}
                </View>
              </TouchableOpacity>
            </View>

            {/* License & promo note */}
            <View style={styles.metaNoteCard}>
              <Text style={styles.termsText}>
                Commercial resale license included for physical laser-cut products. AI Vector Studio
                uses separate pay-as-you-go Credit Packs.
              </Text>
              <View style={styles.promoInline}>
                <Tag color={C.muted} size={16} strokeWidth={1.5} />
                <Text style={styles.promoInlineText}>
                  Promo codes apply at Stripe checkout
                </Text>
              </View>
            </View>

            {restoreStatus ? (
              <View style={styles.restoreStatusBanner}>
                <Text style={styles.restoreStatusText}>{restoreStatus}</Text>
              </View>
            ) : null}

            <PaymentGatewaySelector
              gateways={gateways}
              selectedGateway={selectedGateway}
              onSelect={setSelectedGateway}
            />
              </>
            )}

            {/* Required Refund Policy acceptance checkbox */}
            <View style={styles.consentWrap}>
              <View style={styles.consentRow}>
                <TouchableOpacity
                  style={[
                    styles.checkboxBox,
                    acceptedRefundPolicy && styles.checkboxBoxChecked,
                    policyError && !acceptedRefundPolicy && styles.checkboxBoxError,
                  ]}
                  onPress={() => {
                    const next = !acceptedRefundPolicy;
                    setAcceptedRefundPolicy(next);
                    if (next) setPolicyError(false);
                  }}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: acceptedRefundPolicy }}
                  accessibilityLabel="Accept Refund Policy"
                >
                  {acceptedRefundPolicy ? (
                    <Check color={C.deepest} size={12} strokeWidth={2.5} />
                  ) : null}
                </TouchableOpacity>

                <Text style={styles.consentText}>
                  I agree to the{' '}
                  <Text
                    style={styles.consentLink}
                    onPress={() => setActiveTab('refund')}
                  >
                    Refund policy
                  </Text>
                  {' — digital plans activate immediately and are non-refundable (cancel anytime).'}
                </Text>
              </View>
              {policyError && !acceptedRefundPolicy ? (
                <Text style={styles.policyErrorText}>
                  Please confirm the refund policy before continuing
                </Text>
              ) : null}
            </View>

            {/* Primary CTA */}
            <TouchableOpacity
              style={[
                styles.mainCtaBtn,
                (!acceptedRefundPolicy || checkoutLoading) && styles.disabledCtaBtn,
              ]}
              onPress={handleCheckout}
              disabled={checkoutLoading}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityState={{ disabled: !acceptedRefundPolicy || checkoutLoading }}
            >
              {checkoutLoading ? (
                <ActivityIndicator color={C.deepest} size="small" />
              ) : (
                <View style={styles.ctaBtnContent}>
                  <Text style={styles.mainCtaText}>
                    {selectedPlan === 'pro'
                      ? contextConfig.ctaText
                      : 'Continue with Starter'}
                  </Text>
                  <ChevronRight color={C.deepest} size={16} strokeWidth={1.75} />
                </View>
              )}
            </TouchableOpacity>

            {/* Single quiet reassurance line */}
            <View style={styles.trustRow}>
              <ShieldCheck color={C.muted} size={14} strokeWidth={1.5} />
              <Text style={styles.trustText}>
                All digital sales are final · Cancel anytime in Settings · Secured by Stripe
              </Text>
            </View>

            {/* Secondary links */}
            <View style={styles.secondaryActionsRow}>
              <TouchableOpacity onPress={onClose} activeOpacity={0.75}>
                <Text style={styles.secondaryLinkText}>Keep free plan</Text>
              </TouchableOpacity>
              <Text style={styles.dotSeparator}>·</Text>
              <TouchableOpacity
                onPress={handleRestorePurchase}
                disabled={restoring}
                activeOpacity={0.75}
              >
                <Text style={styles.secondaryLinkMuted}>
                  {restoring ? 'Restoring...' : 'Restore purchase'}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function BenefitRow({ text, active }: { text: string; active?: boolean }) {
  return (
    <View style={styles.benefitRow}>
      <View style={styles.iconCol}>
        <Check color={active ? C.accent : C.muted} size={16} strokeWidth={1.5} />
      </View>
      <Text style={[styles.benefitText, active && styles.benefitTextPrimary]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(10,10,11,0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  modalCard: {
    backgroundColor: C.bg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.borderStrong,
    width: '100%',
    maxWidth: 460,
    maxHeight: '92%',
    padding: 20,
    position: 'relative',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.48,
    shadowRadius: 32,
    elevation: 12,
  },
  modalCardDesktop: {
    maxWidth: 740,
    padding: 24,
  },
  companionCard: {
    maxWidth: 420,
    padding: 24,
    gap: 16,
  },
  companionBody: {
    alignItems: 'flex-start',
    gap: 8,
    paddingTop: 8,
  },
  lockBox: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  companionTitle: {
    fontSize: 20,
    fontWeight: '500',
    color: C.text,
  },
  companionNote: {
    fontSize: 14,
    lineHeight: 20,
    color: C.sub,
  },
  companionSubNote: {
    fontSize: 13,
    lineHeight: 20,
    color: C.muted,
  },
  companionStatus: {
    color: C.positive,
    fontSize: 13,
    fontWeight: '400',
  },
  companionActions: {
    gap: 8,
    width: '100%',
  },
  secondaryBtn: {
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: C.text,
    fontSize: 14,
    fontWeight: '500',
  },
  closeBtn: {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 10,
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(25,25,27,0.88)',
    borderWidth: 1,
    borderColor: C.border,
    justifyContent: 'center',
    alignItems: 'center',
    ...WEB_TRANSITION,
  },
  content: {
    gap: 16,
    paddingBottom: 4,
  },

  /* Page View Tabs */
  pageTabRow: {
    alignItems: 'flex-start',
    paddingRight: 44,
  },
  pageTabWrap: {
    flexDirection: 'row',
    backgroundColor: C.deepest,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: C.border,
    gap: 4,
  },
  pageTabBtn: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
    ...WEB_TRANSITION,
  },
  pageTabBtnActive: {
    backgroundColor: C.raised,
    borderColor: C.borderStrong,
  },
  pageTabText: {
    fontSize: 13,
    fontWeight: '500',
    color: C.muted,
  },
  pageTabTextActive: {
    color: C.text,
  },

  /* Refund Policy Tab View */
  refundCard: {
    backgroundColor: C.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 20,
    gap: 16,
  },
  refundHeader: {
    gap: 6,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  refundTitle: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '500',
    color: C.text,
    letterSpacing: -0.3,
  },
  refundSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '400',
    color: C.sub,
  },
  refundMeta: {
    fontSize: 12,
    fontWeight: '400',
    color: C.muted,
    fontFamily: MONO_FONT,
  },
  refundList: {
    gap: 14,
  },
  refundItem: {
    gap: 4,
  },
  refundItemTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: C.text,
  },
  refundItemBody: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '400',
    color: C.sub,
  },
  refundFooterRow: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: C.border,
    alignItems: 'flex-start',
  },
  backToPlansBtn: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.borderStrong,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backToPlansText: {
    fontSize: 13,
    fontWeight: '500',
    color: C.text,
  },

  /* Refund Policy Consent Checkbox */
  consentWrap: {
    gap: 6,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: C.muted,
    backgroundColor: C.deepest,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 1,
  },
  checkboxBoxChecked: {
    backgroundColor: C.accent,
    borderColor: C.accent,
  },
  checkboxBoxError: {
    borderColor: C.accent,
    backgroundColor: C.accentSoft,
  },
  consentText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '400',
    color: C.sub,
  },
  consentLink: {
    color: C.accent,
    fontWeight: '500',
    textDecorationLine: 'underline',
  },
  policyErrorText: {
    fontSize: 12,
    fontWeight: '500',
    color: C.accent,
    marginLeft: 28,
  },

  /* Hero */
  heroContainer: {
    width: '100%',
    height: 152,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: C.deepest,
    borderWidth: 1,
    borderColor: C.border,
    position: 'relative',
  },
  heroContainerDesktop: {
    height: 184,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroFadeOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 64,
    ...Platform.select({
      web: {
        backgroundImage: 'linear-gradient(to bottom, rgba(20,20,21,0) 0%, #141415 100%)',
        pointerEvents: 'none',
      } as any,
      default: {},
    }),
  },

  /* Heading */
  titleSection: {
    gap: 6,
  },
  eyebrow: {
    fontSize: 13,
    fontWeight: '500',
    color: C.accent,
  },
  mainTitle: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '500',
    color: C.text,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: C.sub,
  },

  /* Comparison strip */
  comparisonStrip: {
    backgroundColor: C.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    gap: 12,
  },
  comparisonStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  comparisonCell: {
    flex: 1,
    gap: 4,
  },
  comparisonDivider: {
    height: 1,
    backgroundColor: C.border,
  },
  comparisonDividerVertical: {
    width: 1,
    height: 36,
  },
  comparisonLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: C.muted,
  },
  comparisonLabelPro: {
    color: C.accent,
  },
  comparisonValue: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: C.sub,
  },
  comparisonValuePrimary: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: C.text,
  },

  /* Billing Cycle Toggle */
  cycleToggleWrap: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 320,
    backgroundColor: C.deepest,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: C.border,
    gap: 4,
  },
  cycleBtn: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
    ...WEB_TRANSITION,
  },
  activeCycleBtn: {
    backgroundColor: C.raised,
    borderColor: C.borderStrong,
  },
  cycleBtnText: {
    fontSize: 13,
    fontWeight: '500',
    color: C.muted,
  },
  activeCycleText: {
    color: C.text,
  },
  saveText: {
    color: C.accent,
    fontWeight: '500',
  },

  /* Plans */
  plansContainer: {
    gap: 12,
  },
  plansRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 16,
  },
  planCard: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: C.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 20,
    ...WEB_TRANSITION,
  },
  planCardHalf: {
    flex: 1,
  },
  selectedPlanCard: {
    backgroundColor: C.raised,
    borderColor: C.borderStrong,
  },
  activeRail: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: C.accent,
  },
  planHeaderTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  planTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  planTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: C.text,
  },
  recommendedTag: {
    fontSize: 12,
    fontWeight: '500',
    color: C.accent,
  },
  radioOuter: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: C.borderStrong,
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioOuterActive: {
    borderColor: C.accent,
  },
  radioInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.accent,
  },
  planSubtext: {
    fontSize: 13,
    fontWeight: '400',
    color: C.sub,
    marginBottom: 12,
  },
  priceBlock: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  priceNumber: {
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '500',
    color: C.text,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  pricePeriod: {
    fontSize: 12,
    fontWeight: '400',
    color: C.muted,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  benefitList: {
    gap: 8,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  iconCol: {
    width: 16,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  benefitText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '400',
    color: C.sub,
  },
  benefitTextPrimary: {
    color: C.text,
  },

  /* Terms & Promo */
  metaNoteCard: {
    backgroundColor: C.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    gap: 12,
  },
  termsText: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '400',
    color: C.sub,
  },
  promoInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  promoInlineText: {
    fontSize: 13,
    fontWeight: '400',
    color: C.muted,
  },

  restoreStatusBanner: {
    backgroundColor: C.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
    padding: 12,
  },
  restoreStatusText: {
    fontSize: 13,
    fontWeight: '400',
    color: C.text,
    textAlign: 'center',
  },

  /* CTA */
  mainCtaBtn: {
    width: '100%',
    height: 48,
    backgroundColor: C.accent,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    ...WEB_TRANSITION,
  },
  disabledCtaBtn: {
    opacity: 0.55,
  },
  ctaBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mainCtaText: {
    color: C.deepest,
    fontSize: 15,
    fontWeight: '600',
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  trustText: {
    fontSize: 12,
    fontWeight: '400',
    color: C.muted,
    textAlign: 'center',
    flexShrink: 1,
  },
  secondaryActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryLinkText: {
    fontSize: 13,
    fontWeight: '500',
    color: C.sub,
  },
  secondaryLinkMuted: {
    fontSize: 13,
    fontWeight: '400',
    color: C.muted,
  },
  dotSeparator: {
    color: C.muted,
    fontSize: 13,
  },
});
