import { Platform } from 'react-native';

/**
 * Google Play Option A (Companion App) helper.
 * On Android, digital subscriptions and AI credit packs are NOT sold directly
 * inside the app — users sign in to sync their existing 0Machine account tier.
 */
export function isAndroidCompanionMode(platformOS: string = Platform.OS): boolean {
  return platformOS === 'android';
}

export const COMPANION_COPY = {
  planSyncNote: 'Your 0Machine plan and AI credits sync automatically with your account.',
  lockedFeatureNote:
    'This feature unlocks automatically when your 0Machine account has an active Starter or Pro plan.',
  laserAiNote:
    'LaserAI Studio unlocks automatically on Pro accounts or accounts with AI credits.',
  refreshLabel: 'Refresh Account Status',
} as const;
