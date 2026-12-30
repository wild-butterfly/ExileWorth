import type { Game, ParsedItem } from '@vaaluation/shared-types';
import type { PropertyFilterId, SelectableFilter } from './query';

/**
 * The number of trials and the lowest area level that gives it. The trade site
 * cannot search the trials themselves, but they depend only on the area level.
 */
const AREAS: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  'Inscribed Ultimatum': [
    [4, 1],
    [7, 60],
    [10, 75],
  ],
  'Djinn Barya': [
    [1, 1],
    [2, 45],
    [3, 60],
    [4, 75],
  ],
};

/** The areas of a trial key, whichever rarity the game copies it with. */
function areasOf(item: ParsedItem) {
  if (item.kind === 'currency') return AREAS[item.name];
  return item.kind === 'equipment' ? AREAS[item.baseType] : undefined;
}

/** Copied like currency, but each one opens a different trial. */
export function isTrialKey(item: ParsedItem, game: Game): boolean {
  return game === 'poe2' && areasOf(item) !== undefined;
}

/** The word some Ultimatums carry, spelled as the trade site's own option. */
export function hintOf(item: ParsedItem): string | undefined {
  return /^(?:Victorious|Cowardly|Deadly)(?=\s*$)/m.exec(item.rawText)?.[0];
}

/** The area levels that give this many trials, or null when no key has that many. */
export function trialAreas(
  item: ParsedItem,
  trials: number,
): { min: number; max?: number } | null {
  const areas = areasOf(item);
  const index = areas?.findIndex(([count]) => count === trials) ?? -1;
  if (!areas || index < 0) return null;
  const next = areas[index + 1];
  return { min: areas[index]![1], ...(next ? { max: next[1] - 1 } : {}) };
}

export function trialKeyFilters(item: ParsedItem): SelectableFilter[] {
  const number = (label: string) => {
    const value = new RegExp(`^${label}: (\\d+)`, 'm').exec(item.rawText)?.[1];
    return value === undefined ? undefined : Number(value);
  };
  const row = (
    property: PropertyFilterId,
    label: string,
    value: number | null,
    extra: Partial<SelectableFilter> = {},
  ): SelectableFilter => ({
    key: 'property:' + property,
    kind: 'property',
    property,
    statId: '',
    label,
    value,
    min: value,
    max: null,
    selected: true,
    relaxable: false,
    weight: 0,
    ...extra,
  });
  const hint = hintOf(item);
  const trials = number('Number of Trials');
  const level = number('Area Level');
  return [
    ...(hint ? [row('ultimatum_hint', 'Trial hint: ' + hint, null)] : []),
    ...(trials === undefined
      ? []
      : [
          row('trials', 'Number of trials', trials, {
            exact: true,
            tooltip:
              'The trade site has no trials filter, so this searches the area levels that give this many.',
          }),
        ]),
    ...(level === undefined ? [] : [row('area_level', 'Area level', level)]),
  ];
}
