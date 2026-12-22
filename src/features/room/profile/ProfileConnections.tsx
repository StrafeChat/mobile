/**
 * The connections a profile shows (the web's ProfileConnections): the accounts elsewhere the
 * viewer may see, each with whether it is verified. The server decides who sees what (a remote
 * account's home decides for it). `compact` is the profile sheet's row of chips, otherwise the
 * full profile's list. Links go through the external-link warning; nothing shows when there is
 * nothing to show.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { t } from '@web/i18n/t';
import type { ShownConnection } from '@web/api/connections';
import { loadUserConnections } from '@web/stores/connections';
import { connectionIcon, connectionLabel } from '@web/lib/connections';
import { useTheme } from '@/theme';
import { Icon, ListRow, ListSection, Text, Touchable, bidiIsolate, withAlpha } from '@/ui';
import { openLink } from '../links';
import { SectionLabel } from './SectionLabel';

/** "GitHub · Verified by chat.example", "Website · Not verified". */
export function describeConnection(c: ShownConnection): string {
  const status = c.verified
    ? c.verified_by
      ? t('connections.verifiedBy', { domain: c.verified_by })
      : t('connections.verified')
    : t('connections.notVerified');
  return `${connectionLabel(c.provider)} · ${status}`;
}

export function useUserConnections(userId: string | null | undefined): ShownConnection[] {
  const [state, setState] = useState<{ userId: string; list: ShownConnection[] } | null>(null);
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    void loadUserConnections(userId).then((list) => {
      if (live) setState({ userId, list });
    });
    return () => {
      live = false;
    };
  }, [userId]);
  return state && state.userId === userId ? state.list : [];
}

export function ProfileConnections({ userId, compact }: { userId: string | null | undefined; compact?: boolean }) {
  const theme = useTheme();
  const list = useUserConnections(userId);
  if (!list.length) return null;
  if (!compact) {
    return (
      <ListSection title={t('connections.title')}>
        {list.map((c) => (
          <ListRow
            key={`${c.provider}:${c.name}`}
            title={c.name}
            subtitle={describeConnection(c)}
            icon={connectionIcon(c.provider)}
            trailing={<Icon name={c.verified ? 'circle-check' : 'triangle-exclamation'} size={14} color={c.verified ? theme.colors.primary : theme.colors.warning} />}
            onPress={c.url ? () => openLink(c.url!) : undefined}
          />
        ))}
      </ListSection>
    );
  }
  return (
    <View testID="profile-connections">
      <SectionLabel>{t('connections.title')}</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {list.map((c) => (
          <Touchable
            key={`${c.provider}:${c.name}`}
            onPress={() => {
              if (c.url) openLink(c.url);
            }}
            disabled={!c.url}
            accessibilityRole={c.url ? 'link' : 'text'}
            accessibilityLabel={`${c.name}, ${describeConnection(c)}`}
            hitSlop={{ top: 6, bottom: 6 }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              maxWidth: '100%',
              minHeight: 32,
              paddingHorizontal: 10,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: withAlpha(theme.colors.border, 0.7),
              backgroundColor: withAlpha(theme.colors.muted, 0.3),
            }}
          >
            <Icon name={connectionIcon(c.provider)} size={13} />
            <Text variant="caption" tone="default" numberOfLines={1} style={{ flexShrink: 1 }}>
              {bidiIsolate(c.name)}
            </Text>
            {c.verified ? <Icon name="circle-check" size={11} tone="primary" /> : null}
          </Touchable>
        ))}
      </View>
    </View>
  );
}
