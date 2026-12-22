/**
 * "Start from a Discord template" (the web's DiscordTemplatePicker): paste a discord.new link and
 * see what the space will hold. The instance fetches the template; the phone never talks to
 * Discord.
 */
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { t } from '@web/i18n/t';
import { ROOM_TYPE_FORUM, discordTemplateCode, previewDiscordTemplate, type DiscordTemplatePreview } from '@web/api/spaces';
import { isApiError } from '@web/api/ApiError';
import { useTheme } from '@/theme';
import { Icon, Input, Spinner, Text, withAlpha } from '@/ui';
import { RoomTypeIcon } from '../space/RoomTypeIcon';

const ROOM_TYPE_VOICE = 4;
const ROOM_TYPE_SECTION = 5;
const MAX_ROLE_CHIPS = 12;
/** A large template lists this many rooms; the count above says how many there are. */
const MAX_ROOMS = 40;
const LOOKUP_DELAY_MS = 350;

export function templateErrorText(err: unknown): string {
  if (isApiError(err)) {
    if (err.code === 'template_not_found') return t('createSpace.template.notFound');
    if (err.code === 'template_invalid') return t('createSpace.template.invalid');
    if (err.code === 'templates_off') return t('createSpace.template.off');
    if (err.status === 429) return t('createSpace.template.tooMany');
  }
  return t('createSpace.template.unavailable');
}

const colorHex = (c: number) => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;

function Preview({ preview: p }: { preview: DiscordTemplatePreview }) {
  const theme = useTheme();
  const line = { borderTopWidth: 1, borderTopColor: theme.colors.border, paddingHorizontal: 12, paddingVertical: 10 } as const;
  const roomCount = p.rooms.filter((r) => r.type !== ROOM_TYPE_SECTION).length;
  return (
    <View
      testID="discord-template-preview"
      style={{ borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radii.lg, backgroundColor: withAlpha(theme.colors.muted, 0.3), overflow: 'hidden' }}
    >
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 }}>
        <Icon name="fa-brands fa-discord" size={18} tone="muted" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="label" weight="semibold" numberOfLines={1}>
            {p.name}
          </Text>
          <Text variant="caption">
            {t('createSpace.template.rooms', { count: roomCount })} · {t('createSpace.template.roles', { count: p.roles.length })}
          </Text>
        </View>
      </View>
      <View style={[line, { gap: 6 }]} accessibilityLabel={t('createSpace.template.roomsLabel')}>
        {p.rooms.slice(0, MAX_ROOMS).map((room, i) =>
          room.type === ROOM_TYPE_SECTION ? (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: i ? 6 : 0 }}>
              <Text variant="overline" numberOfLines={1} style={{ flexShrink: 1 }}>
                {room.name}
              </Text>
              {room.private ? <Icon name="lock" size={10} tone="muted" accessibilityLabel={t('room.privateBadge')} /> : null}
            </View>
          ) : (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingStart: room.parent != null ? 10 : 0 }}>
              <RoomTypeIcon
                voice={room.type === ROOM_TYPE_VOICE}
                kind={room.type === ROOM_TYPE_FORUM ? 'forum' : room.announcement ? 'announcement' : undefined}
                isPrivate={room.private === true}
              />
              <Text numberOfLines={1} style={{ flex: 1 }}>
                {room.name}
              </Text>
            </View>
          ),
        )}
        {p.rooms.length > MAX_ROOMS ? <Text variant="caption">{t('createSpace.template.moreRoles', { count: p.rooms.length - MAX_ROOMS })}</Text> : null}
      </View>
      {p.roles.length ? (
        <View style={[line, { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }]} accessibilityLabel={t('createSpace.template.rolesLabel')}>
          {p.roles.slice(0, MAX_ROLE_CHIPS).map((role, i) => (
            <View
              key={i}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 180, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: theme.colors.border }}
            >
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: role.color ? colorHex(role.color) : theme.colors.mutedForeground }} />
              <Text variant="caption" tone="default" numberOfLines={1} style={{ flexShrink: 1 }}>
                {role.name}
              </Text>
            </View>
          ))}
          {p.roles.length > MAX_ROLE_CHIPS ? <Text variant="caption">{t('createSpace.template.moreRoles', { count: p.roles.length - MAX_ROLE_CHIPS })}</Text> : null}
        </View>
      ) : null}
      <View style={[line, { gap: 4 }]}>
        <Text variant="caption">{t('createSpace.template.note')}</Text>
        {p.skipped > 0 ? <Text variant="caption">{t('createSpace.template.skipped', { count: p.skipped })}</Text> : null}
      </View>
    </View>
  );
}

/** The link field and the preview. `onChange` gets the preview that will be used, or null. */
export function DiscordTemplatePicker({ preview, onChange, disabled }: { preview: DiscordTemplatePreview | null; onChange: (p: DiscordTemplatePreview | null) => void; disabled?: boolean }) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The code the newest lookup is for: an older answer arriving late is dropped. */
  const latest = useRef('');

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      latest.current = '';
    },
    [],
  );

  async function load(code: string) {
    setLoading(true);
    try {
      const p = await previewDiscordTemplate(code);
      if (latest.current === code) onChange(p);
    } catch (err) {
      if (latest.current === code) setError(templateErrorText(err));
    } finally {
      if (latest.current === code) setLoading(false);
    }
  }

  function edit(value: string) {
    setInput(value);
    setError('');
    const code = discordTemplateCode(value);
    if (code && preview?.code === code) return;
    clearTimeout(timer.current);
    latest.current = code ?? '';
    setLoading(false);
    if (preview) onChange(null);
    if (code) timer.current = setTimeout(() => void load(code), LOOKUP_DELAY_MS);
    else if (value.trim().length > 8) setError(t('createSpace.template.invalid'));
  }

  return (
    <View style={{ gap: 12 }}>
      <Input
        label={t('createSpace.template.label')}
        value={input}
        onChangeText={edit}
        placeholder="discord.new/…"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        disabled={disabled}
        error={error || undefined}
        testID="discord-template-input"
      />
      {loading ? <Spinner size="small" label={t('createSpace.template.loading')} /> : null}
      {preview ? <Preview preview={preview} /> : null}
    </View>
  );
}
