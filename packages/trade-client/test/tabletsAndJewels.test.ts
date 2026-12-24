import { describe, expect, it } from 'vitest';
import { parseItemText } from '@vaaluation/item-parser';
import {
  BaseTypeIndex,
  StatIndex,
  buildPriceFilters,
  buildQuery,
  relaxWeakest,
  applyMinimumPreset,
  setFilterChoice,
} from '../src';

const game = 'poe2';
const stats = new StatIndex(
  [
    {
      label: 'Explicit',
      entries: [
        '#% increased Fire Damage',
        '#% increased Projectile Damage',
        '#% increased Stun Threshold',
        '#% increased Cold Damage',
        '#% increased Pack Size in Map',
      ].map((text, index) => ({ id: 'explicit.' + index, text, type: 'explicit' })),
    },
  ],
  { game },
);
function parse(text: string) {
  const result = parseItemText(text);
  if (!result.ok) throw new Error(result.message);
  return result.item;
}
const tablet = (line: string, name = 'Breach Tablet') =>
  parse(
    [
      'Item Class: Tablets',
      'Rarity: Rare',
      'Rift Song',
      name,
      '--------',
      'Item Level: 82',
      '--------',
      'Adds an Otherworldy Breach to a Map (implicit)',
      line,
      '--------',
      '6% increased Pack Size in Map',
    ].join('\n'),
  );
const uses = 'pseudo.pseudo_number_of_uses_remaining';
describe('PoE 2 tablets', () => {
  it.each([
    ['1 use remaining (implicit)', 1],
    ['10 uses remaining', 10],
    ['Uses Remaining: 4/10', 4],
    ['3(1-10) Uses Left', 3],
  ])('keeps %s exact across presets and retries', (line, count) => {
    const item = tablet(line, 'Breach Precursor Tablet');
    const baseTypes = new BaseTypeIndex([{ entries: [{ type: 'Breach Tablet' }] }]);
    const rows = applyMinimumPreset(buildPriceFilters(item, stats), 20);
    expect(rows.find((row) => row.key === 'base:tablet_uses')).toMatchObject({
      selected: true,
      exact: true,
      value: count,
      relaxable: false,
    });
    expect(rows.some((row) => row.statId === 'explicit.4')).toBe(true);
    const query = buildQuery(item, relaxWeakest(rows) ?? rows, { game, baseTypes }).query;
    expect(query.type).toBe('Breach Tablet');
    expect(query.stats[0]?.filters).toContainEqual({
      id: uses,
      value: { min: count, max: count },
    });
  });
  it('uses the implicit effect for generic tablet names', () => {
    const item = tablet('9 uses remaining', 'Precursor Tablet');
    expect(buildQuery(item, buildPriceFilters(item, stats), { game }).query.type).toBe(
      'Breach Tablet',
    );
  });
  it('allows changing the base and disabling remaining uses independently', () => {
    const item = tablet('10 uses remaining');
    const rows = setFilterChoice(
      buildPriceFilters(item, stats),
      'base:tablet_type',
      'Ritual Tablet',
    );
    const query = buildQuery(
      item,
      rows.map((row) => (row.statId === uses ? { ...row, selected: false } : row)),
      { game },
    ).query;
    expect(query.type).toBe('Ritual Tablet');
    expect(query.stats[0]?.filters.some((f) => f.id === uses)).toBe(false);
  });
  it('offers manual input without sending a guessed count', () => {
    const item = tablet('', 'Temple Tablet');
    const rows = buildPriceFilters(item, stats);
    expect(rows.find((row) => row.statId === uses)?.selected).toBe(false);
    expect(
      buildQuery(item, rows, { game }).query.stats[0]?.filters.some((f) => f.id === uses),
    ).toBe(false);
  });
  it('keeps the unique name and resolves magic affixes', () => {
    for (const [header, unique] of [
      ['Magic\nRich Ritual Tablet of Plenty', false],
      ['Unique\nFreedom of Faith\nRitual Tablet', true],
    ] as const) {
      const item = parse(
        'Item Class: Tablets\nRarity: ' +
          header +
          '\n--------\n8 uses remaining (implicit)',
      );
      const rows = buildPriceFilters(item, stats);
      const query = buildQuery(item, rows, { game }).query;
      expect(query.type).toBe('Ritual Tablet');
      expect(query.name).toBe(unique ? 'Freedom of Faith' : undefined);
      expect(rows.some((r) => r.key === 'base:tablet_type')).toBe(!unique);
      expect(rows.find((r) => r.statId === uses)?.min).toBe(8);
    }
  });
});
describe('jewel defaults', () => {
  it('ranks useful damage and high-tier rolls ahead of weaker lines, keeping all editable', () => {
    const item = parse(
      'Item Class: Jewels\nRarity: Rare\nDoom Star\nRuby\n--------\n10% increased Cold Damage\n12(8-12)% increased Fire Damage\n12(8-12)% increased Projectile Damage\n{ Suffix Modifier "Steady" (Tier: 1) — Defence }\n10% increased Stun Threshold',
    );
    const rows = buildPriceFilters(item, stats).filter((r) => r.kind === 'stat');
    expect(rows).toHaveLength(4);
    expect(rows.filter((r) => r.selected).map((r) => r.statId)).toEqual([
      'explicit.0',
      'explicit.1',
      'explicit.2',
    ]);
  });
  it('selects a useful roll on a plain magic jewel without annotations', () => {
    const item = parse(
      'Item Class: Jewels\nRarity: Magic\nBurning Ruby\n--------\n10% increased Fire Damage',
    );
    expect(
      buildPriceFilters(item, stats).find((row) => row.statId === 'explicit.0')?.selected,
    ).toBe(true);
  });
});
