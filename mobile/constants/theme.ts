// "Evergreen and Apricot": deep green, warm apricot and cream. Chosen to stand apart from
// the blue, black and white most social apps use. Every text pairing passes WCAG AA (4.5:1);
// contrast ratios are noted beside each color.
//
// Roles (UI revamp): cream is the ground, white is for surfaces that hold input or a
// featured item, evergreen carries structure, and apricot marks the one main action or the
// selected thing on a screen. Icons are one color.
export const colors = {
  bg: '#FBF7F0', // cream
  card: '#FFFFFF',
  text: '#1B2A23', // 14.0 on cream
  muted: '#5E6B63', // 5.2 on cream, 5.6 on white
  border: '#E8E1D4',
  line: '#EAE3D6', // hairline between rows
  primary: '#1F4D3A', // evergreen, 9.0 on cream
  primaryText: '#FFFFFF', // 9.6 on evergreen
  primarySoft: '#E6EFE9',
  accent: '#F2994A', // apricot: fills and highlights, never small text on light backgrounds
  accentText: '#3A2410', // 6.6 on apricot
  accentSoft: '#FDEBD9',
  accentInk: '#9A4A0C', // apricot as text: 5.6 on cream
  tabBar: '#1F4D3A',
  tabActive: '#FFB877', // 5.7 on evergreen
  tabInactive: '#B8CBBF', // 5.7 on evergreen
  onPrimaryMuted: '#B8CBBF', // 5.7 on evergreen
  danger: '#B3261E',
  warning: '#9A5B00', // 5.1 on cream
  success: '#2E7D32',
  chip: '#E6EFE9',
  win: '#2E7D32',
  loss: '#B3261E',
};

// Profile accent choices (all 4.5:1 or better with white text).
export const accents = {
  evergreen: '#1F4D3A',
  apricot: '#B85A12',
  sky: '#2F6FAE',
  plum: '#6B3E75',
  rose: '#B4475E',
  gold: '#8A6500',
  teal: '#16706A',
  slate: '#4A5568',
} as const;
export type AccentName = keyof typeof accents;

// Spacing: multiples of 4 (4, 8, 12, 16, 24, 32, 48, 64).
export const space = (n: number) => n * 4;
// One radius for controls and surfaces, a larger one for sheets and featured blocks.
export const radius = 12;
export const radiusLarge = 20;
// Smallest comfortable tap target (Apple and Android guidance).
export const tap = 44;

// Type: Familjen Grotesk for headings (20px and up), Figtree for everything else.
// Applied automatically by components/Text.tsx from each style's size and weight.
export const fonts = {
  display: {
    400: 'FamiljenGrotesk_400Regular',
    500: 'FamiljenGrotesk_500Medium',
    600: 'FamiljenGrotesk_600SemiBold',
    700: 'FamiljenGrotesk_700Bold',
  },
  text: {
    400: 'Figtree_400Regular',
    500: 'Figtree_500Medium',
    600: 'Figtree_600SemiBold',
    700: 'Figtree_700Bold',
  },
} as const;

// One size per role. Sentence case everywhere; no tracked capitals.
export const T = {
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const, color: colors.text },
  heading: { fontSize: 22, lineHeight: 28, fontWeight: '600' as const, color: colors.text },
  section: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 16, lineHeight: 23, color: colors.text },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const, color: colors.text },
  small: { fontSize: 14, lineHeight: 20, color: colors.muted },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500' as const, color: colors.muted },
  score: { fontSize: 22, lineHeight: 26, fontWeight: '700' as const, fontVariant: ['tabular-nums' as const] },
};
