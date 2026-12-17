/**
 * PresenceDot: a user's status, as the web colours it - online in the brand colour, idle
 * yellow, do-not-disturb red, offline/invisible a faded grey - plus `streaming` (sharing their
 * screen) in the LIVE red the voice UI uses.
 *
 * Colour alone fails colour-blind users, and a phone has no hover title to fall back on, so
 * each status also has a shape (Discord's): idle is a crescent, do-not-disturb has a bar,
 * offline is a ring. The cut-outs are drawn in `ringColor` - the surface the dot sits on -
 * which is also the ring around the dot that separates it from an avatar.
 *
 * Pure: give it a status. `UserPresenceDot` (UserPresence.tsx) reads the shared presence
 * store for a user id, like the web's PresenceDot.
 */
import Svg, { Circle, Path } from 'react-native-svg';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { t } from '@web/i18n/t';
import { useTheme, type Theme } from '@/theme';

export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'offline' | 'invisible' | 'streaming';

const KNOWN = new Set<PresenceStatus>(['online', 'idle', 'dnd', 'offline', 'invisible', 'streaming']);

/** Anything unknown reads as offline, as on the web. */
export function normalizePresence(status: string | null | undefined): PresenceStatus {
  return status && KNOWN.has(status as PresenceStatus) ? (status as PresenceStatus) : 'offline';
}

/** Localised label (the web's presence.* keys; streaming is the voice UI's). */
export function presenceLabel(status: string | null | undefined): string {
  const s = normalizePresence(status);
  return s === 'streaming' ? t('voice.status.streaming') : t(`presence.${s}`);
}

export function presenceColor(theme: Theme, status: string | null | undefined): string {
  switch (normalizePresence(status)) {
    case 'online':
      return theme.colors.statusOnline;
    case 'idle':
      return theme.colors.statusIdle;
    case 'dnd':
      return theme.colors.statusDnd;
    case 'streaming':
      return theme.colors.destructive;
    case 'offline':
    case 'invisible':
      return theme.colors.mutedForeground;
  }
}

export interface PresenceDotProps {
  status: PresenceStatus | string | null | undefined;
  /** Diameter of the coloured dot, without the ring. */
  size?: number;
  /** Surface behind the dot (ring + cut-outs). Defaults to the page background. */
  ringColor?: string;
  /** Draw no ring (a dot inline with text). */
  bare?: boolean;
  ringWidth?: number;
  /** Announce the status (a dot standing alone); otherwise decorative. */
  announce?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function PresenceDot({ status, size = 10, ringColor, bare, ringWidth, announce, style, testID }: PresenceDotProps) {
  const theme = useTheme();
  const s = normalizePresence(status);
  const fill = presenceColor(theme, s);
  const cut = ringColor ?? theme.colors.background;
  const ring = bare ? 0 : ringWidth ?? Math.max(2, Math.round(size * 0.22));
  const outer = size + ring * 2;


  return (
    <View
      testID={testID}
      {...(announce
        ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: presenceLabel(s) }
        : { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const })}
      style={[
        {
          width: outer,
          height: outer,
          borderRadius: outer / 2,
          backgroundColor: bare ? 'transparent' : cut,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 16 16" fill={fill}>
        {s === 'online' || s === 'streaming' ? <Circle cx="8" cy="8" r="8" /> : s === 'idle' ? <Path d="M8.486 0.014A8 8 0 1 1 0.014 8.486A6 6 0 0 0 8.486 0.014Z" /> : s === 'dnd' ? <Path fillRule="evenodd" d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0ZM4 6a2 2 0 0 0 0 4h8a2 2 0 0 0 0-4H4Z" /> : <Path fillRule="evenodd" d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0Zm0 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8Z" />}
      </Svg>
    </View>
  );
}
