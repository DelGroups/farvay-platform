import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Field, Loading, MainButton, Note, Screen, SoftButton, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { Person } from '@/lib/lobby';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

/** Your Lobby profile: the name others see (first name is enough), where you live, languages, a few words. Never your email or phone. */
export default function LobbyMe() {
  const { first } = useLocalSearchParams<{ first?: string }>();
  const signedIn = useSignedIn();
  const me = useApi<{ person: Person | null }>('/api/v1/community/me');
  const [edit, setEdit] = useState<Partial<Record<'name' | 'home' | 'languages' | 'about', string>>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const p = me.data?.person;
  // What you typed wins; until then the saved profile shows.
  const name = edit.name ?? p?.name ?? '';
  const home = edit.home ?? p?.home ?? '';
  const languages = edit.languages ?? p?.languages ?? '';
  const about = edit.about ?? p?.about ?? '';
  const set = (k: keyof typeof edit) => (t: string) => setEdit((x) => ({ ...x, [k]: t }));

  async function save() {
    setBusy(true);
    setErr(null);
    setSaved(false);
    try {
      await api('/api/v1/community/me', { method: 'PATCH', body: { name: name.trim(), home: home.trim(), languages: languages.trim(), about: about.trim() } });
      if (first) return router.back();
      setSaved(true);
      await me.reload();
      setEdit({});
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title="Your Lobby profile" />} gap={16} footer={<MainButton label={first ? 'Join Lobby' : 'Save'} disabled={!name.trim()} busy={busy} onPress={save} />}>
      {me.loading && !me.data ? <Loading /> : null}
      {me.error?.status === 401 ? <Note action={{ label: 'Sign in', onPress: () => signedIn(() => {}) }}>Sign in with your email to join Lobby.</Note> : null}
      {first ? <Note>Before you post, like or write, tell other travellers what to call you.</Note> : null}
      <Field label="Name others see" icon="user" value={name} onChangeText={set('name')} placeholder="Your first name is enough" maxLength={40} autoComplete="given-name" />
      <Field label="Where you live (optional)" icon="pin" value={home} onChangeText={set('home')} placeholder="City or country" maxLength={60} />
      <Field label="Languages (optional)" icon="globe" value={languages} onChangeText={set('languages')} placeholder="English, Russian" maxLength={80} />
      <Field label="A few words (optional)" icon="msg" value={about} onChangeText={set('about')} placeholder="How you like to travel" multiline maxLength={300} />
      <T size={13} color={C.muted}>Others never see your email or phone. Phone numbers, emails and links are taken out of these words.</T>
      {p ? <SoftButton label="See my profile as others do" icon="user" onPress={() => router.push({ pathname: '/lobby/person/[handle]', params: { handle: p.handle } })} /> : null}
      {saved ? <Note tone="ok">Saved.</Note> : null}
      {err ? <Note tone="bad">{err}</Note> : null}
    </Screen>
  );
}
