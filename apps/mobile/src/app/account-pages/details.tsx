import { useState } from 'react';
import { View } from 'react-native';
import { Card, Field, Hair, MainButton, Note, Screen, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

type Profile = { name: string | null; email: string | null; country: string | null; signInWith: { google: boolean; apple: boolean }; createdAt: string };

/** Personal details: name and country can change (PATCH /api/v1/me); the email is the sign-in and stays. */
export default function Details() {
  const { refresh } = useAuth();
  const { data, error } = useApi<{ me: Profile }>('/api/v1/me');
  const p = data?.me;
  const [name, setName] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const n = name ?? p?.name ?? '';
  const c = country ?? p?.country ?? '';
  const changed = Boolean(p) && (n.trim() !== (p?.name ?? '') || c.trim() !== (p?.country ?? ''));

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const body: { name?: string; country?: string } = {};
      if (n.trim() !== (p?.name ?? '')) body.name = n.trim();
      if (c.trim() !== (p?.country ?? '')) body.country = c.trim();
      await api('/api/v1/me', { method: 'PATCH', body });
      await refresh();
      setMsg({ ok: true, text: 'Saved.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title="Personal details" />} footer={<MainButton label="Save" disabled={!changed} busy={busy} onPress={save} />}>
      {error && !p ? <Note tone="bad">{error.message}</Note> : null}
      <Field label="Name for bookings" icon="user" value={n} onChangeText={setName} placeholder="As on your passport" autoComplete="name" />
      <Field label="Country" icon="globe" value={c} onChangeText={setCountry} placeholder="Where you live" autoComplete="country" />
      <Card style={{ paddingHorizontal: 16 }}>
        {([
          ['Email', p?.email ?? ''],
          ['Signs in with', ['Email code', p?.signInWith.google ? 'Google' : null, p?.signInWith.apple ? 'Apple' : null].filter(Boolean).join(', ')],
        ] as [string, string][]).map(([k, v], i) => (
          <View key={k}>
            {i ? <Hair /> : null}
            <View style={[s.row, { minHeight: 48, justifyContent: 'space-between', gap: 12, paddingVertical: 8 }]}>
              <T size={15} color={C.muted}>{k}</T>
              <T size={15} w={600} style={{ flex: 1, textAlign: 'right' }}>{v}</T>
            </View>
          </View>
        ))}
      </Card>
      <T size={13} color={C.muted}>Your email is how you sign in, so it can’t be changed here. Companies see your first name only, and only after you book.</T>
      {msg ? <Note tone={msg.ok ? 'ok' : 'bad'}>{msg.text}</Note> : null}
    </Screen>
  );
}
