/**
 * A link room (the web's lib/linkRooms): it has no conversation, only a URL, which a tap opens
 * the way a link in a message opens - a room or message here in the app, anything else through
 * the external-link guard.
 */
import { spaces } from '@web/stores/spaces';
import { t } from '@web/i18n/t';
import { toast } from '@/ui';
import { openMessageLink } from './links';

export function openLinkRoom(spaceId: string, roomId: string): void {
  const url = spaces.spaceRoomsBySpaceId[spaceId]?.find((r) => r.id === roomId)?.link_url;
  if (!url) {
    toast(t('linkRoom.noUrl'));
    return;
  }
  openMessageLink(url, true);
}
