export interface League {
  /** League id as used by the trade API, e.g. "Standard". */
  readonly id: string;
  /** Display name shown to the user. */
  readonly text: string;
  /** Trade realm: "pc" for Path of Exile 1, "poe2" for Path of Exile 2. */
  readonly realm: 'pc' | 'poe2';
}

const permanentLeagues = new Set([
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

  const challenges = leagues.filter(({ id }) => !permanentLeagues.has(id));
  const softcore = challenges.find(
    ({ id }) => !/^(?:HC|Hardcore|Ruthless|SSF)\b/i.test(id),
  );
  return softcore?.id ?? challenges[0]?.id ?? leagues[0]?.id ?? null;
}
