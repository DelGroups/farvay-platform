/** Design tokens from the approved app design (HANDOFF.md, src/gen.py). Keep in step with the site's look. */
export const C = {
  ink: '#0B1B3F',
  muted: '#4C5A78',
  sunk: '#EEF2F8',
  track: '#E7ECF6',
  line: '#DDE3EC',
  white: '#FFFFFF',
  /** Gold means the way only: route line, destination pin, done steps. Never a button. */
  gold: '#F5AB1E',
  goldText: '#7F5200',
  goldSoft: '#FEF1D6',
  ok: '#0F6B52',
  okSoft: '#DDF3EB',
  bad: '#B3261E',
  badSoft: '#FBE3E1',
  me: '#1F5FD0',
  /** Logo accent on light ground. */
  accent: '#DB7412',
} as const;

export const R = { pill: 999, field: 16, card: 20, panel: 28 } as const;

/** One soft shadow level, no outlines. */
export const SOFT = '0px 0px 0px 1px rgba(11,27,63,0.05), 0px 1px 2px rgba(11,27,63,0.08), 0px 6px 18px rgba(11,27,63,0.08)';
export const PANEL = '0px 0px 0px 1px rgba(11,27,63,0.04), 0px 2px 4px rgba(11,27,63,0.05), 0px 14px 40px rgba(11,27,63,0.09)';
export const RAISED = '0px 1px 2px rgba(11,27,63,0.24), 0px 8px 18px rgba(11,27,63,0.18)';
export const BAR = '0px -1px 0px #E8ECF3, 0px -8px 24px rgba(11,27,63,0.06)';

export const F = {
  regular: 'Onest_400Regular',
  medium: 'Onest_500Medium',
  semibold: 'Onest_600SemiBold',
  bold: 'Onest_700Bold',
} as const;

/** Type sizes with their line heights, as in the design. Text is never under 13. */
export const LH: Record<number, number> = { 11: 16, 13: 18, 15: 22, 17: 24, 20: 26, 24: 30, 28: 32, 32: 36, 44: 48 };

/** Touch targets at least 44, main controls 56. */
export const TOUCH = 44;
export const CONTROL = 56;
