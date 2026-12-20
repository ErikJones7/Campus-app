// Drop-in replacements for React Native's Text and TextInput that apply the app's fonts.
// A style's fontSize and fontWeight pick the face: 20px and up uses the heading face
// (Familjen Grotesk), everything else the text face (Figtree). Screens keep writing plain
// fontWeight values; this maps them to the bundled font files.
import type { ComponentProps } from 'react';
import {
  Platform,
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { colors, fonts } from '@/constants/theme';

function weightOf(w: TextStyle['fontWeight']): 400 | 500 | 600 | 700 {
  const n = w === 'bold' ? 700 : w === 'normal' || w == null ? 400 : Number(w);
  if (n >= 700) return 700;
  if (n >= 600) return 600;
  if (n >= 500) return 500;
  return 400;
}

export function withFont(style: TextProps['style'], base?: TextStyle): TextStyle {
  const flat = (StyleSheet.flatten([base, style]) ?? {}) as TextStyle;
  if (flat.fontFamily) return flat;
  const size = flat.fontSize ?? 16;
  const face = size >= 20 ? fonts.display : fonts.text;
  const family = face[weightOf(flat.fontWeight)];
  // Native platforms pick the weight from the family name; a fontWeight on top can make
  // Android fall back to the system font.
  return Platform.OS === 'web' ? { ...flat, fontFamily: family } : { ...flat, fontFamily: family, fontWeight: undefined };
}

// React 19 passes ref as an ordinary prop, so it flows through with the rest.
export function Text({ style, ...props }: ComponentProps<typeof RNText>) {
  return <RNText {...props} style={withFont(style, { color: colors.text, fontSize: 16 })} />;
}

export function TextInput({ style, ...props }: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput {...props} style={withFont(style as TextProps['style'])} />;
}
