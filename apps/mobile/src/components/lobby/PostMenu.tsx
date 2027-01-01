import { useRef, useState } from 'react';
import { askName } from '@/components/lobby/askName';
import { Pressable, View } from 'react-native';
import { Sheet } from '@/components/lobby/Sheet';
import { Chip, Icon, MainButton, Note, SoftButton, T, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { REPORT_REASONS, type Post } from '@/lib/lobby';
import { C } from '@/lib/theme';
import { useSignedIn } from '@/lib/useSignedIn';

/**
 * "More" on a post: your own post can be deleted; someone else's can be reported (a person in our team decides; who
 * reported stays private) and the person blocked. Reports: POST /api/v1/community/reports.
 */
export function PostMenu({ post, onClose, onGone }: { post: Post | null; onClose: () => void; onGone: (id: string) => void }) {
  const signedIn = useSignedIn();
  const [step, setStep] = useState<'menu' | 'report' | 'done'>('menu');
  const [reason, setReason] = useState<string | null>(null);
  const [block, setBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef<string | null>(null);

  function close() {
    setStep('menu');
    setReason(null);
    setBlock(false);
    setErr(null);
    key.current = null;
    onClose();
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      if (askName(e)) close();
      else setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const p = post;
  return (
    <Sheet open={Boolean(p)} title={step === 'report' ? 'Why are you reporting this?' : step === 'done' ? 'Thank you' : 'This post'} onClose={close}>
      {p && step === 'menu' ? (
        p.mine ? (
          <SoftButton
            label={busy ? 'Deleting…' : 'Delete this post'}
            danger
            onPress={() =>
              run(async () => {
                await api(`/api/v1/community/posts/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
                onGone(p.id);
                close();
              })
            }
          />
        ) : (
          <>
            <Row icon="flag" label="Report this post" onPress={() => signedIn(() => setStep('report'))} />
            <Row
              icon="close"
              label={`Block ${p.author.name}`}
              onPress={() =>
                signedIn(() =>
                  run(async () => {
                    await api(`/api/v1/community/people/${encodeURIComponent(p.author.handle)}/block`, { method: 'PUT' });
                    onGone(p.id);
                    setStep('done');
                  }),
                )
              }
            />
          </>
        )
      ) : null}
      {p && step === 'report' ? (
        <>
          <View style={{ gap: 8 }}>
            {REPORT_REASONS.map((r) => (
              <Chip key={r} label={r} on={reason === r} onPress={() => setReason(r)} />
            ))}
          </View>
          <Chip label={`Also block ${p.author.name}`} icon={block ? 'check' : undefined} on={block} onPress={() => setBlock(!block)} />
          <MainButton
            label="Send report"
            disabled={!reason}
            busy={busy}
            onPress={() =>
              run(async () => {
                key.current ??= uuid();
                await api('/api/v1/community/reports', { method: 'POST', body: { kind: p.kind, id: p.id, reason, alsoBlock: block }, idempotencyKey: key.current });
                if (block) onGone(p.id);
                setStep('done');
              })
            }
          />
        </>
      ) : null}
      {step === 'done' ? (
        <>
          <T size={15} color={C.muted}>A person in our team looks at it. Who reported stays private. You won’t see posts from anyone you blocked.</T>
          <SoftButton label="Close" onPress={close} />
        </>
      ) : null}
      {err ? <Note tone="bad">{err}</Note> : null}
    </Sheet>
  );
}

function Row({ icon, label, onPress }: { icon: 'flag' | 'close'; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[s.row, { minHeight: 52, gap: 14 }]}>
      <Icon name={icon} color={C.bad} />
      <T size={17} color={C.bad}>{label}</T>
    </Pressable>
  );
}
