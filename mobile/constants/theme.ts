// "Evergreen and Apricot": deep green, warm apricot and cream. Chosen to stand apart from
// the blue, black and white most social apps use. Every text pairing passes WCAG AA (4.5:1);
// contrast ratios are noted beside each color.
export const colors = {
  bg: '#FBF7F0', // cream
  card: '#FFFFFF',
  text: '#1B2A23', // 14.0 on cream
  muted: '#5E6B63', // 5.2 on cream, 5.6 on white
  border: '#E8E1D4',
  primary: '#1F4D3A', // evergreen, 9.0 on cream
  primaryText: '#FFFFFF', // 9.6 on evergreen
  accent: '#F2994A', // apricot: fills and highlights, never small text on light backgrounds
  accentText: '#3A2410', // 6.6 on apricot
  accentSoft: '#FDEBD9',
  tabBar: '#1F4D3A',
  tabActive: '#FFB877', // 5.7 on evergreen
  tabInactive: '#B8CBBF', // 5.7 on evergreen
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

export const space = (n: number) => n * 4;
export const radius = 14;
