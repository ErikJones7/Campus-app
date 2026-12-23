import { useState } from 'react';
import { View } from 'react-native';
import { GroupDirectory } from '@/components/GroupDirectory';
import { Text } from '@/components/Text';
import { Segmented, styles } from '@/components/ui';
import { space } from '@/constants/theme';

type Seg = 'all' | 'mine';

export default function Classes() {
  const [seg, setSeg] = useState<Seg>('mine');
  return (
    <View style={[styles.screen, { paddingTop: space(2) }]}>
      <Segmented<Seg>
        options={[
          { key: 'mine', label: 'My courses' },
          { key: 'all', label: 'All courses' },
        ]}
        value={seg}
        onChange={setSeg}
      />
      <GroupDirectory
        key={seg}
        kind="class"
        only={seg}
        onSeeAll={() => setSeg('all')}
        header={seg === 'all' ? <Text style={[styles.muted, { paddingHorizontal: space(4), paddingTop: space(2) }]}>Join your courses to share notes and ask classmates questions.</Text> : undefined}
      />
    </View>
  );
}
