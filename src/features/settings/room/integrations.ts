/**
 * Who sees a room's Integrations page (SpaceRoomSettingsModal): webhooks for whoever has Manage
 * Webhooks in a text or voice room; bridges, which live in text rooms, for the same people and -
 * for the blocked users - for the room's moderators once it is bridged. Store reads, so call
 * them inside useSolid or for a menu being built.
 */
import type { SpaceRoom } from '@web/api/spaces';
import { canBlockBridgedIn, canManageWebhooksIn } from '@web/lib/roomPerms';
import { roomBridges } from '@web/stores/bridges';

export interface RoomIntegrationAccess {
  webhooks: boolean;
  bridges: boolean;
  /** Block and unblock bridged people. */
  moderate: boolean;
}

export function roomIntegrationAccess(spaceId: string | null | undefined, room: Pick<SpaceRoom, 'id' | 'type'> | undefined): RoomIntegrationAccess {
  if (!spaceId || !room || (room.type !== 3 && room.type !== 4)) return { webhooks: false, bridges: false, moderate: false };
  const webhooks = canManageWebhooksIn(spaceId, room.id);
  const moderate = canBlockBridgedIn(spaceId, room.id);
  return { webhooks, moderate, bridges: room.type === 3 && (webhooks || (moderate && roomBridges(spaceId, room.id).length > 0)) };
}

export function hasRoomIntegrations(spaceId: string | null | undefined, room: Pick<SpaceRoom, 'id' | 'type'> | undefined): boolean {
  const a = roomIntegrationAccess(spaceId, room);
  return a.webhooks || a.bridges;
}
