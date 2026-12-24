import type { Game, ParsedItem } from '@vaaluation/shared-types';
import type { SelectableFilter } from './query';

const types = [
  'Abyss',
  'Breach',
  'Delirium',
  'Expedition',
  'Irradiated',
  'Overseer',
  'Ritual',
  'Temple',
];
export const usesStat = 'pseudo.pseudo_number_of_uses_remaining';

// The catalogue calls these "Breach Tablet" etc. Older copies include
// "Precursor", and magic names can have both a prefix and a suffix.
export function tabletType(item: ParsedItem, game: Game): string | undefined {
  if (game !== 'poe2' || (item.kind !== 'equipment' && item.kind !== 'map')) return;
  const base = item.baseType.replace(/\bPrecursor Tablet\b/i, 'Tablet');
  const type = types.find((name) =>
    new RegExp('\\b' + name + ' Tablet\\b', 'i').test(base),
  );
  if (type) return type + ' Tablet';
  // Generic copies need the actual map effect to identify their base.
  if (!/\bTablet\b/i.test(base)) return;
  const effects: [RegExp, string][] = [
    [/Adds (?:an )?(?:Otherworldl?y )?Breach to a Map/i, 'Breach'],
    [/Adds a Mirror of Delirium to a Map/i, 'Delirium'],
    [/Adds Irradiated to a Map/i, 'Irradiated'],
    [/Adds a Kalguuran Expedition to a Map/i, 'Expedition'],
    [/Adds Ritual Altars to a Map/i, 'Ritual'],
    [/Adds Abysses to a Map/i, 'Abyss'],
    [/Adds Vaal Beacons to a Map/i, 'Temple'],
    [/Empowers the Map Boss of a Map/i, 'Overseer'],
  ];
  const effect = effects.find(([pattern]) => pattern.test(item.rawText));
  if (effect) return effect[1] + ' Tablet';
}

export function tabletRows(item: ParsedItem, game: Game): SelectableFilter[] {
  const type = tabletType(item, game);
  if (!type) return [];
  const rows: SelectableFilter[] = [];
  const common = { kind: 'property' as const, relaxable: false, weight: 0 };
  if (item.kind !== 'equipment' || item.rarity !== 'unique') {
    rows.push({
      ...common,
      key: 'base:tablet_type',
      label: 'Tablet type',
      statId: '',
      selected: true,
      choices: types.map((name) => ({ id: name + ' Tablet', label: name })),
      choice: type,
      value: null,
      min: null,
      max: null,
    });
  }
  // GGG combines the effect and count into a multiline implicit. Clipboard
  // copies can split it, repeat the implicit marker, or use a property line.
  const text = item.rawText.replace(/\(implicit\)/gi, '');
  const count =
    /\b(\d+)(?:\(\d+[-–]\d+\))?(?:\s*\/\s*\d+)?\s+uses? (?:remaining|left)\b/i.exec(
      text,
    )?.[1] ??
    /^\s*(?:uses?(?: remaining| left)?|remaining uses?)\s*:\s*(\d+)/im.exec(text)?.[1];
  const value = count === undefined ? 1 : Number(count);
  rows.push({
    ...common,
    key: 'base:tablet_uses',
    label: count === undefined ? 'Uses remaining (manual)' : 'Uses remaining',
    statId: usesStat,
    selected: count !== undefined,
    value,
    min: value,
    max: value,
    exact: true,
    tooltip:
      count === undefined
        ? 'Uses missing from the copy. Enter the exact number to match.'
        : 'Match this exact number of remaining uses.',
  });
  return rows;
}
