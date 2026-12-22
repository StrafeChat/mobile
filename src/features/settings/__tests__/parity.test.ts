/** The pure parts of the forum, connections and vanity link settings. */
import './settingsTestSetup';
import { describe, expect, test } from '@jest/globals';
import type { OwnConnection } from '@web/api/connections';
import type { ForumSettings } from '@web/api/spaces';
import { forumDraft, forumSettingsOf, newForumTag } from '../room/forumLogic';
import { movedPositions, newConnection } from '../user/connectionsLogic';
import { normalizeVanity } from '../space/InvitesScreen';

describe('forum settings', () => {
  const saved = { tags: [{ id: '7', name: 'Bug' }], require_tag: true, sort_order: 1, layout: 0 } as ForumSettings;

  test('an untouched form saves what it loaded', () => {
    expect(forumSettingsOf(forumDraft(saved))).toEqual(saved);
  });

  test('existing tags keep their id, a new one asks the server for one', () => {
    const d = forumDraft(saved);
    d.tags.push({ ...newForumTag(1), name: ' Idea ' });
    expect(forumSettingsOf(d)?.tags).toEqual([{ id: '7', name: 'Bug' }, { id: '0', name: 'Idea' }]);
  });

  test('no empty, long or repeated tag names', () => {
    const withTag = (name: string) => ({ ...forumDraft(saved), tags: [...saved.tags, { id: 'new-1', name }] });
    expect(forumSettingsOf(withTag('  '))).toBeNull();
    expect(forumSettingsOf(withTag('Bug'))).toBeNull();
    expect(forumSettingsOf(withTag('x'.repeat(200)))).toBeNull();
  });
});

describe('connections', () => {
  const c = (provider: string, id: string, position: number, verified_at = '2026-01-01T00:00:00Z') => ({ provider, id, position, verified_at }) as unknown as OwnConnection;

  test('a move rewrites only the rows whose place changed', () => {
    const list = [c('github', '1', 0), c('domain', 'a.test', 1), c('twitch', '2', 2)];
    expect(movedPositions(list, 'twitch|2', -1).map((m) => [m.connection.id, m.position])).toEqual([['2', 1], ['a.test', 2]]);
    expect(movedPositions(list, 'github|1', -1)).toEqual([]);
    expect(movedPositions(list, 'nope|1', 1)).toEqual([]);
  });

  test('the account a sign-in added, or verified again', () => {
    const before = [c('github', '1', 0), c('twitch', '2', 1)];
    expect(newConnection(before, before, 'github' as never)).toBeUndefined();
    expect(newConnection(before, [...before, c('github', '9', 2)], 'github' as never)?.id).toBe('9');
    expect(newConnection(before, [c('github', '1', 0, '2026-02-01T00:00:00Z'), before[1]!], 'github' as never)?.id).toBe('1');
    expect(newConnection(before, [...before, c('twitch', '9', 2)], 'github' as never)).toBeUndefined();
  });
});

describe('vanity link', () => {
  test('lower-cased, 2 to 32 letters, digits and inner dashes; empty clears it', () => {
    expect(normalizeVanity(' Strafe-Chat ')).toBe('strafe-chat');
    expect(normalizeVanity('')).toBe('');
    for (const bad of ['a', '-ab', 'ab-', 'a b', 'é1', 'x'.repeat(33)]) expect(normalizeVanity(bad)).toBeNull();
  });
});
