/**
 * A forum's Posts page (the web's ForumSettingsEditor): the tags posts can apply (up to 20, each
 * optionally moderated and with an emoji), whether a post needs one, the reaction offered on
 * every post, and the default order and layout. Saving sends the whole document.
 */
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { t } from '@web/i18n/t';
import {
  FORUM_LAYOUT_GALLERY,
  FORUM_LAYOUT_LIST,
  FORUM_SORT_ACTIVITY,
  FORUM_SORT_CREATION,
  MAX_FORUM_TAGS,
  MAX_FORUM_TAG_NAME,
  patchSpaceRoom,
  type ForumEmoji,
  type ForumTag,
} from '@web/api/spaces';
import { defaultForumSettings } from '@web/lib/forum';
import { refreshSpaceRooms } from '@web/stores/spaces';
import { EmojiPickerSheet } from '@/features/composer/components/EmojiPickerSheet';
import { ForumEmojiView } from '@/features/room/forum/ForumTagChip';
import { useTheme } from '@/theme';
import { Button, Checkbox, Icon, IconButton, Input, SegmentedControl, Text, Touchable } from '@/ui';
import { FormCard, SectionTitle } from '../components/rows';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { forumDraft, forumSettingsOf, newForumTag, type ForumDraft } from './forumLogic';
import { RoomPage } from './RoomPage';
import type { RoomSettingsData } from './useRoomSettings';

function EmojiButton({ value, label, disabled, onPress, onClear }: { value?: ForumEmoji; label: string; disabled: boolean; onPress: () => void; onClear: () => void }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Touchable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{ width: 44, height: 44, borderRadius: theme.radii.md, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center' }}
      >
        {value ? <ForumEmojiView emoji={value} size={22} /> : <Icon name="face-smile" size={18} tone="muted" />}
      </Touchable>
      {value && !disabled ? <IconButton icon="xmark" size="sm" label={t('forum.settings.clearEmoji')} onPress={onClear} /> : null}
    </View>
  );
}

function Posts({ data, setError }: { data: RoomSettingsData; setError: (m: string) => void }) {
  const room = data.room!;
  const [initial] = useState<ForumDraft>(() => forumDraft(room.forum ?? defaultForumSettings()));
  const [draft, setDraft] = useState<ForumDraft>(initial);
  /** Which emoji the picker is choosing: a tag's id, or the default reaction. */
  const [picking, setPicking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const seq = useRef(0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const disabled = !data.canManageRooms || busy;
  useUnsavedGuard(dirty && data.canManageRooms && !done);
  useEffect(() => {
    if (done && router.canGoBack()) router.back();
  }, [done]);

  const patch = (p: Partial<ForumDraft>) => {
    setError('');
    setDraft((d) => ({ ...d, ...p }));
  };
  const patchTag = (id: string, p: Partial<ForumTag>) => {
    setError('');
    setDraft((d) => ({ ...d, tags: d.tags.map((tag) => (tag.id === id ? { ...tag, ...p } : tag)) }));
  };

  async function save() {
    if (!data.spaceId || disabled) return;
    const forum = forumSettingsOf(draft);
    if (!forum) {
      setError(t('forum.settings.tagInvalid'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await patchSpaceRoom(data.spaceId, room.id, { forum });
      void refreshSpaceRooms(data.spaceId).catch(() => undefined);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('roomSettings.saveFailed'));
      setBusy(false);
    }
  }

  return (
    <>
      <SectionTitle title={`${t('forum.settings.tags')} · ${t('forum.settings.tagCount', { n: draft.tags.length, max: MAX_FORUM_TAGS })}`} />
      <FormCard>
        <Text variant="caption">{t('forum.settings.tagsHint')}</Text>
        {draft.tags.map((tag) => (
          <View key={tag.id} style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <EmojiButton
                value={tag.emoji}
                label={t('forum.settings.tagEmoji')}
                disabled={disabled}
                onPress={() => setPicking(tag.id)}
                onClear={() => patchTag(tag.id, { emoji: undefined })}
              />
              <View style={{ flex: 1 }}>
                <Input
                  value={tag.name}
                  onChangeText={(name) => patchTag(tag.id, { name })}
                  placeholder={t('forum.settings.tagName')}
                  accessibilityLabel={t('forum.settings.tagName')}
                  maxLength={MAX_FORUM_TAG_NAME}
                  disabled={disabled}
                />
              </View>
              <IconButton
                icon="trash"
                tone="danger"
                label={t('forum.settings.removeTag', { name: tag.name || '?' })}
                disabled={disabled}
                onPress={() => patch({ tags: draft.tags.filter((x) => x.id !== tag.id) })}
              />
            </View>
            <Checkbox checked={tag.moderated === true} onChange={(moderated) => patchTag(tag.id, { moderated })} disabled={disabled} label={t('forum.settings.moderated')} />
          </View>
        ))}
        <Button
          title={t('forum.settings.addTag')}
          icon="plus"
          variant="outline"
          size="sm"
          disabled={disabled || draft.tags.length >= MAX_FORUM_TAGS}
          onPress={() => patch({ tags: [...draft.tags, newForumTag(++seq.current)] })}
          testID="forum-add-tag"
        />
        <Checkbox
          checked={draft.requireTag}
          onChange={(requireTag) => patch({ requireTag })}
          disabled={disabled}
          label={t('forum.settings.requireTag')}
          description={t('forum.settings.requireTagHint')}
        />
      </FormCard>
      <SectionTitle title={t('forum.settings.defaultReaction')} />
      <FormCard>
        <Text variant="caption">{t('forum.settings.defaultReactionHint')}</Text>
        <EmojiButton
          value={draft.reaction}
          label={t('forum.settings.defaultReaction')}
          disabled={disabled}
          onPress={() => setPicking('reaction')}
          onClear={() => patch({ reaction: undefined })}
        />
      </FormCard>
      <SectionTitle title={t('forum.settings.defaultSort')} />
      <FormCard>
        <SegmentedControl<string>
          value={String(draft.sort === FORUM_SORT_CREATION ? FORUM_SORT_CREATION : FORUM_SORT_ACTIVITY)}
          onChange={(v) => patch({ sort: Number(v) })}
          accessibilityLabel={t('forum.settings.defaultSort')}
          items={[
            { id: String(FORUM_SORT_ACTIVITY), label: t('forum.sortActivity'), disabled },
            { id: String(FORUM_SORT_CREATION), label: t('forum.sortCreation'), disabled },
          ]}
        />
        <Text variant="label">{t('forum.settings.defaultLayout')}</Text>
        <SegmentedControl<string>
          value={String(draft.layout === FORUM_LAYOUT_GALLERY ? FORUM_LAYOUT_GALLERY : FORUM_LAYOUT_LIST)}
          onChange={(v) => patch({ layout: Number(v) })}
          accessibilityLabel={t('forum.settings.defaultLayout')}
          items={[
            { id: String(FORUM_LAYOUT_LIST), label: t('forum.layoutList'), icon: 'list', disabled },
            { id: String(FORUM_LAYOUT_GALLERY), label: t('forum.layoutGallery'), icon: 'images', disabled },
          ]}
        />
      </FormCard>
      <View style={{ padding: 12 }}>
        <Button title={t('roomSettings.save')} fullWidth loading={busy} disabled={disabled || !dirty} onPress={() => void save()} testID="forum-save" />
      </View>
      <EmojiPickerSheet
        open={picking !== null}
        onClose={() => setPicking(null)}
        {...(data.spaceId ? { customEmojiSpaceId: data.spaceId } : {})}
        onPick={(pick) => {
          const emoji: ForumEmoji = pick.custom ? { id: pick.custom.id } : { name: pick.unicode };
          if (picking === 'reaction') patch({ reaction: emoji });
          else if (picking) patchTag(picking, { emoji });
          setPicking(null);
        }}
      />
    </>
  );
}

export function RoomForumScreen() {
  return <RoomPage page="forum">{(data, { setError }) => <Posts data={data} setError={setError} />}</RoomPage>;
}
