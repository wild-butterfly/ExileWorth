import type { Game, ParsedItem, MapItem } from '@vaaluation/shared-types';
import type { SelectableFilter, PropertyFilterId } from './query';

export function isWaystone(item: ParsedItem, game: Game): boolean {
  return (
    game === 'poe2' &&
    item.kind === 'map' &&
    (/^Waystones?$/i.test(item.itemClass) || /\bWaystone\b/i.test(item.baseType))
  );
}

export function waystoneTier(item: MapItem) {
  return item.mapTier ?? Number(/Waystone \(Tier (\d+)\)/i.exec(item.baseType)?.[1] ?? 0);
}

// Compare differently scaled percentages using relative weights. Keep explicit
// zeroes editable, and leave absent properties out of the copied totals.
export function waystoneTotals(properties: Map<string, number>): SelectableFilter[] {
  const fields: [PropertyFilterId, string, number, string[]][] = [
    [
      'map_packsize',
      'Pack size (%)',
      4,
      ['monster pack size', 'pack size', 'waystone packsize', 'waystone pack size'],
    ],
    ['map_iir', 'Item rarity (%)', 2, ['item rarity', 'waystone iir']],
    [
      'map_bonus',
      'Waystone drop chance (%)',
      1,
      ['waystone drop chance', 'waystone drop chance modifier'],
    ],
    ['map_magic_monsters', 'Monster effectiveness (%)', 2, ['monster effectiveness']],
    ['map_rare_monsters', 'Monster rarity (%)', 2, ['monster rarity']],
    ['map_revives', 'Waystone revives', 0, ['revives available', 'waystone revives']],
  ];
  const rows: SelectableFilter[] = [];
  for (const [property, label, factor, keys] of fields) {
    const value = keys.map((key) => properties.get(key)).find((v) => v !== undefined);
    if (value === undefined) continue;
    rows.push({
      // Listed with the modifiers instead of among the item filters.
      key: 'property:' + property,
      property,
      kind: 'property',
      statId: '',
      label,
      value,
      min: value,
      max: null,
      selected: false,
      weight: factor * value,
      relaxable: false,
    });
  }
  return rows;
}

// Some copies contain explicit rewards without the matching summary lines.
// Fill remaining reward slots without searching twice on the same bonus.
const rewardPatterns: [PropertyFilterId | undefined, RegExp, number][] = [
  ['map_packsize', /increased Pack Size in Map$/i, 4],
  ['map_bonus', /increased Quantity of Waystones found in Map$/i, 1],
  ['map_iir', /increased Rarity of Items found in Map$/i, 2],
  ['map_magic_monsters', /^Monsters have .* increased Effectiveness$/i, 2],
  ['map_rare_monsters', /increased number of Rare Monsters$/i, 2],
  [undefined, /increased Magic Monsters$/i, 1],
];
/**
 * Waystones are bought for their tier and what they reward. All five rewards
 * fit in one search; the dangers they add are left for the player to tick.
 */
export function selectWaystoneRewards(rows: SelectableFilter[]) {
  const totals = rows.filter(
    (r) => r.property?.startsWith('map_') && r.property !== 'map_tier',
  );
  const scores = new Map<SelectableFilter, number>();
  for (const row of totals) if (row.weight > 0) scores.set(row, row.weight);
  for (const row of rows) {
    if (row.kind !== 'stat' || !row.value || row.value < 0) continue;
    const rule = rewardPatterns.find(([, pattern]) => pattern.test(row.label));
    if (!rule || totals.some((r) => r.property === rule[0])) continue;
    scores.set(row, row.value * rule[2]);
  }
  const chosen = new Set(
    [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)!).slice(0, 5),
  );
  const rewards = totals.filter((row) => row.key.startsWith('property:'));
  const ordered = [...rewards, ...rows.filter((row) => !rewards.includes(row))];
  return ordered.map((row) =>
    chosen.has(row)
      ? { ...row, selected: true, min: row.value, weight: scores.get(row)! }
      : row,
  );
}
