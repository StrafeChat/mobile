/**
 * Single sign-on in the app: the in-app browser round trip (logic/sso), the deep link the
 * router must leave alone (+native-intent), the sign-in screen's button with what can come
 * back (a session, a first sign-in, an account to link, the SSO-only form), and the
 * finish-account screen.
 */
import './authTestSetup';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ApiError } from '@web/api/ApiError';
import webEn from '@web/i18n/locales/en';
import { SignInScreen } from '../screens/SignInScreen';
import { SsoFinishScreen } from '../screens/SsoFinishScreen';
import { isSsoReturnUrl, parseSsoReturn, pendingSsoRegistration, setPendingSsoRegistration, SsoCancelled, SsoProviderError, ssoLoginRoundTrip } from '../logic/sso';
import { redirectSystemPath } from '../../../app/+native-intent';

jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock('@strafe/push', () => ({ getLinkKey: () => 'k' }));
jest.mock('@/platform/push/routing', () => ({ routePushTarget: jest.fn() }));
jest.mock('@web/api/sso', () => ({
  startSsoLogin: jest.fn(),
  startSsoForAccount: jest.fn(),
  completeSsoLogin: jest.fn(),
  completeSsoForAccount: jest.fn(),
  registerSso: jest.fn(),
  linkSsoWithTicket: jest.fn(async () => ({ linked: true })),
  isSsoRegistration: (r: { registration_required?: boolean }) => r?.registration_required === true,
}));

const browser = jest.requireMock('expo-web-browser') as { openAuthSessionAsync: jest.Mock };
const sso = jest.requireMock('@web/api/sso') as Record<string, jest.Mock>;
const api = jest.requireMock('@web/api/auth') as Record<string, jest.Mock>;
const session = jest.requireMock('@/platform/session') as Record<string, jest.Mock>;
const routerMod = jest.requireMock('expo-router') as { router: Record<string, jest.Mock> };
const instanceStore = jest.requireMock('@/platform/overrides/runtime/instance') as { setInstance: (...a: unknown[]) => void };

const INST = { domain: 'chat.example.org', apiUrl: 'https://chat.example.org/api', stargateUrl: 'wss://chat.example.org/gateway/events' };
const START = { authorization_url: 'https://idp.example/authorize?x=1', state: 'm.l.0.abcdef0123456789', client_binding: 'bind' };
const SESSION = { token: 't', user: { id: '1', username: 'ada', display_name: 'Ada' } };

function providerReturns(query: string) {
  browser.openAuthSessionAsync.mockResolvedValue({ type: 'success', url: `strafe://auth/sso?${query}` });
}

beforeEach(() => {
  jest.clearAllMocks();
  session.currentInstance.mockReturnValue(INST);
  session.peekSignOutNotice.mockReturnValue(null);
  session.finishSignIn.mockReturnValue({ kind: 'signed-in' });
  instanceStore.setInstance({ loaded: true, inviteOnly: false, email: { enabled: true, verificationRequired: false } });
  instanceStore.setInstance('sso', { mode: 'optional', buttonLabel: 'Continue with Acme' });
  sso.startSsoLogin.mockResolvedValue(START);
  setPendingSsoRegistration(null);
});

describe('round trip', () => {
  test('opens the provider for strafe://auth/sso and hands back code, state and binding', async () => {
    providerReturns(`code=c1&state=${START.state}`);
    await expect(ssoLoginRoundTrip()).resolves.toEqual({ code: 'c1', state: START.state, client_binding: 'bind' });
    expect(sso.startSsoLogin).toHaveBeenCalledWith('mobile');
    expect(browser.openAuthSessionAsync).toHaveBeenCalledWith(START.authorization_url, 'strafe://auth/sso', expect.anything());
  });

  test('closing the browser, a provider error, or another sign-in\'s state', async () => {
    browser.openAuthSessionAsync.mockResolvedValue({ type: 'cancel' });
    await expect(ssoLoginRoundTrip()).rejects.toBeInstanceOf(SsoCancelled);
    providerReturns(`error=access_denied&state=${START.state}`);
    await expect(ssoLoginRoundTrip()).rejects.toBeInstanceOf(SsoProviderError);
    providerReturns('code=c1&state=m.l.0.someoneelse0000000');
    await expect(ssoLoginRoundTrip()).rejects.toBeInstanceOf(SsoCancelled);
  });

  test('the return link is recognised in every form and kept from the router', () => {
    expect(parseSsoReturn('strafe://auth/sso?code=a%2Fb&state=s')).toEqual({ code: 'a/b', state: 's', error: undefined });
    for (const u of ['strafe://auth/sso?code=1', '/auth/sso?code=1', 'auth/sso', 'strafe://auth/sso']) expect(isSsoReturnUrl(u)).toBe(true);
    for (const u of ['/auth/ssox', '/rooms/1', 'strafe://push/open?x']) expect(isSsoReturnUrl(u)).toBe(false);
    expect(redirectSystemPath({ path: 'strafe://auth/sso?code=1&state=s', initial: false })).toBe('');
    expect(redirectSystemPath({ path: 'strafe://auth/sso?code=1&state=s', initial: true })).toBe('/');
    expect(redirectSystemPath({ path: '/rooms/1', initial: false })).toBe('/rooms/1');
  });
});

describe('sign-in screen', () => {
  test('no button while SSO is off', async () => {
    instanceStore.setInstance('sso', { mode: 'off', buttonLabel: '' });
    await render(<SignInScreen />);
    expect(screen.queryByTestId('sign-in-sso')).toBeNull();
  });

  test('a known identity signs straight in', async () => {
    providerReturns(`code=c1&state=${START.state}`);
    sso.completeSsoLogin.mockResolvedValue(SESSION);
    await render(<SignInScreen />);
    expect(screen.getByText('Continue with Acme')).toBeTruthy();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sign-in-sso'));
    });
    expect(sso.completeSsoLogin).toHaveBeenCalledWith({ code: 'c1', state: START.state, client_binding: 'bind' });
    expect(session.finishSignIn).toHaveBeenCalledWith(SESSION);
  });

  test('a first sign-in goes to the finish-account screen', async () => {
    providerReturns(`code=c1&state=${START.state}`);
    sso.completeSsoLogin.mockResolvedValue({ registration_required: true, registration_ticket: 'rt', email: 'ada@example.org', suggested_username: 'Ada_L', expires_in: 900 });
    await render(<SignInScreen />);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sign-in-sso'));
    });
    expect(routerMod.router.push).toHaveBeenCalledWith('/sso-finish');
    expect(pendingSsoRegistration()).toMatchObject({ ticket: 'rt', email: 'ada@example.org', suggestedUsername: 'Ada_L' });
  });

  test('an existing account signs in with its password once, which links it', async () => {
    providerReturns(`code=c1&state=${START.state}`);
    sso.completeSsoLogin.mockRejectedValue(
      new ApiError('an account with this email exists', 409, undefined, 'sso_link_required', { link_ticket: 'lt', email: 'ada@example.org' }),
    );
    api.login.mockResolvedValue(SESSION);
    await render(<SignInScreen />);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sign-in-sso'));
    });
    expect(screen.getByTestId('sso-link-notice')).toBeTruthy();
    expect(screen.getByTestId('sign-in-email').props.value).toBe('ada@example.org');
    await fireEvent.changeText(screen.getByTestId('sign-in-password'), 'hunter22');
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sign-in-submit'));
    });
    expect(api.login).toHaveBeenCalledWith({ email: 'ada@example.org', password: 'hunter22', sso_link_ticket: 'lt' });
    expect(sso.linkSsoWithTicket).toHaveBeenCalledWith('lt');
  });

  test('the provider declining is shown; closing the browser is not', async () => {
    providerReturns(`error=access_denied&state=${START.state}`);
    await render(<SignInScreen />);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sign-in-sso'));
    });
    expect(screen.getByText(webEn.sso.errors.declined)).toBeTruthy();
    browser.openAuthSessionAsync.mockResolvedValue({ type: 'cancel' });
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sign-in-sso'));
    });
    expect(screen.queryByText(webEn.sso.errors.declined)).toBeNull();
  });

  test('SSO only: no password form until an administrator asks for it, no register link', async () => {
    instanceStore.setInstance('sso', { mode: 'required', buttonLabel: '' });
    await render(<SignInScreen />);
    expect(screen.getByText(webEn.sso.defaultButton)).toBeTruthy();
    expect(screen.queryByTestId('sign-in-password')).toBeNull();
    expect(screen.queryByTestId('sign-in-register')).toBeNull();
    await fireEvent.press(screen.getByTestId('sign-in-admin-password'));
    expect(screen.getByTestId('sign-in-password')).toBeTruthy();
  });
});

describe('finish-account screen', () => {
  test('nothing waiting: says it expired', async () => {
    await render(<SsoFinishScreen />);
    expect(screen.getByText(webEn.sso.finish.expiredTitle)).toBeTruthy();
  });

  test('suggested username, a taken one is refused in place, then the account is created', async () => {
    setPendingSsoRegistration({ registration_required: true, registration_ticket: 'rt', email: 'ada@example.org', suggested_username: 'Ada_L', expires_in: 900 });
    sso.registerSso.mockRejectedValueOnce(new ApiError('username already taken', 409, undefined, 'username_taken'));
    sso.registerSso.mockResolvedValueOnce(SESSION);
    await render(<SsoFinishScreen />);
    expect(screen.getByTestId('sso-finish-username').props.value).toBe('Ada_L');
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sso-finish-submit'));
    });
    expect(screen.getByText(webEn.auth.register.errors.dobRequired)).toBeTruthy();
    expect(sso.registerSso).not.toHaveBeenCalled();

    const picker = (jest.requireMock('@expo/ui/community/datetime-picker') as { mockDatePicker: { props: Record<string, unknown> | null } }).mockDatePicker;
    await fireEvent.press(screen.getByTestId('sso-finish-dob'));
    await act(async () => {
      (picker.props?.onValueChange as ((e: unknown, d: Date) => void) | undefined)?.({}, new Date(1990, 0, 15));
    });
    const done = screen.queryByTestId('sso-finish-dob-done');
    if (done) await fireEvent.press(done);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sso-finish-submit'));
    });
    expect(screen.getByText(webEn.errors.api.usernameTaken)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('sso-finish-username'), 'ada');
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sso-finish-submit'));
    });
    expect(sso.registerSso).toHaveBeenLastCalledWith({ registration_ticket: 'rt', username: 'ada', date_of_birth: '1990-01-15T00:00:00.000Z' });
    expect(session.finishSignIn).toHaveBeenCalledWith(SESSION);
    expect(pendingSsoRegistration()).toBeNull();
  });
});
