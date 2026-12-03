/// <reference types="jest" />
/**
 * Single sign-on in settings: the password sheet confirming with the identity provider (the
 * step-up token goes where the password would; an account without a password has only that),
 * and Settings -> Security's connect / disconnect row. The stores are the web's; the HTTP
 * calls and the in-app browser are stubbed.
 */
import './settingsTestSetup';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { t } from '@web/i18n/t';
import { setInstance } from '@web/stores/instance';
import { setAuth } from '@web/stores/auth';
import { setSsoState } from '@web/stores/sso';
import { PasswordPromptSheet } from '../components/sheets';
import { SsoSection } from '../components/SsoConfirm';

jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock('@web/api/sso', () => ({
  getSsoStatus: jest.fn(),
  startSsoForAccount: jest.fn(),
  completeSsoForAccount: jest.fn(),
  unlinkSso: jest.fn(async () => ({ linked: false })),
}));

const browser = jest.requireMock('expo-web-browser') as { openAuthSessionAsync: jest.Mock };
const sso = jest.requireMock('@web/api/sso') as Record<string, jest.Mock>;
const START = { authorization_url: 'https://idp.example/a', state: 'm.r.0.0123456789abcdef', client_binding: 'b' };

function status(linked: boolean, hasPassword: boolean) {
  sso.getSsoStatus.mockResolvedValue({ linked, has_password: hasPassword, ...(linked ? { linked_at: '2026-12-01T00:00:00Z' } : {}) });
  setSsoState({ userId: 'u1', loaded: true, linked, linkedAt: null, hasPassword });
}

beforeEach(() => {
  jest.clearAllMocks();
  setAuth('user', { id: 'u1', username: 'ada', display_name: 'Ada' } as never);
  setInstance('sso', { mode: 'optional', buttonLabel: 'Continue with Acme' });
  sso.startSsoForAccount.mockResolvedValue(START);
  browser.openAuthSessionAsync.mockResolvedValue({ type: 'success', url: `strafe://auth/sso?code=c&state=${START.state}` });
  sso.completeSsoForAccount.mockResolvedValue({ step_up_token: 'ssostep_tok', expires_in: 300 });
});

function sheet(onConfirm: jest.Mock) {
  return render(<PasswordPromptSheet open title="Confirm your password" confirmLabel="Continue" onConfirm={onConfirm} onClose={jest.fn()} />);
}

test('a linked account with a password: both ways, and the provider\'s token goes to onConfirm', async () => {
  status(true, true);
  const onConfirm = jest.fn(async () => undefined);
  await sheet(onConfirm);
  expect(screen.getByLabelText(t('settings.security.passwordPromptLabel'))).toBeTruthy();
  await act(async () => {
    await fireEvent.press(screen.getByText('Continue with Acme'));
  });
  expect(sso.startSsoForAccount).toHaveBeenCalledWith('reauth', 'mobile');
  expect(sso.completeSsoForAccount).toHaveBeenCalledWith({ code: 'c', state: START.state, client_binding: 'b' });
  expect(onConfirm).toHaveBeenCalledWith('ssostep_tok');
});

test('an account without a password confirms with the provider only', async () => {
  status(true, false);
  await sheet(jest.fn(async () => undefined));
  expect(screen.queryByLabelText(t('settings.security.passwordPromptLabel'))).toBeNull();
  expect(screen.getByText(t('sso.confirm.title'))).toBeTruthy();
  expect(screen.getByText('Continue with Acme')).toBeTruthy();
});

test('not linked, or SSO off: just the password', async () => {
  status(false, true);
  await sheet(jest.fn(async () => undefined));
  expect(screen.queryByText('Continue with Acme')).toBeNull();
});

test('Security: connect when not linked; disconnect only with a password and not when required', async () => {
  status(false, true);
  sso.completeSsoForAccount.mockResolvedValue({ linked: true, linked_at: '2026-12-02T00:00:00Z' });
  await render(<SsoSection />);
  await waitFor(() => expect(screen.getByTestId('security-sso-connect')).toBeTruthy());
  sso.getSsoStatus.mockResolvedValue({ linked: true, has_password: true, linked_at: '2026-12-02T00:00:00Z' });
  await act(async () => {
    await fireEvent.press(screen.getByTestId('security-sso-connect'));
  });
  expect(sso.startSsoForAccount).toHaveBeenCalledWith('link', 'mobile');
  await waitFor(() => expect(screen.getByTestId('security-sso-disconnect')).toBeTruthy());

  await act(async () => {
    setInstance('sso', { mode: 'required', buttonLabel: 'Continue with Acme' });
  });
  expect(screen.queryByTestId('security-sso-disconnect')).toBeNull();
});
