/**
 * Single sign-on in the app: the web's api/sso, with the system's in-app browser as the
 * transport (ASWebAuthenticationSession on iOS, a Custom Tab on Android). The instance's
 * /auth/sso/callback page forwards the provider's answer to `strafe://auth/sso?code&state`,
 * which the browser session hands back here and the router never sees (+native-intent).
 *
 * Every sign-in is bound to this app: the server finishes it only with the client_binding its
 * start returned, which never leaves this process.
 */
import * as WebBrowser from 'expo-web-browser';
import {
  completeSsoForAccount,
  startSsoForAccount,
  startSsoLogin,
  type SsoCompleteInput,
  type SsoRegistrationRequired,
  type SsoStartResponse,
} from '@web/api/sso';

import { SSO_RETURN_URL } from './ssoLink';

export { SSO_RETURN_URL, isSsoReturnUrl } from './ssoLink';

/** The person closed the browser, or nothing came back. Shown as nothing. */
export class SsoCancelled extends Error {
  constructor() {
    super('sso_cancelled');
    this.name = 'SsoCancelled';
  }
}

/** The provider sent them back with an error (`access_denied` when they declined). */
export class SsoProviderError extends Error {
  constructor(readonly providerError: string) {
    super('sso_provider_error');
    this.name = 'SsoProviderError';
  }
}

/** The i18n key (and values) for a failure that never reached the server, or null. */
export function ssoClientErrorKey(err: unknown): { key: string; vars?: Record<string, string> } | null {
  if (err instanceof SsoProviderError) {
    return err.providerError === 'access_denied' ? { key: 'sso.errors.declined' } : { key: 'sso.errors.providerSaid', vars: { error: err.providerError } };
  }
  return null;
}

/** code / state / error out of the link the browser session returned. */
export function parseSsoReturn(url: string): { code?: string; state?: string; error?: string } {
  const q = url.indexOf('?');
  if (q < 0) return {};
  const params = new URLSearchParams(url.slice(q + 1));
  const pick = (k: string) => {
    const v = params.get(k);
    return v ? v : undefined;
  };
  return { code: pick('code'), state: pick('state'), error: pick('error') };
}

/**
 * Open the provider and wait for the answer. `start` asks the server for this app's
 * authorization URL. Rejects with SsoCancelled or SsoProviderError.
 */
export async function ssoRoundTrip(start: () => Promise<SsoStartResponse>): Promise<SsoCompleteInput> {
  const res = await start();
  const result = await WebBrowser.openAuthSessionAsync(res.authorization_url, SSO_RETURN_URL, {
    // iOS: share the system browser's session with the provider, so someone already signed in
    // there is not asked again (a re-authentication asks anyway: prompt=login).
    preferEphemeralSession: false,
  });
  if (result.type !== 'success') throw new SsoCancelled();
  const back = parseSsoReturn(result.url);
  if (back.error) throw new SsoProviderError(back.error);
  if (!back.code || back.state !== res.state) throw new SsoCancelled();
  return { code: back.code, state: back.state, client_binding: res.client_binding };
}

/** A sign-in's provider round trip (the sign-in screen finishes it with completeSsoLogin). */
export function ssoLoginRoundTrip(): Promise<SsoCompleteInput> {
  return ssoRoundTrip(() => startSsoLogin('mobile'));
}

/** Sign in again at the provider for a step-up token: it goes wherever a password would. */
export async function ssoStepUpToken(): Promise<string> {
  const input = await ssoRoundTrip(() => startSsoForAccount('reauth', 'mobile'));
  const res = await completeSsoForAccount(input);
  if (!res.step_up_token) throw new SsoCancelled();
  return res.step_up_token;
}

/** Link the signed-in account to the provider (Settings -> Security). */
export async function ssoLinkAccount(): Promise<void> {
  const input = await ssoRoundTrip(() => startSsoForAccount('link', 'mobile'));
  await completeSsoForAccount(input);
}

/**
 * A first sign-in waiting for its finish-account step. Kept in memory only: if the app is
 * closed meanwhile the person signs in with the provider again (the ticket lives 15 minutes).
 */
export interface PendingSsoRegistration {
  ticket: string;
  email: string;
  suggestedUsername: string;
  expiresAt: number;
}

let pendingRegistration: PendingSsoRegistration | null = null;

export function setPendingSsoRegistration(r: SsoRegistrationRequired | null): void {
  pendingRegistration = r
    ? { ticket: r.registration_ticket, email: r.email, suggestedUsername: r.suggested_username, expiresAt: Date.now() + r.expires_in * 1000 }
    : null;
}

export function pendingSsoRegistration(): PendingSsoRegistration | null {
  if (pendingRegistration && pendingRegistration.expiresAt < Date.now()) pendingRegistration = null;
  return pendingRegistration;
}
