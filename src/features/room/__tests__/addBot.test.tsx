/**
 * Adding a bot from its profile: one of this instance needs a public application here; one from
 * another instance is offered at once, by the id its home knows and that home.
 */
import './roomTestSetup';
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { setInstance } from '@web/stores/instance';
import { resetStores } from '@/data/testing/fixtures';
import { dismissProfileSheet, presentProfileSheet } from '@/platform/presenters';

const developers = jest.requireMock('@web/api/developers') as { getPublicApplication: jest.Mock<(id: string) => Promise<unknown>> };
const { ProfileSheetHost } = require('../profile/ProfileSheetHost') as typeof import('../profile/ProfileSheetHost');

const push = router.push as unknown as jest.Mock;
const local = { userId: '700', username: 'helper', displayName: 'Helper', bot: true };
const remote = { userId: '9001', originId: '55', homeDomain: 'bots.example', username: 'faraway', displayName: 'Faraway', bot: true };

async function show(subject: typeof local | typeof remote) {
  await render(<ProfileSheetHost />);
  await act(async () => {
    presentProfileSheet({ subject, currentUserId: '100' } as never);
    for (let i = 0; i < 10; i++) await Promise.resolve();
  });
}

function pushedClientId(): string | null {
  const path = String(push.mock.calls.at(-1)?.[0]);
  expect(path.startsWith('/oauth2/authorize?')).toBe(true);
  return new URLSearchParams(path.split('?')[1]).get('client_id');
}

beforeEach(async () => {
  resetStores();
  setInstance({ federationEnabled: true, domain: 'home.example' });
  await act(async () => dismissProfileSheet());
  push.mockClear();
  developers.getPublicApplication.mockReset().mockResolvedValue(null);
});

describe('a bot profile', () => {
  test('offers a bot of another instance as id@domain, without looking it up here', async () => {
    await show(remote);
    await fireEvent.press(screen.getByRole('button', { name: 'Add to Space' }));
    expect(developers.getPublicApplication).not.toHaveBeenCalled();
    expect(pushedClientId()).toBe('55@bots.example');
  });

  test('offers a public bot of this instance by its id', async () => {
    developers.getPublicApplication.mockResolvedValue({ has_bot: true, bot_public: true });
    await show(local);
    await fireEvent.press(screen.getByRole('button', { name: 'Add to Space' }));
    expect(pushedClientId()).toBe('700');
  });

  test('does not offer a private bot of this instance', async () => {
    developers.getPublicApplication.mockResolvedValue({ has_bot: true, bot_public: false });
    await show(local);
    expect(screen.queryByRole('button', { name: 'Add to Space' })).toBeNull();
  });
});
