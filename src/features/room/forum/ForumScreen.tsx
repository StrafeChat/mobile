/**
 * A forum room (the web's ForumView) as a pushed screen: its guidelines, a tag filter, the sort
 * (latest activity or date posted, starting from the forum's default), and its posts as the
 * server lists them - pinned first, each with its tags, first message, reply count and the
 * default reaction's count - then, on request, the archived ones. New Post starts the create
 * sheet; tapping a post opens it as a thread. The list is re-read when the screen comes back
 * into focus, on pull-to-refresh, and when the forum's posts change in the store.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FORUM_SORT_CREATION, type ForumTag } from '@web/api/spaces';
import { listPosts, type ForumPost } from '@web/api/threads';
import { spaces, spaceRoomFromPayload, upsertSpaceRoomFromPayload } from '@web/stores/spaces';
import { emojiReactionKey, postFromPayload } from '@web/lib/forum';
import { formatMessageTimestamp } from '@web/lib/utils/datetime';
import { t } from '@web/i18n/t';
import { ROOM_TYPE_THREAD, useDerived, useRoomGates, useUserDisplay } from '@/data';
import { useTheme } from '@/theme';
import { Button, EmptyState, Header, Icon, ListRow, SegmentedControl, Spinner, Text, Touchable, withAlpha } from '@/ui';
import { goBack, openThreadScreen } from '../navigation';
import { openCreatePost } from '../presenters';
import { ReadableWidth } from '../shared/ReadableWidth';
import { ForumEmojiView, ForumTagChip } from './ForumTagChip';
import { useForumRoom } from './CreatePostSheet';
import { MessageBody } from '@/features/chat';

type Sort = 'activity' | 'creation';

interface PostItem {
  raw: ForumPost;
  id: string;
  name: string;
  tags: string[];
  pinned: boolean;
  locked: boolean;
  replies: number;
  ownerId: string;
  createdAt: string;
  preview: string;
  reactions: { emoji: string; count: number }[];
}

function toItem(raw: ForumPost): PostItem | null {
  const room = spaceRoomFromPayload(raw as unknown as Record<string, unknown>);
  if (!room) return null;
  const post = postFromPayload((raw as { post?: unknown }).post);
  const m = raw.message;
  const text = (m?.plaintext ?? '').replace(/\s+/g, ' ').trim();
  return {
    raw,
    id: room.id,
    name: room.name ?? '',
    tags: post?.tags ?? [],
    pinned: post?.pinned === true,
    locked: room.thread?.locked === true,
    // The first message is the post's body, not a reply.
    replies: Math.max(0, (room.thread?.message_count ?? 0) - (m ? 1 : 0)),
    ownerId: room.thread?.owner_id ?? m?.sender_id ?? '',
    createdAt: room.created_at,
    preview: text || (m?.attachments?.length ? (m.attachments[0]?.filename ?? '') : ''),
    reactions: m?.reactions ?? [],
  };
}

function PostCard({
  item,
  spaceId,
  tags,
  reactionKey,
  onPress,
}: {
  item: PostItem;
  spaceId: string;
  tags: ForumTag[];
  reactionKey: string | null;
  onPress: () => void;
}) {
  const theme = useTheme();
  const author = useUserDisplay(item.ownerId, { spaceId });
  const applied = item.tags.map((id) => tags.find((x) => x.id === id)).filter((x): x is ForumTag => !!x);
  const reaction = reactionKey ? item.reactions.find((r) => r.emoji === reactionKey) : undefined;
  const firstReaction = reaction ?? item.reactions[0];
  return (
    <Touchable
      onPress={onPress}
      accessibilityLabel={item.name}
      style={{
        marginHorizontal: 12,
        marginVertical: 4,
        padding: 12,
        gap: 6,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: withAlpha(theme.colors.card, 0.6),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {item.pinned ? <Icon name="thumbtack" size={11} tone="primary" accessibilityLabel={t('forum.pinned')} /> : null}
        {item.locked ? <Icon name="lock" size={11} tone="muted" accessibilityLabel={t('forum.locked')} /> : null}
        <Text variant="body" weight="semibold" numberOfLines={2} style={{ flex: 1 }}>
          {item.name}
        </Text>
      </View>
      {applied.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {applied.map((tag) => (
            <ForumTagChip key={tag.id} tag={tag} />
          ))}
        </View>
      ) : null}
      <Text variant="caption" tone="muted" numberOfLines={2}>
        {author?.name ? `${author.name}: ` : ''}
        {item.preview || t('forum.noBody')}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="message" size={10} tone="muted" />
          <Text variant="caption" tone="muted">
            {t('forum.replies', { count: item.replies })}
          </Text>
        </View>
        <Text variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
          {formatMessageTimestamp(new Date(item.createdAt))}
        </Text>
        {firstReaction && firstReaction.count > 0 ? <ReactionCount emoji={firstReaction.emoji} count={firstReaction.count} /> : null}
      </View>
    </Touchable>
  );
}

function ReactionCount({ emoji, count }: { emoji: string; count: number }) {
  const theme = useTheme();
  const custom = emoji.startsWith('custom:') ? emoji.slice('custom:'.length) : null;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 999,
        backgroundColor: withAlpha(theme.colors.muted, 0.5),
      }}
    >
      <ForumEmojiView emoji={custom ? { id: custom } : { name: emoji }} size={12} />
      <Text variant="caption">{count}</Text>
    </View>
  );
}

/** A cheap signature of the forum's posts in the live list: changes when one is added, renamed,
 * retagged, pinned, archived or gets a message. */
function usePostsSignature(spaceId: string, forumId: string): string {
  return useDerived(`room:forumPosts:${spaceId}:${forumId}`, () =>
    (spaces.spaceRoomsBySpaceId[spaceId] ?? [])
      .filter((r) => r.type === ROOM_TYPE_THREAD && r.parent_id === forumId)
      .map(
        (r) =>
          `${r.id}:${r.name}:${(r.post?.tags ?? []).join(',')}:${r.post?.pinned ? 1 : 0}:${r.thread?.archived ? 1 : 0}:${r.thread?.message_count ?? 0}`,
      )
      .join('|'),
  );
}

type Row =
  | { kind: 'post'; item: PostItem }
  | { kind: 'empty' }
  | { kind: 'loading' }
  | { kind: 'more' }
  | { kind: 'archivedToggle' }
  | { kind: 'archived'; item: PostItem }
  | { kind: 'archivedNote' };

export function ForumScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ roomId: string; spaceId?: string }>();
  const forumId = String(params.roomId ?? '');
  const spaceId = typeof params.spaceId === 'string' ? params.spaceId : '';
  const forum = useForumRoom(spaceId, forumId);
  const gates = useRoomGates(forumId, spaceId);
  const offered = forum?.forum?.tags ?? [];
  const reactionKey = emojiReactionKey(forum?.forum?.default_reaction);
  const [sort, setSort] = useState<Sort>(() => (forum?.forum?.sort_order === FORUM_SORT_CREATION ? 'creation' : 'activity'));
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [posts, setPosts] = useState<PostItem[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [archived, setArchived] = useState<PostItem[] | null>(null);
  const [guidelinesOpen, setGuidelinesOpen] = useState(true);
  const seq = useRef(0);

  const load = useCallback(
    async (append = false, before?: string) => {
      const mine = ++seq.current;
      try {
        const res = await listPosts(forumId, {
          sort,
          tags: tagFilter,
          before,
          limit: 25,
        });
        if (mine !== seq.current) return;
        const items = res.posts.map(toItem).filter((x): x is PostItem => !!x);
        setPosts((prev) => (append && prev ? [...prev, ...items] : items));
        setHasMore(res.has_more);
        setFailed(false);
      } catch (e) {
        if (mine !== seq.current) return;
        console.warn('[forum] loading posts failed', e);
        setFailed(true);
        if (!append) setPosts([]);
      }
    },
    [forumId, sort, tagFilter],
  );

  const loadArchived = useCallback(async () => {
    try {
      const res = await listPosts(forumId, { archived: true, limit: 25 });
      setArchived(res.posts.map(toItem).filter((x): x is PostItem => !!x));
    } catch {
      setArchived([]);
    }
  }, [forumId]);

  const signature = usePostsSignature(spaceId, forumId);
  useEffect(() => {
    void load();
  }, [load, signature]);
  // Coming back from a post (replies, a new tag): read the list again; the first focus is the
  // mount, which the effect above has already loaded.
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedOnce.current) void load();
      focusedOnce.current = true;
    }, [load]),
  );

  async function refresh() {
    setRefreshing(true);
    await Promise.all([load(), showArchived ? loadArchived() : Promise.resolve()]);
    setRefreshing(false);
  }

  function open(item: PostItem) {
    // An archived post is not in the live list: put it there so the thread screen has it.
    upsertSpaceRoomFromPayload(spaceId, item.raw as unknown as Record<string, unknown>);
    openThreadScreen(item.id, spaceId);
  }

  function toggleTag(id: string) {
    setTagFilter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const canPost = !!gates?.canSend;
  const newPost = () => openCreatePost({ spaceId, forumId, onCreated: () => void load() });

  const rows: Row[] = [];
  if (posts === null) rows.push({ kind: 'loading' });
  else if (posts.length === 0) rows.push({ kind: 'empty' });
  else {
    for (const item of posts) rows.push({ kind: 'post', item });
    if (hasMore) rows.push({ kind: 'more' });
  }
  rows.push({ kind: 'archivedToggle' });
  if (showArchived) {
    if (archived === null) rows.push({ kind: 'loading' });
    else if (archived.length === 0) rows.push({ kind: 'archivedNote' });
    else for (const item of archived) rows.push({ kind: 'archived', item });
  }

  const listHeader = (
    <View style={{ gap: 10, paddingHorizontal: 12, paddingBottom: 6 }}>
      {forum?.topic.trim() ? (
        <Touchable
          onPress={() => setGuidelinesOpen(!guidelinesOpen)}
          accessibilityState={{ expanded: guidelinesOpen }}
          style={{
            padding: 10,
            gap: 4,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: withAlpha(theme.colors.muted, 0.2),
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Text variant="caption" weight="semibold" tone="muted">
              {t('forum.guidelines')}
            </Text>
            <Icon name={guidelinesOpen ? 'chevron-up' : 'chevron-down'} size={10} tone="muted" />
          </View>
          {guidelinesOpen ? (
            <MessageBody text={forum.topic} roomId={forumId} spaceId={spaceId} allowLinkPreviews={false} inlineOnly small />
          ) : null}
        </Touchable>
      ) : null}
      <SegmentedControl<Sort>
        value={sort}
        onChange={setSort}
        accessibilityLabel={t('forum.sort')}
        items={[
          { id: 'activity', label: t('forum.sortActivity') },
          { id: 'creation', label: t('forum.sortCreation') },
        ]}
      />
      {offered.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
          accessibilityLabel={t('forum.filterByTag')}
        >
          {offered.map((tag) => (
            <ForumTagChip key={tag.id} tag={tag} selected={tagFilter.includes(tag.id)} onPress={() => toggleTag(tag.id)} />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <Header
        title={forum?.name || t('forum.roomBadge')}
        subtitle={t('forum.roomBadge')}
        leadingIcon="comments"
        onBack={goBack}
        actions={canPost ? [{ icon: 'plus', label: t('forum.newPost'), onPress: newPost }] : []}
      />
      <ReadableWidth>
        <FlashList
          data={rows}
          keyExtractor={(r, i) => (r.kind === 'post' ? r.item.id : r.kind === 'archived' ? `a:${r.item.id}` : `${r.kind}:${i}`)}
          getItemType={(r) => r.kind}
          extraData={`${reactionKey ?? ''}:${offered.length}:${showArchived}`}
          ListHeaderComponent={listHeader}
          contentContainerStyle={{
            paddingVertical: 8,
            paddingBottom: insets.bottom + 16,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={theme.colors.primary}
              colors={[theme.colors.primary]}
              progressBackgroundColor={theme.colors.card}
            />
          }
          renderItem={({ item }) => {
            switch (item.kind) {
              case 'post':
              case 'archived':
                return (
                  <PostCard item={item.item} spaceId={spaceId} tags={offered} reactionKey={reactionKey} onPress={() => open(item.item)} />
                );
              case 'loading':
                return (
                  <View style={{ paddingVertical: 16 }}>
                    <Spinner label={t('common.loading')} />
                  </View>
                );
              case 'empty':
                return (
                  <EmptyState
                    icon={failed ? 'triangle-exclamation' : 'comments'}
                    body={failed ? t('forum.loadFailed') : tagFilter.length ? t('forum.noMatches') : t('forum.empty')}
                    action={
                      failed ? (
                        <Button title={t('common.retry')} variant="outline" size="sm" onPress={() => void refresh()} />
                      ) : canPost && !tagFilter.length ? (
                        <Button title={t('forum.startFirst')} icon="plus" size="sm" onPress={newPost} />
                      ) : undefined
                    }
                  />
                );
              case 'more':
                return (
                  <View style={{ alignItems: 'center', paddingVertical: 8 }}>
                    <Button
                      title={t('forum.loadMore')}
                      variant="ghost"
                      size="sm"
                      onPress={() => void load(true, posts?.[posts.length - 1]?.id)}
                    />
                  </View>
                );
              case 'archivedToggle':
                return (
                  <ListRow
                    title={t('forum.archived')}
                    icon="box-archive"
                    trailing={<Icon name={showArchived ? 'chevron-up' : 'chevron-down'} size={12} tone="muted" />}
                    onPress={() => {
                      const next = !showArchived;
                      setShowArchived(next);
                      if (next && archived === null) void loadArchived();
                    }}
                    style={{ marginTop: 8 }}
                  />
                );
              case 'archivedNote':
                return (
                  <Text tone="muted" variant="caption" style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
                    {t('forum.noArchived')}
                  </Text>
                );
            }
          }}
        />
      </ReadableWidth>
    </View>
  );
}
