import * as Brightness from 'expo-brightness';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useAskPush } from '@/components/Ask';
import { Badge, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { dayLabel } from '@/lib/format';
import { eventPicPath } from '@/lib/events';
import { photoFor } from '@/lib/images';
import { siteUrl } from '@/lib/site';
import { remindAt } from '@/lib/remind';
import { useAuth } from '@/lib/auth';
import { forgetOrder, savedTickets, saveTickets, type SavedTicket } from '@/lib/store';
import { C } from '@/lib/theme';
import type { TicketOrder } from '@/lib/types';

/** A ticket order. Paid codes are saved on the phone, so the ticket opens at the gate with no internet. */
export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const userId = me?.id ?? null;
  const [order, setOrder] = useState<TicketOrder | null>(null);
  const [saved, setSaved] = useState<SavedTicket[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const { offer, sheet } = useAskPush();

  const load = useCallback(async () => {
    if (!userId) return;
    const local = (await savedTickets(userId)).filter((t) => t.orderId === id);
    setSaved(local);
    try {
      const r = await api<{ order: TicketOrder }>(`/api/v1/tickets/orders/${id}`);
      setOrder(r.order);
      setErr(null);
      // The server gives a code only for a ticket that still lets you in. Keep exactly those, per ticket,
      // so a part-refunded order keeps its valid codes and a refunded or ended one keeps none.
      const paid = r.order.tickets.filter((t) => t.code);
      const list = paid.map((t) => ({ userId, orderId: r.order.id, ref: r.order.ref, place: t.place.name, placeId: t.place.id, day: t.day, time: t.time, people: t.people, code: t.code!, seat: t.seat?.label ?? null, savedAt: new Date().toISOString() }));
      await forgetOrder(r.order.id);
      if (list.length) {
        await saveTickets(list);
        offer();
        // A "time to leave" reminder an hour before each timed entry (Baku time).
        for (const t of list) if (t.time) await remindAt(`ticket-${t.orderId}-${t.code}`, new Date(new Date(`${t.day}T${t.time}:00+04:00`).getTime() - 3_600_000), `Your entry at ${t.time}`, 'Your ticket is saved on this phone and opens without internet.').catch(() => {});
      }
      setSaved(list);
    } catch (e) {
      if ((e as { status?: number }).status === 404) {
        await forgetOrder(id);
        setSaved([]);
      }
      if (!local.length) setErr((e as Error).message);
    }
  }, [id, userId, offer]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  // The screen gets brighter by itself while the code shows, so the gate scanner reads it; back to normal on leaving.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web' || !saved.length) return;
      let before: number | null = null;
      Brightness.getBrightnessAsync()
        .then((b) => {
          before = b;
          return Brightness.setBrightnessAsync(1);
        })
        .catch(() => {});
      return () => {
        if (before != null) Brightness.setBrightnessAsync(before).catch(() => {});
      };
    }, [saved.length]),
  );

  const waiting = order?.status === 'awaiting_payment';
  return (
    <Screen header={<TopBar title="Your ticket" />} >
      {sheet}
      {!order && !saved.length && !err ? <Loading /> : null}
      {err ? <Note tone="bad">{err}</Note> : null}
      {saved.map((t) => (
        <Card key={t.code}>
          <Image source={eventPicPath(t.placeId) ? { uri: siteUrl(eventPicPath(t.placeId)!) } : photoFor(t.placeId)} style={{ height: 120 }} contentFit="cover" />
          <View style={{ padding: 20, gap: 14, alignItems: 'center' }}>
            <View style={{ alignSelf: 'stretch', gap: 2 }}>
              <T size={24} w={700}>{t.place}</T>
              <T size={15} color={C.muted}>{`${dayLabel(t.day)}${t.time ? ` · ${t.seat ? '' : 'entry '}${t.time}` : ''} · ${t.seat ?? `${t.people} ${t.people === 1 ? 'person' : 'people'}`}`}</T>
            </View>
            <View accessible accessibilityLabel={`Entry code ${t.code}`} style={{ padding: 12, backgroundColor: C.white }}>
              <QRCode value={t.code} size={168} color={C.ink} backgroundColor={C.white} />
            </View>
            <T size={20} w={700} style={{ letterSpacing: 2 }}>{t.code}</T>
            <Badge label="Works without internet" tone="ok" icon="check" />
          </View>
        </Card>
      ))}
      {saved.length ? <T size={15} color={C.muted} center>Show this at the gate. The screen gets brighter by itself.</T> : null}
      {waiting ? <Note tone="gold">Not paid yet. If the payment page closed before you paid, the order ends by itself and nothing is charged; buy the tickets again. The codes show here once a payment goes through.</Note> : null}
      {order && !waiting && !saved.length ? <Note>{`This order is ${order.status.replace(/_/g, ' ')}.`}</Note> : null}
    </Screen>
  );
}
