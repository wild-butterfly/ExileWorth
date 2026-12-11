/**
 * Which Path of Exile the price checks are for. The two games share an
 * account and a website but run separate trade sites, leagues, item
 * catalogues and economies, so every trade request is scoped to one of them.
 */
export type Game = 'poe1' | 'poe2';

export const GAMES: readonly Game[] = ['poe1', 'poe2'];

export function isGame(value: unknown): value is Game {
  return value === 'poe1' || value === 'poe2';
}

export function gameLabel(game: Game): string {
  return game === 'poe2' ? 'Path of Exile 2' : 'Path of Exile 1';
}

export function gameShortLabel(game: Game): string {
  return game === 'poe2' ? 'PoE 2' : 'PoE 1';
}
