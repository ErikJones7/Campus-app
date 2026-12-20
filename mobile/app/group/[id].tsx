import { Stack, useLocalSearchParams } from 'expo-router';
import { GroupPage } from '@/components/GroupPage';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <GroupPage groupId={id} />
    </>
  );
}
