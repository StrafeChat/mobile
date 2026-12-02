/**
 * The nav area's only doorways into other feature areas, kept in one module so the rest of the
 * area imports from here (and component tests mock one file instead of three areas).
 *
 * - settings: openSettings(section?), openSpaceSettings(spaceId, section?), openRoomSettings(roomId, section?),
 *   openSpaceProfile(spaceId?) - your own profile in a space (the space menus' entry),
 *   openAdminDashboard(tab?) - the instance admin dashboard (the You panel's entry)
 * - voice: joinVoiceFromUi(roomId, { spaceId }) - every check and prompt of a join (voice set
 *   up, Connect permission, switching calls, microphone, errors) and the call screen; and the
 *   voice area's row for a person in a voice room, which carries its own voice sheet
 * - auth: openAccountSwitcher()
 * - room: openForumScreen(forumId, spaceId) - a forum's posts; chat: openMessageLink(href) - a
 *   link as a message link opens (in the app, or through the external-link guard). Both from
 *   their leaf modules: the room area imports this one, and its index would make a cycle.
 */
export { openAdminDashboard, openSettings, openSpaceProfile, openSpaceSettings, openRoomSettings } from '@/features/settings';
export { joinVoiceFromUi, VoiceUserRow as VoiceOccupantRow } from '@/features/voice';
export { openAccountSwitcher } from '@/features/auth';
export { openForumScreen } from '@/features/room/navigation';
export { openMessageLink } from '@/features/chat/navigation';
