/**
 * Where a message can be forwarded (the web's ForwardMessageDialog), as plain functions: every
 * PM and group, then every space's text rooms, and whether a room is end-to-end encrypted. A
 * message from an encrypted conversation only goes to an encrypted one - the server refuses the
 * rest too, since the copy would be readable to it.
 */
import type { SpaceRoom } from '@web/api/spaces';
import type { DecryptedMessage } from '@web/stores/messages';
import { ROOM_TYPE_GROUP, ROOM_TYPE_PM, ROOM_TYPE_TEXT } from '@/data/constants';

export interface ForwardDestination {
  id: string;
  name: string;
  /** Where it is: the space's name, or '' for a PM or group. */
  where: string;
  icon: string;
  encrypted: boolean;
}

export interface PrivateRoomLike {
  id: string;
  type: number;
  name: string;
  last_message_id?: string | null;
  e2ee_enabled?: boolean | null;
}

export interface SpaceRoomsLike {
  name: string;
  rooms: readonly Pick<SpaceRoom, 'id' | 'type' | 'name' | 'announcement' | 'e2ee_enabled'>[];
}

/** Snowflakes in creation order: longer is newer, then by digits. */
function newerFirst(a: string, b: string): number {
  return b.length - a.length || (a < b ? 1 : a > b ? -1 : 0);
}

export function forwardDestinations(privateRooms: readonly PrivateRoomLike[], spaces: readonly SpaceRoomsLike[]): ForwardDestination[] {
  const out: ForwardDestination[] = privateRooms
    .filter((r) => r.type === ROOM_TYPE_PM || r.type === ROOM_TYPE_GROUP)
    .sort((a, b) => newerFirst(a.last_message_id ?? '', b.last_message_id ?? ''))
    .map((r) => ({
      id: r.id,
      name: r.name,
      where: '',
      icon: r.type === ROOM_TYPE_GROUP ? 'user-group' : 'user',
      // PMs and groups are encrypted unless that was explicitly turned off.
      encrypted: r.e2ee_enabled !== false,
    }));
  for (const sp of spaces) {
    for (const r of sp.rooms) {
      if (r.type !== ROOM_TYPE_TEXT) continue;
      out.push({ id: r.id, name: r.name, where: sp.name, icon: r.announcement ? 'bullhorn' : 'hashtag', encrypted: r.e2ee_enabled === true });
    }
  }
  return out;
}

/** Case-insensitive match on the room's name or its space's. */
export function filterDestinations<T extends { name: string; where: string }>(list: readonly T[], query: string, limit = 80): T[] {
  const q = query.trim().toLowerCase();
  return (q ? list.filter((d) => `${d.name} ${d.where}`.toLowerCase().includes(q)) : list).slice(0, limit);
}

export function canForwardTo(sourceEncrypted: boolean, d: Pick<ForwardDestination, 'encrypted'>): boolean {
  return !sourceEncrypted || d.encrypted;
}

/** Something there is to forward: a sent, readable message with text, files, embeds or a forward. */
export function canForward(
  msg: Partial<Pick<DecryptedMessage, 'id' | 'system_type' | 'pending' | 'decryptError' | 'decryptPending' | 'legacyUndecryptable' | 'plaintext' | 'attachments' | 'embeds' | 'forward'>>,
): boolean {
  if (!/^\d+$/.test(msg.id ?? '') || msg.system_type || msg.pending || msg.decryptError || msg.decryptPending || msg.legacyUndecryptable) return false;
  return !!(msg.plaintext || msg.attachments?.length || msg.embeds?.length || msg.forward);
}
