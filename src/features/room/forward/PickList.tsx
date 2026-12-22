/**
 * The room list of the forward and follow sheets: it scrolls by itself, so the button that
 * sends stays on screen however many rooms there are.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@/theme';
import { Icon, ListSection, SheetScrollView } from '@/ui';

export function PickList({ children }: { children: ReactNode }) {
  const { height } = useWindowDimensions();
  return (
    <SheetScrollView style={{ maxHeight: Math.round(height * 0.42) }} keyboardShouldPersistTaps="handled">
      <ListSection>{children}</ListSection>
    </SheetScrollView>
  );
}

/** The mark at the end of a row: a check once picked, an empty ring until then. */
export function PickMark({ on }: { on: boolean }) {
  const theme = useTheme();
  if (on) return <Icon name="circle-check" size={20} tone="primary" />;
  return <View style={[styles.ring, { borderColor: theme.colors.mutedForeground }]} />;
}

const styles = StyleSheet.create({ ring: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5 } });
