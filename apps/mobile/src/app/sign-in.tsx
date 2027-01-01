import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Mark } from '@/components/Logo';
import { Field, MainButton, Note, Screen, T, TopBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';

/** Email code sign-in, the same as the site: no password. `next` says where to go afterwards. */
export default function SignIn() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { sendCode, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  async function go() {
    setErr(null);
    setBusy(true);
    try {
      if (!sent) {
        await sendCode(email.trim());
        setSent(true);
      } else {
        await signIn(email.trim(), code.trim());
        // Only in-app paths: a link can never send the traveller elsewhere after sign-in.
        if (next && /^\/(?!\/)[\w\-/()]*$/.test(next)) router.replace(next as never);
        else if (router.canGoBack()) router.back();
        else router.replace('/');
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen header={<TopBar title="Sign in" />} footer={<MainButton label={sent ? 'Sign in' : 'Email me a code'} onPress={go} busy={busy} disabled={sent ? code.trim().length !== 6 : !okEmail} />}>
        <View style={{ alignItems: 'flex-start', gap: 12 }}>
          <Mark height={44} />
          <T size={28} w={700} a11y="header">
            {sent ? 'Check your email' : 'Welcome to Ride2Room'}
          </T>
          <T size={15} color={C.muted}>
            {sent ? `We sent six numbers to ${email.trim()}. They work for 10 minutes.` : 'No password. We email you six numbers, you type them here. Your rides, tickets and stays join this account.'}
          </T>
        </View>
        <Field label="Email" icon="msg" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" editable={!sent} />
        {sent ? <Field label="Six numbers from the email" icon="shield" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))} placeholder="123456" keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} autoFocus /> : null}
        {sent ? <Note action={{ label: 'Use another email', onPress: () => { setSent(false); setCode(''); } }}>Nothing came? Look in spam, or send the code again with another email.</Note> : null}
        {err ? <Note tone="bad">{err}</Note> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
