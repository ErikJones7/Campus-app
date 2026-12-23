import { Stack, useLocalSearchParams } from 'expo-router';
import { GroupPage, type PageTab } from '@/components/GroupPage';

export default function GroupScreen() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: PageTab }>();
  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <GroupPage key={`${id}-${tab ?? ''}`} groupId={id} tab={tab} />
    </>
  );
}
