/**
 * Forward a message (the web's ForwardMessageDialog, Discord's forwarding): search your PMs,
 * groups and space text rooms, pick up to five, add a comment if you like, send. Each room gets
 * its own copy, and the comment as a message after it. A message from an encrypted conversation
 * can only go to encrypted ones; the others are listed, cannot be picked and say why.
 *
 * When some rooms fail, only those stay picked: trying again never sends a second copy to a
 * room that already has one, and a room that has the copy but not the comment gets the comment.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { t } from '@web/i18n/t';
import { ApiError } from '@web/api/ApiError';
import { MAX_FORWARD_TARGETS } from '@web/lib/forwardMessages';
import { auth } from '@web/stores/auth';
import { forwardMessage, sendMessage } from '@web/stores/messages';
import { roomDisplayName, rooms } from '@web/stores/rooms';
import { spaces } from '@web/stores/spaces';
import { useSolid } from '@/bridge/solid';
import { roomParticipantPool } from '@/data/messages';
import { Banner, Button, ListRow, SearchInput, Sheet, Text, TextArea, haptics, toast, useExternalStore, Icon } from '@/ui';
import { closeForward, forwardStore, type ForwardRequest } from '../presenters';
import { canForwardTo, filterDestinations, forwardDestinations } from './forwardModel';
import { PickList, PickMark } from './PickList';

function reasonOf(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return t('forward.noPermission');
    if (err.status === 429) return t('forward.slowDown');
  }
  return err instanceof Error && err.message ? err.message : t('forward.failed');
}

function ForwardForm({ request, busy, setBusy }: { request: ForwardRequest; busy: boolean; setBusy: (b: boolean) => void }) {
  const { message, spaceId } = request;
  const sourceEncrypted = message.notEncrypted !== true;
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [failed, setFailed] = useState<{ name: string; reason: string }[]>([]);
  /** Rooms that have the copy already (their comment failed): a retry sends only the comment. */
  const copied = useRef(new Set<string>());
  const destinations = useSolid(() => {
    const uid = auth.user?.id ?? '';
    return forwardDestinations(
      rooms.rooms.map((r) => ({ id: r.id, type: r.type, name: roomDisplayName(r, uid), last_message_id: r.last_message_id, e2ee_enabled: r.e2ee_enabled })),
      spaces.spaces.map((sp) => ({
        name: sp.name,
        rooms: (spaces.spaceRoomsBySpaceId[sp.id] ?? []).map((r) => ({ id: r.id, type: r.type, name: r.name, announcement: r.announcement, e2ee_enabled: r.e2ee_enabled })),
      })),
    );
  });
  const shown = useMemo(() => filterDestinations(destinations, query), [destinations, query]);

  function toggle(id: string) {
    haptics.selection();
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= MAX_FORWARD_TARGETS ? prev : [...prev, id]));
  }

  async function send() {
    if (picked.length === 0 || busy) return;
    setBusy(true);
    setFailed([]);
    const note = comment.trim();
    const names = {
      people: roomParticipantPool(message.room_id),
      ...(spaceId ? { roles: spaces.spaces.find((s) => s.id === spaceId)?.roles } : {}),
      roomName: (id: string) => (spaceId ? spaces.spaceRoomsBySpaceId[spaceId]?.find((r) => r.id === id)?.name : undefined),
    };
    const errors: { id: string; name: string; reason: string }[] = [];
    for (const id of picked) {
      try {
        if (!copied.current.has(id)) {
          await forwardMessage(id, message, spaceId ?? undefined, names);
          copied.current.add(id);
        }
        if (note) await sendMessage(id, note);
        copied.current.delete(id);
      } catch (err) {
        errors.push({ id, name: destinations.find((d) => d.id === id)?.name ?? id, reason: reasonOf(err) });
      }
    }
    setBusy(false);
    if (errors.length > 0) {
      setPicked(errors.map((e) => e.id));
      setFailed(errors);
      haptics.error();
      return;
    }
    haptics.success();
    toast.success(t('mobile.chat.forwarded'));
    closeForward();
  }

  return (
    <View style={{ gap: 12, paddingTop: 8 }}>
      <SearchInput value={query} onValueChange={setQuery} placeholder={t('forward.search')} accessibilityLabel={t('forward.search')} size="sm" />
      {sourceEncrypted ? <Banner tone="info" icon="lock" message={t('forward.encryptedOnly')} /> : null}
      <PickList>
        {shown.map((d) => {
          const on = picked.includes(d.id);
          const allowed = canForwardTo(sourceEncrypted, d);
          const full = !on && picked.length >= MAX_FORWARD_TARGETS;
          return (
            <ListRow
              key={d.id}
              icon={d.icon}
              title={d.name}
              subtitle={allowed ? d.where || undefined : t('forward.notEncrypted')}
              titleAccessory={d.encrypted ? <Icon name="lock" size={10} tone="primary" style={{ marginStart: 6 }} accessibilityLabel={t('room.e2eeBadge')} /> : undefined}
              trailing={<PickMark on={on} />}
              accessibilityRole="checkbox"
              checked={on}
              disabled={busy || !allowed || full}
              onPress={() => toggle(d.id)}
              testID={`forward-to-${d.id}`}
            />
          );
        })}
      </PickList>
      {shown.length === 0 ? (
        <Text variant="caption" align="center">
          {t('forward.none')}
        </Text>
      ) : null}
      <TextArea label={t('forward.comment')} placeholder={t('forward.commentPlaceholder')} value={comment} onChangeText={setComment} maxLength={4000} disabled={busy} />
      {failed.length > 0 ? <Banner tone="error" message={failed.map((f) => t('forward.failedTo', { name: f.name, reason: f.reason })).join('\n')} /> : null}
      <Button
        title={picked.length > 1 ? t('forward.sendMany', { n: picked.length }) : t('forward.send')}
        icon="share"
        fullWidth
        loading={busy}
        disabled={picked.length === 0}
        onPress={() => void send()}
        testID="forward-send"
      />
    </View>
  );
}

export function ForwardSheetHost() {
  const request = useExternalStore(forwardStore);
  const [shown, setShown] = useState<(ForwardRequest & { id: number }) | null>(request);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (request) setShown(request);
  }, [request]);
  return (
    <Sheet
      open={!!request}
      onClose={() => {
        closeForward();
        setShown(null);
      }}
      title={t('forward.title')}
      description={t('forward.description', { max: MAX_FORWARD_TARGETS })}
      icon="share"
      dismissible={!busy}
      testID="forward-sheet"
    >
      {shown ? <ForwardForm key={shown.id} request={shown} busy={busy} setBusy={setBusy} /> : null}
    </Sheet>
  );
}
