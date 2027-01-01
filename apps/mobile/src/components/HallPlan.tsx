import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { T } from '@/components/ui';
import { BAND_COLOUR, hallParts, type EventPrice, type Seat } from '@/lib/events';
import { C, R } from '@/lib/theme';

const SEAT = 28;
const GAP = 5;

/**
 * The hall as on the approved event page, fitted to the phone: a navy "lights down" panel, the stage at the top, one part
 * of the hall at a time (the rows scroll sideways), price bands in four colours, taken seats dim, your seats gold.
 * Every seat is a labelled button, so screen readers and agents can choose too.
 */
export function HallPlan({ seats, prices, chosen, onToggle }: { seats: Seat[]; prices: EventPrice[]; chosen: string[]; onToggle: (s: Seat) => void }) {
  const parts = hallParts(seats);
  const [part, setPart] = useState(parts[0]?.part ?? '');
  const scroller = useRef<ScrollViewInstance>(null);
  const p = parts.find((x) => x.part === part) ?? parts[0];
  const first = seats.find((x) => x.id === chosen[0]);
  const widest = p ? Math.max(...p.rows.map((r) => r.seats.length)) : 0;
  const width = 2 * (18 + GAP) + widest * (SEAT + GAP) - GAP;
  const view = useRef(0);
  // Your seats if they are in this part, else the middle of the hall in front of the stage.
  const aim = () => {
    const x = first && first.part === p?.part ? (first.seat - 3) * (SEAT + GAP) : (width + 28 - view.current) / 2;
    scroller.current?.scrollTo({ x: Math.max(0, x), animated: false });
  };
  // After "Let us choose", show the part with your seats and bring them into view.
  const firstId = first?.id;
  const firstPart = first?.part;
  useEffect(() => {
    if (!firstPart) return;
    const t = setTimeout(() => (firstPart === part ? aim() : setPart(firstPart)), 30);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstId]);
  if (!p) return null;
  const mine = (id: string) => chosen.includes(id);
  return (
    <View style={{ backgroundColor: C.ink, borderRadius: R.panel, paddingVertical: 18, gap: 14 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 14 }}>
        {parts.map((x) => {
          const on = x.part === p.part;
          return (
            <Pressable key={x.part} onPress={() => setPart(x.part)} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ height: 36, paddingHorizontal: 14, borderRadius: R.pill, justifyContent: 'center', backgroundColor: on ? C.white : 'rgba(255,255,255,0.08)' }}>
              <T size={15} w={on ? 600 : 500} color={on ? C.ink : '#C9D3EA'}>{`${x.part} · ${x.free ? `${x.free} free` : 'full'}`}</T>
            </Pressable>
          );
        })}
      </View>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 14 }}
        key={p.part}
        onLayout={(ev) => {
          view.current = ev.nativeEvent.layout.width;
          setTimeout(aim, 0);
        }}
      >
        <View style={{ gap: GAP, width }}>
          <View style={{ alignSelf: 'center', width: Math.round(width * 0.66), paddingVertical: 6, borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 40, borderBottomRightRadius: 40, backgroundColor: '#DCE3F2', marginBottom: 14 }}>
            <T size={11} w={600} color={C.ink} center style={{ letterSpacing: 2 }}>STAGE</T>
          </View>
          {p.rows.map((r) => (
            <View key={r.row} style={{ flexDirection: 'row', alignItems: 'center', gap: GAP }}>
              <T size={11} color="#8C9BC2" style={{ width: 18, textAlign: 'center' }}>{String(r.row)}</T>
              {r.seats.map((s) => {
                const on = mine(s.id);
                return (
                  <Pressable
                    key={s.id}
                    disabled={!s.free}
                    onPress={() => onToggle(s)}
                    accessibilityRole="button"
                    accessibilityLabel={`${s.part}, row ${s.row}, seat ${s.seat}, ${s.price} AZN${s.free ? '' : ', taken'}`}
                    accessibilityState={{ selected: on, disabled: !s.free }}
                    hitSlop={2}
                    style={{ width: SEAT, height: SEAT, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <View style={{ width: s.free ? SEAT - 4 : 12, height: s.free ? SEAT - 4 : 12, borderRadius: s.free ? 8 : 6, backgroundColor: on ? C.gold : s.free ? (BAND_COLOUR[s.band] ?? '#9FB0D6') : '#2B3C69', alignItems: 'center', justifyContent: 'center', borderWidth: on ? 2 : 0, borderColor: C.white }}>
                      {s.free ? <T size={11} w={600} color={C.ink}>{String(s.seat)}</T> : null}
                    </View>
                  </Pressable>
                );
              })}
              <T size={11} color="#8C9BC2" style={{ width: 18, textAlign: 'center' }}>{String(r.row)}</T>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 14 }}>
        {prices.map((b) => (
          <View key={b.band} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: BAND_COLOUR[b.band ?? ''] ?? '#9FB0D6' }} />
            <T size={13} color="#C9D3EA">{`${b.price} AZN`}</T>
          </View>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: C.gold }} />
          <T size={13} color="#C9D3EA">Your seats</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#2B3C69', borderWidth: 1, borderColor: '#8C9BC2' }} />
          <T size={13} color="#C9D3EA">Taken</T>
        </View>
      </View>
    </View>
  );
}
