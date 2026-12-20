import * as Linking from 'expo-linking';
import { ScrollView } from 'react-native';
import { Text } from '@/components/Text';
import { Button, styles } from '@/components/ui';
import { APP_NAME, SUPPORT_EMAIL, WEBSITE_URL } from '@/constants/config';
import { colors, space } from '@/constants/theme';

export default function Contact() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(6) }}>
      <Text style={styles.h1}>Contact {APP_NAME}</Text>
      <Text style={[styles.body, { color: colors.muted, marginTop: space(3), marginBottom: space(6), lineHeight: 22 }]}>
        For safety concerns, appeals, account problems or anything else, email us. We reply within 24 hours. To report a specific post, comment or profile, use the report option on it so moderators see it right away.
      </Text>
      <Button title={`Email ${SUPPORT_EMAIL}`} onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
      <Button title="Visit our website" kind="ghost" onPress={() => Linking.openURL(WEBSITE_URL)} style={{ marginTop: space(3) }} />
      <Text style={[styles.muted, { marginTop: space(10), lineHeight: 18 }]}>
        If someone is in immediate danger, call 911 or campus security. In the US you can call or text 988 for the Suicide and Crisis Lifeline.
      </Text>
    </ScrollView>
  );
}
