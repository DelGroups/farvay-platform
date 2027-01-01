import { router } from 'expo-router';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { Card, Hair, Note, Screen, SoftButton, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { C } from '@/lib/theme';

/**
 * Your data: what Chista remembers, a copy of everything kept (GET /api/v1/me/export), and deleting the account. Chista
 * keeps no memory of a person today; this page says so plainly and will list the memory once it exists.
 */
export default function Privacy() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [counts, setCounts] = useState<[string, number][] | null>(null);

  async function exportData() {
    setBusy(true);
    setErr(null);
    try {
      const d = await api<Record<string, unknown>>('/api/v1/me/export');
      setCounts(Object.entries(d).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).length]));
      await Share.share({ title: 'My Ride2Room data', message: JSON.stringify(d, null, 2) });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title="Your data" />}>
      <T size={20} w={700} a11y="header">What Chista remembers about you</T>
      <T size={15} color={C.muted}>Nothing yet. Today Chista uses what you type only to answer you, and keeps no memory of you between visits. When she starts remembering your wishes, you will see each thing here and can delete it.</T>
      <T size={20} w={700} a11y="header">A copy of your data</T>
      <T size={15} color={C.muted}>Everything we keep about you: account, requests, bookings, payments, messages and reviews, as a file you can save or send.</T>
      <T size={13} color={C.muted}>This is a copy of your personal data. Share it only with yourself, for example to your own email or files.</T>
      <SoftButton label={busy ? 'Preparing…' : 'Export my data'} icon="share" onPress={exportData} />
      {counts ? (
        <Card style={{ paddingHorizontal: 16 }}>
          {counts.map(([k, n], i) => (
            <View key={k}>
              {i ? <Hair /> : null}
              <View style={[s.row, { minHeight: 44, justifyContent: 'space-between' }]}>
                <T size={15} color={C.muted}>{k.replace(/([A-Z])/g, ' $1').toLowerCase()}</T>
                <T size={15} w={600}>{String(n)}</T>
              </View>
            </View>
          ))}
        </Card>
      ) : null}
      {err ? <Note tone="bad">{err}</Note> : null}
      <T size={20} w={700} a11y="header">Delete your account</T>
      <T size={15} color={C.muted}>From the account page. You are signed out everywhere; signing in within 30 days brings it back.</T>
      <SoftButton label="Go to the account page" onPress={() => router.back()} />
    </Screen>
  );
}
