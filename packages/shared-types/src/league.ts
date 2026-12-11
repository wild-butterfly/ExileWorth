export interface League {
  /** League id as used by the trade API, e.g. "Standard". */
  readonly id: string;
  /** Display name shown to the user. */
  readonly text: string;
  /** Trade realm: "pc" for Path of Exile 1, "poe2" for Path of Exile 2. */
  readonly realm: 'pc' | 'poe2';
  /**
   * True when the trade site's league list was empty or unreadable and this
   * entry comes from ExileWorth's built-in list of permanent leagues instead.
   * The list is asked for again soon, so a new league shows up once listed.
   */
  readonly fallback?: boolean;
}

/**
 * Leagues that always exist, per realm, for when the trade site's list is
 * empty or unreadable (it once served a cached empty PoE 2 list for hours
 * while searches on Standard worked).
 */
export function permanentLeagues(realm: 'pc' | 'poe2'): League[] {
  const ids =
    realm === 'poe2'
      ? ['Standard', 'Hardcore']
      : ['Standard', 'Hardcore', 'Ruthless', 'Hardcore Ruthless'];
  return ids.map((id) => ({ id, text: id, realm, fallback: true }));
}

const permanentLeagueIds = new Set([
  'Standard',
  'Hardcore',
  'Ruthless',
  'Hardcore Ruthless',
]);

/**
 * Keep an available choice; replace an expired choice using the current
 * catalog. Works for either game: the newest softcore trade league wins, then
 * any challenge league, then Standard (the first entry GGG lists when no
 * challenge league is running).
 */
export function resolveLeagueId(
  leagues: readonly League[],
  preferred: string | null,
): string | null {
  if (preferred !== null && leagues.some(({ id }) => id === preferred)) return preferred;

  const challenges = leagues.filter(({ id }) => !permanentLeagueIds.has(id));
  const softcore = challenges.find(
    ({ id }) => !/^(?:HC|Hardcore|Ruthless|SSF)\b/i.test(id),
  );
  return softcore?.id ?? challenges[0]?.id ?? leagues[0]?.id ?? null;
}
