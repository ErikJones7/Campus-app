import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Feed } from '@/components/Feed';
import { Card, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { useSession } from '@/lib/session';

export default function SchoolFeed() {
  const { profile, school } = useSession();
  return (
    <View style={styles.screen}>
      <Feed
        emptyTitle="Nothing here yet"
        emptyBody={`Be the first to post to ${school?.name ?? 'your school'}.`}
        header={
          <>
            <View style={{ paddingHorizontal: space(4), paddingBottom: space(3) }}>
              <Text style={{ fontSize: 22, fontWeight: '700', color: colors.text }}>{school?.name}</Text>
              <Text style={styles.muted}>Only verified students at your school can see this feed.</Text>
            </View>
            <Pressable onPress={() => router.push('/compose')} accessibilityRole="button" accessibilityLabel="Write a post">
              <Card style={{ marginHorizontal: space(3), marginBottom: space(3), padding: space(3), flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
                <Avatar path={profile?.avatar_path} name={profile?.display_name} size={36} />
                <Text style={{ color: colors.muted, fontSize: 16 }}>What's happening on campus?</Text>
              </Card>
            </Pressable>
          </>
        }
      />
    </View>
  );
}
