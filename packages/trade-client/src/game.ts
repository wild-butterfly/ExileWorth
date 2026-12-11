import type { Game } from '@vaaluation/shared-types';

/**
 * Everything that differs between the Path of Exile 1 and Path of Exile 2
 * trade sites. Verified against the live API on 2026-12-11:
 *
 * - PoE 1: `/api/trade/{search,exchange}/<League>`, leagues with realm "pc".
 * - PoE 2: `/api/trade2/{search,exchange}/poe2/<League>`, leagues with realm
 *   "poe2", and `/api/trade2/fetch/<ids>?query=<id>&realm=poe2`. The data
 *   endpoints (`data/leagues`, `data/stats`, `data/items`, `data/static`)
 *   live under the same `/api/trade2` root with the same JSON shapes.
 *
 * The request and response bodies are otherwise identical, so the rest of the
 * client is shared.
 */
export interface GameProfile {
  readonly game: Game;
  /** Root of the JSON API. */
  readonly apiBase: string;
  /** Root of the human-facing trade site. */
  readonly siteBase: string;
  /** Realm value the leagues endpoint uses for this game's PC leagues. */
  readonly realm: 'pc' | 'poe2';
  /** Path segment(s) that select a league, already URL-encoded. */
  leaguePath(league: string): string;
  /** Extra query string for `fetch`, beginning with "&" or empty. */
  readonly fetchRealm: string;
  /**
   * The everyday unit prices are compared in: chaos in PoE 1, exalted in
   * PoE 2 (where most items are listed in exalted orbs).
   */
  readonly baseCurrency: 'chaos' | 'exalted';
  /** Larger currencies a big price may be restated in, cheapest first. */
  readonly quoteCurrencies: readonly string[];
  /** Search groups for item totals: PoE 1 splits armour and weapon. */
  readonly armourFilterGroup: string;
  readonly weaponFilterGroup: string;
}

const SITE = 'https://www.pathofexile.com';

export const POE1: GameProfile = {
  game: 'poe1',
  apiBase: `${SITE}/api/trade`,
  siteBase: `${SITE}/trade`,
  realm: 'pc',
  leaguePath: (league) => encodeURIComponent(league),
  fetchRealm: '',
  baseCurrency: 'chaos',
  quoteCurrencies: ['divine'],
  armourFilterGroup: 'armour_filters',
  weaponFilterGroup: 'weapon_filters',
};

export const POE2: GameProfile = {
  game: 'poe2',
  apiBase: `${SITE}/api/trade2`,
  siteBase: `${SITE}/trade2`,
  realm: 'poe2',
  leaguePath: (league) => `poe2/${encodeURIComponent(league)}`,
  fetchRealm: '&realm=poe2',
  baseCurrency: 'exalted',
  quoteCurrencies: ['chaos', 'divine'],
  armourFilterGroup: 'equipment_filters',
  weaponFilterGroup: 'equipment_filters',
};

export function gameProfile(game: Game = 'poe1'): GameProfile {
  return game === 'poe2' ? POE2 : POE1;
}

/** The official trade page for a completed search. */
export function tradeSearchUrl(
  league: string,
  queryId: string,
  game: Game = 'poe1',
): string {
  const profile = gameProfile(game);
  return `${profile.siteBase}/search/${profile.leaguePath(league)}/${encodeURIComponent(queryId)}`;
}

/** The official bulk-exchange page, optionally for a completed query. */
export function tradeExchangeUrl(
  league: string,
  queryId?: string,
  game: Game = 'poe1',
): string {
  const profile = gameProfile(game);
  const base = `${profile.siteBase}/exchange/${profile.leaguePath(league)}`;
  return queryId === undefined ? base : `${base}/${encodeURIComponent(queryId)}`;
}

/** API endpoints for one game, exposed for tests and diagnostics. */
export function tradeApiUrls(game: Game = 'poe1') {
  const profile = gameProfile(game);
  return {
    leagues: `${profile.apiBase}/data/leagues`,
    stats: `${profile.apiBase}/data/stats`,
    items: `${profile.apiBase}/data/items`,
    static: `${profile.apiBase}/data/static`,
    search: (league: string) => `${profile.apiBase}/search/${profile.leaguePath(league)}`,
    exchange: (league: string) =>
      `${profile.apiBase}/exchange/${profile.leaguePath(league)}`,
    fetch: (hashes: readonly string[], queryId: string) =>
      `${profile.apiBase}/fetch/${hashes.join(',')}?query=${encodeURIComponent(queryId)}${profile.fetchRealm}`,
  };
}
