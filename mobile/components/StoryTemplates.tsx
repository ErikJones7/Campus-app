import { View, type ViewStyle } from 'react-native';
import { Text } from '@/components/Text';
import { fonts } from '@/constants/theme';

// Story backgrounds students can start from instead of a photo. One set per kind of page
// (sports, clubs, classes, graduating class), shared by every page of that kind.
// Drawn with plain shapes so they look sharp at any size and cost no storage.

export type TemplateCategory = 'sports' | 'clubs' | 'classes' | 'year' | 'personal';
export type TemplateDef = { id: string; category: TemplateCategory; label: string; headline: string };

export const TEMPLATE_CATEGORIES: { key: TemplateCategory; label: string }[] = [
  { key: 'sports', label: 'Sports' },
  { key: 'clubs', label: 'Clubs' },
  { key: 'classes', label: 'Classes' },
  { key: 'year', label: 'Class year' },
  { key: 'personal', label: 'Just me' },
];

export const TEMPLATES: TemplateDef[] = [
  { id: 'sports-1', category: 'sports', label: 'Game day', headline: 'GAME DAY' },
  { id: 'sports-2', category: 'sports', label: 'Final score', headline: 'FINAL' },
  { id: 'sports-3', category: 'sports', label: 'We won', headline: 'WIN' },
  { id: 'sports-4', category: 'sports', label: 'Pack the stands', headline: 'PACK THE STANDS' },
  { id: 'sports-5', category: 'sports', label: 'Practice', headline: 'PRACTICE' },
  { id: 'sports-6', category: 'sports', label: 'Senior night', headline: 'SENIOR NIGHT' },
  { id: 'clubs-1', category: 'clubs', label: 'Meeting today', headline: 'Meeting today' },
  { id: 'clubs-2', category: 'clubs', label: 'Event', headline: 'You’re invited' },
  { id: 'clubs-3', category: 'clubs', label: 'New members', headline: 'Now recruiting' },
  { id: 'clubs-4', category: 'clubs', label: 'Shout-out', headline: 'Shout-out' },
  { id: 'clubs-5', category: 'clubs', label: 'Reminder', headline: 'Don’t forget' },
  { id: 'clubs-6', category: 'clubs', label: 'Results', headline: 'We did it' },
  { id: 'classes-1', category: 'classes', label: 'Test tomorrow', headline: 'Test tomorrow' },
  { id: 'classes-2', category: 'classes', label: 'Study group', headline: 'Study group' },
  { id: 'classes-3', category: 'classes', label: 'Notes posted', headline: 'Notes are up' },
  { id: 'classes-4', category: 'classes', label: 'Due today', headline: 'Due today' },
  { id: 'classes-5', category: 'classes', label: 'Question', headline: 'Quick question' },
  { id: 'classes-6', category: 'classes', label: 'Done', headline: 'Survived it' },
  { id: 'year-1', category: 'year', label: 'Class of', headline: 'CLASS OF' },
  { id: 'year-2', category: 'year', label: 'Countdown', headline: 'Days to go' },
  { id: 'year-3', category: 'year', label: 'Class event', headline: 'Class event' },
  { id: 'year-4', category: 'year', label: 'Vote', headline: 'Vote today' },
  { id: 'year-5', category: 'year', label: 'Memories', headline: 'Memories' },
  { id: 'year-6', category: 'year', label: 'Class shirt', headline: 'Merch drop' },
  { id: 'personal-1', category: 'personal', label: 'Sunset', headline: '' },
  { id: 'personal-2', category: 'personal', label: 'Cream', headline: '' },
  { id: 'personal-3', category: 'personal', label: 'Night', headline: '' },
  { id: 'personal-4', category: 'personal', label: 'Mint', headline: '' },
  { id: 'personal-5', category: 'personal', label: 'Apricot', headline: '' },
  { id: 'personal-6', category: 'personal', label: 'Plum', headline: '' },
];

// Stories save a template with 10 added to its number ("sports-11") when its words were turned into
// text the student can edit. The background is the same; the words come from the story's own text.
const isPlain = (id: string) => Number(id.split('-')[1]) > 10;
export const plainTemplate = (id: string) => (isPlain(id) ? id : `${id.split('-')[0]}-${Number(id.split('-')[1]) + 10}`);

export function templateById(id: string | null | undefined) {
  if (!id) return null;
  const key = isPlain(id) ? `${id.split('-')[0]}-${Number(id.split('-')[1]) - 10}` : id;
  return TEMPLATES.find((t) => t.id === key) ?? null;
}

export function categoryForKind(kind: string | null | undefined): TemplateCategory {
  if (kind === 'team') return 'sports';
  if (kind === 'club') return 'clubs';
  if (kind === 'class') return 'classes';
  if (kind === 'year') return 'year';
  return 'personal';
}

const PALETTES: Record<TemplateCategory, { bg: string; ink: string; accent: string; soft: string }[]> = {
  sports: [
    { bg: '#1F4D3A', ink: '#FFFFFF', accent: '#F2994A', soft: '#2E6B52' },
    { bg: '#0F1A15', ink: '#FFFFFF', accent: '#8CCFAA', soft: '#1F2E27' },
    { bg: '#F2994A', ink: '#1A1208', accent: '#1F4D3A', soft: '#F6B47A' },
    { bg: '#16324F', ink: '#FFFFFF', accent: '#F2C14E', soft: '#1F456B' },
    { bg: '#ECE7DC', ink: '#1F4D3A', accent: '#F2994A', soft: '#DCD4C3' },
    { bg: '#3B1F4D', ink: '#FFFFFF', accent: '#F2994A', soft: '#53306B' },
  ],
  clubs: [
    { bg: '#F7F1E6', ink: '#1F4D3A', accent: '#F2994A', soft: '#EADFCB' },
    { bg: '#1F4D3A', ink: '#FFF6EA', accent: '#F6B47A', soft: '#2B6049' },
    { bg: '#FCE3CC', ink: '#5A2E0E', accent: '#1F4D3A', soft: '#F8CFA8' },
    { bg: '#E3F1EA', ink: '#163828', accent: '#F2994A', soft: '#CBE6D8' },
    { bg: '#2B2A4C', ink: '#FFFFFF', accent: '#8CCFAA', soft: '#3A3963' },
    { bg: '#F2994A', ink: '#FFFFFF', accent: '#1F4D3A', soft: '#F4A964' },
  ],
  classes: [
    { bg: '#FBFAF6', ink: '#1C2420', accent: '#1F4D3A', soft: '#E9EEF0' },
    { bg: '#E8EEF6', ink: '#1A2A40', accent: '#F2994A', soft: '#D3DFEE' },
    { bg: '#1C2420', ink: '#F4F1EA', accent: '#8CCFAA', soft: '#2A3530' },
    { bg: '#FFF4D6', ink: '#3D2E00', accent: '#D9480F', soft: '#FFE8A8' },
    { bg: '#E3F1EA', ink: '#163828', accent: '#1F4D3A', soft: '#CBE6D8' },
    { bg: '#F2994A', ink: '#1A1208', accent: '#FFFFFF', soft: '#F4A964' },
  ],
  year: [
    { bg: '#1F4D3A', ink: '#FFFFFF', accent: '#F2C14E', soft: '#2B6049' },
    { bg: '#0F1A15', ink: '#F2994A', accent: '#FFFFFF', soft: '#1F2E27' },
    { bg: '#FCE3CC', ink: '#1F4D3A', accent: '#F2994A', soft: '#F8CFA8' },
    { bg: '#16324F', ink: '#FFFFFF', accent: '#8CCFAA', soft: '#1F456B' },
    { bg: '#F7F1E6', ink: '#3B1F4D', accent: '#F2994A', soft: '#EADFCB' },
    { bg: '#F2994A', ink: '#FFFFFF', accent: '#1F4D3A', soft: '#F4A964' },
  ],
  personal: [
    { bg: '#F2994A', ink: '#FFFFFF', accent: '#E0663A', soft: '#F6B47A' },
    { bg: '#F7F1E6', ink: '#1C2420', accent: '#EADFCB', soft: '#EFE6D6' },
    { bg: '#0F1A15', ink: '#FFFFFF', accent: '#1F4D3A', soft: '#16241D' },
    { bg: '#CBE6D8', ink: '#163828', accent: '#8CCFAA', soft: '#B7DCC8' },
    { bg: '#FCE3CC', ink: '#5A2E0E', accent: '#F6B47A', soft: '#F8CFA8' },
    { bg: '#3B1F4D', ink: '#FFFFFF', accent: '#53306B', soft: '#472659' },
  ],
};

// The template's own text color, so new text starts readable on it.
export function templateInk(id: string): string {
  const t = templateById(id) ?? TEMPLATES[0];
  const p = PALETTES[t.category][Number(t.id.split('-')[1]) - 1] ?? PALETTES.sports[0];
  return p.ink;
}

// The template's words as separate pieces of text, ready to change, move or delete.
export function templateTexts(id: string, name?: string | null): { text: string; color: string; size: number; y: number; font: 'grotesk' | 'figtree' }[] {
  const t = templateById(id);
  if (!t || !t.headline) return [];
  const p = PALETTES[t.category][Number(t.id.split('-')[1]) - 1] ?? PALETTES.sports[0];
  const words = t.headline.split(' ');
  const long = t.headline.length > 10;
  const half = Math.ceil(words.length / 2);
  const text = long && words.length > 1 ? `${words.slice(0, half).join(' ')}\n${words.slice(half).join(' ')}` : t.headline;
  const out: ReturnType<typeof templateTexts> = [{ text, color: p.ink, size: long ? 0.13 : 0.15, y: 0.46, font: 'grotesk' }];
  if (t.id === 'year-1' && name) out.push({ text: name.replace(/^Class of /, ''), color: p.accent, size: 0.24, y: 0.58, font: 'grotesk' });
  else if (name) out.push({ text: name, color: p.ink, size: 0.05, y: long ? 0.58 : 0.54, font: 'figtree' });
  return out;
}

// Draws a template at any width (height is 16:9 tall). `name` is the page or person it's for.
export function TemplateArt({ id, name, width, style }: { id: string; name?: string | null; width: number; style?: ViewStyle }) {
  const t = templateById(id) ?? TEMPLATES[0];
  const n = Number(t.id.split('-')[1]) - 1;
  const p = PALETTES[t.category][n] ?? PALETTES.sports[0];
  const u = width / 100; // 1 unit = 1% of the width
  const h = (width * 16) / 9;
  const head = (size: number, extra?: object) => ({ color: p.ink, fontFamily: fonts.display[700], fontSize: size * u, lineHeight: size * u * 1.05, textAlign: 'center' as const, ...extra });
  const sub = { color: p.ink, opacity: 0.85, fontFamily: fonts.text[600], fontSize: 5 * u, textAlign: 'center' as const, marginTop: 3 * u };

  // Decorative layer: a different composition for each of the six slots.
  const deco = [
    // 1: big circle low right + stripe
    <>
      <View style={{ position: 'absolute', width: 120 * u, height: 120 * u, borderRadius: 60 * u, backgroundColor: p.soft, right: -45 * u, bottom: -20 * u }} />
      <View style={{ position: 'absolute', height: 6 * u, left: 0, right: 0, top: 40 * u, backgroundColor: p.accent }} />
    </>,
    // 2: diagonal band
    <View style={{ position: 'absolute', width: 160 * u, height: 40 * u, backgroundColor: p.soft, left: -30 * u, top: 70 * u, transform: [{ rotate: '-18deg' }] }} />,
    // 3: concentric rings
    <>
      {[90, 70, 50].map((s, i) => (
        <View key={s} style={{ position: 'absolute', width: s * u, height: s * u, borderRadius: (s / 2) * u, borderWidth: 2.5 * u, borderColor: i === 0 ? p.accent : p.soft, left: 50 * u - (s / 2) * u, top: h / 2 - (s / 2) * u }} />
      ))}
    </>,
    // 4: dots grid
    <>
      {Array.from({ length: 30 }).map((_, i) => (
        <View key={i} style={{ position: 'absolute', width: 4 * u, height: 4 * u, borderRadius: 2 * u, backgroundColor: p.soft, left: (8 + (i % 6) * 17) * u, top: (12 + Math.floor(i / 6) * 34) * u }} />
      ))}
    </>,
    // 5: framed card
    <View style={{ position: 'absolute', left: 8 * u, right: 8 * u, top: 8 * u, bottom: 8 * u, borderWidth: 1.5 * u, borderColor: p.accent, borderRadius: 4 * u }} />,
    // 6: half sun top + bars
    <>
      <View style={{ position: 'absolute', width: 140 * u, height: 140 * u, borderRadius: 70 * u, backgroundColor: p.soft, left: -20 * u, top: -90 * u }} />
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ position: 'absolute', height: 3 * u, width: (60 - i * 15) * u, backgroundColor: p.accent, left: 20 * u + i * 7.5 * u, bottom: (22 - i * 6) * u, borderRadius: 2 * u }} />
      ))}
    </>,
  ][n];

  const label = t.category === 'year' && name ? name.replace(/^Class of /, '') : name;

  return (
    <View style={[{ width, height: h, backgroundColor: p.bg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, style]} accessible accessibilityLabel={`${t.label} template`}>
      {deco}
      {t.headline && !isPlain(id) ? (
        <View style={{ paddingHorizontal: 8 * u, alignItems: 'center' }}>
          <Text style={head(t.headline.length > 10 ? 11 : 16)}>{t.headline}</Text>
          {t.category === 'year' && label && n === 0 ? <Text style={head(26, { color: p.accent })}>{label}</Text> : null}
          {name && !(t.category === 'year' && n === 0) ? <Text style={sub}>{name}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}
