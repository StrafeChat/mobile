/**
 * A space voice room on the content panel (the web shows its VoiceStage there): who is in it,
 * and Join - or, when this device is already in it, the way to the call screen. Joining goes
 * through the voice area (permissions, E2EE support, errors as toasts).
 */
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@web/i18n/t';
import { useInstance, useIsConnectedTo, useIsSpeaking, useVoiceChatUnread, useVoiceOccupants, type RoomInfo, type VoiceOccupant } from '@/data';
import { joinVoiceFromUi, openCallScreen } from '@/features/voice';
import { useTheme } from '@/theme';
import { Avatar, Button, EmptyState, Header, Icon, ListRow, ListSection, Text, withAlpha } from '@/ui';
import { openVoiceChat } from './navigation';
import { showUserProfile } from './profile/present';

function OccupantRow({ occupant: o, roomId, spaceId }: { occupant: VoiceOccupant; roomId: string; spaceId: string | null }) {
  const theme = useTheme();
  const speaking = useIsSpeaking(o.userId);
  return (
    <ListRow
      title={o.name}
      leading={
        <View style={{ borderRadius: 20, borderWidth: 2, borderColor: speaking ? theme.colors.success : 'transparent' }}>
          <Avatar uri={o.avatar} name={o.name} user={o.userId} size="md" />
        </View>
      }
      trailing={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {o.video ? <Icon name="video" size={13} tone="muted" accessibilityLabel={t('voice.status.video')} /> : null}
          {o.streaming ? <Icon name="display" size={13} tone="danger" accessibilityLabel={t('voice.status.streaming')} /> : null}
          {o.selfDeaf || o.serverDeaf ? (
            <Icon name="volume-xmark" size={13} tone={o.serverDeaf ? 'danger' : 'muted'} accessibilityLabel={o.serverDeaf ? t('voice.status.serverDeafened') : t('voice.status.deafened')} />
          ) : o.selfMute || o.serverMute ? (
            <Icon name="microphone-slash" size={13} tone={o.serverMute ? 'danger' : 'muted'} accessibilityLabel={o.serverMute ? t('voice.status.serverMuted') : t('voice.status.muted')} />
          ) : null}
        </View>
      }
      onPress={() => showUserProfile(o.userId, { roomId, spaceId })}
    />
  );
}

export function VoiceRoomView({ info, onBack, onOpenInfo }: { info: RoomInfo; onBack?: () => void; onOpenInfo?: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const instance = useInstance();
  const connected = useIsConnectedTo(info.id);
  const occupants = useVoiceOccupants(info.id, info.spaceId ?? null);
  const chatUnread = useVoiceChatUnread(info.spaceId, info.id);
  const spaceId = info.spaceId;
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <Header
        title={info.name}
        leadingIcon="volume-high"
        onBack={onBack}
        onTitlePress={onOpenInfo}
        subtitle={occupants.length ? t('voice.participants', { count: occupants.length }) : undefined}
        actions={
          spaceId
            ? [{ icon: 'message', label: t('mobile.voice.openChat'), badge: chatUnread, onPress: () => openVoiceChat(info.id, spaceId), testID: 'voice-room-chat' }]
            : undefined
        }
      />
      {!instance.voiceEnabled ? (
        <EmptyState icon="volume-xmark" body={t('space.voiceUnsupported')} size="page" />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}>
          <View
            style={{
              alignItems: 'center',
              gap: 14,
              paddingVertical: 22,
              paddingHorizontal: 16,
              borderRadius: theme.radii.xl,
              backgroundColor: theme.colors.card,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <View style={{ width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(theme.colors.primary, 0.16) }}>
              <Icon name="volume-high" size={28} tone="primary" />
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: withAlpha(theme.colors.primary, 0.12),
              }}
            >
              <Icon name="lock" size={10} tone="primary" />
              <Text variant="caption" color={theme.colors.primary} weight="medium">
                {t('voice.e2ee')}
              </Text>
            </View>
            {connected ? (
              <Button title={t('mobile.room.openCall')} icon="phone" size="lg" onPress={() => openCallScreen({ roomId: info.id, spaceId: info.spaceId ?? null })} />
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
                <Button
                  title={t('voice.join')}
                  icon="phone"
                  size="lg"
                  onPress={() => void joinVoiceFromUi(info.id, { video: false, spaceId: info.spaceId ?? null })}
                />
                <Button
                  title={t('voice.joinWithVideo')}
                  variant="outline"
                  icon="video"
                  size="lg"
                  onPress={() => void joinVoiceFromUi(info.id, { video: true, spaceId: info.spaceId ?? null })}
                />
              </View>
            )}
          </View>
          {occupants.length ? (
            <ListSection title={t('voice.participants', { count: occupants.length })}>
              {occupants.map((o) => (
                <OccupantRow key={o.userId} occupant={o} roomId={info.id} spaceId={info.spaceId ?? null} />
              ))}
            </ListSection>
          ) : (
            <EmptyState icon="user-group" body={t('voice.empty')} />
          )}
        </ScrollView>
      )}
    </View>
  );
}
