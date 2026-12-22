/** Where a message can go when it is forwarded, and which messages can. */
import { describe, expect, test } from '@jest/globals';
import { canForward, canForwardTo, filterDestinations, forwardDestinations } from '../forward/forwardModel';

const list = forwardDestinations(
  [
    { id: 'old', type: 1, name: 'Ada', last_message_id: '99' },
    { id: 'new', type: 2, name: 'Crew', last_message_id: '100' },
    { id: 'plain', type: 1, name: 'Bot', e2ee_enabled: false },
    { id: 'space-room', type: 3, name: 'general' },
  ],
  [
    {
      name: 'Harbor',
      rooms: [
        { id: 't', type: 3, name: 'general', announcement: false, e2ee_enabled: false },
        { id: 'n', type: 3, name: 'news', announcement: true, e2ee_enabled: false },
        { id: 'e', type: 3, name: 'private', announcement: false, e2ee_enabled: true },
        { id: 'v', type: 4, name: 'Lounge', announcement: false, e2ee_enabled: false },
      ],
    },
  ],
);

describe('forwarding', () => {
  test('PMs and groups by newest message, then text rooms; nothing else', () => {
    expect(list.map((d) => d.id)).toEqual(['new', 'old', 'plain', 't', 'n', 'e']);
  });

  test('an encrypted message only goes to an encrypted conversation', () => {
    expect(list.filter((d) => canForwardTo(true, d)).map((d) => d.id)).toEqual(['new', 'old', 'e']);
    expect(list.every((d) => canForwardTo(false, d))).toBe(true);
  });

  test('search matches the room or its space', () => {
    expect(filterDestinations(list, 'harbor').map((d) => d.id)).toEqual(['t', 'n', 'e']);
    expect(filterDestinations(list, ' NEWS ').map((d) => d.id)).toEqual(['n']);
    expect(filterDestinations(list, '', 2)).toHaveLength(2);
  });

  test('not a system message, one still sending, one that did not decrypt, or an empty one', () => {
    const ok = { id: '5', plaintext: 'hi' };
    expect(canForward(ok)).toBe(true);
    expect(canForward({ ...ok, id: 'temp-1' })).toBe(false);
    expect(canForward({ ...ok, pending: true })).toBe(false);
    expect(canForward({ ...ok, system_type: 'pin' as never })).toBe(false);
    expect(canForward({ ...ok, decryptError: true as never })).toBe(false);
    expect(canForward({ id: '5', plaintext: '' })).toBe(false);
  });
});
