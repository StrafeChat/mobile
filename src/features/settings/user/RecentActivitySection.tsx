/**
 * Recent activity (the web's Settings -> Activity -> Recent activity): whether the instance keeps
 * the games this account played in the last 14 days for its profile, and what it keeps now, to
 * remove one or all. The phone shares no games itself; the desktop app does. Turning it off
 * deletes the list on the server.
 */
import { useEffect, useState } from 'react';
import { t, currentLanguage } from '@web/i18n/t';
import { getMyRecentActivity, removeRecentActivity, setRecentActivityEnabled } from '@web/api/games';
import { formatPlayedAgo, normalizeRecentGames, type RecentGame } from '@web/lib/gameDetails';
import { primeGameDetails } from '@web/stores/gameDetails';
import { confirmDialog } from '@web/stores/confirmDialog';
import { useGameDetails } from '@/data';
import { Button, IconButton, ListSection } from '@/ui';
import { GameCover, useClock } from '@/features/room/profile/ProfileActivity';
import { Note, SettingItem, SettingToggle } from '../components/rows';

function GameRow({ game, busy, onRemove }: { game: RecentGame; busy: boolean; onRemove: () => void }) {
  const looked = useGameDetails(game.game ? null : game.name);
  const details = game.game ?? looked;
  const now = useClock(false);
  return (
    <SettingItem
      leading={<GameCover name={game.name} cover={details?.cover} size="sm" />}
      title={game.name}
      description={t('activity.lastPlayed', { when: formatPlayedAgo(game.lastPlayedAt, now, currentLanguage()) })}
      trailing={<IconButton icon="xmark" label={t('settings.activity.recentRemove')} disabled={busy} onPress={onRemove} />}
    />
  );
}

export function RecentActivitySection() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [games, setGames] = useState<RecentGame[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  function apply(res: { enabled?: boolean; games?: unknown[] } | undefined) {
    const list = normalizeRecentGames(res?.games);
    for (const g of list) primeGameDetails(g.name, g.game);
    setEnabled(res?.enabled === true);
    setGames(list);
  }

  useEffect(() => {
    let live = true;
    getMyRecentActivity()
      .then((res) => live && apply(res))
      .catch(() => live && setError(t('settings.activity.recentLoadFailed')));
    return () => {
      live = false;
    };
  }, []);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError('');
    try {
      await fn();
    } catch {
      setError(t('settings.activity.recentSaveFailed'));
    } finally {
      setBusy('');
    }
  }

  async function clearAll() {
    const ok = await confirmDialog({
      title: t('settings.activity.recentClearTitle'),
      body: t('settings.activity.recentClearBody'),
      confirmLabel: t('settings.activity.recentClear'),
      tone: 'danger',
    });
    if (ok) {
      void run('clear', async () => {
        await removeRecentActivity();
        setGames([]);
      });
    }
  }

  return (
    <>
      <ListSection title={t('settings.activity.recentTitle')}>
        <SettingToggle
          icon="clock-rotate-left"
          title={t('settings.activity.recentToggle')}
          description={t('settings.activity.recentHint')}
          error={error}
          value={enabled === true}
          busy={busy === 'toggle'}
          disabled={enabled === null}
          onValueChange={(on) => void run('toggle', async () => apply(await setRecentActivityEnabled(on)))}
          testID="recent-activity-enabled"
        />
        {enabled
          ? games.length
            ? games.map((g) => (
                <GameRow
                  key={g.name}
                  game={g}
                  busy={busy === g.name}
                  onRemove={() =>
                    void run(g.name, async () => {
                      await removeRecentActivity(g.name);
                      setGames((list) => list.filter((x) => x.name !== g.name));
                    })
                  }
                />
              ))
            : <SettingItem icon="gamepad" title={t('settings.activity.recentEmpty')} />
          : null}
      </ListSection>
      <Note>{`${t('settings.activity.recentOffNote')} ${t('settings.activity.recentDesktopNote')}`}</Note>
      {enabled && games.length ? (
        <Button title={t('settings.activity.recentClear')} variant="link" size="sm" loading={busy === 'clear'} style={{ alignSelf: 'flex-start', marginHorizontal: 16 }} onPress={() => void clearAll()} />
      ) : null}
    </>
  );
}
