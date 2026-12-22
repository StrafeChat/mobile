/**
 * The full profile's Activity tab (the web's ProfileRecentActivity): what the person is playing
 * now, with the game's details from the instance's IGDB lookup, and the games they played in
 * the last 14 days when they keep recent activity. Names and IGDB text are plain text; covers
 * load only from the instance's image proxy; the one outside link is the game's IGDB page.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { t, currentLanguage } from '@web/i18n/t';
import { getMyRecentActivity, getRecentActivity } from '@web/api/games';
import { formatActivityDuration } from '@web/lib/activity';
import { formatPlayedAgo, gameByline, normalizeRecentGames, type RecentGame } from '@web/lib/gameDetails';
import { primeGameDetails } from '@web/stores/gameDetails';
import { activityElapsedLabel, useActivity, useGameDetails, type Activity } from '@/data';
import { useTheme } from '@/theme';
import { Button, Text, bidiIsolate, withAlpha } from '@/ui';
import { openLink } from '../links';
import { GameCover, useClock } from './ProfileActivity';
import { SectionLabel } from './SectionLabel';

export interface RecentActivityState {
  loading: boolean;
  failed: boolean;
  /** Known for oneself only. */
  enabled?: boolean;
  games: RecentGame[];
}

/** Loads recent activity for `userId` (oneself through @me, which also says whether it is on). */
export function useRecentActivity(userId: string, isSelf: boolean, enabled: boolean, retry: number): RecentActivityState | null {
  const [state, setState] = useState<RecentActivityState | null>(null);
  useEffect(() => {
    if (!enabled || !userId) {
      setState(null);
      return undefined;
    }
    let live = true;
    setState({ loading: true, failed: false, games: [] });
    const load = isSelf ? getMyRecentActivity() : getRecentActivity(userId);
    load
      .then((res) => {
        if (!live) return;
        const games = normalizeRecentGames(res?.games);
        for (const g of games) primeGameDetails(g.name, g.game);
        setState({ loading: false, failed: false, games, enabled: isSelf ? (res as { enabled?: boolean }).enabled === true : undefined });
      })
      .catch(() => live && setState({ loading: false, failed: true, games: [] }));
    return () => {
      live = false;
    };
  }, [userId, isSelf, enabled, retry]);
  return state;
}

function Card({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        gap: 12,
        padding: 14,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: withAlpha(theme.colors.border, 0.6),
        backgroundColor: withAlpha(theme.colors.background, 0.3),
      }}
    >
      {children}
    </View>
  );
}

function NowPlaying({ activity }: { activity: Activity }) {
  const details = useGameDetails(activity.name);
  const now = useClock(!!activity.started_at);
  const elapsed = activityElapsedLabel(activity.started_at, now);
  const byline = gameByline(details);
  return (
    <Card>
      <SectionLabel>{t('activity.playingNow')}</SectionLabel>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <GameCover name={activity.name} cover={details?.cover} size="lg" />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="body" weight="semibold">
            {bidiIsolate(activity.name)}
          </Text>
          {byline ? <Text variant="caption">{byline}</Text> : null}
          {elapsed ? (
            <Text variant="caption" tone="success" weight="medium">
              {elapsed}
            </Text>
          ) : null}
          {details?.platforms.length ? <Text variant="caption">{details.platforms.join(' · ')}</Text> : null}
        </View>
      </View>
      {details?.summary ? (
        <Text variant="body" numberOfLines={5}>
          {details.summary}
        </Text>
      ) : null}
      {details?.url ? (
        <Button title={t('activity.detailsFrom')} variant="link" size="sm" icon="arrow-up-right-from-square" style={{ alignSelf: 'flex-start' }} onPress={() => openLink(details.url!)} />
      ) : null}
    </Card>
  );
}

function RecentRow({ game, playing, now }: { game: RecentGame; playing: boolean; now: number }) {
  const looked = useGameDetails(game.game ? null : game.name);
  const details = game.game ?? looked;
  const byline = gameByline(details);
  const ms = game.lastPlayedAt - game.startedAt;
  const when = playing ? t('activity.playingNow') : t('activity.lastPlayed', { when: formatPlayedAgo(game.lastPlayedAt, now, currentLanguage()) });
  const length = !playing && ms >= 60_000 ? t('activity.elapsed', { duration: formatActivityDuration(ms, currentLanguage()) }) : '';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }} accessible accessibilityLabel={[game.name, byline, when, length].filter(Boolean).join(', ')}>
      <GameCover name={game.name} cover={details?.cover} size="sm" />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" weight="semibold" numberOfLines={1}>
          {bidiIsolate(game.name)}
        </Text>
        {byline ? (
          <Text variant="caption" numberOfLines={1}>
            {byline}
          </Text>
        ) : null}
        <Text variant="caption" tone={playing ? 'success' : 'muted'} numberOfLines={1}>
          {length ? `${when} · ${length}` : when}
        </Text>
      </View>
    </View>
  );
}

export function RecentActivityTab({
  userId,
  isSelf,
  state,
  onRetry,
  onOpenSettings,
}: {
  userId: string;
  isSelf: boolean;
  state: RecentActivityState | null;
  onRetry: () => void;
  onOpenSettings?: () => void;
}) {
  const live = useActivity(userId);
  const now = useClock(true);
  const games = state?.games ?? [];
  return (
    <View style={{ gap: 16 }} testID="profile-recent-activity">
      {live ? <NowPlaying activity={live} /> : null}
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <SectionLabel>{t('activity.recentTitle')}</SectionLabel>
          <Text variant="caption">{t('activity.recentWindow')}</Text>
        </View>
        {state?.loading ? (
          <ActivityIndicator style={{ paddingVertical: 16 }} />
        ) : state?.failed ? (
          <>
            <Text tone="danger">{t('activity.loadFailed')}</Text>
            <Button variant="secondary" title={t('common.retry')} onPress={onRetry} />
          </>
        ) : games.length ? (
          games.map((g) => <RecentRow key={g.name} game={g} playing={live?.name === g.name} now={now} />)
        ) : isSelf && state?.enabled === false ? (
          <View style={{ gap: 8 }}>
            <Text weight="semibold">{t('activity.recentOffTitle')}</Text>
            <Text tone="muted">{t('activity.recentOffBody')}</Text>
            {onOpenSettings ? <Button title={t('activity.openSettings')} size="sm" style={{ alignSelf: 'flex-start' }} onPress={onOpenSettings} /> : null}
          </View>
        ) : (
          <Text tone="muted">{t('activity.recentEmpty')}</Text>
        )}
      </View>
    </View>
  );
}
