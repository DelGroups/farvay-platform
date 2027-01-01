import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { Card, Chip, Icon, SoftButton, Stepper, T, s } from '@/components/ui';
import { bakuIso, dayLabel } from '@/lib/format';
import { addDays, nightsBetween, type Stay } from '@/lib/hotels';
import { C } from '@/lib/theme';

const DAYS_AHEAD = 60;

/**
 * Dates and guests for a hotel stay. The two cards open a small editor in place: check-in day, nights and adults.
 * Nothing here decides the rules: the API refuses a stay it can't take, and the screen shows its words.
 */
export function StayPicker({ stay, onChange }: { stay: Stay; onChange: (s: Stay) => void }) {
  const [open, setOpen] = useState(false);
  const strip = useRef<ScrollViewInstance>(null);
  const nights = nightsBetween(stay.checkIn, stay.checkOut);
  const today = bakuIso(new Date()).slice(0, 10);
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i));
  const at = Math.max(0, days.indexOf(stay.checkIn));
  // Opens with the chosen check-in day in view, not today.
  useEffect(() => {
    if (open) setTimeout(() => strip.current?.scrollTo({ x: Math.max(0, at - 1) * 104, animated: false }), 0);
    // Only when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const card = (icon: 'cal' | 'user', top: string, value: string, flex: number, a11y: string) => (
    <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={{ expanded: open }} style={{ flex }}>
      <Card style={[s.row, { padding: 14, gap: 10, minHeight: 68 }]}>
        <Icon name={icon} size={20} />
        <View style={{ flex: 1 }}>
          <T size={13} color={C.muted} lines={1}>{top}</T>
          <T size={15} w={600} lines={1}>{value}</T>
        </View>
      </Card>
    </Pressable>
  );
  return (
    <View style={{ gap: 12 }}>
      <View style={[s.row, { gap: 10 }]}>
        {card('cal', `Dates · ${nights} ${nights === 1 ? 'night' : 'nights'}`, `${dayLabel(stay.checkIn).slice(4)} to ${dayLabel(stay.checkOut).slice(4)}`, 1.35, `Dates: ${dayLabel(stay.checkIn)} to ${dayLabel(stay.checkOut)}, ${nights} nights. Change`)}
        {card('user', 'Guests', `${stay.adults} ${stay.adults === 1 ? 'adult' : 'adults'}`, 1, `Guests: ${stay.adults} adults. Change`)}
      </View>
      {open ? (
        <Card style={{ padding: 16, gap: 12 }}>
          <T size={15} w={600}>Check-in</T>
          <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 2 }}>
            {days.map((d) => (
              <Chip key={d} label={d === today ? 'Today' : dayLabel(d)} on={d === stay.checkIn} onPress={() => onChange({ ...stay, checkIn: d, checkOut: addDays(d, nights) })} />
            ))}
          </ScrollView>
          <Stepper label="Nights" note={`Check-out ${dayLabel(stay.checkOut)}`} value={nights} min={1} max={30} onChange={(n) => onChange({ ...stay, checkOut: addDays(stay.checkIn, n) })} />
          <Stepper label="Adults" value={stay.adults} min={1} max={16} onChange={(n) => onChange({ ...stay, adults: n })} />
          <SoftButton label="Done" onPress={() => setOpen(false)} />
        </Card>
      ) : null}
    </View>
  );
}
