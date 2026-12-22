/**
 * One theme in Discover (the web's ThemeCard): its miniature, author and tags, and Install - which
 * keeps a copy under Appearance and switches to it. Installing again after the author changed it
 * updates that copy.
 */
import { memo, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { t } from '@web/i18n/t';
import type { DiscoverEntry } from '@web/api/discover';
import { isApiError } from '@web/api/ApiError';
import { translateCaughtApiError } from '@web/lib/formatApiError';
import { installDiscoverTheme, installedTheme, themeOfEntry } from '@web/lib/themeInstall';
import { appearance, setThemeId } from '@web/stores/appearance';
import { useSolid } from '@/bridge/solid';
import { useTheme } from '@/theme';
import { Button, FieldError, Text, withAlpha } from '@/ui';
import { ThemeMiniPreview } from '@/features/settings/user/AppearanceScreen';

function themeError(err: unknown): string {
  if (isApiError(err) && err.code === 'theme_invalid') return t('discover.themes.invalid');
  return translateCaughtApiError(err, t)[0] ?? t('discover.themes.failed');
}

export const ThemeListingCard = memo(function ThemeListingCard({ entry }: { entry: DiscoverEntry }) {
  const theme = useTheme();
  const card = entry.theme!;
  const shown = useMemo(() => themeOfEntry(entry), [entry]);
  const state = useSolid(() => {
    const mine = installedTheme(entry.id);
    return !mine ? 'none' : appearance.themeId === mine.id ? 'inUse' : 'installed';
  }, [entry.id]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function install() {
    const mine = installedTheme(entry.id);
    if (mine && state === 'installed') {
      setThemeId(mine.id);
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (!(await installDiscoverTheme(entry))) setError(t('discover.themes.cannotApply'));
    } catch (err) {
      setError(themeError(err));
    } finally {
      setBusy(false);
    }
  }

  const author = card.author ? card.author.display_name || card.author.username : '';
  const kind = card.appearance === 'light' ? t('settings.appearance.theme.light') : t('settings.appearance.theme.dark');
  const title = state === 'inUse' ? t('discover.themes.inUse') : state === 'installed' ? t('discover.themes.use') : t('discover.themes.install');
  return (
    <View style={[styles.card, { borderColor: theme.colors.border, backgroundColor: theme.colors.card, borderRadius: theme.radii.xl }]} testID={`theme-listing-${entry.id}`}>
      {shown ? <ThemeMiniPreview theme={shown} /> : null}
      <View>
        <Text variant="heading" numberOfLines={1}>
          {card.name}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {author ? `${t('discover.themes.by', { name: author })} · ${kind}` : kind}
        </Text>
      </View>
      {entry.tagline ? (
        <Text tone="muted" numberOfLines={2}>
          {entry.tagline}
        </Text>
      ) : null}
      {entry.tags.length > 0 ? (
        <View style={styles.tags}>
          {entry.tags.map((tag) => (
            <View key={tag} style={[styles.tag, { backgroundColor: withAlpha(theme.colors.muted, 0.6), borderRadius: theme.radii.sm }]}>
              <Text variant="caption" weight="medium">
                {tag}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <FieldError message={error} />
      <Button
        title={title}
        icon={state === 'inUse' ? 'check' : undefined}
        size="sm"
        fullWidth
        variant={state === 'inUse' ? 'outline' : 'primary'}
        disabled={state === 'inUse' || !shown}
        loading={busy}
        onPress={() => void install()}
        accessibilityLabel={`${title}: ${card.name}`}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 10 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { paddingHorizontal: 6, paddingVertical: 2 },
});
