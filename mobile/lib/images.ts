import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export type Bucket = 'avatars' | 'post-images' | 'post-videos' | 'post-files' | 'chat-media';

// Photos live under <school>/<user>/<file> so storage rules can check both.
export async function uploadImage(bucket: Bucket, schoolId: string, userId: string, uri: string, mimeType?: string | null, aspect?: number) {
  // Re-save every still photo before upload. This drops hidden metadata such as GPS location.
  if (mimeType && /^image\/(jpeg|jpg|png|heic|heif|webp)$/i.test(mimeType)) {
    uri = await stripPhotoMetadata(uri);
    mimeType = 'image/jpeg';
  }
  const res = await fetch(uri);
  const body = await res.arrayBuffer();
  const type = mimeType || res.headers.get('content-type') || 'image/jpeg';
  const ext = extFor(type);
  const path = `${schoolId}/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}${aspect ? `-a${Math.round(aspect * 100)}` : ''}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: type, upsert: false });
  if (error) throw error;
  return path;
}

async function stripPhotoMetadata(uri: string) {
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  const out = await (await ImageManipulator.manipulate(uri).renderAsync()).saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
  return out.uri;
}

function extFor(type: string) {
  const map: Record<string, string> = {
    'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/jpeg': 'jpg',
    'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm',
    'application/pdf': 'pdf', 'text/plain': 'txt', 'application/msword': 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.ms-powerpoint': 'ppt',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
    'application/vnd.ms-excel': 'xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  };
  return map[type] ?? 'jpg';
}

// Chat photos, videos and files live under <chat>/<user>/<file>; only people in the chat can read them.
export async function uploadChatMedia(chatId: string, userId: string, uri: string, mimeType?: string | null) {
  return uploadImage('chat-media', chatId, userId, uri, mimeType);
}

// Same as uploadImage, for any bucket (videos, files).
export const uploadMedia = uploadImage;

const cache = new Map<string, { url: string; expires: number }>();

export async function signedUrls(bucket: Bucket, paths: string[]) {
  const now = Date.now();
  const missing = paths.filter((p) => !cache.has(`${bucket}/${p}`) || cache.get(`${bucket}/${p}`)!.expires < now);
  if (missing.length) {
    const { data } = await supabase.storage.from(bucket).createSignedUrls(missing, 60 * 60);
    data?.forEach((d) => {
      if (d.signedUrl && d.path) cache.set(`${bucket}/${d.path}`, { url: d.signedUrl, expires: now + 55 * 60 * 1000 });
    });
  }
  return paths.map((p) => cache.get(`${bucket}/${p}`)?.url ?? null);
}

export function useSignedUrls(bucket: Bucket, paths: (string | null | undefined)[]) {
  const clean = paths.filter(Boolean) as string[];
  const key = clean.join('|');
  const [urls, setUrls] = useState<(string | null)[]>([]);
  useEffect(() => {
    let live = true;
    if (!clean.length) {
      setUrls([]);
      return;
    }
    signedUrls(bucket, clean).then((u) => live && setUrls(u));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket, key]);
  return urls;
}

// Used before account deletion: storage files are removed through the API.
export async function deleteAllMyImages(schoolId: string, userId: string) {
  for (const bucket of ['avatars', 'post-images', 'post-videos', 'post-files'] as Bucket[]) {
    const { data } = await supabase.storage.from(bucket).list(`${schoolId}/${userId}`, { limit: 1000 });
    if (data?.length) {
      await supabase.storage.from(bucket).remove(data.map((f) => `${schoolId}/${userId}/${f.name}`));
    }
  }
}

// A post photo's width divided by its height. It is kept in the file name, so a feed can leave the right
// space before the photo loads. Older photos are all 4:5.
export function photoAspect(path: string | null | undefined) {
  const n = Number(/-a(\d{2,3})\.\w+$/.exec(path ?? '')?.[1]);
  return n ? Math.min(1.91, Math.max(0.8, n / 100)) : 0.8;
}
