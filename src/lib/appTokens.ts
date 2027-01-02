/**
 * Canonical Operate-mode graphite color & spacing tokens for 0Machine app surfaces.
 * Muted text (#94949C) passes WCAG 2.1 AA >= 4.5:1 on all dark surfaces including raised (#232325).
 */
export const APP_COLORS = {
  deepest: '#0F0F10',
  bg: '#141415',
  card: '#19191B',
  raised: '#232325',
  border: 'rgba(237,237,237,0.08)',
  borderStrong: 'rgba(237,237,237,0.14)',
  text: '#EDEDED',
  sub: '#A1A1A6',
  muted: '#94949C',
  accent: '#FE7733',
  accentSoft: 'rgba(254,119,51,0.12)',
  accentBorder: 'rgba(254,119,51,0.36)',
  positive: '#4CC38A',
} as const;
