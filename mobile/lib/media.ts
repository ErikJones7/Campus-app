import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library/legacy';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

// ---------- Shapes ----------
// Every photo is cropped to the shape it is shown in, so what you frame is what people see.
export type CropShape = 'story' | 'avatar' | 'pagePhoto' | 'banner' | 'post';
// Posts can be anything from tall (4:5) to wide (1.91:1).
export const TALL = 4 / 5;
export const WIDE = 1.91;
export const SHAPES: Record<CropShape, { aspect: number; round?: boolean; label: string; maxWidth: number }> = {
  story: { aspect: 9 / 16, label: 'Story', maxWidth: 1080 },
  avatar: { aspect: 1, round: true, label: 'Profile picture', maxWidth: 600 },
  pagePhoto: { aspect: 1, label: 'Page photo', maxWidth: 600 },
  banner: { aspect: 3, label: 'Banner', maxWidth: 1500 },
  post: { aspect: 4 / 5, label: 'Post', maxWidth: 1350 },
};

export type Picked = { uri: string; mimeType?: string | null; width?: number; height?: number; duration?: number | null; kind: 'image' | 'video' };

// ---------- Faster picker ----------
// "Current" skips the iPhone's HEIC-to-JPEG conversion, which is what made the library feel stuck.
const FAST: ImagePicker.ImagePickerOptions = {
  quality: 0.8,
  exif: false,
  base64: false,
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
};

export async function pickFromLibrary(opts: { video?: boolean; images?: boolean; multiple?: number } = {}): Promise<Picked[]> {
  const types: ImagePicker.MediaType[] = [];
  if (opts.images !== false) types.push('images');
  if (opts.video) types.push('videos');
  const res = await ImagePicker.launchImageLibraryAsync({
    ...FAST,
    mediaTypes: types,
    allowsMultipleSelection: !!opts.multiple && opts.multiple > 1,
    selectionLimit: opts.multiple ?? 1,
    videoMaxDuration: 60,
    videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
  });
  if (res.canceled) return [];
  return res.assets.map(toPicked);
}

export async function takeWithCamera(opts: { video?: boolean } = {}): Promise<Picked | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('camera_permission');
  const res = await ImagePicker.launchCameraAsync({
    ...FAST,
    mediaTypes: opts.video ? ['videos'] : ['images'],
    videoMaxDuration: 60,
    videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
  });
  if (res.canceled) return null;
  return toPicked(res.assets[0]);
}

function toPicked(a: ImagePicker.ImagePickerAsset): Picked {
  return { uri: a.uri, mimeType: a.mimeType, width: a.width, height: a.height, duration: a.duration, kind: a.type === 'video' ? 'video' : 'image' };
}

// ---------- Files ----------
export const FILE_TYPES = [
  'application/pdf', 'text/plain', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];
export const MAX_FILE = 10 * 1024 * 1024;
export const MAX_VIDEO = 50 * 1024 * 1024;

export type PickedFile = { uri: string; name: string; size: number; mimeType: string };

export async function pickFile(): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: FILE_TYPES, copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const mimeType = a.mimeType && FILE_TYPES.includes(a.mimeType) ? a.mimeType : guessType(a.name);
  if (!mimeType) throw new Error('file_type');
  if ((a.size ?? 0) > MAX_FILE) throw new Error('file_too_big');
  return { uri: a.uri, name: a.name.slice(0, 120), size: a.size ?? 0, mimeType };
}

function guessType(name: string) {
  const ext = name.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    pdf: 'application/pdf', txt: 'text/plain', doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  return ext ? map[ext] ?? null : null;
}

export function fileSizeLabel(bytes: number | null | undefined) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// ---------- Latest photo on the add-photo button ----------
// Only reads the library if access was already given; never asks just to draw the button.
let latestCache: { uri: string; at: number } | null = null;

export function useLatestPhoto() {
  const [uri, setUri] = useState<string | null>(latestCache?.uri ?? null);
  const load = useCallback(async () => {
    if (Platform.OS === 'web') return;
    try {
      const perm = await MediaLibrary.getPermissionsAsync(false, ['photo', 'video']);
      if (!perm.granted) return setUri(null);
      const page = await MediaLibrary.getAssetsAsync({ first: 1, sortBy: [[MediaLibrary.SortBy.creationTime, false]], mediaType: [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video] });
      const a = page.assets[0];
      latestCache = a ? { uri: a.uri, at: Date.now() } : null;
      setUri(a?.uri ?? null);
    } catch {
      // Expo Go on Android can't read the library; the plain icon shows instead.
      setUri(null);
    }
  }, []);
  useEffect(() => {
    load();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && load());
    return () => sub.remove();
  }, [load]);
  return { uri, refresh: load };
}

// Warm up the picker module once at startup so the first tap opens quickly.
export function warmUpPicker() {
  if (Platform.OS === 'web') return;
  ImagePicker.getMediaLibraryPermissionsAsync().catch(() => {});
}

// ---------- Cropping ----------
// The crop screen is a route; this hands it the photo and waits for the result.
type CropResult = { uri: string; width: number; height: number } | null;
// `aspect` fixes the shape, so every photo in a post matches the first one. `title` can say "Photo 2 of 3".
export type CropOptions = { aspect?: number; title?: string };
type CropRequest = { id: number; uri: string; width?: number; height?: number; shape: CropShape; opts: CropOptions; resolve: (r: CropResult) => void };
// Each request keeps its own id: with several photos the next crop opens while the last one is still
// closing, and a closing screen must only answer for its own photo.
let current: CropRequest | null = null;
let nextId = 1;

export function cropPhoto(p: { uri: string; width?: number; height?: number }, shape: CropShape, opts: CropOptions = {}): Promise<CropResult> {
  current?.resolve(null);
  return new Promise((resolve) => {
    const id = nextId++;
    current = { id, uri: p.uri, width: p.width, height: p.height, shape, opts, resolve };
    router.push({ pathname: '/crop', params: { n: String(id) } });
  });
}
export function cropInput(id: number): Omit<CropRequest, 'resolve'> | null {
  return current?.id === id ? current : null;
}
export function finishCrop(id: number, r: CropResult) {
  if (current?.id !== id) return;
  const done = current.resolve;
  current = null;
  done(r);
}

// Pick one photo and crop it to a shape. Used by profile pictures, banners and page photos.
export async function pickAndCrop(shape: CropShape): Promise<CropResult> {
  const [p] = await pickFromLibrary();
  if (!p) return null;
  return cropPhoto(p, shape);
}

// ---------- Helpers for camera shots and videos ----------
// Camera photos are taller than a story; trim the middle to the exact shape without asking.
export async function centerCrop(p: { uri: string; width?: number; height?: number }, shape: CropShape) {
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  const { aspect, maxWidth } = SHAPES[shape];
  const w = p.width ?? 0;
  const h = p.height ?? 0;
  if (!w || !h) return { uri: p.uri, width: w, height: h };
  let cw = w;
  let ch = w / aspect;
  if (ch > h) {
    ch = h;
    cw = h * aspect;
  }
  const ctx = ImageManipulator.manipulate(p.uri);
  ctx.crop({ originX: Math.round((w - cw) / 2), originY: Math.round((h - ch) / 2), width: Math.round(cw), height: Math.round(ch) });
  if (cw > maxWidth) ctx.resize({ width: maxWidth });
  const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.82, format: SaveFormat.JPEG });
  return { uri: out.uri, width: out.width, height: out.height };
}

// A still frame shown before a video plays (and to moderators reviewing reports).
export async function videoPoster(uri: string): Promise<string> {
  if (Platform.OS === 'web') return webVideoFrame(uri);
  const VideoThumbnails = await import('expo-video-thumbnails');
  const t = await VideoThumbnails.getThumbnailAsync(uri, { time: 300, quality: 0.7 });
  return t.uri;
}

function webVideoFrame(uri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.src = uri;
    v.addEventListener('loadeddata', () => {
      v.currentTime = Math.min(0.3, v.duration || 0);
    });
    v.addEventListener('seeked', () => {
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d')?.drawImage(v, 0, 0);
      resolve(c.toDataURL('image/jpeg', 0.7));
    });
    v.addEventListener('error', () => reject(new Error('video_unreadable')));
  });
}
