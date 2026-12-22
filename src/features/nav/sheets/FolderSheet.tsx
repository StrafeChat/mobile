/**
 * Folder settings (the web's SpaceFolderSettingsModal): name, icon or the first four spaces'
 * icons, colour, and which spaces it holds. Name, icon and colour are saved with Save; the
 * spaces move as they are ticked, as on the web.
 */
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { t } from '@web/i18n/t';
import { DEFAULT_FOLDER_COLOR, spaceFolders } from '@web/stores/spaceFolders';
import { useSolid } from '@/bridge/solid';
import { useSpace, useSpaceIds } from '@/data';
import { useTheme } from '@/theme';
import { Button, Icon, Input, ListRow, ListSection, Sheet, Text, ToggleRow, Touchable, haptics, withAlpha } from '@/ui';
import { ColorField } from '@/features/settings/components/ColorField';
import { SpaceIcon } from '../SpaceIcon';
import { deleteFolderFlow } from '../folders';

/** A phone-sized pick of the web's folder icons (any of its icons shows, these can be chosen). */
export const FOLDER_ICONS = [
  'folder', 'star', 'heart', 'bolt', 'fire', 'crown', 'gem', 'gift', 'gamepad', 'dice', 'puzzle-piece', 'ghost',
  'dragon', 'cat', 'dog', 'paw', 'code', 'robot', 'flask', 'music', 'headphones', 'film', 'camera', 'palette',
  'book', 'rocket', 'plane', 'compass', 'globe', 'mountain', 'leaf', 'sun', 'moon', 'snowflake', 'house',
  'briefcase', 'chart-line', 'trophy', 'futbol', 'mug-hot', 'flag', 'lock', 'users', 'shield-halved',
];

/** `fa-solid fa-star` and `star` are the same icon. */
const bare = (icon: string) => icon.trim().replace(/^fa-(solid|regular|brands)\s+/, '').replace(/^fa-/, '');

function MemberRow({ spaceId, folderId }: { spaceId: string; folderId: string }) {
  const space = useSpace(spaceId);
  const inside = useSolid(() => spaceFolders.get(folderId)?.spaceIds.includes(spaceId) === true, [folderId, spaceId]);
  if (!space) return null;
  const name = space.name || t('space.unnamed');
  return (
    <ListRow
      title={name}
      leading={<SpaceIcon name={name} initials={space.initials} icon={space.icon} size={32} />}
      trailing={inside ? <Icon name="check" size={16} tone="primary" /> : undefined}
      accessibilityRole="checkbox"
      checked={inside}
      onPress={() => {
        haptics.selection();
        spaceFolders.setSpaceFolder(spaceId, inside ? null : folderId);
      }}
    />
  );
}

export interface FolderSheetProps {
  folderId: string;
  open: boolean;
  onRequestClose: () => void;
  onClosed: () => void;
}

export function FolderSheet({ folderId, open, onRequestClose, onClosed }: FolderSheetProps) {
  const theme = useTheme();
  const initial = useMemo(() => spaceFolders.get(folderId), [folderId]);
  const [name, setName] = useState(initial?.name ?? '');
  const [icon, setIcon] = useState(bare(initial?.icon || 'folder'));
  const [color, setColor] = useState(initial?.color || DEFAULT_FOLDER_COLOR);
  const [spaceIcons, setSpaceIcons] = useState(initial?.useSpaceIcons === true);
  const [error, setError] = useState('');
  const spaceIds = useSpaceIds();

  function save() {
    const n = name.trim();
    if (!n) {
      setError(t('common.nameRequired'));
      return;
    }
    spaceFolders.update(folderId, { name: n, color, icon: icon === 'folder' ? undefined : `fa-solid fa-${icon}`, useSpaceIcons: spaceIcons });
    onRequestClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClosed}
      title={t('space.folders.settings')}
      scrollable
      testID="folder-sheet"
    >
      <View style={{ gap: 16, paddingBottom: 12 }}>
        <Input
          label={t('space.folders.folderName')}
          value={name}
          onChangeText={(v) => {
            setName(v);
            setError('');
          }}
          placeholder={t('space.folders.folderNamePlaceholder')}
          maxLength={60}
          error={error || undefined}
        />
        <ToggleRow title={t('space.folders.useSpaceIcons')} subtitle={t('space.folders.useSpaceIconsHint')} value={spaceIcons} onValueChange={setSpaceIcons} />
        {spaceIcons ? null : (
          <View style={{ gap: 8 }}>
            <Text variant="label">{t('space.folders.icon')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={t('space.folders.chooseIcon')}>
              {(FOLDER_ICONS.includes(icon) ? FOLDER_ICONS : [icon, ...FOLDER_ICONS]).map((i) => (
                <Touchable
                  key={i}
                  onPress={() => setIcon(i)}
                  accessibilityRole="radio"
                  accessibilityLabel={i.replace(/-/g, ' ')}
                  accessibilityState={{ checked: i === icon }}
                  style={{
                    width: 44,
                    height: 44,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: theme.radii.md,
                    backgroundColor: i === icon ? withAlpha(color, 0.25) : withAlpha(theme.colors.muted, 0.5),
                  }}
                >
                  <Icon name={i} size={18} color={i === icon ? color : theme.colors.mutedForeground} />
                </Touchable>
              ))}
            </View>
          </View>
        )}
        <ColorField label={t('space.folders.color')} name={t('space.folders.color')} value={color} onChange={setColor} />
        <Button title={t('common.save')} fullWidth onPress={save} testID="folder-save" />
        <ListSection title={t('space.folders.addSpaces')}>
          {spaceIds.map((id) => (
            <MemberRow key={id} spaceId={id} folderId={folderId} />
          ))}
        </ListSection>
        <Button
          title={t('space.folders.delete')}
          variant="ghost"
          icon="trash"
          fullWidth
          onPress={() => void deleteFolderFlow(folderId).then((done) => done && onRequestClose())}
        />
      </View>
    </Sheet>
  );
}
