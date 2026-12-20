import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { Icon, icons, styles } from '@/components/ui';
import { colors, space, type Appearance } from '@/constants/theme';
import { useAppearance } from '@/lib/appearance';

const OPTIONS: { value: Appearance; label: string; hint: string }[] = [
  { value: 'system', label: 'Match my phone', hint: 'Switches with your phone’s light or dark setting.' },
  { value: 'light', label: 'Light', hint: 'Always light.' },
  { value: 'dark', label: 'Dark', hint: 'Always dark.' },
];

export default function AppearanceScreen() {
  const { appearance, setAppearance } = useAppearance();
  function choose(a: Appearance) {
    setAppearance(a);
    // The app redraws in the new colors; come back to this screen afterward.
    setTimeout(() => router.navigate('/settings/appearance'), 0);
  }
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingVertical: space(4) }}>
      <View accessibilityRole="radiogroup" style={{ borderTopWidth: 1, borderColor: colors.line }}>
        {OPTIONS.map((o) => {
          const selected = o.value === appearance;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              accessibilityHint={o.hint}
              onPress={() => choose(o.value)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: space(4), paddingVertical: space(3), borderBottomWidth: 1, borderColor: colors.line, backgroundColor: pressed ? colors.surface : colors.bg })}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, color: colors.text, fontWeight: selected ? '600' : '400' }}>{o.label}</Text>
                <Text style={{ fontSize: 14, color: colors.muted, marginTop: 2 }}>{o.hint}</Text>
              </View>
              {selected ? <Icon name={icons.check} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
