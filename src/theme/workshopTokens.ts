import type { TextStyle } from 'react-native';

/**
 * Shared dark graphite + laser ember tokens for 0Machine workshop screens.
 * Keeps chrome quiet so calculations, timers, and documents carry the focus.
 */
export const WT = {
  bg: '#09090B',
  surface: '#141416',
  surfaceRaised: '#1C1C1F',
  surfaceActive: '#27272A',
  border: 'rgba(255,255,255,0.08)',
  borderStrong: 'rgba(255,255,255,0.16)',
  text: '#EDEDED',
  sub: '#A1A1A6',
  muted: '#85858B',
  accent: '#FE7733',
  accentInk: '#111113',
  accentSubtle: 'rgba(254,119,51,0.12)',
  positive: '#4CC38A',
  warning: '#E5A93C',
  danger: '#E5484D',
  info: '#60A5FA',
  radius: {
    chip: 6,
    control: 8,
    card: 12,
    modal: 16,
  },
} as const;

export const TABULAR_NUMS: TextStyle = {
  fontVariant: ['tabular-nums'],
};
