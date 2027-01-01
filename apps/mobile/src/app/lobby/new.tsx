import { Image } from 'expo-image';
import { askName } from '@/components/lobby/askName';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { Chip, Field, Icon, MainButton, Note, Screen, SoftButton, T, TopBar, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { dayLabel } from '@/lib/format';
import { LOBBY_PLACES, type Post } from '@/lib/lobby';
import { C, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

type Pick = { uri: string; name: string; type: string; width: number; height: number };
type TripRow = { id: string; firstDay: string; lastDay?: string; stays?: { town: string }[] };
const MAX = 6;

/**
 * A new post or story. Photos are chosen by you and sent once; the server makes each again (upright, no location or
 * camera data). The place is a town or a sight, never the exact spot. A trip plan of yours can go with it, without dates,
 * prices paid or rooms. Who sees it: everyone, followers, or only you.
 */
export default function NewPost() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<'post' | 'story'>(params.kind === 'story' ? 'story' : 'post');
  const [photos, setPhotos] = useState<Pick[]>([]);
  const [caption, setCaption] = useState('');
  const [place, setPlace] = useState<string | null>(null);
  const [audience, setAudience] = useState<'everyone' | 'followers' | 'me'>('everyone');
  const [later, setLater] = useState(true);
  const [tripId, setTripId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const key = useRef<{ body: string; key: string } | null>(null);
  const trips = useApi<{ trips: TripRow[] }>('/api/v1/trips');

  async function choose(camera: boolean) {
    setErr(null);
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: !camera, selectionLimit: MAX - photos.length, exif: false };
    if (camera) {
      const ok = await ImagePicker.requestCameraPermissionsAsync();
      if (!ok.granted) return setErr('The camera is off for Ride2Room. Allow it in the phone’s settings, or choose from your photos.');
    }
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled) return;
    const add = r.assets.map((a, i) => ({ uri: a.uri, name: a.fileName ?? `photo-${Date.now()}-${i}.jpg`, type: a.mimeType ?? 'image/jpeg', width: a.width, height: a.height }));
    setPhotos((l) => [...l, ...add].slice(0, MAX));
  }

  async function send() {
    if (kind === 'story' && !photos.length) return setErr('A story needs a photo.');
    if (!caption.trim() && !photos.length) return setErr('Write something or add a photo.');
    setBusy(true);
    setErr(null);
    const fields = { kind, caption: caption.trim(), place: place ?? 'No place', audience, showAfterLeaving: kind === 'story' && place ? later : false, tripId: kind === 'post' ? tripId : null };
    const sig = JSON.stringify({ ...fields, photos: photos.map((p) => p.uri) });
    if (key.current?.body !== sig) key.current = { body: sig, key: uuid() };
    try {
      let r: { post: Post; removed: boolean };
      if (photos.length) {
        const form = new FormData();
        form.append('kind', fields.kind);
        form.append('caption', fields.caption);
        form.append('place', fields.place);
        form.append('audience', fields.audience);
        form.append('showAfterLeaving', String(fields.showAfterLeaving));
        if (fields.tripId) form.append('tripId', fields.tripId);
        for (const p of photos) {
          if (Platform.OS === 'web') form.append('photos', await (await fetch(p.uri)).blob(), p.name);
          else form.append('photos', { uri: p.uri, name: p.name, type: p.type } as unknown as Blob);
        }
        r = await api('/api/v1/community/posts', { method: 'POST', body: form, idempotencyKey: key.current.key });
      } else {
        const { tripId: t, ...rest } = fields;
        r = await api('/api/v1/community/posts', { method: 'POST', body: { ...rest, ...(t ? { tripId: t } : {}) }, idempotencyKey: key.current.key });
      }
      key.current = null;
      if (r.removed) setNote('Posted. We took out a phone number, email or link from the words.');
      router.replace(kind === 'story' ? '/community' : { pathname: '/lobby/post/[id]', params: { id: r.post.id } });
    } catch (e) {
      if (!askName(e)) setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title={kind === 'story' ? 'New story' : 'New post'} />} gap={16} footer={<MainButton label={kind === 'story' ? 'Share story' : 'Post'} busy={busy} onPress={send} />}>
      <View style={[s.row, { gap: 8 }]}>
        <Chip label="Post" on={kind === 'post'} onPress={() => setKind('post')} />
        <Chip label="Story, 24 hours" on={kind === 'story'} onPress={() => setKind('story')} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {photos.map((p, i) => (
          <View key={p.uri}>
            <Image source={{ uri: p.uri }} style={{ width: 108, height: 108, borderRadius: R.field, backgroundColor: C.sunk }} contentFit="cover" accessibilityLabel={`Photo ${i + 1}`} />
            <Pressable onPress={() => setPhotos(photos.filter((x) => x.uri !== p.uri))} accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} style={{ position: 'absolute', right: 4, top: 4, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(11,27,63,0.7)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" size={16} color={C.white} />
            </Pressable>
          </View>
        ))}
        {photos.length < MAX ? (
          <Pressable onPress={() => choose(false)} accessibilityRole="button" accessibilityLabel="Add photos" style={{ width: 108, height: 108, borderRadius: R.field, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Icon name="photo" />
            <T size={13}>Add photos</T>
          </Pressable>
        ) : null}
      </ScrollView>
      {Platform.OS !== 'web' && photos.length < MAX ? <SoftButton label="Take a photo" icon="photo" onPress={() => choose(true)} /> : null}

      <Field label={kind === 'story' ? 'A few words (optional)' : 'What was it like?'} icon="msg" value={caption} onChangeText={setCaption} placeholder="Tell other travellers" multiline maxLength={600} />

      <T size={15} w={600}>Where</T>
      <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
        {LOBBY_PLACES.map((p) => (
          <Chip key={p} label={p} on={place === p} onPress={() => setPlace(place === p ? null : p)} />
        ))}
      </View>
      <T size={13} color={C.muted}>The town or the sight, never the exact spot.</T>
      {kind === 'story' && place ? <Chip label="Show it only after I leave the place" icon={later ? 'check' : undefined} on={later} onPress={() => setLater(!later)} /> : null}

      <T size={15} w={600}>Who sees it</T>
      <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
        <Chip label="Everyone" on={audience === 'everyone'} onPress={() => setAudience('everyone')} />
        <Chip label="My followers" on={audience === 'followers'} onPress={() => setAudience('followers')} />
        <Chip label="Only me" on={audience === 'me'} onPress={() => setAudience('me')} />
      </View>

      {kind === 'post' && trips.data?.trips.length ? (
        <>
          <T size={15} w={600}>Add one of your trip plans</T>
          <T size={13} color={C.muted}>Others see the towns and nights and can make the same trip. Not your dates, prices or rooms.</T>
          <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
            {trips.data.trips.slice(0, 6).map((t) => (
              <Chip key={t.id} label={`Plan from ${dayLabel(t.firstDay)}`} icon={tripId === t.id ? 'check' : undefined} on={tripId === t.id} onPress={() => setTripId(tripId === t.id ? null : t.id)} />
            ))}
          </View>
        </>
      ) : null}
      {note ? <Note>{note}</Note> : null}
      {err ? <Note tone="bad">{err}</Note> : null}
    </Screen>
  );
}
