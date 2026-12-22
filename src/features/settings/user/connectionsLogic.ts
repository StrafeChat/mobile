/** The pure parts of Settings > Connections. */
import type { ConnectionProvider, OwnConnection } from '@web/api/connections';

export const connectionKey = (c: Pick<OwnConnection, 'provider' | 'id'>): string => `${c.provider}|${c.id}`;

/** Providers whose proof can be looked up again (the others are a sign-in there). */
export const PROOF_PROVIDERS: readonly ConnectionProvider[] = ['domain', 'fediverse'];

/**
 * The positions to write to move one connection a place up or down: every row whose position is
 * not its place in the new order (positions can have gaps after a removal). Empty when it is
 * already at that end.
 */
export function movedPositions(list: readonly OwnConnection[], key: string, by: -1 | 1): { connection: OwnConnection; position: number }[] {
  const order = [...list];
  const i = order.findIndex((c) => connectionKey(c) === key);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return [];
  [order[i], order[j]] = [order[j], order[i]];
  return order.flatMap((connection, position) => (connection.position === position ? [] : [{ connection, position }]));
}

/**
 * The connection a sign-in at a provider just made: one of that provider that was not there
 * before, or that was verified again since. The app never sees the page the provider returns to
 * (it is the web client's, in the browser), so it compares the list before and after.
 */
export function newConnection(before: readonly OwnConnection[], after: readonly OwnConnection[], provider: ConnectionProvider): OwnConnection | undefined {
  const seen = new Map(before.map((c) => [connectionKey(c), c.verified_at]));
  return after.filter((c) => c.provider === provider && seen.get(connectionKey(c)) !== c.verified_at).sort((a, b) => b.verified_at.localeCompare(a.verified_at))[0];
}
