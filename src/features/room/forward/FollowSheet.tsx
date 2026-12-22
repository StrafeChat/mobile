/**
 * Follow an announcement room into one of your rooms (the web's FollowAnnouncementDialog): what
 * its moderators publish then shows up there. Any plain text room can be picked; the server
 * decides (Manage Webhooks there, a room its instance hosts) and the refusal is said in words.
 */
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { t } from '@web/i18n/t';
import { ApiError } from '@web/api/ApiError';
import { followAnnouncementRoom } from '@web/api/messages';
import { spaces } from '@web/stores/spaces';
import { useSolid } from '@/bridge/solid';
import { ROOM_TYPE_TEXT } from '@/data/constants';
import { Button, FieldError, ListRow, SearchInput, Sheet, Text, haptics, toast, useExternalStore } from '@/ui';
import { closeFollowRoom, followRoomStore, type FollowRoomRequest } from '../presenters';
import { filterDestinations } from './forwardModel';
import { PickList, PickMark } from './PickList';

export function followErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'already_following') return t('announcements.alreadyFollowing');
    if (err.code === 'managed_on_origin') return t('announcements.followElsewhere');
    if (err.code === 'webhook_limit') return t('announcements.followFull');
    if (err.code === 'room_encrypted') return t('announcements.followEncrypted');
    if (err.status === 403) return t('announcements.followNoPermission');
  }
  return t('announcements.followFailed');
}

function FollowForm({ request, busy, setBusy }: { request: FollowRoomRequest; busy: boolean; setBusy: (b: boolean) => void }) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');
  const [error, setError] = useState('');
  const targets = useSolid(
    () =>
      spaces.spaces.flatMap((sp) =>
        (spaces.spaceRoomsBySpaceId[sp.id] ?? [])
          .filter((r) => r.type === ROOM_TYPE_TEXT && r.id !== request.roomId && r.e2ee_enabled !== true)
          .map((r) => ({ id: r.id, name: r.name, where: sp.name })),
      ),
    [request.roomId],
  );
  const shown = useMemo(() => filterDestinations(targets, query, 100), [targets, query]);

  async function follow() {
    const target = targets.find((x) => x.id === picked);
    if (!target || busy) return;
    setBusy(true);
    setError('');
    try {
      await followAnnouncementRoom(request.roomId, target.id);
      setBusy(false);
      haptics.success();
      toast.success(t('announcements.followed', { room: target.name, space: target.where }));
      closeFollowRoom();
    } catch (err) {
      setError(followErrorText(err));
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 12, paddingTop: 8 }}>
      <SearchInput value={query} onValueChange={setQuery} placeholder={t('announcements.followSearch')} accessibilityLabel={t('announcements.followSearch')} size="sm" />
      <PickList>
        {shown.map((x) => (
          <ListRow
            key={x.id}
            icon="hashtag"
            title={x.name}
            subtitle={x.where}
            trailing={<PickMark on={picked === x.id} />}
            accessibilityRole="radio"
            checked={picked === x.id}
            disabled={busy}
            onPress={() => {
              haptics.selection();
              setPicked(x.id);
              setError('');
            }}
            testID={`follow-into-${x.id}`}
          />
        ))}
      </PickList>
      {shown.length === 0 ? (
        <Text variant="caption" align="center">
          {t('announcements.followNone')}
        </Text>
      ) : null}
      <Text variant="caption">{t('announcements.followNote')}</Text>
      <FieldError message={error || undefined} />
      <Button title={t('announcements.follow')} icon="bullhorn" fullWidth loading={busy} disabled={!picked} onPress={() => void follow()} testID="follow-submit" />
    </View>
  );
}

export function FollowRoomSheetHost() {
  const request = useExternalStore(followRoomStore);
  const [shown, setShown] = useState<(FollowRoomRequest & { id: number }) | null>(request);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (request) setShown(request);
  }, [request]);
  return (
    <Sheet
      open={!!request}
      onClose={() => {
        closeFollowRoom();
        setShown(null);
      }}
      title={shown ? t('announcements.followTitle', { room: shown.roomName }) : undefined}
      description={shown ? t('announcements.followDescription', { space: shown.spaceName }) : undefined}
      icon="bullhorn"
      dismissible={!busy}
      testID="follow-sheet"
    >
      {shown ? <FollowForm key={shown.id} request={shown} busy={busy} setBusy={setBusy} /> : null}
    </Sheet>
  );
}
