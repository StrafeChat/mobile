/**
 * Discord's "New Post" (the web's CreatePostModal) as a bottom sheet: the forum's guidelines,
 * a title, the forum's tags (at most five; moderated ones only with Manage Threads; at least
 * one when the forum asks) and the first message. The post is created, then its body sent as
 * the post's first message through the ordinary send path, and the post opens.
 */
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { MAX_POST_TAGS, type ForumTag } from '@web/api/spaces';
import { createPost, MAX_THREAD_NAME_LENGTH } from '@web/api/threads';
import { spaces, upsertSpaceRoomFromPayload } from '@web/stores/spaces';
import { sendMessage } from '@web/stores/messages';
import { t } from '@web/i18n/t';
import { snapshot } from '@/bridge/solid';
import { useDerived, deepEqual, useRoomGates } from '@/data';
import { useTheme } from '@/theme';
import { Button, Input, Sheet, Text, TextArea, haptics, useExternalStore, withAlpha } from '@/ui';
import { closeCreatePost, createPostStore, type CreatePostRequest } from '../presenters';
import { errorMessage } from '../util';
import { openThreadScreen } from '../navigation';
import { ForumTagChip } from './ForumTagChip';
import { MessageBody } from '@/features/chat';

/** The most a post's first message may say (the message limit). */
const MAX_BODY = 4000;

/** A forum's name, guidelines and settings from the store (plain copy). */
export function useForumRoom(spaceId: string, forumId: string) {
  return useDerived(
    `room:forum:${spaceId}:${forumId}`,
    () => {
      const r = spaces.spaceRoomsBySpaceId[spaceId]?.find((x) => x.id === forumId);
      return r
        ? {
            name: r.name ?? '',
            topic: r.topic ?? '',
            forum: r.forum ? snapshot(r.forum) : undefined,
          }
        : undefined;
    },
    deepEqual,
  );
}

function CreatePostForm({ request, busy, setBusy }: { request: CreatePostRequest; busy: boolean; setBusy: (b: boolean) => void }) {
  const theme = useTheme();
  const forum = useForumRoom(request.spaceId, request.forumId);
  const gates = useRoomGates(request.forumId, request.spaceId);
  const canManageThreads = !!gates?.canManageThreads;
  const offered: ForumTag[] = forum?.forum?.tags ?? [];
  const requireTag = forum?.forum?.require_tag === true && offered.length > 0;
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState('');

  function toggle(id: string) {
    setError('');
    setTags((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= MAX_POST_TAGS ? prev : [...prev, id]));
  }

  async function submit() {
    const name = title.trim().slice(0, MAX_THREAD_NAME_LENGTH);
    if (!name || !body.trim()) return;
    if (requireTag && tags.length === 0) {
      setError(t('forum.errors.tagRequired'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const raw = await createPost(request.forumId, {
        name,
        applied_tags: tags,
      });
      const post = upsertSpaceRoomFromPayload(request.spaceId, raw);
      const postId = post?.id ?? String((raw as { id?: unknown }).id ?? '');
      try {
        await sendMessage(postId, body.trim());
      } catch (e) {
        // The post exists and its body can be written in it.
        console.warn('[forum] sending the post body failed', e);
      }
      haptics.success();
      setBusy(false);
      closeCreatePost();
      request.onCreated?.(postId);
      if (postId) openThreadScreen(postId, request.spaceId);
    } catch (e) {
      setError(errorMessage(e, 'forum.errors.createFailed'));
      setBusy(false);
    }
  }

  const ready = !!title.trim() && !!body.trim() && (!requireTag || tags.length > 0) && !busy;

  return (
    <View style={{ gap: 16, paddingTop: 8 }}>
      {forum?.topic.trim() ? (
        <View
          style={{
            padding: 10,
            gap: 4,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: withAlpha(theme.colors.muted, 0.2),
          }}
        >
          <Text variant="caption" weight="semibold" tone="muted">
            {t('forum.guidelines')}
          </Text>
          <MessageBody
            text={forum.topic}
            roomId={request.forumId}
            spaceId={request.spaceId}
            allowLinkPreviews={false}
            inlineOnly
            small
            numberOfLines={6}
          />
        </View>
      ) : null}
      <Input
        label={t('forum.postTitle')}
        placeholder={t('forum.postTitlePlaceholder')}
        value={title}
        onChangeText={(v) => {
          setTitle(v);
          setError('');
        }}
        maxLength={MAX_THREAD_NAME_LENGTH}
        autoFocus
        disabled={busy}
      />
      {offered.length > 0 ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="label">
              {t('forum.tags')}
              {requireTag ? ' *' : ''}
            </Text>
            <Text variant="caption" tone="muted">
              {t('forum.tagLimit', { max: MAX_POST_TAGS })}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {offered.map((tag) => {
              const on = tags.includes(tag.id);
              const locked = tag.moderated === true && !canManageThreads;
              return (
                <ForumTagChip
                  key={tag.id}
                  tag={tag}
                  selected={on}
                  disabled={busy || locked || (!on && tags.length >= MAX_POST_TAGS)}
                  onPress={() => toggle(tag.id)}
                />
              );
            })}
          </View>
        </View>
      ) : null}
      <TextArea
        label={t('forum.postBody')}
        placeholder={t('forum.postBodyPlaceholder')}
        value={body}
        onChangeText={(v) => {
          setBody(v);
          setError('');
        }}
        maxLength={MAX_BODY}
        minRows={5}
        disabled={busy}
        error={error || undefined}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title={t('common.cancel')} variant="ghost" style={{ flex: 1 }} disabled={busy} onPress={closeCreatePost} />
        <Button title={t('forum.post')} style={{ flex: 1 }} loading={busy} disabled={!ready} onPress={() => void submit()} />
      </View>
    </View>
  );
}

/** Root-mounted: renders whatever openCreatePost asked for. */
export function CreatePostSheetHost() {
  const request = useExternalStore(createPostStore);
  const [busy, setBusy] = useState(false);
  const last = useRef(request);
  if (request) last.current = request;
  const shown = last.current;
  useEffect(() => {
    if (!request) setBusy(false);
  }, [request]);
  return (
    <Sheet
      open={!!request}
      onClose={() => {
        if (!busy) closeCreatePost();
      }}
      dismissible={!busy}
      icon="comments"
      title={t('forum.newPost')}
      scrollable
      testID="create-post-sheet"
    >
      {shown ? <CreatePostForm key={String(shown.id)} request={shown} busy={busy} setBusy={setBusy} /> : null}
    </Sheet>
  );
}
