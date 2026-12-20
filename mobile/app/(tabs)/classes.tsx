import { View } from 'react-native';
import { Text } from '@/components/Text';
import { GroupDirectory } from '@/components/GroupDirectory';
import { styles } from '@/components/ui';
import { space } from '@/constants/theme';

export default function Classes() {
  return (
    <View style={styles.screen}>
      <GroupDirectory
        kind="class"
        header={<Text style={[styles.muted, { paddingHorizontal: space(4), paddingTop: space(2) }]}>Join your classes to share notes and ask classmates questions.</Text>}
      />
    </View>
  );
}
