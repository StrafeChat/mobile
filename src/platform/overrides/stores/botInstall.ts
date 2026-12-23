/**
 * Mobile replacement for web/src/stores/botInstall.ts - the web module itself, but an install
 * opens the app's consent screen (features/settings/OAuthAuthorizeScreen). The web shows a
 * dialog over whatever is open by setting `botInstallRequest`, which nothing here renders, so
 * "Add to space" in a user menu did nothing at all without this.
 */
import { router } from 'expo-router';
import { authorizeUrl, type AuthorizeUrlOptions } from '@web/api/developers';
import { openAppWindow } from '@web/lib/openWindow';
import type { BotInstallRequest } from '@web-original/stores/botInstall';

export * from '@web-original/stores/botInstall';

/** The consent screen's route for an install. `client_id` may be `id@domain`. */
export function botInstallPath(r: BotInstallRequest): string {
  const q = new URLSearchParams({ response_type: 'code', client_id: r.clientId, scope: 'bot' });
  if (r.permissions) q.set('permissions', r.permissions);
  if (r.spaceId) q.set('space_id', r.spaceId);
  if (r.lockSpace) q.set('disable_space_select', 'true');
  return `/oauth2/authorize?${q.toString()}`;
}

export function openBotInstall(r: BotInstallRequest): void {
  router.push(botInstallPath(r) as never);
}

/** Every consent is that one screen here, so nothing needs telling apart. */
export function openAuthorize(opts: AuthorizeUrlOptions): void {
  openAppWindow(authorizeUrl(opts));
}
