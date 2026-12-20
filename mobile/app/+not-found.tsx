import { Link, Stack } from 'expo-router';
import { View } from 'react-native';
import { Empty, styles } from '@/components/ui';
import { colors } from '@/constants/theme';

export default function NotFound() {
  return (
    <View style={[styles.screen, { alignItems: 'center' }]}>
      <Stack.Screen options={{ title: 'Not found' }} />
      <Empty title="This page doesn't exist" />
      <Link href="/" style={{ color: colors.primary }}>Go home</Link>
    </View>
  );
}
