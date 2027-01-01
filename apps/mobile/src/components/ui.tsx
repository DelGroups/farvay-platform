import { type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { BAR, C, CONTROL, F, LH, PANEL, R, RAISED, SOFT, TOUCH } from '@/lib/theme';
import { ICONS, type IconName } from './icons';

/* ---------- text ---------- */

type W = 400 | 500 | 600 | 700;
const FONT: Record<W, string> = { 400: F.regular, 500: F.medium, 600: F.semibold, 700: F.bold };

/** Text in the design's scale. Text is never under 13 px (11 only for the map credit). Figures are tabular. */
export function T({ size = 15, w = 400, color = C.ink, style, children, lines, center, a11y }: { size?: number; w?: W; color?: string; style?: StyleProp<TextStyle>; children: ReactNode; lines?: number; center?: boolean; a11y?: 'header' | 'text' }) {
  return (
    <Text
      numberOfLines={lines}
      accessibilityRole={a11y === 'header' ? 'header' : undefined}
      style={[{ fontFamily: FONT[w], fontSize: size, lineHeight: LH[size] ?? Math.round(size * 1.3), color, fontVariant: ['tabular-nums'], textAlign: center ? 'center' : undefined }, style]}
    >
      {children}
    </Text>
  );
}

/* ---------- icons ---------- */

export function Icon({ name, size = 24, color = C.ink, width = 1.8, fill = 'none' }: { name: IconName; size?: number; color?: string; width?: number; fill?: string }) {
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return <SvgXml xml={xml} width={size} height={size} accessibilityElementsHidden importantForAccessibility="no" />;
}

export function Star({ size = 14 }: { size?: number }) {
  return <SvgXml xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${C.gold}" d="m12 3 2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.3 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z"/></svg>`} width={size} height={size} />;
}

/* ---------- surfaces ---------- */

export const s = StyleSheet.create({
  soft: { backgroundColor: C.white, boxShadow: SOFT },
  panel: { backgroundColor: C.white, boxShadow: PANEL },
  row: { flexDirection: 'row', alignItems: 'center' },
  hair: { height: StyleSheet.hairlineWidth * 2, backgroundColor: C.line },
});

export function Card({ children, style, onPress, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) {
  const body = [s.soft, { borderRadius: R.card, overflow: 'hidden' as const }, style];
  if (!onPress) return <View style={body}>{children}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [body, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  );
}

/** A screen with a white ground, safe top and a scrolling body. */
export function Screen({ children, scroll = true, pad = 20, gap = 20, footer, header }: { children: ReactNode; scroll?: boolean; pad?: number; gap?: number; footer?: ReactNode; header?: ReactNode }) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.white }}>
      {header}
      {scroll ? (
        <ScrollView contentContainerStyle={{ padding: pad, paddingTop: header ? 4 : pad, gap, paddingBottom: 32 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}

/** Top bar with a back button and a title (flows hide the tab bar). */
export function TopBar({ title, right, onBack }: { title: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View style={[s.row, { height: 56, paddingHorizontal: 12, gap: 4 }]}>
      <Pressable
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={{ width: TOUCH, height: TOUCH, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="back" size={26} width={2.2} />
      </Pressable>
      <T size={20} w={600} a11y="header" style={{ flex: 1, letterSpacing: -0.3 }} lines={1}>
        {title}
      </T>
      {right ? <View style={{ justifyContent: 'center' }}>{right}</View> : null}
    </View>
  );
}

/** The one navy main button of a screen, at the bottom, in the same place on every step. Gold is never a button. */
export function MainButton({ label, onPress, busy, disabled, a11yHint }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean; a11yHint?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 16) + 12, backgroundColor: C.white, boxShadow: BAR }}>
      <Pressable
        onPress={onPress}
        disabled={disabled || busy}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={a11yHint}
        accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
        style={({ pressed }) => ({ height: CONTROL, borderRadius: R.pill, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', boxShadow: RAISED, opacity: disabled ? 0.4 : pressed ? 0.88 : 1 })}
      >
        {busy ? <ActivityIndicator color={C.white} /> : <T size={17} w={600} color={C.white}>{label}</T>}
      </Pressable>
    </View>
  );
}

/** A quiet round button (white, soft shadow). */
export function SoftButton({ label, icon, onPress, style, danger, primary }: { label: string; icon?: IconName; onPress: () => void; style?: StyleProp<ViewStyle>; danger?: boolean; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [primary ? { backgroundColor: C.ink, boxShadow: RAISED } : s.soft, s.row, { height: 52, borderRadius: R.pill, justifyContent: 'center', gap: 8, paddingHorizontal: 16, opacity: pressed ? 0.85 : 1 }, style]}>
      {icon ? <Icon name={icon} size={20} color={primary ? C.white : C.ink} /> : null}
      <T size={15} w={600} color={danger ? C.bad : primary ? C.white : C.ink}>
        {label}
      </T>
    </Pressable>
  );
}

export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress?: () => void; icon?: IconName }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(on) }}
      hitSlop={4}
      style={[on ? { backgroundColor: C.ink } : s.soft, s.row, { height: 36, paddingHorizontal: 14, borderRadius: R.pill, gap: 6 }]}
    >
      {icon ? <Icon name={icon} size={18} color={on ? C.white : C.ink} /> : null}
      <T size={15} w={on ? 600 : 500} color={on ? C.white : C.ink}>
        {label}
      </T>
    </Pressable>
  );
}

/** Status always comes with a word, never colour alone. */
export function Badge({ label, tone = 'ok', icon }: { label: string; tone?: 'ok' | 'gold' | 'quiet' | 'bad'; icon?: IconName }) {
  const [bg, fg] = { ok: [C.okSoft, C.ok], gold: [C.goldSoft, C.goldText], quiet: [C.sunk, C.muted], bad: [C.badSoft, C.bad] }[tone];
  return (
    <View style={[s.row, { alignSelf: 'flex-start', height: 24, paddingHorizontal: 9, borderRadius: R.pill, backgroundColor: bg, gap: 4 }]}>
      {icon ? <Icon name={icon} size={14} color={fg} width={2.2} /> : null}
      <T size={13} w={600} color={fg}>
        {label}
      </T>
    </View>
  );
}

/** A segmented switch (Ride now / Later / By the hour, Upcoming / Past ...). */
export function Segmented<K extends string>({ items, value, onChange, label }: { items: [K, string][]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={[s.row, { padding: 4, borderRadius: R.pill, backgroundColor: C.track }]}>
      {items.map(([k, l]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[{ flex: 1, height: 40, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' }, on && s.soft]}>
            <T size={15} w={on ? 600 : 500} color={on ? C.ink : C.muted} lines={1}>
              {l}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A labelled field: white, 16 px corners, soft shadow, no outline. Native input, so phones and agents can fill it. */
export function Field({ label, icon, value, onChangeText, placeholder, onPress, gold, ...rest }: { label: string; icon: IconName; value: string; onChangeText?: (t: string) => void; placeholder?: string; onPress?: () => void; gold?: boolean } & Omit<TextInputProps, 'value' | 'onChangeText'>) {
  const inner = (
    <View style={[s.soft, s.row, { minHeight: 64, borderRadius: R.field, paddingHorizontal: 16, gap: 14 }]}>
      <Icon name={icon} size={22} color={gold ? C.goldText : C.ink} />
      <View style={{ flex: 1, paddingVertical: 10 }}>
        <T size={13} color={C.muted}>
          {label}
        </T>
        {onChangeText ? (
          <TextInput
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={C.muted}
            accessibilityLabel={label}
            style={{ fontFamily: F.medium, fontSize: 17, lineHeight: 24, color: C.ink, padding: 0, minHeight: 24 }}
            {...rest}
          />
        ) : (
          <T size={17} w={500} lines={1}>
            {value || placeholder || ''}
          </T>
        )}
      </View>
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`}>
      {inner}
    </Pressable>
  ) : (
    inner
  );
}

/** − n + in one row, with a label and a small note. */
export function Stepper({ label, note, value, onChange, min = 0, max = 20 }: { label: string; note?: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const btn = (icon: IconName, d: number, a11y: string, off: boolean) => (
    <Pressable onPress={() => !off && onChange(value + d)} disabled={off} accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={{ disabled: off }} style={[s.soft, { width: TOUCH, height: TOUCH, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.4 : 1 }]}>
      <Icon name={icon} size={20} width={2} />
    </Pressable>
  );
  return (
    <View style={[s.row, { minHeight: 56, gap: 12 }]} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value }}>
      <View style={{ flex: 1 }}>
        <T size={17} w={500}>
          {label}
        </T>
        {note ? (
          <T size={13} color={C.muted}>
            {note}
          </T>
        ) : null}
      </View>
      {btn('minus', -1, `Fewer: ${label}`, value <= min)}
      <T size={17} w={600} style={{ width: 24, textAlign: 'center' }}>
        {value}
      </T>
      {btn('plus', 1, `More: ${label}`, value >= max)}
    </View>
  );
}

export function Hair() {
  return <View style={s.hair} />;
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <View style={{ padding: 32, alignItems: 'center' }} accessibilityLabel={label}>
      <ActivityIndicator color={C.ink} />
    </View>
  );
}

/** A plain message box for errors and empty states, always with words. */
export function Note({ children, tone = 'quiet', action }: { children: ReactNode; tone?: 'quiet' | 'bad' | 'ok' | 'gold'; action?: { label: string; onPress: () => void } }) {
  const [bg, fg] = { quiet: [C.sunk, C.ink], bad: [C.badSoft, C.bad], ok: [C.okSoft, C.ok], gold: [C.goldSoft, C.goldText] }[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: R.field, padding: 14, gap: 8 }} accessibilityRole={tone === 'bad' ? 'alert' : undefined}>
      <T size={15} color={fg}>
        {children}
      </T>
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" hitSlop={8}>
          <T size={15} w={600} color={fg} style={{ textDecorationLine: 'underline' }}>
            {action.label}
          </T>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A section title with an optional link on the right. */
export function Section({ title, link }: { title: string; link?: { label: string; onPress: () => void } }) {
  return (
    <View style={[s.row, { justifyContent: 'space-between' }]}>
      <T size={20} w={600} a11y="header">
        {title}
      </T>
      {link ? (
        <Pressable onPress={link.onPress} accessibilityRole="link" hitSlop={10}>
          <T size={15} w={500} style={{ textDecorationLine: 'underline' }}>
            {link.label}
          </T>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A row in a settings-like list: icon, words, chevron. Rows with hairlines, not stacks of cards. */
export function ListRow({ icon, title, note, onPress }: { icon: IconName; title: string; note?: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={note ? `${title}. ${note}` : title} style={({ pressed }) => [s.row, { minHeight: 56, gap: 14, paddingVertical: 8, opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={22} />
      <View style={{ flex: 1 }}>
        <T size={17} w={500}>
          {title}
        </T>
        {note ? (
          <T size={13} color={C.muted}>
            {note}
          </T>
        ) : null}
      </View>
      {onPress ? <Icon name="chev" size={20} color={C.muted} /> : null}
    </Pressable>
  );
}

/** The ride flow's steps. */
export const FLOW = ['Request', 'Offers', 'Pay', 'Booked'];

/** The steps line of a booking flow (Request, Offers, Pay, Booked). Done steps are gold: gold means the way. */
export function Steps({ items, at }: { items: string[]; at: number }) {
  return (
    <View accessible accessibilityLabel={`Step ${at + 1} of ${items.length}: ${items[at]}`} style={[s.row, { gap: 6, alignItems: 'flex-start' }]}>
      {items.map((x, i) => (
        <View key={x} style={{ flex: 1, gap: 5 }}>
          <View style={{ height: 4, borderRadius: 4, backgroundColor: i <= at ? C.gold : C.line }} />
          <T size={13} w={i === at ? 600 : 500} color={i <= at ? C.ink : C.muted}>{x}</T>
        </View>
      ))}
    </View>
  );
}

/** A quiet table of label and value rows inside a card. */
export function Rows({ rows, style }: { rows: [string, string][]; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={[{ paddingHorizontal: 16 }, style]}>
      {rows.map(([k, v], i) => (
        <View key={k}>
          {i ? <Hair /> : null}
          <View style={[s.row, { minHeight: 48, justifyContent: 'space-between', gap: 12, paddingVertical: 8 }]}>
            <T size={15} color={C.muted}>{k}</T>
            <T size={15} w={600} style={{ flex: 1, textAlign: 'right' }}>{v}</T>
          </View>
        </View>
      ))}
    </Card>
  );
}

/** One way to pay. `off` rows stay visible but cannot be chosen, with the reason in words. */
export function PayWay({ icon, title, note, price, on, off, onPress }: { icon: IconName; title: string; note: string; price: string; on?: boolean; off?: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={Boolean(off)}
      accessibilityRole="radio"
      accessibilityState={{ checked: Boolean(on), disabled: Boolean(off) }}
      accessibilityLabel={`${title}, ${off ?? note}, ${price}`}
      style={[s.soft, s.row, { minHeight: 64, borderRadius: R.card, paddingHorizontal: 16, gap: 12, opacity: off ? 0.55 : 1 }, on && { boxShadow: `0px 0px 0px 2px ${C.ink}` }]}
    >
      <Icon name={icon} size={22} />
      <View style={{ flex: 1 }}>
        <T size={15} w={600}>{title}</T>
        <T size={13} color={C.muted}>{off ?? note}</T>
      </View>
      <T size={15} w={600}>{price}</T>
      <View style={{ width: 22, height: 22, borderRadius: R.pill, borderWidth: on ? 7 : 2, borderColor: on ? C.ink : C.line }} />
    </Pressable>
  );
}
