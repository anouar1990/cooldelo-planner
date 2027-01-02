import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlusSquare, Share, X } from 'lucide-react-native';
import { useLanguage } from '../context/LanguageContext';
import {
  dismissIosInstallPrompt,
  evaluateIosInstallPrompt,
  type IosBrowserKind,
} from '../lib/iosInstallPrompt';

interface IosInstallBannerProps {
  userId: string | null | undefined;
  hidden?: boolean;
}

const SHOW_DELAY_MS = 1200;

export const IosInstallBanner: React.FC<IosInstallBannerProps> = ({ userId, hidden = false }) => {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();

  const evaluatedUserRef = useRef<string | null>(null);
  const [eligible, setEligible] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [browser, setBrowser] = useState<IosBrowserKind>('safari');
  const [reduceMotion, setReduceMotion] = useState(false);

  const translateY = useRef(new Animated.Value(-24)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          setReduceMotion(true);
        }
      } catch {}
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const uid = (userId || '').trim();
    if (!uid) {
      evaluatedUserRef.current = null;
      setEligible(false);
      setMounted(false);
      setExpanded(false);
      return;
    }

    if (evaluatedUserRef.current === uid) return;
    evaluatedUserRef.current = uid;

    const decision = evaluateIosInstallPrompt(uid);
    setBrowser(decision.browser);
    setEligible(decision.shouldShow);
  }, [userId]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !eligible || hidden) {
      return;
    }

    const timer = setTimeout(() => {
      setMounted(true);
      if (reduceMotion) {
        translateY.setValue(0);
        opacity.setValue(1);
        return;
      }
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: 0,
          duration: 280,
          useNativeDriver: false,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 260,
          useNativeDriver: false,
        }),
      ]).start();
    }, SHOW_DELAY_MS);

    return () => clearTimeout(timer);
  }, [eligible, hidden, opacity, reduceMotion, translateY]);

  if (Platform.OS !== 'web' || !userId || !eligible || !mounted || hidden) {
    return null;
  }

  const handleDismiss = () => {
    dismissIosInstallPrompt(userId);
    if (reduceMotion) {
      setEligible(false);
      setMounted(false);
      setExpanded(false);
      return;
    }
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -24,
        duration: 180,
        useNativeDriver: false,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: false,
      }),
    ]).start(() => {
      setEligible(false);
      setMounted(false);
      setExpanded(false);
    });
  };

  const step1Text =
    browser === 'chrome' ? t('ios_install_step1_chrome') : t('ios_install_step1_safari');

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          top: Math.max(insets.top, 12) + 8,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.card,
          {
            opacity,
            transform: [{ translateY }],
          },
        ]}
      >
        <View style={styles.topRow}>
          <Image
            source={{ uri: '/apple-icon.png?v=2' }}
            style={styles.icon}
            resizeMode="cover"
            accessibilityLabel="0Machine app icon"
          />

          <View style={styles.textBlock}>
            <Text style={styles.title} numberOfLines={1}>
              {t('ios_install_title')}
            </Text>
            <Text style={styles.subtitle} numberOfLines={2}>
              {t('ios_install_subtitle')}
            </Text>
          </View>

          <View style={styles.actions}>
            {!expanded && (
              <TouchableOpacity
                onPress={() => setExpanded(true)}
                activeOpacity={0.82}
                style={styles.addBtn}
                accessibilityRole="button"
                accessibilityLabel={t('ios_install_cta')}
              >
                <Text style={styles.addBtnText}>{t('ios_install_cta')}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={handleDismiss}
              activeOpacity={0.75}
              style={styles.closeBtn}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={t('btn_cancel')}
            >
              <X size={16} color="#A1A1AA" />
            </TouchableOpacity>
          </View>
        </View>

        {expanded && (
          <View style={styles.guideBox}>
            <View style={styles.stepRow}>
              <View style={styles.stepIconWrap}>
                <Share size={15} color="#FE7733" />
              </View>
              <Text style={styles.stepText}>
                <Text style={styles.stepNum}>1. </Text>
                {step1Text}
              </Text>
            </View>

            <View style={styles.stepRow}>
              <View style={styles.stepIconWrap}>
                <PlusSquare size={15} color="#B1FA63" />
              </View>
              <Text style={styles.stepText}>
                <Text style={styles.stepNum}>2. </Text>
                {t('ios_install_step2')}
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleDismiss}
              activeOpacity={0.85}
              style={styles.doneBtn}
              accessibilityRole="button"
              accessibilityLabel={t('ios_install_done')}
            >
              <Text style={styles.doneBtnText}>{t('ios_install_done')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
    zIndex: 9999,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: 'rgba(19, 19, 22, 0.96)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.48,
    shadowRadius: 28,
    elevation: 16,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
      } as any,
    }),
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#0F1117',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  textBlock: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FAFAFA',
    letterSpacing: -0.2,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 16,
    color: '#A1A1AA',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addBtn: {
    backgroundColor: '#FE7733',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtnText: {
    color: '#09090B',
    fontSize: 12,
    fontWeight: '800',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  guideBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 10,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
    color: '#E4E4E7',
  },
  stepNum: {
    fontWeight: '700',
    color: '#FAFAFA',
  },
  doneBtn: {
    marginTop: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: {
    color: '#FAFAFA',
    fontSize: 12.5,
    fontWeight: '700',
  },
});
