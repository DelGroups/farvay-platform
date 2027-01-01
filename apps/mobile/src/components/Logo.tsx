import { SvgXml } from 'react-native-svg';
import { C } from '@/lib/theme';
import { LOGO_XML, MARK_XML } from './logo-data';

/** The wordmark: ink letters, the accent 2 inside the R. */
export function Logo({ height = 22, ink = C.ink }: { height?: number; ink?: string }) {
  const xml = LOGO_XML.replace('INK', ink).replace('ACCENT', C.accent);
  return <SvgXml xml={xml} height={height} width={(height * 661.75) / 126} accessibilityLabel="Ride2Room" accessibilityRole="image" />;
}
export function Mark({ height = 40, ink = C.ink }: { height?: number; ink?: string }) {
  const xml = MARK_XML.replace('INK', ink).replace('ACCENT', C.accent);
  return <SvgXml xml={xml} height={height} width={(height * 104.05) / 120} accessibilityLabel="Ride2Room" accessibilityRole="image" />;
}
