/** The deep link a single sign-on comes back on (logic/sso.ts), kept apart so the router's
 * +native-intent can recognise it without loading the browser or the API. */
export const SSO_RETURN_URL = 'strafe://auth/sso';

/** Is this `strafe://auth/sso?...` (as a full URL or as the router's path)? */
export function isSsoReturnUrl(url: string): boolean {
  return /^(strafe:\/\/)?\/?auth\/sso\/?(\?|$)/.test(url);
}
