/**
 * Game details (IGDB, through the instance) as the app shows them: the web's
 * stores/gameDetails cache, read as plain data. Reading a name asks the instance for it in the
 * next batch; nothing is asked when the instance has no game details.
 */
import { gameDetailsFor } from '@web/stores/gameDetails';
import type { GameDetails } from '@web/lib/gameDetails';
import { deepEqual, useDerived } from './derived';

export type { GameDetails };
export type { RecentGame } from '@web/lib/gameDetails';

function plain(d: GameDetails | null | undefined): GameDetails | undefined {
  if (!d) return undefined;
  return { ...d, genres: [...d.genres], platforms: [...d.platforms], developers: [...d.developers] };
}

/** The details of a game, or undefined while unknown or when there are none. */
export function useGameDetails(name: string | null | undefined): GameDetails | undefined {
  return useDerived(`game:${name ?? ''}`, () => plain(gameDetailsFor(name)), deepEqual);
}
