import { knownTradeCategory } from './category';
import type { ParsedItem } from '@vaaluation/shared-types';
import {
  JEWELLERY_RESISTANCE,
  MAX_JEWELLERY,
  STRONG_WEIGHT,
  buildFilters,
  isJewellery,
  type SelectableFilter,
} from './query';
import type { StatIndex } from './stats';

export function applyMinimumPreset(
  filters: readonly SelectableFilter[],
  percent: number,
): SelectableFilter[] {
  if (![0, 5, 10, 20].includes(percent)) throw new Error('Unknown minimum preset');
  return filters.map((filter) =>
    filter.selected &&
    filter.value !== null &&
    !(filter.value === 0 && filter.key.startsWith('combined:')) &&
    !filter.exact &&
    !filter.key.startsWith('base:')
      ? {
          ...filter,
          min:
            Math.round((filter.value - (Math.abs(filter.value) * percent) / 100) * 100) /
            100,
          max: null,
        }
      : filter,
  );
}

export function matchingMinimumPreset(
  filters: readonly SelectableFilter[],
): number | null {
  const selected = filters.filter(
    (filter) =>
      filter.selected &&
      filter.value !== null &&
      !(filter.value === 0 && filter.key.startsWith('combined:')) &&
      !filter.exact &&
      !filter.key.startsWith('base:'),
  );
  if (!selected.length) return null;
  return (
    [0, 5, 10, 20].find((percent) =>
      selected.every(
        (filter) =>
          filter.min !== null &&
          Math.abs(
            filter.min -
              Math.round(
                (filter.value! - (Math.abs(filter.value!) * percent) / 100) * 100,
              ) /
                100,
          ) < 0.000001,
      ),
    ) ?? null
  );
}

/** Shown instead of a result's notes once the filters no longer match it. */
export const FILTERS_CHANGED = 'Filters changed. Press Search to update prices.';

/** What to try after a search found nothing, naming any total worth swapping in. */
export function noMatchHint(filters: readonly SelectableFilter[]): string {
  const totals = filters
    .filter(
      (row) =>
        row.key.startsWith('combined:') &&
        !row.selected &&
        filters.some((other) => other.selected && row.combinedKeys?.includes(other.key)),
    )
    .map((row) => row.label.replace(/:.*$/, ''));
  const swap = totals.length
    ? ` Or tick ${totals.join(' or ')} instead of the exact roll.`
    : '';
  return filters.some((row) => row.key.startsWith('base:'))
    ? `No matches. Lower or untick a minimum, then Search.${swap}`
    : 'No priced listings matched. Try deselecting a modifier.';
}

// A roll to all attributes contributes three times its value. The trade
// site's "total to all Attributes" is a different stat and cannot substitute.
function addAttributeTotal(
  item: ParsedItem,
  stats: StatIndex,
  filters: SelectableFilter[],
) {
  if (item.kind !== 'equipment') return;
  const stat = stats.match({ text: '+1 total to Attributes', type: 'explicit' });
  if (stat?.id !== 'pseudo.pseudo_total_attributes') return;
  const totals = { Strength: 0, Dexterity: 0, Intelligence: 0 };
  const keys: string[] = [];
  for (const [index, mod] of item.modifiers.entries()) {
    const roll = mod.text.match(
      /^([+-]?\d+) to (all Attributes|(?:Strength|Dexterity|Intelligence)(?: and (?:Strength|Dexterity|Intelligence))?)$/i,
    );
    if (!roll) {
      if (
        /^[+-]?\d+ to (all Attributes|Strength|Dexterity|Intelligence)\b/i.test(mod.text)
      )
        return;
      continue;
    }
    const source = filters.find((row) => row.key.startsWith(index + ':'));
    if (!source) return;
    keys.push(source.key);
    for (const name of Object.keys(totals) as (keyof typeof totals)[]) {
      if (/^all /i.test(roll[2]!) || roll[2]!.toLowerCase().includes(name.toLowerCase()))
        totals[name] += Number(roll[1]);
    }
  }
  const { Strength, Dexterity, Intelligence } = totals;
  const total = Strength + Dexterity + Intelligence;
  if (total <= 0) return;
  filters.splice(0, 0, {
    key: 'combined:attributes',
    kind: 'stat',
    statId: stat.id,
    label: 'Total Attributes: ' + total,
    value: total,
    min: total,
    max: null,
    selected: false,
    weight: 50,
    combinedKeys: keys,
    tooltip:
      Strength +
      ' Strength + ' +
      Dexterity +
      ' Dexterity + ' +
      Intelligence +
      ' Intelligence. Match any mix instead of individual attribute minimums.',
  });
}

/** Offer an editable elemental total even on identified gear with no resistance rolls. */
export function buildPriceFilters(
  item: ParsedItem,
  stats: StatIndex,
): SelectableFilter[] {
  const filters: SelectableFilter[] = buildFilters(item, stats).map((filter) => ({
    ...filter,
    min: filter.min ?? filter.value,
  }));
  if (item.kind !== 'equipment') return filters;
  addAttributeTotal(item, stats, filters);
  const category = knownTradeCategory(stats.game, item.itemClass, item.baseType);
  const gear =
    item.identified && /^(accessory|armour|weapon|jewel)\./.test(category ?? '');
  const totals = { Fire: 0, Cold: 0, Lightning: 0 };
  const elementalKeys: string[] = [];

  for (const [index, modifier] of item.modifiers.entries()) {
    if (!/(?:Fire|Cold|Lightning|Elemental).*Resistanc/i.test(modifier.text)) continue;
    const match = modifier.text.match(
      /^([+-]?\d+(?:\.\d+)?)% to (all Elemental|(?:Fire|Cold|Lightning|Chaos)(?: and (?:Fire|Cold|Lightning|Chaos))?) Resistances?$/i,
    );
    // Never count conditional bonuses or replace only part of a hybrid roll.
    if (!match) return filters;
    const source = filters.find((filter) => filter.key.startsWith(index + ':'));
    if (!source) return filters;
    const group = match[2]!.toLowerCase();
    for (const element of Object.keys(totals) as (keyof typeof totals)[]) {
      if (group === 'all elemental' || group.includes(element.toLowerCase()))
        totals[element] += Number(match[1]);
    }

    if (!group.includes('chaos')) elementalKeys.push(source.key);
  }
  if (!gear && !elementalKeys.length) return filters;
  const elemental = totals.Fire + totals.Cold + totals.Lightning;
  const breakdown = `${totals.Fire}% fire + ${totals.Cold}% cold + ${totals.Lightning}% lightning`;
  const stat = stats.match({ text: '+1% total Elemental Resistance', type: 'explicit' });
  if (stat?.id !== 'pseudo.pseudo_total_elemental_resistance') return filters;
  filters.splice(filters[0]?.key === 'combined:attributes' ? 1 : 0, 0, {
    key: 'combined:elemental-resistance',
    kind: 'stat',
    statId: stat.id,
    label: 'Total Elemental Resistance: ' + elemental + '%',
    value: elemental,
    min: elemental,
    max: null,
    selected: false,
    weight: 50,
    combinedKeys: elementalKeys,
    tooltip: breakdown,
  });
  return isJewellery(item, stats.game) ? preferResistanceTotal(filters) : filters;
}

/**
 * Searches several resistance rolls on jewellery as their total. It takes one
 * place instead of one for each roll, which leaves room for the item's other
 * modifiers, and matches listings that reach the same sum in another way.
 */
function preferResistanceTotal(filters: SelectableFilter[]): SelectableFilter[] {
  const total = filters.find((row) => row.key === 'combined:elemental-resistance')!;
  const keys = new Set(total.combinedKeys);
  const rolls = filters.filter(
    (row) => keys.has(row.key) && row.weight >= JEWELLERY_RESISTANCE,
  );
  if (rolls.length < 2) return filters;
  const chosen = new Set(
    filters
      .filter((row) => row.kind === 'stat' && row.weight >= STRONG_WEIGHT)
      .filter((row) => !row.key.startsWith('combined:') && !keys.has(row.key))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, MAX_JEWELLERY - 1),
  );
  return filters.map((row) =>
    row === total
      ? { ...row, selected: true, weight: JEWELLERY_RESISTANCE }
      : row.kind === 'stat' && row.weight > 0
        ? { ...row, selected: chosen.has(row) }
        : row,
  );
}
