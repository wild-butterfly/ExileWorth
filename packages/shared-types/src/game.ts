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

/**
 * Which sellers a price check counts, using the trade site's own status
 * options (identical on both games, verified 2026-12-11):
 * - `securable`: Instant Buyout (merchant tabs; the game completes the sale).
 * - `online`: In Person (Online) — the seller must answer a whisper.
 * - `available`: Instant Buyout and In Person.
 *
 * In Person listings can be bait: priced far below market by sellers who
 * never answer, to drag the visible price down. Instant Buyout listings
 * can actually be bought at the shown price.
 */
export type ListingStatus = 'securable' | 'online' | 'available';

export const LISTING_STATUSES: readonly ListingStatus[] = [
  'securable',
  'online',
  'available',
];

export function isListingStatus(value: unknown): value is ListingStatus {
  return value === 'securable' || value === 'online' || value === 'available';
}

/**
 * PoE 2 trades mostly through Instant Buyout, so that is its default. PoE 1
 * counts both kinds by default (it searched In Person only before this
 * option existed; both is a superset of that).
 */
export function defaultListingStatus(game: Game): ListingStatus {
  return game === 'poe2' ? 'securable' : 'available';
}

export function listingStatusLabel(status: ListingStatus): string {
  return status === 'securable'
    ? 'Instant Buyout'
    : status === 'online'
      ? 'In Person'
      : 'Instant Buyout and In Person';
}

export function gameLabel(game: Game): string {
  return game === 'poe2' ? 'Path of Exile 2' : 'Path of Exile 1';
}

export function gameShortLabel(game: Game): string {
  return game === 'poe2' ? 'PoE 2' : 'PoE 1';
}
