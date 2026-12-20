import { View } from 'react-native';
import { GroupDirectory } from '@/components/GroupDirectory';
import { styles } from '@/components/ui';

export default function Clubs() {
  return (
    <View style={styles.screen}>
      <GroupDirectory kind="club" />
    </View>
  );
}
