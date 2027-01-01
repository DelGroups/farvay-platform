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

export function Icon({ name, size = 24, color = C.ink, width = 1.8 }: { name: IconName; size?: number; color?: string; width?: number }) {
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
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
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={note ? `${title}. ${note}` : title} style={({ pressed }) => [s.row, { minHeight: 56, gap: 14, paddingVertical: 8, opacity: pressed ? 0.7 : 1 }]}>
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
      <Icon name="chev" size={20} color={C.muted} />
    </Pressable>
  );
}
