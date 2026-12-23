import { BebasNeue_400Regular } from '@expo-google-fonts/bebas-neue';
import { Caveat_700Bold } from '@expo-google-fonts/caveat';
import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display';
import { Pacifico_400Regular } from '@expo-google-fonts/pacifico';
import { SpaceMono_700Bold } from '@expo-google-fonts/space-mono';
import { useFonts } from 'expo-font';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { View, type ViewStyle } from 'react-native';
import { TemplateArt } from '@/components/StoryTemplates';
import { Text } from '@/components/Text';
import { fonts } from '@/constants/theme';

// Text placed on a story. Position is the text's center as a fraction of the story's width and height,
// so it lands in the same spot on every screen size. Size is a fraction of the story's width.
export type Overlay = {
  id: string;
  text: string;
  font: StoryFont;
  color: string;
  bg: boolean; // a solid pill behind the text
  x: number;
  y: number;
  size: number;
  rotation: number; // radians
};

export type StoryFont = 'grotesk' | 'figtree' | 'bebas' | 'serif' | 'hand' | 'script' | 'mono';
export const STORY_FONTS: { key: StoryFont; label: string; family: string }[] = [
  { key: 'grotesk', label: 'Bold', family: fonts.display[700] },
  { key: 'figtree', label: 'Clean', family: fonts.text[600] },
  { key: 'bebas', label: 'Poster', family: 'BebasNeue_400Regular' },
  { key: 'serif', label: 'Serif', family: 'DMSerifDisplay_400Regular' },
  { key: 'hand', label: 'Hand', family: 'Caveat_700Bold' },
  { key: 'script', label: 'Script', family: 'Pacifico_400Regular' },
  { key: 'mono', label: 'Type', family: 'SpaceMono_700Bold' },
];
export const STORY_COLORS: { value: string; name: string }[] = [
  { value: '#FFFFFF', name: 'White' }, { value: '#0B0F0D', name: 'Black' }, { value: '#F2994A', name: 'Orange' }, { value: '#1F4D3A', name: 'Dark green' },
  { value: '#8CCFAA', name: 'Mint' }, { value: '#F2C14E', name: 'Yellow' }, { value: '#E5484D', name: 'Red' }, { value: '#5B8DEF', name: 'Blue' },
  { value: '#C084FC', name: 'Purple' }, { value: '#FCE3CC', name: 'Peach' },
];

// Text wraps at a width tied to its size, so the lines break in the same place while typing,
// on the canvas, after resizing, and once posted. At the starting size it fills 90% of the story.
export const BASE_SIZE = 0.08;
export const wrapWidth = (fontSize: number) => (fontSize * 0.9) / BASE_SIZE;
export const pillPadding = (fontSize: number) => fontSize * 0.4;

export function useStoryFonts() {
  const [loaded, error] = useFonts({ BebasNeue_400Regular, Caveat_700Bold, DMSerifDisplay_400Regular, Pacifico_400Regular, SpaceMono_700Bold });
  return loaded || !!error;
}

export function fontFamily(f: StoryFont) {
  return STORY_FONTS.find((x) => x.key === f)?.family ?? fonts.display[700];
}

// Picks dark or light text for the pill so it stays readable.
export function pillInk(color: string) {
  const c = color.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.6 ? '#0B0F0D' : '#FFFFFF';
}

export function OverlayText({ o, width, height }: { o: Overlay; width: number; height: number }) {
  const fontSize = o.size * width;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: o.x * width - wrapWidth(fontSize) / 2,
        top: o.y * height,
        width: wrapWidth(fontSize),
        alignItems: 'center',
        transform: [{ translateY: '-50%' }, { rotate: `${o.rotation}rad` }],
      }}
    >
      <OverlayLabel o={o} fontSize={fontSize} />
    </View>
  );
}

export function OverlayLabel({ o, fontSize }: { o: Overlay; fontSize: number }) {
  return (
    <View style={o.bg ? { backgroundColor: o.color, borderRadius: fontSize * 0.35, paddingHorizontal: pillPadding(fontSize), paddingVertical: fontSize * 0.15 } : undefined}>
      <Text
        style={{
          color: o.bg ? pillInk(o.color) : o.color,
          fontFamily: fontFamily(o.font),
          fontSize,
          lineHeight: fontSize * 1.2,
          textAlign: 'center',
          textShadowColor: o.bg ? 'transparent' : 'rgba(0,0,0,0.35)',
          textShadowRadius: o.bg ? 0 : 4,
        }}
      >
        {o.text}
      </Text>
    </View>
  );
}

// The story itself, at 9:16: a photo, a video or a template, with its text on top.
export function StoryCanvas({
  width,
  imageUri,
  videoUri,
  posterUri,
  template,
  templateName,
  overlays,
  playing = true,
  muted = false,
  style,
  label,
}: {
  width: number;
  imageUri?: string | null;
  videoUri?: string | null;
  posterUri?: string | null;
  template?: string | null;
  templateName?: string | null;
  overlays: Overlay[];
  playing?: boolean;
  muted?: boolean;
  style?: ViewStyle;
  label?: string;
}) {
  const height = (width * 16) / 9;
  return (
    <View style={[{ width, height, overflow: 'hidden', backgroundColor: '#111' }, style]} accessible={!!label} accessibilityLabel={label}>
      {template ? (
        <TemplateArt id={template} name={templateName} width={width} />
      ) : videoUri ? (
        <StoryVideo uri={videoUri} poster={posterUri} playing={playing} muted={muted} />
      ) : imageUri ? (
        <Image source={{ uri: imageUri }} style={{ width, height }} contentFit="cover" accessibilityIgnoresInvertColors />
      ) : null}
      {overlays.map((o) => (
        <OverlayText key={o.id} o={o} width={width} height={height} />
      ))}
    </View>
  );
}

function StoryVideo({ uri, poster, playing, muted }: { uri: string; poster?: string | null; playing: boolean; muted: boolean }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = muted;
  });
  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);
  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [player, playing]);
  return (
    <View style={{ flex: 1 }}>
      {poster ? <Image source={{ uri: poster }} style={{ position: 'absolute', inset: 0 }} contentFit="cover" /> : null}
      <VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls={false} />
    </View>
  );
}
