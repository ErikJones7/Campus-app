// "Evergreen and Apricot", social redesign: a clean white (or near-black) base so people and
// their posts carry the screen, evergreen as the brand color, apricot for likes, story rings
// and what's new. Every text pairing passes WCAG AA (4.5:1); see scripts/contrast check.
//
// Light and dark palettes share the same keys. `colors` is one mutable object: applyScheme()
// swaps its values and the app remounts, so every screen picks up the new palette.
export type Palette = {
  bg: string; card: string; surface: string; text: string; muted: string; border: string; line: string;
  primary: string; primaryText: string; primarySoft: string;
  accent: string; accentText: string; accentSoft: string; accentInk: string;
  like: string; repost: string;
  tabBar: string; tabActive: string; tabInactive: string; onPrimaryMuted: string;
  danger: string; warning: string; success: string; chip: string; win: string; loss: string;
  overlay: string;
};

export const light: Palette = {
  bg: '#FFFFFF',
  card: '#FFFFFF',
  surface: '#F4F7F5', // quiet fill for inputs, chips and the bubble row
  text: '#0F1A14',
  muted: '#56635B',
  border: '#DCE3DE',
  line: '#E8EDEA',
  primary: '#1F4D3A', // evergreen
  primaryText: '#FFFFFF',
  primarySoft: '#E6EFE9',
  accent: '#F2994A', // apricot: fills and rings, never small text on white
  accentText: '#3A2410',
  accentSoft: '#FDEBD9',
  accentInk: '#9A4A0C', // apricot as text
  like: '#C2410C',
  repost: '#1E7A4C',
  tabBar: '#FFFFFF',
  tabActive: '#1F4D3A',
  tabInactive: '#56635B',
  onPrimaryMuted: '#B8CBBF',
  danger: '#B3261E',
  warning: '#8A5200',
  success: '#2E7D32',
  chip: '#E6EFE9',
  win: '#2E7D32',
  loss: '#B3261E',
  overlay: 'rgba(0,0,0,0.35)',
};

export const dark: Palette = {
  bg: '#0E1411',
  card: '#151D19',
  surface: '#1A2420',
  text: '#E9F0EB',
  muted: '#9BA9A1',
  border: '#2A3631',
  line: '#212B27',
  primary: '#8CCFAA', // evergreen, lifted for dark backgrounds
  primaryText: '#0B1510',
  primarySoft: '#1C2E25',
  accent: '#F2994A',
  accentText: '#2A1608',
  accentSoft: '#3A2717',
  accentInk: '#FFB877',
  like: '#FF8A65',
  repost: '#7DD3A0',
  tabBar: '#0E1411',
  tabActive: '#8CCFAA',
  tabInactive: '#9BA9A1',
  onPrimaryMuted: '#24493A',
  danger: '#FF8A80',
  warning: '#F0B85A',
  success: '#7BD389',
  chip: '#1C2E25',
  win: '#7BD389',
  loss: '#FF8A80',
  overlay: 'rgba(0,0,0,0.6)',
};

export type Scheme = 'light' | 'dark';
export type Appearance = 'system' | 'light' | 'dark';

export const colors: Palette = { ...light };
export let scheme: Scheme = 'light';

const refreshers: (() => void)[] = [];
// Styles made at module level register here so they follow the palette too.
export function themed<S extends Record<string, object>>(make: () => S): S {
  const obj = make();
  refreshers.push(() => {
    const fresh = make();
    for (const k of Object.keys(fresh)) Object.assign((obj as Record<string, object>)[k], (fresh as Record<string, object>)[k]);
  });
  return obj;
}

export function applyScheme(next: Scheme) {
  scheme = next;
  Object.assign(colors, next === 'dark' ? dark : light);
  refreshers.forEach((r) => r());
}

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
export const T = themed(() => ({
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const, color: colors.text },
  heading: { fontSize: 22, lineHeight: 28, fontWeight: '600' as const, color: colors.text },
  section: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 16, lineHeight: 23, color: colors.text },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const, color: colors.text },
  small: { fontSize: 14, lineHeight: 20, color: colors.muted },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500' as const, color: colors.muted },
  score: { fontSize: 22, lineHeight: 26, fontWeight: '700' as const, fontVariant: ['tabular-nums' as const] },
}));
