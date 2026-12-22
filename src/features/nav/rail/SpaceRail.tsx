/**
 * The space rail (the web's SpaceBar): Home with the friend-request count, the unread PMs
 * under it, every space, then "add a space" and Discover.
 *
 * Badge rules are the web's (src/data useSpaceBadges / useRailDmIds): a space shows a white
 * edge pip for plain unread and a red count for mentions; a PM avatar appears here only while
 * it has unread messages and is not the one on screen. Tapping a space selects it - its rooms
 * show beside the rail - without opening a room, so nothing is marked read behind your back.
 * Long-press opens the space's menu (invite, settings, mark read, its place, copy id, leave).
 *
 * The order and the folders are the account's own, the same on every client (data/spaceLayout).
 * A folder folds its spaces away behind one icon, with their badges added up.
 */
import { memo, useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { t } from '@web/i18n/t';
import { spaceFolders } from '@web/stores/spaceFolders';
import { useSolid } from '@/bridge/solid';
import {
  spaceMentionCount,
  spaceUnreadCount,
  useFriendRequestCount,
  usePmRow,
  useRailDmIds,
  useSpace,
  useRailEntries,
  useSpaceBadges,
  type RailEntry,
} from '@/data';
import { openRoom, roomOnScreen, setSelectedSpaceId, shell } from '@/shell/state';
import { useTheme } from '@/theme';
import {
  Avatar,
  Badge,
  Icon,
  Touchable,
  UserAvatar,
  haptics,
  useLongPressActions,
  withAlpha,
} from '@/ui';
import { folderMenuEntries } from '../folders';
import { pmMenuEntries, spaceMenuEntries } from '../menus';
import { openCreateSpace, openDiscover } from '../navigation';
import { SpaceIcon } from '../SpaceIcon';
import { SpaceSheetHeader } from '../space/SpaceHeader';

export const RAIL_WIDTH = 72;
const ICON = 48;

type RailItem =
  | { kind: 'home'; key: string }
  | { kind: 'dm'; key: string; roomId: string }
  | { kind: 'divider'; key: string }
  /** `folder`: inside an open folder, whose tint runs behind it (rounded off after the last). */
  | { kind: 'space'; key: string; spaceId: string; folder?: { color: string; last: boolean } }
  | { kind: 'folder'; key: string; folder: Extract<RailEntry, { kind: 'folder' }> }
  | { kind: 'add'; key: string }
  | { kind: 'discover'; key: string };

/** The rail's rows, in order. Pure, so the layout is testable. */
export function railItems(dmIds: readonly string[], entries: readonly RailEntry[]): RailItem[] {
  return [
    { kind: 'home', key: 'home' },
    ...dmIds.map((roomId) => ({ kind: 'dm' as const, key: `dm:${roomId}`, roomId })),
    { kind: 'divider', key: 'divider-1' },
    ...entries.flatMap((e): RailItem[] =>
      e.kind === 'space'
        ? [{ kind: 'space', key: `space:${e.id}`, spaceId: e.id }]
        : [
            { kind: 'folder', key: `folder:${e.id}`, folder: e },
            ...(e.collapsed
              ? []
              : e.spaceIds.map((spaceId, i): RailItem => ({
                  kind: 'space',
                  key: `space:${spaceId}`,
                  spaceId,
                  folder: { color: e.color, last: i === e.spaceIds.length - 1 },
                }))),
          ],
    ),
    ...(entries.length > 0 ? [{ kind: 'divider' as const, key: 'divider-2' }] : []),
    { kind: 'add', key: 'add' },
    { kind: 'discover', key: 'discover' },
  ];
}

/**
 * The PM on screen (it never shows on the rail), and the room on screen in general with its
 * space when known - on screen as shell/state.ts roomOnScreen has it, which the selected room
 * is not while the rails cover it: it collects unread like any other room meanwhile.
 */
function useRoomOnScreen(): { roomId: string | null; pmRoomId: string | null; spaceId: string | null } {
  return useSolid(() => {
    const room = roomOnScreen();
    if (!room) return { roomId: null, pmRoomId: null, spaceId: null };
    return { roomId: room.roomId, pmRoomId: room.spaceId ? null : room.roomId, spaceId: room.spaceId };
  });
}

/**
 * The room a space's badges leave out (the one on screen): only the space it is in needs it,
 * so switching rooms re-counts that space and not every space on the rail. A room opened
 * without its space named still goes to all of them.
 */
export function viewingRoomFor(spaceId: string, active: { roomId: string | null; spaceId: string | null }): string | null {
  if (!active.roomId) return null;
  return !active.spaceId || active.spaceId === spaceId ? active.roomId : null;
}

/** The white pill at the rail's edge: tall when selected, short when unread. */
function EdgePill({ state }: { state: 'active' | 'unread' | 'none' }) {
  const theme = useTheme();
  if (state === 'none') return null;
  const height = state === 'active' ? 40 : 8;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.pill,
        { height, marginTop: -height / 2, backgroundColor: theme.colors.foreground },
      ]}
    />
  );
}

function RailSlot({ children, pill }: { children: React.ReactNode; pill: 'active' | 'unread' | 'none' }) {
  return (
    <View style={styles.slot}>
      <EdgePill state={pill} />
      {children}
    </View>
  );
}

const HomeButton = memo(function HomeButton() {
  const theme = useTheme();
  const selected = useSolid(() => shell.selectedSpaceId() === null);
  const requests = useFriendRequestCount();
  const label = [
    t('nav.privateMessages'),
    requests > 0 ? t('friends.pendingRequests', { count: requests }) : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <RailSlot pill={selected ? 'active' : 'none'}>
      <Touchable
        feedback="opacity"
        onPress={() => {
          haptics.selection();
          setSelectedSpaceId(null);
        }}
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        style={[
          styles.iconButton,
          {
            borderRadius: selected ? 16 : 24,
            backgroundColor: selected ? withAlpha(theme.colors.primary, 0.3) : withAlpha(theme.colors.primary, 0.12),
          },
        ]}
      >
        <Icon name="fa-house" size={20} color={selected ? theme.colors.foreground : theme.colors.mutedForeground} />
        {requests > 0 ? (
          <Badge count={requests} ringColor={theme.colors.background} style={styles.cornerBadge} accessibilityLabel={label} />
        ) : null}
      </Touchable>
    </RailSlot>
  );
});

/** An unread PM under Home. Never the one on screen (useRailDmIds leaves that out). */
const DmRailItem = memo(function DmRailItem({ roomId }: { roomId: string }) {
  const theme = useTheme();
  const row = usePmRow(roomId, null);
  const menu = useLongPressActions(() => pmMenuEntries(roomId), { title: row?.name });
  if (!row) return null;
  const label = [row.name, t('mobile.notifications.unread', { count: row.unread })].join(', ');
  return (
    <RailSlot pill={row.unread > 0 ? 'unread' : 'none'}>
      <Touchable
        feedback="opacity"
        onPress={() => openRoom(roomId, null)}
        accessibilityLabel={label}
        style={styles.iconButton}
        {...menu}
      >
        {row.isGroup ? (
          <View style={[styles.groupIcon, { backgroundColor: theme.colors.muted, borderColor: withAlpha(theme.colors.border, 0.5) }]}>
            <Icon name="fa-user-group" size={18} tone="muted" />
          </View>
        ) : row.otherUserId ? (
          <UserAvatar userId={row.otherUserId} user={row.avatarUser} name={row.name} uri={row.avatar} size={ICON} ringColor={theme.colors.background} />
        ) : (
          <Avatar name={row.name} uri={row.avatar} user={row.avatarUser ?? null} size={ICON} />
        )}
        <Badge count={row.unread} ringColor={theme.colors.background} style={styles.cornerBadge} />
      </Touchable>
    </RailSlot>
  );
});

/** The folder's tint behind its icon and, while open, the spaces under it. */
function FolderBand({ color, first, last }: { color: string; first: boolean; last: boolean }) {
  return (
    <View
      pointerEvents="none"
      style={[
        styles.band,
        { backgroundColor: withAlpha(color, 0.16) },
        first ? styles.bandFirst : null,
        last ? styles.bandLast : null,
      ]}
    />
  );
}

/** One of the four spaces a closed folder shows instead of its icon. */
function FolderPreview({ spaceId }: { spaceId: string }) {
  const space = useSpace(spaceId);
  if (!space) return null;
  return <SpaceIcon name={space.name || t('space.unnamed')} initials={space.initials.slice(0, 1)} icon={space.icon} size={18} radius={5} />;
}

const FolderRailItem = memo(function FolderRailItem({ folder, viewingRoomId }: { folder: Extract<RailEntry, { kind: 'folder' }>; viewingRoomId: string | null }) {
  const theme = useTheme();
  const { id, spaceIds, collapsed, color } = folder;
  const badges = useSolid(
    () => ({
      unread: spaceIds.reduce((n, s) => n + spaceUnreadCount(s, viewingRoomId), 0),
      mentions: spaceIds.reduce((n, s) => n + spaceMentionCount(s), 0),
    }),
    [spaceIds, viewingRoomId],
  );
  const holdsSelected = useSolid(() => spaceIds.includes(shell.selectedSpaceId() ?? ''), [spaceIds]);
  const menu = useLongPressActions(() => folderMenuEntries(id), { title: folder.name });
  const label = [
    folder.name,
    collapsed && badges.mentions > 0 ? t('mobile.notifications.mentioned', { count: badges.mentions }) : null,
    collapsed && badges.mentions === 0 && badges.unread > 0 ? t('mobile.nav.unread') : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <RailSlot pill={!collapsed ? 'none' : holdsSelected ? 'active' : badges.unread > 0 ? 'unread' : 'none'}>
      {collapsed ? null : <FolderBand color={color} first last={spaceIds.length === 0} />}
      <Touchable
        feedback="opacity"
        onPress={() => {
          haptics.selection();
          spaceFolders.update(id, { collapsed: !collapsed });
        }}
        accessibilityLabel={label}
        accessibilityState={{ expanded: !collapsed }}
        testID={`folder-${id}`}
        style={[styles.iconButton, { borderRadius: 16, backgroundColor: withAlpha(color, 0.2) }]}
        {...menu}
      >
        {folder.useSpaceIcons && collapsed && spaceIds.length > 0 ? (
          <View style={styles.previews}>
            {spaceIds.slice(0, 4).map((s) => (
              <FolderPreview key={s} spaceId={s} />
            ))}
          </View>
        ) : (
          <Icon name={folder.icon} size={20} color={color} />
        )}
        {collapsed && badges.mentions > 0 ? <Badge count={badges.mentions} ringColor={theme.colors.background} style={styles.cornerBadge} /> : null}
      </Touchable>
    </RailSlot>
  );
});

const SpaceRailItem = memo(function SpaceRailItem({
  spaceId,
  viewingRoomId,
  folderColor,
  lastInFolder = false,
}: {
  spaceId: string;
  viewingRoomId: string | null;
  folderColor?: string;
  lastInFolder?: boolean;
}) {
  const theme = useTheme();
  const space = useSpace(spaceId);
  const badges = useSpaceBadges(spaceId, viewingRoomId);
  const selected = useSolid(() => shell.selectedSpaceId() === spaceId, [spaceId]);
  const name = space?.name || t('space.unnamed');
  const menu = useLongPressActions(() => spaceMenuEntries(spaceId, 'rail'), {
    header: <SpaceSheetHeader spaceId={spaceId} />,
  });
  if (!space) return null;
  const label = [
    name,
    badges.mentions > 0 ? t('mobile.notifications.mentioned', { count: badges.mentions }) : null,
    badges.mentions === 0 && badges.unread > 0 ? t('mobile.nav.unread') : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <RailSlot pill={selected ? 'active' : badges.unread > 0 ? 'unread' : 'none'}>
      {folderColor ? <FolderBand color={folderColor} first={false} last={lastInFolder} /> : null}
      <Touchable
        feedback="opacity"
        onPress={() => {
          haptics.selection();
          setSelectedSpaceId(spaceId);
        }}
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        style={styles.iconButton}
        {...menu}
      >
        <SpaceIcon name={name} initials={space.initials} icon={space.icon} size={ICON} radius={selected ? 16 : 24} />
        {badges.mentions > 0 ? (
          <Badge count={badges.mentions} ringColor={theme.colors.background} style={styles.cornerBadge} />
        ) : null}
      </Touchable>
    </RailSlot>
  );
});

function RailAction({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <RailSlot pill="none">
      <Touchable
        feedback="opacity"
        onPress={onPress}
        accessibilityLabel={label}
        style={[styles.iconButton, { borderRadius: 24, backgroundColor: withAlpha(theme.colors.primary, 0.12) }]}
      >
        <Icon name={icon} size={20} color={theme.colors.primary} />
      </Touchable>
    </RailSlot>
  );
}

function RailDivider() {
  const theme = useTheme();
  return (
    <View style={styles.dividerSlot}>
      <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
    </View>
  );
}

export function SpaceRail({ bottomInset = 0 }: { bottomInset?: number }) {
  const theme = useTheme();
  const onScreen = useRoomOnScreen();
  const dmIds = useRailDmIds(onScreen.pmRoomId);
  const entries = useRailEntries();
  const data = useMemo(() => railItems(dmIds, entries), [dmIds, entries]);

  const renderItem = useCallback(
    ({ item }: { item: RailItem }) => {
      switch (item.kind) {
        case 'home':
          return <HomeButton />;
        case 'dm':
          return <DmRailItem roomId={item.roomId} />;
        case 'divider':
          return <RailDivider />;
        case 'space':
          return <SpaceRailItem spaceId={item.spaceId} viewingRoomId={viewingRoomFor(item.spaceId, onScreen)} folderColor={item.folder?.color} lastInFolder={item.folder?.last} />;
        case 'folder':
          return <FolderRailItem folder={item.folder} viewingRoomId={onScreen.roomId} />;
        case 'add':
          return <RailAction icon="fa-plus" label={t('space.addSpace')} onPress={openCreateSpace} />;
        case 'discover':
          return <RailAction icon="fa-compass" label={t('discover.title')} onPress={openDiscover} />;
      }
    },
    [onScreen],
  );

  return (
    <View style={[styles.rail, { backgroundColor: theme.chrome.frame }]}>
      <FlashList
        data={data}
        renderItem={renderItem}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        extraData={onScreen}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 8 + bottomInset }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { width: RAIL_WIDTH, flexShrink: 0 },
  slot: { width: RAIL_WIDTH, height: ICON + 8, alignItems: 'center', justifyContent: 'center' },
  pill: {
    position: 'absolute',
    start: 0,
    top: '50%',
    width: 4,
    borderTopEndRadius: 4,
    borderBottomEndRadius: 4,
  },
  iconButton: { width: ICON, height: ICON, alignItems: 'center', justifyContent: 'center' },
  groupIcon: {
    width: ICON,
    height: ICON,
    borderRadius: ICON / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  band: { position: 'absolute', top: 0, bottom: 0, start: 8, end: 8 },
  bandFirst: { borderTopStartRadius: 18, borderTopEndRadius: 18 },
  bandLast: { borderBottomStartRadius: 18, borderBottomEndRadius: 18 },
  previews: { width: 40, flexDirection: 'row', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'center' },
  cornerBadge: { position: 'absolute', top: -4, end: -4 },
  dividerSlot: { width: RAIL_WIDTH, height: 10, alignItems: 'center', justifyContent: 'center' },
  divider: { width: 32, height: StyleSheet.hairlineWidth * 2, borderRadius: 1 },
});
