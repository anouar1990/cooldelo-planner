import React, { useState } from 'react';
import {
  View, Text, StyleSheet, Modal, TouchableOpacity, ScrollView,
  useWindowDimensions, Image, Platform, TextInput, ActivityIndicator
} from 'react-native';
import {
  X, Zap, Lock, Sparkles, Check, ShieldCheck, Tag,
  Wrench, Scissors, FileText, ChevronRight, Star
} from 'lucide-react-native';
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
  badge: string;
  headline: string;
  subheadline: string;
  impactPill: string;
  roiTitle: string;
  roiWithout: string;
  roiWith: string;
  ctaText: string;
}

function getPaywallContext(featureName?: string, defaultAction?: string, defaultDesc?: string): PaywallContextConfig {
  const f = (featureName || defaultAction || defaultDesc || '').toLowerCase();

  if (f.includes('nest')) {
    return {
      badge: '0MACHINE SHEET NESTING',
      headline: 'Pack More Parts onto Every Sheet',
      subheadline: 'True-Shape nesting arranges irregular SVG and DXF parts across sheets and off-cuts with LightBurn-ready export.',
      impactPill: 'Unlimited parts on Workshop Pro · 25 parts on Starter',
      roiTitle: 'HOW 0MACHINE NESTING HELPS',
      roiWithout: 'Manual part arrangement takes longer on every multi-part batch',
      roiWith: '0Machine Nest: Automated packing + SVG/DXF export',
      ctaText: 'Unlock 0Machine Nesting',
    };
  }

  if (f.includes('ai') || f.includes('studio') || f.includes('vector') || f.includes('prompt')) {
    return {
      badge: 'LASERAI VECTOR STUDIO',
      headline: 'Turn Prompts & Photos into Cut-Ready Vectors',
      subheadline: 'Generate clean SVG and DXF artwork ready for LightBurn, Ruida & xTool. AI generations use separate pay-as-you-go Credit Packs.',
      impactPill: 'AI Credit Packs sold separately ($10+) · Credits never expire',
      roiTitle: 'HOW LASERAI STUDIO WORKS',
      roiWithout: 'Subscriptions do not include monthly AI credit allowances',
      roiWith: 'Buy AI Credit Packs only when you generate new designs',
      ctaText: 'Upgrade Workshop Plan',
    };
  }

  if (f.includes('design') || f.includes('vault') || f.includes('library') || f.includes('pack')) {
    return {
      badge: 'COMMERCIAL DESIGN VAULT',
      headline: 'Curated Library of Laser-Ready DXF & SVG Files',
      subheadline: 'Living hinge boxes, layered mandalas, home decor, signage & seasonal gifts with commercial rights to sell physical products.',
      impactPill: 'Full commercial resale license for physical products',
      roiTitle: 'DESIGN VAULT ACCESS',
      roiWithout: 'Free Plan includes 3 sample design packs',
      roiWith: 'Starter & Pro unlock the curated Commercial Design Vault',
      ctaText: 'Unlock Design Vault Access',
    };
  }

  if (f.includes('quote') || f.includes('invoice') || f.includes('whatsapp')) {
    return {
      badge: '1-CLICK WHATSAPP DISPATCH',
      headline: 'Send Itemized PDF Quotes & Invoices Faster',
      subheadline: 'Create itemized PDF quotes and invoices and share them with clients directly over WhatsApp from your workshop.',
      impactPill: 'Included with Workshop Pro',
      roiTitle: 'PRO QUOTING & INVOICING',
      roiWithout: 'Manual spreadsheets and formatting slow down client quotes',
      roiWith: 'Workshop Pro: PDF quotes, invoices & WhatsApp dispatch',
      ctaText: 'Unlock WhatsApp Quotes',
    };
  }

  // Default / Full Workshop Pro
  return {
    badge: '0MACHINE WORKSHOP PRO OS',
    headline: 'Run Your Entire Laser Fabrication Business in One Place',
    subheadline: 'True-Shape nesting, Commercial Design Vault, cost calculator, orders & WhatsApp invoicing. AI Credit Packs are sold separately.',
    impactPill: '$12.42/mo billed annually ($149/yr) · Cancel anytime',
    roiTitle: 'TRANSPARENT SUBSCRIPTION MODEL',
    roiWithout: 'AI Vector Studio generations use separate pay-as-you-go Credit Packs',
    roiWith: 'Starter & Pro unlock workshop tools, Vault & nesting features',
    ctaText: 'Upgrade to Workshop Pro',
  };
}

const C = {
  bg: '#09090B',
  surface: '#131316',
  surface2: '#18181D',
  border: 'rgba(255,255,255,0.1)',
  borderPrimary: 'rgba(254,119,51,0.4)',
  primary: '#FE7733',
  primaryGlow: 'rgba(254,119,51,0.15)',
  neon: '#B1FA63',
  neonGlow: 'rgba(177,250,99,0.2)',
  text: '#FFFFFF',
  sub: '#94A3B8',
  dim: '#64748B',
  green: '#10B981',
};

const HERO_IMAGE_SOURCE = Platform.OS === 'web'
  ? { uri: '/paywall_hero.png' }
  : require('../../assets/paywall_hero.png');

export function ProUpgradeModal({
  visible,
  onClose,
  featureName = 'Premium Feature',
  actionTitle = 'Unlock Full 0Machine Workshop',
  description = 'Upgrade to Pro to access advanced nesting, laser presets, DXF design downloads, and PDF invoice generation.',
}: ProUpgradeModalProps) {
  const { width } = useWindowDimensions();
  const { createCheckoutSession, checkoutLoading, refetch } = useSubscription();
  const { gateways, selectedGateway, setSelectedGateway } = usePaymentGateways();
  const isDesktop = width > 768;

  const [intendedDefaults] = useState(() => consumeIntendedPlanSelection());
  const [cycle, setCycle] = useState<BillingCycle>(intendedDefaults.cycle || 'annual');
  const [selectedPlan, setSelectedPlan] = useState<'pro' | 'starter'>(intendedDefaults.plan || 'pro');

  const contextConfig = getPaywallContext(featureName, actionTitle, description);

  // Restore Purchase State
  const [restoring, setRestoring] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);

  const handleRestorePurchase = async () => {
    setRestoring(true);
    setRestoreStatus(null);
    try {
      await refetch();
      setRestoreStatus('Subscription restored successfully!');
      setTimeout(() => setRestoreStatus(null), 3000);
    } catch (err: any) {
      setRestoreStatus('No active subscription found.');
      setTimeout(() => setRestoreStatus(null), 3000);
    } finally {
      setRestoring(false);
    }
  };

  const handleCheckout = () => {
    createCheckoutSession(selectedPlan, cycle, selectedGateway);
  };

  if (!visible) return null;

  if (isAndroidCompanionMode()) {
    return (
      <Modal visible={visible} animationType="fade" transparent={true} onRequestClose={onClose}>
        <View style={styles.overlay}>
          <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
          <View style={[styles.modalCard, isDesktop && styles.modalCardDesktop, { padding: 24, gap: 16 }]}>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
              <X color={C.text} size={20} />
            </TouchableOpacity>
            <View style={{ alignItems: 'center', gap: 10, paddingTop: 12 }}>
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: C.primaryGlow,
                  borderWidth: 1,
                  borderColor: C.borderPrimary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Lock color={C.primary} size={22} />
              </View>
              <Text style={{ color: C.primary, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>
                {contextConfig.badge}
              </Text>
              <Text style={{ color: C.text, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>
                {featureName}
              </Text>
              <Text style={{ color: C.sub, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>
                {COMPANION_COPY.lockedFeatureNote}
              </Text>
              <Text style={{ color: C.dim, fontSize: 12, lineHeight: 18, textAlign: 'center' }}>
                {COMPANION_COPY.planSyncNote}
              </Text>
            </View>

            {restoreStatus && (
              <Text style={{ color: C.green, fontSize: 13, textAlign: 'center' }}>
                {restoreStatus}
              </Text>
            )}

            <View style={{ gap: 10, width: '100%' }}>
              <TouchableOpacity
                onPress={handleRestorePurchase}
                disabled={restoring}
                activeOpacity={0.85}
                style={{
                  backgroundColor: C.primary,
                  borderRadius: 12,
                  height: 46,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: restoring ? 0.7 : 1,
                }}
                accessibilityRole="button"
                accessibilityLabel={COMPANION_COPY.refreshLabel}
              >
                {restoring ? (
                  <ActivityIndicator color="#09090B" size="small" />
                ) : (
                  <Text style={{ color: '#09090B', fontWeight: '700', fontSize: 14 }}>
                    {COMPANION_COPY.refreshLabel}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={onClose}
                activeOpacity={0.85}
                style={{
                  backgroundColor: C.surface2,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: C.border,
                  height: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                accessibilityRole="button"
              >
                <Text style={{ color: C.text, fontWeight: '600', fontSize: 14 }}>Close</Text>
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
          {/* Top Close Button */}
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <X color={C.text} size={20} />
          </TouchableOpacity>

          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            {/* Hero Artwork Header */}
            <View style={styles.heroContainer}>
              <Image
                source={HERO_IMAGE_SOURCE}
                style={styles.heroImage}
                resizeMode="cover"
              />
              <View style={styles.heroBadge}>
                <Lock color={C.primary} size={12} />
                <Text style={styles.heroBadgeText}>{contextConfig.badge}</Text>
              </View>
            </View>

            {/* Dynamic Context Headline Section */}
            <View style={styles.titleSection}>
              <Text style={styles.mainTitle}>{contextConfig.headline}</Text>
              <Text style={styles.subtitle}>{contextConfig.subheadline}</Text>
              <View style={styles.impactPill}>
                <Text style={styles.impactPillText}>{contextConfig.impactPill}</Text>
              </View>
            </View>

            {/* 10x ROI Comparison Card */}
            <View style={styles.roiCard}>
              <View style={styles.roiHeader}>
                <Sparkles color="#B1FA63" size={14} />
                <Text style={styles.roiHeaderText}>{contextConfig.roiTitle}</Text>
              </View>
              <View style={styles.roiBody}>
                <View style={styles.roiRow}>
                  <Text style={styles.roiWithoutText}>{contextConfig.roiWithout}</Text>
                </View>
                <View style={styles.roiRow}>
                  <Text style={styles.roiWithText}>{contextConfig.roiWith}</Text>
                </View>
              </View>
              <View style={styles.roiFooter}>
                <Text style={styles.roiFooterText}>
                  <Text style={{ color: '#B1FA63', fontWeight: '900' }}>$0.41/day</Text> billed annually ($149/yr) · Cancel anytime in Settings
                </Text>
              </View>
            </View>

            {/* Cycle Toggle */}
            <View style={styles.cycleToggleWrap}>
              <TouchableOpacity
                style={[styles.cycleBtn, cycle === 'monthly' && styles.activeCycleBtn]}
                onPress={() => setCycle('monthly')}
                activeOpacity={0.8}
              >
                <Text style={[styles.cycleBtnText, cycle === 'monthly' && styles.activeCycleText]}>
                  MONTHLY
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.cycleBtn, cycle === 'annual' && styles.activeCycleBtn]}
                onPress={() => setCycle('annual')}
                activeOpacity={0.8}
              >
                <View style={styles.annualLabelWrap}>
                  <Text style={[styles.cycleBtnText, cycle === 'annual' && styles.activeCycleText]}>
                    ANNUAL PASS
                  </Text>
                  <View style={styles.saveBadge}>
                    <Text style={styles.saveBadgeText}>SAVE 35%</Text>
                  </View>
                </View>
              </TouchableOpacity>
            </View>

            {/* Plans */}
            <View style={styles.plansContainer}>
              {/* Pro Card (Hero Highlight) */}
              <TouchableOpacity
                style={[
                  styles.planCard,
                  styles.proPlanCard,
                  selectedPlan === 'pro' && styles.selectedPlanCard
                ]}
                onPress={() => setSelectedPlan('pro')}
                activeOpacity={0.9}
              >
                <View style={styles.popularRibbon}>
                  <Sparkles color="#09090B" size={11} />
                  <Text style={styles.popularRibbonText}>RECOMMENDED</Text>
                </View>

                <View style={styles.planCardHeader}>
                  <View>
                    <Text style={styles.planTitlePro}>Workshop Pro</Text>
                    <Text style={styles.planSubtext}>Complete fabrication OS & CAD engine</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.priceNumber}>
                      {cycle === 'annual' ? '$12.42' : '$19'}
                    </Text>
                    <Text style={styles.pricePeriod}>
                      {cycle === 'annual' ? '/mo ($0.41/day · $149/yr)' : '/month'}
                    </Text>
                  </View>
                </View>

                <View style={styles.benefitList}>
                  <BenefitRow text="LaserAI Vector Studio Access (Credit Packs Separate)" bold />
                  <BenefitRow text="Unlimited True-Shape Sheet Nesting" bold />
                  <BenefitRow text="Commercial DXF & SVG Design Vault Access" bold />
                  <BenefitRow text="1-Click WhatsApp Direct PDF Quotes & Invoices" bold />
                  <BenefitRow text="LightBurn, Ruida & xTool Ready SVG/DXF Export" bold />
                  <BenefitRow text="Laser Presets, Cost Calculator & Production Tracker" bold />
                </View>
              </TouchableOpacity>

              {/* Starter Card */}
              <TouchableOpacity
                style={[
                  styles.planCard,
                  styles.starterPlanCard,
                  selectedPlan === 'starter' && styles.selectedPlanCard
                ]}
                onPress={() => setSelectedPlan('starter')}
                activeOpacity={0.9}
              >
                <View style={styles.planCardHeader}>
                  <View>
                    <Text style={styles.planTitleStarter}>Starter</Text>
                    <Text style={styles.planSubtext}>Essential tools for solo makers</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.priceNumberStarter}>
                      {cycle === 'annual' ? '$4.92' : '$9'}
                    </Text>
                    <Text style={styles.pricePeriod}>
                      {cycle === 'annual' ? '/mo ($59/yr)' : '/month'}
                    </Text>
                  </View>
                </View>

                <View style={styles.benefitList}>
                  <BenefitRow text="Pay-As-You-Go AI Credit Packs" />
                  <BenefitRow text="Commercial DXF & SVG Design Vault Access" />
                  <BenefitRow text="True-Shape Nesting (25 parts)" />
                  <BenefitRow text="PDF Quotes & Material Inventory" />
                  <BenefitRow text="Laser Presets & Production Tracker" />
                </View>
              </TouchableOpacity>
            </View>

            {/* Commercial Terms & Guarantee Note */}
            <View style={styles.socialProofBox}>
              <Text style={styles.testimonialQuote}>
                Commercial resale license included for physical laser-cut products. Instant Stripe activation. AI Vector Studio uses separate pay-as-you-go Credit Packs.
              </Text>
              <Text style={styles.testimonialAuthor}>14-day money-back guarantee · Cancel anytime in Settings</Text>
            </View>

            {/* Promo Note (Redeemed via Stripe Checkout) */}
            <View style={styles.promoSection}>
              <View style={styles.promoToggleRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Tag color={C.primary} size={16} />
                  <Text style={styles.promoToggleText}>Have a promo code? Apply it directly at Stripe Checkout.</Text>
                </View>
              </View>
            </View>

            {/* Notification Status */}
            {restoreStatus ? (
              <View style={styles.restoreStatusBanner}>
                <Text style={styles.restoreStatusText}>{restoreStatus}</Text>
              </View>
            ) : null}

            {/* Dynamic Payment Method Selector (renders when >1 gateway is enabled in /admin) */}
            <PaymentGatewaySelector
              gateways={gateways}
              selectedGateway={selectedGateway}
              onSelect={setSelectedGateway}
            />

            {/* Main Action-Oriented CTA */}
            <TouchableOpacity
              style={[styles.mainCtaBtn, checkoutLoading && styles.disabledCtaBtn]}
              onPress={handleCheckout}
              disabled={checkoutLoading}
              activeOpacity={0.85}
            >
              {checkoutLoading ? (
                <ActivityIndicator color="#0E100F" size="small" />
              ) : (
                <View style={styles.ctaBtnContent}>
                  <Text style={styles.mainCtaText}>
                    {selectedPlan === 'pro' ? contextConfig.ctaText : 'Start Starter Plan — Risk Free'}
                  </Text>
                  <ChevronRight color="#0E100F" size={20} />
                </View>
              )}
            </TouchableOpacity>

            {/* Reassurance Guarantee Line */}
            <View style={styles.guaranteeSubRow}>
              <ShieldCheck color={C.green} size={14} />
              <Text style={styles.guaranteeSubText}>
                14-Day Money-Back Guarantee · Cancel Anytime in 1-Click
              </Text>
            </View>

            {/* Secondary Options */}
            <View style={styles.secondaryActionsRow}>
              <TouchableOpacity onPress={onClose} activeOpacity={0.7}>
                <Text style={styles.freeOptionText}>Keep using Free Plan</Text>
              </TouchableOpacity>

              <Text style={styles.dotSeparator}>·</Text>

              <TouchableOpacity onPress={handleRestorePurchase} disabled={restoring} activeOpacity={0.7}>
                <Text style={styles.restoreOptionText}>
                  {restoring ? 'Restoring...' : 'Restore purchase'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.securityBadgeRow}>
              <ShieldCheck color={C.green} size={13} />
              <Text style={styles.securityBadgeText}>
                Stripe SSL Encrypted Checkout · Instant Tool Activation
              </Text>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function BenefitRow({ text, bold }: { text: string; bold?: boolean }) {
  const isWhatsApp = text.toLowerCase().includes('whatsapp') || text.toLowerCase().includes('quote') || text.toLowerCase().includes('invoice');
  return (
    <View style={styles.benefitRow}>
      <View style={[styles.checkCircle, bold && styles.checkCircleBold, isWhatsApp && { backgroundColor: '#25D366' }]}>
        <Check color="#FFFFFF" size={11} strokeWidth={3} />
      </View>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <Text style={[styles.benefitText, bold && styles.benefitTextBold]}>
          {text}
        </Text>
        {isWhatsApp && !text.toLowerCase().includes('kerf') && (
          <View style={{ backgroundColor: 'rgba(37,211,102,0.15)', borderColor: 'rgba(37,211,102,0.4)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 1 }}>
            <Text style={{ color: '#25D366', fontSize: 10, fontWeight: '700' }}>WhatsApp</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 7, 12, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  modalCard: {
    backgroundColor: C.bg,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    width: '100%',
    maxWidth: 480,
    maxHeight: '92%',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 20,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.5,
    shadowRadius: 24,
    elevation: 12,
  },
  modalCardDesktop: {
    maxWidth: 540,
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    zIndex: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    paddingBottom: 10,
  },

  /* Hero Artwork */
  heroContainer: {
    width: '100%',
    height: 180,
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: C.border,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroBadge: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(11, 13, 20, 0.88)',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.borderPrimary,
  },
  heroBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: C.text,
    letterSpacing: 1,
  },

  /* Title Section */
  titleSection: {
    alignItems: 'center',
    marginBottom: 16,
  },
  mainTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: C.text,
    textAlign: 'center',
    lineHeight: 30,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: C.sub,
    textAlign: 'center',
    lineHeight: 20,
  },
  impactPill: {
    alignSelf: 'center',
    backgroundColor: 'rgba(254, 119, 51, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(254, 119, 51, 0.35)',
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 16,
    marginTop: 10,
  },
  impactPillText: {
    color: '#FE7733',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  /* 10x ROI Comparison Card */
  roiCard: {
    backgroundColor: '#161922',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(177, 250, 99, 0.35)',
    padding: 14,
    marginBottom: 16,
    ...Platform.select({
      web: {
        boxShadow: '0 4px 20px rgba(177, 250, 99, 0.08)',
      } as any,
    }),
  },
  roiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    paddingBottom: 8,
  },
  roiHeaderText: {
    color: '#B1FA63',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  roiBody: {
    gap: 6,
    marginBottom: 10,
  },
  roiRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  roiWithoutText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  roiWithText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
  },
  roiFooter: {
    backgroundColor: 'rgba(177, 250, 99, 0.08)',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: 'rgba(177, 250, 99, 0.2)',
  },
  roiFooterText: {
    color: '#CBD5E1',
    fontSize: 11,
    textAlign: 'center',
    fontWeight: '600',
  },

  /* Cycle Toggle */
  cycleToggleWrap: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderRadius: 14,
    padding: 3,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 16,
  },
  cycleBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  activeCycleBtn: {
    backgroundColor: C.primary,
  },
  cycleBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: C.sub,
    letterSpacing: 0.8,
  },
  activeCycleText: {
    color: '#FFFFFF',
  },
  annualLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  saveBadge: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 6,
  },
  saveBadgeText: {
    color: C.primary,
    fontSize: 9,
    fontWeight: '900',
  },

  /* Plans */
  plansContainer: {
    gap: 12,
    marginBottom: 18,
  },
  planCard: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: C.border,
    padding: 16,
  },
  proPlanCard: {
    backgroundColor: C.surface2,
    borderColor: C.primary,
  },
  selectedPlanCard: {
    borderColor: C.primary,
    backgroundColor: '#1E1410',
  },
  popularRibbon: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#B1FA63',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    marginBottom: 10,
  },
  popularRibbonText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#09090B',
    letterSpacing: 0.6,
  },
  planCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  planTitlePro: {
    fontSize: 18,
    fontWeight: '900',
    color: C.primary,
  },
  planTitleStarter: {
    fontSize: 18,
    fontWeight: '900',
    color: C.text,
  },
  planSubtext: {
    fontSize: 12,
    color: C.sub,
    marginTop: 2,
  },
  priceNumber: {
    fontSize: 26,
    fontWeight: '900',
    color: C.text,
  },
  priceNumberStarter: {
    fontSize: 26,
    fontWeight: '900',
    color: C.text,
  },
  pricePeriod: {
    fontSize: 11,
    color: C.sub,
  },

  benefitList: {
    gap: 8,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: C.green,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkCircleBold: {
    backgroundColor: C.primary,
  },
  benefitText: {
    fontSize: 13,
    color: C.sub,
    flex: 1,
  },
  benefitTextBold: {
    fontSize: 13,
    fontWeight: '700',
    color: C.text,
    flex: 1,
  },

  /* Social Proof Box */
  socialProofBox: {
    backgroundColor: '#191C26',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    padding: 14,
    marginBottom: 16,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  starsRating: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '900',
  },
  starsSub: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '500',
  },
  testimonialQuote: {
    color: '#FAFAFA',
    fontSize: 12,
    lineHeight: 18,
    fontStyle: 'italic',
    marginBottom: 6,
  },
  testimonialAuthor: {
    color: '#FE7733',
    fontSize: 11,
    fontWeight: '700',
  },

  starterPlanCard: {
    opacity: 0.85,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },

  guaranteeSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 12,
  },
  guaranteeSubText: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '700',
  },

  /* Promo Section */
  promoSection: {
    backgroundColor: C.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 12,
    marginBottom: 14,
    width: '100%',
  },
  promoToggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  promoToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: C.text,
  },
  promoActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: C.primary,
  },
  promoForm: {
    marginTop: 10,
  },
  promoInput: {
    flex: 1,
    height: 42,
    backgroundColor: C.surface2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 12,
    color: C.text,
    fontSize: 13,
    fontWeight: '700',
  },
  promoApplyBtn: {
    height: 42,
    backgroundColor: C.primary,
    paddingHorizontal: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  promoApplyBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  promoStatusText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
  },
  promoSuccess: {
    color: C.green,
  },
  promoError: {
    color: '#EF4444',
  },

  restoreStatusBanner: {
    backgroundColor: C.surface,
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
    width: '100%',
  },
  restoreStatusText: {
    fontSize: 12,
    color: C.text,
    textAlign: 'center',
    fontWeight: '600',
  },

  /* Main CTA */
  mainCtaBtn: {
    width: '100%',
    height: 54,
    backgroundColor: C.primary,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
    shadowColor: C.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  disabledCtaBtn: {
    opacity: 0.7,
  },
  ctaBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mainCtaText: {
    color: '#0E100F',
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 0.4,
  },

  secondaryActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 10,
  },
  freeOptionText: {
    fontSize: 13,
    fontWeight: '700',
    color: C.sub,
    textDecorationLine: 'underline',
  },
  restoreOptionText: {
    fontSize: 13,
    fontWeight: '700',
    color: C.dim,
  },
  dotSeparator: {
    color: C.dim,
    fontSize: 14,
  },

  securityBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    justifyContent: 'center',
  },
  securityBadgeText: {
    fontSize: 10,
    color: C.dim,
  },
});

