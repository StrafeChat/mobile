/** A message that pings a role: highlighted for whoever holds it, and only for them. */
import { describe, expect, test } from '@jest/globals';
import './testing/webMocks';
import { buildMessageList, type BuildMessageListInput, type ListMessage } from './messageListModel';

const ping: ListMessage = { id: '10', sender_id: '2', created_at: new Date(2026, 9, 10, 9).toISOString(), mention_roles: ['r-updates'] };

function highlighted(over: Partial<BuildMessageListInput>, msg = ping): boolean {
  const { items } = buildMessageList({
    messages: [msg],
    currentUserId: '1',
    isBlocked: () => false,
    lastReadMessageId: null,
    maxMessageIdWhenEntered: null,
    newHeaderDismissed: true,
    hasMoreOlder: false,
    hasMoreNewer: false,
    ...over,
  });
  const row = items.find((i) => i.kind === 'message');
  return row?.kind === 'message' && row.mentionsMe;
}

describe('role mentions in the message list', () => {
  test('tinted for someone who holds the role', () => {
    expect(highlighted({ heldRoleIds: ['r-other', 'r-updates'] })).toBe(true);
  });

  test('not for someone who does not, nor before the roles are known', () => {
    expect(highlighted({ heldRoleIds: ['r-other'] })).toBe(false);
    expect(highlighted({})).toBe(false);
  });

  test('direct and @everyone mentions still count, and nobody is mentioned while signed out', () => {
    expect(highlighted({}, { ...ping, mention_roles: [], mentions: ['1'] })).toBe(true);
    expect(highlighted({}, { ...ping, mention_roles: [], mention_everyone: true })).toBe(true);
    expect(highlighted({ currentUserId: null, heldRoleIds: ['r-updates'] })).toBe(false);
  });
});
