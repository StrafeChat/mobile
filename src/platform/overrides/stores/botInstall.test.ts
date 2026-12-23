import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { router } from 'expo-router';
import { buildUserMenuItems } from '@web/lib/userContextMenu';
import { registerUserIdentity } from '@web/stores/federationIds';
import { botInstallFromUrl, openBotInstall } from '@web/stores/botInstall';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
// What the menu and the store reach, reduced to what an install needs here.
jest.mock('@web/stores/instance', () => ({
  instance: { federationEnabled: true, domain: 'home.example' },
  formatHandle: (u: { username?: string }) => u.username,
  isRemoteUser: (u: { home_domain?: string }) => !!u.home_domain && u.home_domain !== 'home.example',
}));
jest.mock('@web/stores/relationships', () => ({ RelType: {}, relationshipType: () => 0 }));
jest.mock('@web/api/relationships', () => ({}));
jest.mock('@web/lib/openWindow', () => ({ openAppWindow: jest.fn() }));
jest.mock('@web/lib/spacePermissions', () => ({ memberHighestRolePosition: () => 0 }));
jest.mock('@web/lib/roomLinks', () => ({ isThisInstanceUrl: (u: URL) => u.host === 'home.example' }));
jest.mock('@web/components/ReportDialog', () => ({ openReportDialog: jest.fn() }));
jest.mock('@web/stores/spaceMembers', () => ({ spaceMembers: { bySpaceId: {} }, upsertSpaceMember: jest.fn() }));
jest.mock('@web/stores/auth', () => ({ auth: { user: null } }));
jest.mock('@web/stores/spaces', () => ({ spaces: { spaceRoomsBySpaceId: {} } }));

const push = router.push as unknown as jest.Mock;
const pushed = () => {
  const [path, query] = String(push.mock.calls.at(-1)?.[0]).split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(query)) };
};

registerUserIdentity({ id: '9001', home_domain: 'bots.example', origin_id: '55' });

beforeEach(() => {
  push.mockClear();
  (globalThis as { window?: unknown }).window = { location: { href: 'https://home.example/' } };
});

describe('stores/botInstall', () => {
  it("opens the consent screen, with the link's permissions and space", () => {
    openBotInstall({ clientId: '55@bots.example', permissions: '4294967298', spaceId: '9', lockSpace: true });
    expect(pushed()).toEqual({
      path: '/oauth2/authorize',
      query: { response_type: 'code', client_id: '55@bots.example', scope: 'bot', permissions: '4294967298', space_id: '9', disable_space_select: 'true' },
    });
  });

  it('is what "Add to space" in a user menu runs', () => {
    const items = buildUserMenuItems({ userId: '700', username: 'helper', displayName: 'Helper', bot: true, currentUserId: '100' });
    items.find((i) => i.icon === 'fa-robot')!.onClick();
    expect(pushed().query.client_id).toBe('700');
    const away = buildUserMenuItems({ userId: '9001', username: 'faraway', displayName: 'Faraway', homeDomain: 'bots.example', bot: true, currentUserId: '100' });
    away.find((i) => i.icon === 'fa-robot')!.onClick();
    expect(pushed().query.client_id).toBe('55@bots.example');
  });

  it('reads an install link that names a bot by its home, and leaves other sites alone', () => {
    const here = 'https://home.example/oauth2/authorize?client_id=55%40bots.example&scope=bot';
    expect(botInstallFromUrl(here)).toMatchObject({ clientId: '55@bots.example' });
    expect(botInstallFromUrl('https://elsewhere.example/oauth2/authorize?client_id=55&scope=bot')).toBeNull();
  });
});
