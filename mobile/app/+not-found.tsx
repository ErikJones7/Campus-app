import { router, Stack } from 'expo-router';
import { View } from 'react-native';
import { Empty, styles } from '@/components/ui';

export default function NotFound() {
  return (
    <View style={[styles.screen, { alignItems: 'center' }]}>
      <Stack.Screen options={{ title: 'Not found' }} />
      <Empty title="This page doesn't exist" body="The link may be old or mistyped." action={{ label: 'Go to Home', onPress: () => router.replace('/') }} />
    </View>
  );
}
