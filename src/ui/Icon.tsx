/**
 * Icon: Font Awesome 6 (the web's icon set), from the native font in @expo/vector-icons.
 *
 * `name` takes what the web stores and libs hand around - `fa-solid fa-gear`, `fa-crown`,
 * `fa-regular fa-copy` - or a bare FA6 name (`gear`); see icons.ts. Decorative by default
 * (hidden from screen readers): the control around it carries the label. Give it an
 * `accessibilityLabel` when the icon itself is the information.
 *
 * Size is in points at the default font scale and follows the Appearance font scale. The
 * system text size is opt-in (`scaleWithText`): an icon inside a fixed-size button must not
 * outgrow it, an icon inline with a sentence should grow with it.
 */
import { SvgXml } from 'react-native-svg';
import { ICON_ALIASES } from '@web/icons/catalog';
import { NATIVE_ICONS } from './nativeIcons';
import { useEffect, type ReactNode } from 'react';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/theme';
import { parseIcon, type IconStyle } from './icons';
import { toneColor, type TextTone } from './Text';
import { useReduceMotion } from './motion';

export interface IconProps {
  /** `fa-solid fa-gear`, `fa-gear` or `gear`. */
  name: string;
  /** Points at the default font scale. */
  size?: number;
  color?: string;
  tone?: TextTone;
  /** Force a style (otherwise from the string; bare names are solid). */
  iconStyle?: IconStyle;
  /** Spin (also enabled by `fa-spin` in the name). Stays still under reduced motion. */
  spin?: boolean;
  /** Grow with the system text size (inline icons). Off for icons in fixed-size controls. */
  scaleWithText?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

const FALLBACK_GLYPH = 'question';
const MOBILE_ALIASES: Readonly<Record<string, string>> = {"arrow-down-up-across-line": "arrows-left-right", "bluetooth": "plugs", "calendar": "calendar-dots", "camera-rotate": "camera", "certificate": "medal", "circle-user": "user", "cloud-arrow-down": "download", "file-arrow-down": "download", "hand-pointer": "hand", "images": "image", "mobile-screen": "device-mobile", "share-nodes": "share", "stopwatch": "clock", "tower-cell": "cell-signal-full", "wave-square": "heartbeat", "delete-left": "eraser", "microphone-lines": "microphone", "phone-volume": "phone", "tower-broadcast": "cell-signal-full"};
const glyphName = (name: string) => MOBILE_ALIASES[name] ?? ICON_ALIASES[name] ?? name;
/** Whether the shared Strafe Solid pack has this glyph. */
export function hasIcon(spec: string): boolean {
  return !!NATIVE_ICONS[glyphName(parseIcon(spec).name)];
}

export function Icon({
  name,
  size = 16,
  color,
  tone = 'default',
  iconStyle,
  spin,
  scaleWithText = false,
  accessibilityLabel,
  style,
  testID,
}: IconProps) {
  const theme = useTheme();
  const parsed = parseIcon(name);
  const known = hasIcon(parsed.name);
  if (!known && __DEV__) console.warn(`[ui/Icon] unknown Strafe Solid glyph "${name}"`);
  const glyph = known ? glyphName(parsed.name) : FALLBACK_GLYPH;
  void iconStyle; // Native and web controls share the same solid artwork.
  const fill = color ?? toneColor(theme, tone) ?? theme.colors.foreground;
  const px = theme.font(size);
  const a11y = accessibilityLabel
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel }
    : { accessible: false, importantForAccessibility: 'no' as const, accessibilityElementsHidden: true };

  const icon = (
    <SvgXml
      xml={NATIVE_ICONS[glyph]}
      width={px}
      height={px}
      color={fill}
      style={style as StyleProp<ViewStyle>}
      testID={testID}
      {...a11y}
    />
  );
  if (spin || parsed.spin) return <Spinning>{icon}</Spinning>;
  return icon;
}

function Spinning({ children }: { children: ReactNode }) {
  const reduce = useReduceMotion();
  const rot = useSharedValue(0);
  useEffect(() => {
    if (reduce) {
      cancelAnimation(rot);
      rot.value = 0;
      return;
    }
    rot.value = 0;
    rot.value = withRepeat(withTiming(360, { duration: 900, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(rot);
  }, [reduce, rot]);
  const animated = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  return <Animated.View style={animated}>{children}</Animated.View>;
}
