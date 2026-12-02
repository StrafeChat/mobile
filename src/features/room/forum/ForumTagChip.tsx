/**
 * A forum tag as a chip (the web's ForumTagChip): its emoji, if any, and its name; a lock
 * glyph for a moderated tag. Tappable (with a selected state) in the tag pickers, plain on a
 * post card.
 */
import { View } from 'react-native';
import type { ForumEmoji, ForumTag } from '@web/api/spaces';
import { useCustomEmoji } from '@/data';
import { useTheme } from '@/theme';
import { Icon, Text, Touchable, withAlpha } from '@/ui';
import { EmojiGlyph } from '@/features/composer/components/EmojiGlyph';

export function ForumEmojiView({ emoji, size }: { emoji: ForumEmoji; size: number }) {
  const custom = useCustomEmoji(emoji.id ?? null);
  if (emoji.id) return custom ? <EmojiGlyph customUrl={custom.url} size={size} /> : null;
  return emoji.name ? <EmojiGlyph unicode={emoji.name} size={size} /> : null;
}

export function ForumTagChip({
  tag,
  selected,
  disabled,
  onPress,
}: {
  tag: ForumTag;
  selected?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: onPress ? 10 : 6,
        paddingVertical: onPress ? 5 : 1,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: selected ? theme.colors.primary : theme.colors.border,
        backgroundColor: selected ? withAlpha(theme.colors.primary, 0.15) : withAlpha(theme.colors.muted, 0.4),
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {tag.emoji ? <ForumEmojiView emoji={tag.emoji} size={onPress ? 14 : 11} /> : null}
      <Text variant="caption" weight="medium" tone={selected ? 'primary' : undefined}>
        {tag.name}
      </Text>
      {tag.moderated ? <Icon name="shield-halved" size={onPress ? 10 : 8} tone="muted" /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Touchable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!selected, disabled: !!disabled }}
      accessibilityLabel={tag.name}
    >
      {body}
    </Touchable>
  );
}
