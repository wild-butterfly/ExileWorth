import type { SelectableFilter } from './query';
import type { SearchResponse, TradeQuery } from './types';
import type { PriceWarning } from './pricing';
import { TradeError } from './types';

/**
 * Keeps searches within the trade site's limit for visitors who are not
 * logged in.
 *
 * GGG scores every search and rejects costly ones with HTTP 400 "Query is too
 * complex". The scores are undocumented. These were measured on 2026-12-30
 * from the `complexity` the PoE 2 search returns: 50 is accepted and 55 is
 * not, on both games. A stat group costs 10 even when it is empty.
 */
const BASE_COST = 10;
const IDENTITY_COST = 5;
const STAT_GROUP_COST = 10;
const STAT_COST = 5;
/** Once, for having any filter section at all. */
const FILTERS_COST = 5;
const SECTION_COST = 5;
const FILTER_COST = 5;

export const COMPLEXITY_LIMIT = 50;

type Groups = Record<string, { filters: Record<string, unknown> }>;

/** Watched searches can come from pasted links, so tolerate missing parts. */
const groupsOf = (query: TradeQuery): Groups =>
  Object.fromEntries(
    Object.entries((query.query.filters ?? {}) as Partial<Groups>).map(([id, group]) => [
      id,
      { ...group, filters: group?.filters ?? {} },
    ]),
  );
const statsOf = (query: TradeQuery): TradeQuery['query']['stats'] =>
  query.query.stats ?? [];

export function queryComplexity(query: TradeQuery): number {
  const { name, type, term } = query.query;
  const identities = [name, type, term].filter(Boolean).length;
  const stats = statsOf(query).reduce(
    (sum, group) => sum + STAT_GROUP_COST + (group.filters?.length ?? 0) * STAT_COST,
    0,
  );
  const groups = Object.values(groupsOf(query));
  const sections = groups.reduce(
    (sum, { filters }) => sum + SECTION_COST + Object.keys(filters).length * FILTER_COST,
    groups.length ? FILTERS_COST : 0,
  );
  return BASE_COST + identities * IDENTITY_COST + stats + sections;
}

/** "Adds # Passive Skills", which only cluster jewels have. */
const CLUSTER_SIZE = 'enchant.stat_3086156145';

/** Already implied by the rest of the search, so leaving it out loses nothing. */
function redundant(id: string, query: TradeQuery): boolean {
  const { name, type, filters } = query.query;
  if (id === 'category')
    return (
      !!type ||
      statsOf(query).some((g) => g.filters?.some((stat) => stat.id === CLUSTER_SIZE)) ||
      !!(filters as Groups | undefined)?.map_filters?.filters?.map_tier
    );
  if (id === 'map_tier') return /\(Tier \d+\)/.test(type ?? '');
  return id === 'rarity' && !!name && optionOf(query, id) === 'unique';
}

function optionOf(query: TradeQuery, id: string): unknown {
  for (const { filters } of Object.values(groupsOf(query)))
    if (id in filters) return (filters[id] as { option?: unknown } | null)?.option;
  return undefined;
}

/** These define what is being priced, so they outrank even the modifiers. */
const ESSENTIAL = new Set(['category', 'map_tier', 'gem_level', 'links']);

/**
 * How much a filter narrows the price; the highest is kept first. Nearly every
 * listing is unmirrored, unsanctified and identified, so those say little.
 */
function importance(id: string, option: unknown): number {
  if (id === 'price') return 10;
  // Without its rarity, a plain crafting base would be priced against rares.
  if (option === 'normal' || option === 'magic') return 11;
  if (id === 'ilvl') return 8;
  if (id === 'identified') return option === 'false' ? 8 : 1;
  if (id === 'rarity') return 6;
  if (id === 'quality') return 3;
  if (option === 'false') return id === 'corrupted' ? 4 : 0;
  // Unusual states such as mirrored, then item totals and map bonuses.
  return option === undefined ? 7 : 8;
}

export interface FittedQuery {
  readonly query: TradeQuery;
  /** API ids of the filters and modifiers left out. */
  readonly omitted: readonly string[];
  /** Set when the exact base type replaced the item category. */
  readonly matchedBase?: string;
}

/** Defences and weapon damage, which PoE 1 and PoE 2 group differently. */
const TOTAL_GROUPS = ['equipment_filters', 'armour_filters', 'weapon_filters'];

/**
 * Keeps the most useful filters that fit the limit. A category costs up to 15 where
 * a base type costs 5, so the item's own base takes its place when that saves
 * the item's rolled defence, else a modifier, else another total.
 */
export function fitQuery(
  { base, total, ...query }: TradeQuery,
  limit: number,
): FittedQuery {
  if (queryComplexity(query) <= limit) return { query, omitted: [] };
  // Beside a category, a defence total would leave no room for any modifier.
  const fitted = keepWithin(query, limit, query.query.type ? total : undefined);
  if (!base || query.query.type) return fitted;

  const groups = groupsOf(query);
  const totals = new Set(
    TOTAL_GROUPS.flatMap((id) => Object.keys(groups[id]?.filters ?? {})),
  );
  const stats = new Set(
    statsOf(query).flatMap((group) => group.filters?.map((stat) => stat.id) ?? []),
  );
  const lost = ({ omitted }: FittedQuery, ids: ReadonlySet<string>) =>
    omitted.filter((id) => ids.has(id)).length;
  const exact = keepWithin(
    { ...query, query: { ...query.query, type: base } },
    limit,
    total,
  );
  const lead = new Set(total ? [total] : []);
  const saved =
    lost(fitted, lead) - lost(exact, lead) ||
    lost(fitted, stats) - lost(exact, stats) ||
    lost(fitted, totals) - lost(exact, totals);
  return saved > 0 ? { ...exact, matchedBase: base } : fitted;
}

/** Drops the least useful filters until the rest fit, in their original order. */
function keepWithin(query: TradeQuery, limit: number, total?: string): FittedQuery {
  const ids = Object.values(groupsOf(query)).flatMap(({ filters }) =>
    Object.keys(filters),
  );
  const spare = new Set(ids.filter((id) => redundant(id, query)));
  const kept = new Set(
    ids.filter((id) => (ESSENTIAL.has(id) || id === total) && !spare.has(id)),
  );
  const [main, ...others] = statsOf(query);
  let stats = main?.filters ?? [];

  const build = (): TradeQuery => {
    const { filters: _all, stats: _stats, ...rest } = query.query;
    // An empty group finds the same listings, but takes the place of a filter.
    const groupsOfStats = [
      ...(stats.length && main ? [{ ...main, filters: stats }] : []),
      ...others,
    ];
    const groups = Object.fromEntries(
      Object.entries(groupsOf(query)).flatMap(([group, value]) => {
        const filters = Object.entries(value.filters).filter(([id]) => kept.has(id));
        return filters.length
          ? [[group, { ...value, filters: Object.fromEntries(filters) }]]
          : [];
      }),
    );
    return {
      ...query,
      query: {
        ...rest,
        ...(groupsOfStats.length ? { stats: groupsOfStats } : {}),
        ...(Object.keys(groups).length ? { filters: groups } : {}),
      } as TradeQuery['query'],
    };
  };

  const omitted: string[] = [];
  if (total) {
    const all = stats;
    stats = [];
    if (queryComplexity(build()) > limit) kept.delete(total);
    stats = all;
  }
  while (stats.length && queryComplexity(build()) > limit) {
    omitted.push(stats.at(-1)!.id);
    stats = stats.slice(0, -1);
  }
  // A waystone's rewards set its price, corrupted or not.
  const waystone =
    /^Waystone\b/.test(query.query.type ?? '') ||
    optionOf(query, 'category') === 'map.waystone';
  const rank = (id: string) =>
    waystone && id.startsWith('map_') ? 9 : importance(id, optionOf(query, id));
  const optional = ids
    .filter((id) => !kept.has(id) && !spare.has(id))
    .sort((a, b) => rank(b) - rank(a));
  for (const id of optional) {
    kept.add(id);
    if (queryComplexity(build()) <= limit) continue;
    kept.delete(id);
    omitted.push(id);
  }
  return { query: build(), omitted };
}

/** The next, smaller limit to try after the API turned a search down. */
export function lowerLimit(query: TradeQuery, limit: number): number {
  return (
    Math.min(limit, queryComplexity(query)) - FILTERS_COST - SECTION_COST - FILTER_COST
  );
}

export function isTooComplex(error: unknown): boolean {
  return error instanceof TradeError && error.code === 'too_complex';
}

type Outcome = Pick<SearchResponse, 'omitted' | 'matchedBase'>;

/** The state of nearly every rare listing, which each check adds by itself. */
const ORDINARY: Readonly<Record<string, string>> = {
  rarity: 'rare',
  identified: 'true',
  corrupted: 'false',
  sanctified: 'false',
  mirrored: 'false',
};

/**
 * Tells the player how the search differs from the filters they see. Ordinary
 * item states are left out on nearly every check, so naming them would turn
 * the notice into noise.
 */
export function omittedNotice(
  { omitted = [], matchedBase }: Outcome,
  filters: readonly SelectableFilter[],
): string | null {
  const names = omitted.flatMap((id) => {
    const row = filters.find(
      (filter) =>
        filter.selected &&
        (filter.key === 'base:' + id || filter.property === id || filter.statId === id),
    );
    if (row?.choice !== undefined && row.choice === ORDINARY[id]) return [];
    return [row?.label ?? (id === 'price' ? 'Listing currency' : id.replace(/_/g, ' '))];
  });
  const parts = [
    ...(matchedBase ? [`only ${matchedBase} compared`] : []),
    ...(names.length ? [`not matched on ${[...new Set(names)].join(', ')}`] : []),
  ];
  return parts.length ? `To fit the trade site's limit: ${parts.join('; ')}.` : null;
}

export function limitWarnings(
  search: Outcome,
  filters: readonly SelectableFilter[],
): PriceWarning[] {
  const message = omittedNotice(search, filters);
  return message ? [{ kind: 'search-limit', message }] : [];
}
