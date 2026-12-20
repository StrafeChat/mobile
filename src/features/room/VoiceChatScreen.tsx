/**
 * A space voice room's text chat as its own screen (Discord mobile's chat button on a voice
 * channel): the same conversation view a text channel has - list, typing, composer - for the
 * voice room's id. The server holds that chat to a text channel's permissions, and the
 * shared gates (data/permissions) read the same overrides, so nothing here differs.
 */
import { useLocalSearchParams } from 'expo-router';
import { RoomView } from './RoomView';

export function VoiceChatScreen() {
  const params = useLocalSearchParams<{ roomId: string; spaceId?: string }>();
  const roomId = String(params.roomId ?? '');
  const spaceId = typeof params.spaceId === 'string' && params.spaceId ? params.spaceId : undefined;
  return <RoomView key={roomId} roomId={roomId} spaceId={spaceId} mode="screen" chat />;
}
