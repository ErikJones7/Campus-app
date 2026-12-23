import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { LibraryThumb } from '@/components/LibraryThumb';
import { Text } from '@/components/Text';
import { Button, Chip, Empty, ErrorText, Field, Icon, icons, LoadFailed, styles, useDiscardGuard } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { listGroups } from '@/lib/groups';
import { uploadImage, useSignedUrls } from '@/lib/images';
import { CATEGORIES, CONDITIONS, loadListing, parsePrice } from '@/lib/market';
import { cropPhoto, pickFromLibrary, takeWithCamera } from '@/lib/media';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Group, ListingCategory, ListingCondition } from '@/lib/types';
import { goBack } from '@/lib/nav';

type Photo = { path?: string; uri?: string };
const MAX_PHOTOS = 8;

// Create or edit a marketplace listing. Photos are cropped to the 4:5 shape they're shown in.
export default function Sell() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { profile } = useSession();
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState<ListingCategory>('textbooks');
  const [condition, setCondition] = useState<ListingCondition | null>(null);
  const [pickup, setPickup] = useState('');
  const [description, setDescription] = useState('');
  const [classId, setClassId] = useState<string | null>(null);
  const [classes, setClasses] = useState<Group[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [state, setState] = useState<'loading' | 'failed' | 'gone' | 'ready'>(id ? 'loading' : 'ready');
  // What the form held when it opened, to tell whether anything would be lost by leaving.
  const [start, setStart] = useState<string | null>(null);
  const now = JSON.stringify([title, price, category, condition, pickup, description, classId, photos.map((p) => p.path ?? p.uri)]);
  useEffect(() => { if (state === 'ready') setStart((s) => s ?? now); }, [state, now]);
  const guard = useDiscardGuard(state === 'ready' && start !== null && start !== now, "What you've changed in this listing won't be saved.");

  const load = useCallback(async () => {
    if (!id) return;
    setState('loading');
    try {
      const l = await loadListing(id);
      if (!l || l.seller_id !== profile?.id) return setState('gone');
      setTitle(l.title);
      setPrice(l.price_cents ? String(l.price_cents / 100) : '');
      setCategory(l.category);
      setCondition(l.condition);
      setPickup(l.pickup ?? '');
      setDescription(l.description ?? '');
      setClassId(l.class_group_id);
      setPhotos(l.image_paths.map((p) => ({ path: p })));
      setState('ready');
    } catch {
      setState('failed');
    }
  }, [id, profile?.id]);
  useEffect(() => { listGroups('class').then(setClasses).catch(() => {}); }, []);
  useEffect(() => { load(); }, [load]);

  async function addFromLibrary() {
    const [p] = await pickFromLibrary({ images: true });
    if (!p) return;
    const c = await cropPhoto(p, 'post');
    if (c) setPhotos((cur) => [...cur, { uri: c.uri }].slice(0, MAX_PHOTOS));
  }
  async function addFromCamera() {
    const p = await takeWithCamera();
    if (!p || p.kind !== 'image') return;
    const c = await cropPhoto(p, 'post');
    if (c) setPhotos((cur) => [...cur, { uri: c.uri }].slice(0, MAX_PHOTOS));
  }

  async function save() {
    setError(null);
    const cents = parsePrice(price);
    if (cents === 'bad') return setError('Enter a price like 25 or 12.50, or leave it empty for free.');
    if (!title.trim()) return setError('Add a title.');
    setBusy(true);
    try {
      const image_paths: string[] = [];
      for (const p of photos) image_paths.push(p.path ?? (await uploadImage('post-images', profile!.school_id, profile!.id, p.uri!, 'image/jpeg')));
      const row = {
        title: title.trim(),
        price_cents: cents,
        category,
        condition,
        pickup: pickup.trim() || null,
        description: description.trim(),
        class_group_id: category === 'textbooks' ? classId : null,
        image_paths,
      };
      if (id) {
        const { data, error: e } = await supabase.from('listings').update(row).eq('id', id).select('id');
        if (e) throw e;
        if (!data?.length) throw new Error('not_found');
        guard.leave(goBack);
      } else {
        const { data, error: e } = await supabase.from('listings').insert({ ...row, seller_id: profile!.id }).select('id').single();
        if (e) throw e;
        guard.leave(() => router.replace({ pathname: '/market/[id]', params: { id: data.id } }));
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (state === 'failed') return <LoadFailed onRetry={load} />;
  if (state === 'gone') return <Empty title="This listing can't be edited" body="It may have been removed, or it belongs to someone else." action={{ label: 'Back to Marketplace', onPress: () => router.replace('/market') }} />;
  if (state === 'loading') return <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: id ? 'Edit listing' : 'Sell something' }} />
      {guard.dialog}
      <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(4), paddingBottom: space(16) }} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Photos ({photos.length}/{MAX_PHOTOS})</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2), paddingBottom: space(4) }}>
          {photos.map((p, i) => (
            <Thumb key={(p.path ?? p.uri)!} photo={p} index={i} onRemove={() => setPhotos((cur) => cur.filter((_, j) => j !== i))} />
          ))}
          {photos.length < MAX_PHOTOS ? (
            <>
              <AddTile label="Add from library" onPress={addFromLibrary}><LibraryThumb size={28} /></AddTile>
              <AddTile label="Take a photo" onPress={addFromCamera}><Icon name={icons.camera} size={28} color={colors.primary} /></AddTile>
            </>
          ) : null}
        </ScrollView>

        <Field label="Title" value={title} onChangeText={(v) => { setTitle(v); setError(null); }} maxLength={80} placeholder="Calculus textbook, 8th edition" />
        <Field label="Price" value={price} onChangeText={(v) => { setPrice(v); setError(null); }} keyboardType="decimal-pad" placeholder="Leave empty for free" hint="In dollars. Payment happens in person." />

        <Text style={styles.label}>Category</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(4) }}>
          {CATEGORIES.map((c) => <Chip key={c.key} label={c.label} selected={category === c.key} onPress={() => setCategory(c.key)} />)}
        </View>

        {category === 'textbooks' && classes.length ? (
          <>
            <Text style={styles.label}>For which class? (optional)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2), paddingBottom: space(4) }}>
              <Chip label="None" selected={!classId} onPress={() => setClassId(null)} />
              {classes.map((g) => <Chip key={g.id} label={g.code ?? g.name} selected={classId === g.id} onPress={() => setClassId(g.id)} />)}
            </ScrollView>
          </>
        ) : null}

        <Text style={styles.label}>Condition</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(4) }}>
          {CONDITIONS.map((c) => <Chip key={c.key} label={c.label} selected={condition === c.key} onPress={() => setCondition(condition === c.key ? null : c.key)} />)}
        </View>

        <Field label="Pickup spot (optional)" value={pickup} onChangeText={setPickup} maxLength={80} placeholder="Library steps, North Hall lobby…" />
        <Field label="Description" value={description} onChangeText={setDescription} multiline maxLength={2000} placeholder="Anything a buyer should know." />
        <Text style={{ color: colors.muted, fontSize: 13, marginBottom: space(4) }}>Listings stay up for 30 days. You can renew them after that.</Text>
        <ErrorText>{error}</ErrorText>
        <Button title={id ? 'Save changes' : 'Post listing'} onPress={save} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function AddTile({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ width: 88, aspectRatio: 4 / 5, borderRadius: radius + 2, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </Pressable>
  );
}

function Thumb({ photo, index, onRemove }: { photo: Photo; index: number; onRemove: () => void }) {
  const [signed] = useSignedUrls('post-images', photo.path ? [photo.path] : []);
  const uri = photo.uri ?? signed;
  return (
    <View style={{ width: 88, aspectRatio: 4 / 5, borderRadius: radius + 2, overflow: 'hidden', backgroundColor: colors.surface }}>
      {uri ? <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" accessibilityLabel={`Photo ${index + 1}`} /> : null}
      <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove photo ${index + 1}`} hitSlop={8} style={{ position: 'absolute', top: 4, right: 4, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icons.close} size={14} color="#fff" />
      </Pressable>
    </View>
  );
}
