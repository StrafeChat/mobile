/**
 * What the person is playing and listening to, on the profile sheet and the full profile (the web's
 * ProfileActivity, components/ActivityStatus): "Playing a game", the game's name and how long,
 * "for 1 hr 2 min", moving on while the card is open; and the song with its cover (through the
 * instance's image proxy), artist, album and how far in they are.
 *
 * Read live from the presence store by user id - the profile subject is a snapshot taken when
 * the sheet opened and would freeze both the game and the clock. Nothing renders while they
 * are not playing, or are offline or invisible. The name is plain text (never a link,
 * markdown, emoji or mentions), isolated so a right-to-left one cannot reorder the line.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { t } from '@web/i18n/t';
import { formatTrackTime } from '@web/lib/activity';
import { gameByline } from '@web/lib/gameDetails';
import { activityElapsedLabel, listeningLabel, useActivity, useGameDetails, useListening, type Activity, type ListeningActivity } from '@/data';
import { useTheme } from '@/theme';
import { Icon, SentenceWithName, Text, bidiIsolate, withAlpha } from '@/ui';
import { SectionLabel } from './SectionLabel';

/** How often the duration is re-read: within the minute, like the web's 15 s clock. */
const CLOCK_MS = 15_000;

/** Date.now(), re-read every CLOCK_MS while `ticking` (and the component is mounted). */
export function useClock(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, [ticking]);
  return now;
}

const COVER_SIZES = { sm: { width: 32, height: 44 }, md: { width: 40, height: 56 }, lg: { width: 72, height: 96 } } as const;

/**
 * A game's cover from the instance's image proxy (the web's GameCover), or the gamepad tile
 * when there is none or it fails to load.
 */
export function GameCover({ name, cover, size = 'md' }: { name: string; cover?: string; size?: keyof typeof COVER_SIZES }) {
  const theme = useTheme();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [cover]);
  const box = { ...COVER_SIZES[size], borderRadius: size === 'lg' ? theme.radii.lg : theme.radii.md };
  if (cover && !failed) {
    return (
      <Image
        source={{ uri: cover }}
        style={[box, { backgroundColor: theme.colors.muted }]}
        contentFit="cover"
        recyclingKey={cover}
        accessibilityLabel={t('activity.coverAlt', { name })}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <View style={[box, { alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(theme.colors.primary, 0.15) }]}>
      <Icon name="gamepad" size={size === 'lg' ? 24 : 16} color={theme.colors.primary} />
    </View>
  );
}

function ActivityCard({ activity }: { activity: Activity }) {
  const theme = useTheme();
  const now = useClock(!!activity.started_at);
  const elapsed = activityElapsedLabel(activity.started_at, now);
  const heading = t('activity.playingGame');
  const details = useGameDetails(activity.name);
  const byline = gameByline(details);
  return (
    <View
      accessible
      accessibilityLabel={[heading, activity.name, elapsed].filter(Boolean).join(', ')}
      testID="profile-activity"
    >
      <SectionLabel>{heading}</SectionLabel>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderColor: withAlpha(theme.colors.border, 0.7),
          backgroundColor: withAlpha(theme.colors.muted, 0.3),
        }}
      >
        <GameCover name={activity.name} cover={details?.cover} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="label" weight="semibold" numberOfLines={1}>
            {bidiIsolate(activity.name)}
          </Text>
          {byline ? (
            <Text variant="caption" numberOfLines={1} style={{ marginTop: 2 }}>
              {byline}
            </Text>
          ) : null}
          {elapsed ? (
            <Text variant="caption" numberOfLines={1} style={{ marginTop: 2 }}>
              {elapsed}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const ART = 56;

/** The album cover from the instance's image proxy, or the music tile without one. */
function SongArt({ song }: { song: ListeningActivity }) {
  const theme = useTheme();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [song.art]);
  const box = { width: ART, height: ART, borderRadius: theme.radii.md };
  if (song.art && !failed) {
    return (
      <Image
        source={{ uri: song.art }}
        style={[box, { backgroundColor: theme.colors.muted }]}
        contentFit="cover"
        recyclingKey={song.art}
        accessibilityLabel={t('activity.artAlt', { name: song.album || song.name })}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <View style={[box, { alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(theme.colors.primary, 0.15) }]}>
      <Icon name="music" size={18} color={theme.colors.primary} />
    </View>
  );
}

/** How far into the track they are; nothing when its length is unknown. */
function TrackProgress({ song }: { song: ListeningActivity }) {
  const theme = useTheme();
  const start = song.started_at ?? 0;
  const length = start && song.ends_at ? song.ends_at - start : 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (length <= 0) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [start, length]);
  if (length <= 0) return null;
  const played = Math.min(length, Math.max(0, now - start));
  return (
    // Time runs left to right in every language, like the web's bar.
    <View style={{ marginTop: 6, direction: 'ltr' }}>
      <View style={{ height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: theme.colors.muted }}>
        <View
          style={{ height: 4, borderRadius: 2, width: `${(played / length) * 100}%`, backgroundColor: withAlpha(theme.colors.foreground, 0.7) }}
        />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Text variant="caption">{formatTrackTime(played)}</Text>
        <Text variant="caption">{formatTrackTime(length)}</Text>
      </View>
    </View>
  );
}

function ListeningCard({ song }: { song: ListeningActivity }) {
  const theme = useTheme();
  const heading = song.player ? listeningLabel(bidiIsolate(song.player)) : t('activity.listeningMusic');
  const byArtist = (name: string) => t('activity.byArtist', { name });
  const onAlbum = (name: string) => t('activity.onAlbum', { name });
  return (
    <View testID="profile-listening">
      <SectionLabel>{heading}</SectionLabel>
      <View
        accessible
        accessibilityLabel={[song.name, song.artist ? byArtist(song.artist) : '', song.album ? onAlbum(song.album) : ''].filter(Boolean).join(', ')}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderColor: withAlpha(theme.colors.border, 0.7),
          backgroundColor: withAlpha(theme.colors.muted, 0.3),
        }}
      >
        <SongArt song={song} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="label" weight="semibold" numberOfLines={1}>
            {bidiIsolate(song.name)}
          </Text>
          {song.artist ? <SentenceWithName sentence={byArtist} name={song.artist} style={{ marginTop: 2 }} /> : null}
          {song.album ? <SentenceWithName sentence={onAlbum} name={song.album} style={{ marginTop: 2 }} /> : null}
          <TrackProgress song={song} />
        </View>
      </View>
    </View>
  );
}

/** The cards for `userId`, or nothing when they are doing neither (or not around). */
export function ProfileActivity({ userId }: { userId: string | null | undefined }) {
  const activity = useActivity(userId);
  const song = useListening(userId);
  if (!activity && !song) return null;
  return (
    <View style={{ gap: 12 }}>
      {activity ? <ActivityCard activity={activity} /> : null}
      {song ? <ListeningCard song={song} /> : null}
    </View>
  );
}
