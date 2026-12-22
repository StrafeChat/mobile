/**
 * How the rail is arranged: the account's own order and folders, shared by every client it is
 * signed in to (the web's stores/spaceOrder, spaceRailOrder and spaceFolders, kept in step with
 * /users/@me/space-layout by stores/spaceLayoutSync, which platform/boot starts). Whether a
 * folder is folded away is this device's own.
 *
 * The order is SpaceBar's railItems: what the rail order names, in its order, then folders it
 * does not (by their own order), then spaces it does not (the older flat order, then the
 * server's). Moving writes the whole top-level order, as a drag does on the web.
 */
import type { Space } from '@web/api/spaces';
import { spaces } from '@web/stores/spaces';
import { orderSpacesByPreference } from '@web/stores/spaceOrder';
import { spaceRailOrder } from '@web/stores/spaceRailOrder';
import { DEFAULT_FOLDER_COLOR, spaceFolders, type SpaceFolder } from '@web/stores/spaceFolders';
import { deepEqual, useDerived } from './derived';

export type RailEntry =
  | { kind: 'space'; id: string }
  | {
      kind: 'folder';
      id: string;
      name: string;
      color: string;
      icon: string;
      useSpaceIcons: boolean;
      collapsed: boolean;
      /** Its spaces you are still in, in order. */
      spaceIds: string[];
    };

/** The top level of the rail, from the pieces. Pure, so the order is testable. */
export function arrangeRail(spaceIds: readonly string[], folders: readonly SpaceFolder[], order: readonly string[]): RailEntry[] {
  const mine = new Set(spaceIds);
  const sorted = [...folders].sort((a, b) => a.order - b.order);
  const inFolder = new Set(sorted.flatMap((f) => f.spaceIds));
  const loose = new Set(spaceIds.filter((id) => !inFolder.has(id)));
  const left = new Map(sorted.map((f) => [f.id, f]));
  const out: RailEntry[] = [];
  const putFolder = (f: SpaceFolder) => {
    left.delete(f.id);
    out.push({
      kind: 'folder',
      id: f.id,
      name: f.name,
      color: f.color || DEFAULT_FOLDER_COLOR,
      icon: f.icon || 'fa-solid fa-folder',
      useSpaceIcons: f.useSpaceIcons === true,
      collapsed: f.collapsed === true,
      spaceIds: f.spaceIds.filter((id) => mine.has(id)),
    });
  };
  const putSpace = (id: string) => {
    if (loose.delete(id)) out.push({ kind: 'space', id });
  };
  // An order from before folders existed names none of them: they go on top (the web's rule).
  if (sorted.length && !sorted.some((f) => order.includes(f.id))) sorted.forEach(putFolder);
  for (const id of order) {
    const folder = left.get(id);
    if (folder) putFolder(folder);
    else putSpace(id);
  }
  for (const f of [...left.values()]) putFolder(f);
  for (const id of spaceIds) putSpace(id);
  return out;
}

/** The spaces in the person's own order, folders aside. */
export function orderedSpaceIds(): string[] {
  return orderSpacesByPreference(spaces.spaces as Space[]).map((s) => s.id);
}

export function railEntries(): RailEntry[] {
  return arrangeRail(orderedSpaceIds(), spaceFolders.all(), spaceRailOrder.ids());
}

/** Re-renders when a space or folder is added, removed, moved, renamed or folded. */
export function useRailEntries(): RailEntry[] {
  return useDerived('railEntries', railEntries, deepEqual);
}

export interface RailMoves {
  up: boolean;
  down: boolean;
}

/** The list `id` moves within: its folder's spaces, or the top level of the rail. */
function siblings(id: string): { ids: string[]; folderId: string | null } {
  const folder = spaceFolders.folderForSpace(id);
  if (folder) {
    const entry = railEntries().find((e) => e.id === folder.id);
    return { ids: entry?.kind === 'folder' ? entry.spaceIds : [], folderId: folder.id };
  }
  return { ids: railEntries().map((e) => e.id), folderId: null };
}

export function railMoves(id: string): RailMoves {
  const { ids } = siblings(id);
  const i = ids.indexOf(id);
  return { up: i > 0, down: i >= 0 && i < ids.length - 1 };
}

/** Move a space or folder one place among its siblings. */
export function moveOnRail(id: string, by: -1 | 1): void {
  const { ids, folderId } = siblings(id);
  const i = ids.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= ids.length) return;
  const next = [...ids];
  [next[i], next[j]] = [next[j], next[i]];
  if (folderId) spaceFolders.reorderSpacesInFolder(folderId, next);
  else spaceRailOrder.set(next);
}

/** A new folder holding this space, where the space (or the folder it leaves) was. */
export function createFolderForSpace(spaceId: string, name: string): string {
  const before = railEntries().map((e) => e.id);
  const anchor = before.indexOf(spaceFolders.folderForSpace(spaceId)?.id ?? spaceId);
  const folder = spaceFolders.create(name, { spaceIds: [spaceId] });
  const ids = railEntries()
    .map((e) => e.id)
    .filter((id) => id !== folder.id);
  ids.splice(anchor >= 0 ? Math.min(anchor, ids.length) : 0, 0, folder.id);
  spaceRailOrder.set(ids);
  return folder.id;
}
