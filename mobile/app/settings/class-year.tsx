import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Text } from '@/components/Text';
import { Button, ErrorText, Field, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { goBack } from '@/lib/nav';

// Ambassadors correct a student's class year (it controls the private graduating-class page).
export default function ClassYear() {
  const { id, year: current } = useLocalSearchParams<{ id: string; year: string }>();
  const [year, setYear] = useState(current ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const y = Number(year);
    if (!y || y < 1990 || y > 2100) return setError('Class year should look like 2028.');
    setBusy(true);
    const { error } = await supabase.rpc('mod_set_class_year', { p_user: id, p_year: y });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    goBack();
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }}>
      <Text style={[styles.body, { color: colors.muted, marginBottom: space(4) }]}>The change is logged. The student moves to the other graduating-class page right away.</Text>
      <Field label="Class year" value={year} onChangeText={(t) => setYear(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={4} autoFocus />
      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={save} loading={busy} />
    </ScrollView>
  );
}
