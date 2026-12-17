import { useRef, useState } from 'react';
import { View } from 'react-native';
import { t } from '@web/i18n/t';
import { TextArea, IconButton, Button, Text, type TextAreaProps } from '@/ui';
import { EmojiPickerSheet } from '@/features/composer/components/EmojiPickerSheet';
import { BioView } from '@/features/room/profile/BioView';

/** The same editor, Unicode limit and preview for account, space and bot bios. */
export function ProfileBioEditor({ value = '', onChangeText, preview = false, ...props }: TextAreaProps & { preview?: boolean }) {
  const [picker, setPicker] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const selection = useRef({ start: value.length, end: value.length });
  function insert(before: string, after = '', replace?: string) {
    const { start, end } = selection.current;
    const selected = replace ?? (value.slice(start, end) || t('settings.profile.bioFormatting.text'));
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    if (Array.from(next.trim()).length > 8000) return;
    onChangeText?.(next);
    selection.current = { start: start + before.length + selected.length, end: start + before.length + selected.length };
  }
  return <View style={{ gap: 10 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      <IconButton icon="face-smile" label={t('composer.emoji')} onPress={() => setPicker(true)} disabled={props.disabled} />
      {[
        ['bold', 'bold', '**', '**'], ['italic', 'italic', '*', '*'], ['heading', 'heading', '\n## ', '\n'],
        ['list', 'list-ul', '\n- ', '\n'], ['quote', 'quote-left', '\n> ', '\n'],
        ['link', 'link', '[', '](https://example.com)'], ['code', 'code', '\n```\n', '\n```\n'],
        ['math', 'square-root-variable', '\n$$\n', '\n$$\n'], ['table', 'table', '\n| ', ' |\n| --- |\n| … |\n'],
      ].map(([key, icon, before, after]) => <IconButton key={key} icon={icon} label={t(`settings.profile.bioFormatting.${key}`)} onPress={() => insert(before, after)} disabled={props.disabled} />)}
      {preview ? <Button size="sm" variant="ghost" title={t(showPreview ? 'common.edit' : 'common.preview')} onPress={() => setShowPreview(!showPreview)} /> : null}
    </View>
    {showPreview ? <BioView source={value} /> : <TextArea {...props} value={value} onChangeText={onChangeText} maxLength={16000} countLimit={8000} countLength={(text) => Array.from(text.trim()).length} minRows={10} maxRows={20} hint={t('settings.profile.bioHint')} onSelectionChange={(event) => { selection.current = event.nativeEvent.selection; }} />}
    {!value.trim() && showPreview ? <Text tone="muted">{t('profile.noBio')}</Text> : null}
    <EmojiPickerSheet open={picker} onClose={() => setPicker(false)} onPick={(pick) => {
      insert('', '', pick.custom ? `<:${pick.custom.name}:${pick.custom.id}>` : pick.unicode);
      setPicker(false);
    }} />
  </View>;
}
