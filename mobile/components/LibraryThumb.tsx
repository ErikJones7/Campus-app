import { Image } from 'expo-image';
import { colors } from '@/constants/theme';
import { useLatestPhoto } from '@/lib/media';
import { Icon, icons } from './ui';

// The newest photo in your camera roll, shown on add-photo buttons once you've allowed access.
// Before that (or where the library can't be read) it's the plain photo icon.
export function LibraryThumb({ size = 24, color = colors.primary }: { size?: number; color?: string }) {
  const { uri } = useLatestPhoto();
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size * 0.25, borderWidth: 1.5, borderColor: color }} contentFit="cover" accessibilityIgnoresInvertColors />;
  return <Icon name={icons.photo} size={size} color={color} />;
}
