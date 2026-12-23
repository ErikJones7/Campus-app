import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { colors, fonts, radius, space } from '@/constants/theme';
import { photoAspect, signedUrls, useSignedUrls } from '@/lib/images';
import { fileSizeLabel } from '@/lib/media';
import type { Post } from '@/lib/types';
import { Icon, icons } from './ui';

// The photo grid, video or file under a post. Photos keep the shape they were cropped to.
export function PostMedia({ post }: { post: Post }) {
  const urls = useSignedUrls('post-images', post.image_paths);
  if (post.video_path) return <PostVideo path={post.video_path} poster={post.video_poster_path ?? null} />;
  if (post.file_path) return <PostFile path={post.file_path} name={post.file_name ?? 'File'} size={post.file_size ?? null} />;
  if (!urls.length) return null;
  const one = urls.length === 1;
  const aspect = photoAspect(post.image_paths[0]);
  return (
    <View style={{ width: '100%', alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', gap: 2, marginTop: space(2.5), borderRadius: radius + 4, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, maxWidth: one ? 420 : undefined }}>
      {urls.map((u, i) =>
        u ? (
          <Image
            key={i}
            source={{ uri: u }}
            accessibilityLabel={`Photo ${i + 1} of ${urls.length}`}
            style={{ width: one ? '100%' : '49.6%', aspectRatio: aspect, backgroundColor: colors.surface }}
            transition={150}
            contentFit="cover"
          />
        ) : null,
      )}
    </View>
  );
}

function PostVideo({ path, poster }: { path: string; poster: string | null }) {
  const [started, setStarted] = useState(false);
  const [posterUrl] = useSignedUrls('post-images', [poster]);
  return (
    <View style={{ marginTop: space(2.5), borderRadius: radius + 4, overflow: 'hidden', aspectRatio: 4 / 5, maxWidth: 420, width: '100%', alignSelf: 'stretch', backgroundColor: '#000' }}>
      {started ? (
        <Player path={path} />
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel="Play video" onPress={() => setStarted(true)} style={{ flex: 1 }}>
          {posterUrl ? <Image source={{ uri: posterUrl }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icons.play} color="#fff" size={30} />
            </View>
          </View>
        </Pressable>
      )}
    </View>
  );
}

function Player({ path }: { path: string }) {
  const [url] = useSignedUrls('post-videos', [path]);
  return url ? <LoadedPlayer url={url} /> : null;
}

function LoadedPlayer({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
    p.play();
  });
  return <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />;
}

function PostFile({ path, name, size }: { path: string; name: string; size: number | null }) {
  async function open() {
    const [url] = await signedUrls('post-files', [path]);
    if (url) await WebBrowser.openBrowserAsync(url);
  }
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Open file ${name}`}
      onPress={open}
      style={({ pressed }) => ({ marginTop: space(2.5), flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surface : colors.card, maxWidth: 420 })}
    >
      <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icons.file} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: colors.text, fontFamily: fonts.text[600] }}>
          {name}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{[name.split('.').pop()?.toUpperCase(), fileSizeLabel(size)].filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
  );
}
