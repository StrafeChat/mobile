/** Folders on the rail: their menu, and the folder part of a space's menu (SpaceBar's). */
import { t } from '@web/i18n/t';
import { confirmDialog } from '@web/stores/confirmDialog';
import { spaceFolders } from '@web/stores/spaceFolders';
import { createFolderForSpace, moveOnRail, railMoves } from '@/data';
import type { ActionSheetEntry } from '@/ui';
import { openFolderSheet } from './sheets/store';

/** Asks first. The spaces in it go back on the rail. Resolves whether it was deleted. */
export async function deleteFolderFlow(folderId: string): Promise<boolean> {
  const ok = await confirmDialog({
    title: t('space.folders.delete'),
    body: t('space.folders.deleteConfirm'),
    confirmLabel: t('space.folders.delete'),
    tone: 'danger',
    icon: 'fa-solid fa-trash',
  });
  if (ok) spaceFolders.remove(folderId);
  return ok;
}

/** Move up / Move down, which stand in for dragging. */
function moveEntries(id: string): ActionSheetEntry[] {
  const can = railMoves(id);
  return [
    can.up && { key: 'move-up', label: t('mobile.nav.moveUp'), icon: 'fa-arrow-up', onSelect: () => moveOnRail(id, -1) },
    can.down && { key: 'move-down', label: t('mobile.nav.moveDown'), icon: 'fa-arrow-down', onSelect: () => moveOnRail(id, 1) },
  ];
}

export function folderMenuEntries(folderId: string): ActionSheetEntry[] {
  if (!spaceFolders.get(folderId)) return [];
  return [
    { key: 'folder-settings', label: t('space.folders.settings'), icon: 'fa-sliders', onSelect: () => openFolderSheet(folderId) },
    ...moveEntries(folderId),
    { key: 'folder-delete', label: t('space.folders.delete'), icon: 'fa-trash', danger: true, onSelect: () => void deleteFolderFlow(folderId) },
  ];
}

/** Where a space sits on the rail: its place, and its folder. */
export function spacePlaceEntries(spaceId: string): ActionSheetEntry[] {
  const current = spaceFolders.folderForSpace(spaceId);
  const others = spaceFolders.all().filter((f) => f.id !== current?.id);
  return [
    ...moveEntries(spaceId),
    {
      key: 'folder-new',
      label: t('space.folders.createForSpace'),
      icon: 'fa-folder-plus',
      onSelect: () => openFolderSheet(createFolderForSpace(spaceId, t('space.folders.defaultName'))),
    },
    others.length > 0 && {
      key: 'folder-move',
      label: t('space.folders.moveTo'),
      icon: 'fa-folder-open',
      submenu: others.map((f) => ({
        key: `folder-${f.id}`,
        label: f.name,
        icon: f.icon || 'fa-folder',
        ...(f.color ? { iconColor: f.color } : {}),
        onSelect: () => spaceFolders.setSpaceFolder(spaceId, f.id),
      })),
    },
    !!current && {
      key: 'folder-remove',
      label: t('space.folders.removeFromFolder'),
      icon: 'fa-folder-minus',
      onSelect: () => spaceFolders.setSpaceFolder(spaceId, null),
    },
  ];
}
