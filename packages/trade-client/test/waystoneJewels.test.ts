import { describe, it, expect } from 'vitest';
import { parseItemText } from '@vaaluation/item-parser';
import {
  StatIndex,
  BaseTypeIndex,
  buildPriceFilters,
  buildQuery,
  relaxWeakest,
  applyMinimumPreset,
  type SelectableFilter,
} from '../src';

const game = 'poe2';
const textById: Record<string, string> = {
  pack: '#% increased Pack Size in Map',
  rarity: '#% increased Rarity of Items found in Map',
  '448592698|161': '+# to Level of all Skeletal Sniper Skills',
  '448592698|160': '+# to Level of all Skeletal Sniper Skills',
  '512071314': 'Monsters deal #% of Damage as Extra Lightning',
  '133340941': 'Area has patches of Ignited Ground',
  '2422708892|18684':
    'Passives in Radius of Avatar of Fire can be Allocated\nwithout being connected to your tree',
  '448592698|154': '+# to Level of all Spark Skills',
  '3418580811|22':
    'Remembrancing # songworthy deeds by the line of Medved\nPassives in radius are Conquered by the Kalguur',
  '3418580811|27':
    'Glorifying the defilement of # souls in tribute to Tecrod\nPassives in radius are Conquered by the Abyssals\nDesecration makes this item unstable',
  '2954116742|50562': 'Allocates Barbaric Strength',
  '2954116742|7809': 'Allocates Wild Storm',
  '3642528642|4': 'Only affects Passives in Medium Ring',
  '1862508014':
    'Notable Passive Skills in Radius also grant #% to Maximum Cold Resistance',
  '3994876825': 'Small Passive Skills in Radius also grant #% to Lightning Resistance',
  fire: '#% increased Fire Damage',
  ignite: '#% increased Ignite Damage',
  cold: '#% increased Cold Damage',
  lightning: '#% increased Lightning Damage',
};
const stats = new StatIndex(
  [
    {
      label: 'Enchant',
      entries: Object.entries(textById)
        .filter(([, text]) => text.startsWith('Allocates '))
        .map(([id, text]) => ({ id: 'enchant.stat_' + id, type: 'enchant', text })),
    },
    {
      label: 'Explicit',
      entries: Object.entries(textById).map(([id, text]) => ({
        type: 'explicit',
        id: 'explicit.stat_' + id,
        text,
      })),
    },
  ],
  { game },
);
function check(text: string) {
  const parsed = parseItemText(text);
  if (!parsed.ok) throw Error(parsed.message);
  const item = parsed.item;
  const rows = buildPriceFilters(item, stats);
  const query = (edited: SelectableFilter[] = rows) =>
    buildQuery(item, edited, { game }).query;
  const mods = (edited?: SelectableFilter[]) => query(edited).stats[0]!.filters;
  return { item, rows, query, mods };
}
const stone =
  'Item Class: Waystones\nRarity: Rare\nAsh Road\nWaystone (Tier 15)\n--------\n';
describe('Waystone price matching', () => {
  it('keeps every copied bonus, not the hazards, and preserves reported zero', () => {
    const { rows, mods, query } = check(
      stone +
        [
          'Waystone Tier: 15',
          'Revives Available: 0 (augmented)',
          'Waystone Drop Chance: +250%',
          'Monster Pack Size: +35%',
          'Item Rarity: +80%',
          'Monster Effectiveness: +9%',
          '--------',
          'Monsters deal 21% of Damage as Extra Lightning',
          'Area has patches of Ignited Ground',
          '--------',
          'Corrupted',
        ].join('\r\n'),
    );
    expect(query().filters?.map_filters).toEqual({
      filters: {
        map_tier: { min: 15, max: 15 },
        map_bonus: { min: 250 },
        map_packsize: { min: 35 },
        map_iir: { min: 80 },
        map_magic_monsters: { min: 9 },
      },
    });
    expect(mods()).toEqual([]);
    expect(rows.find((r) => r.property === 'map_revives')).toMatchObject({
      selected: false,
      value: 0,
    });
    expect(rows.some((r) => r.property === 'map_rare_monsters')).toBe(false);
    // The rewards lead the list, and the minimum preset reaches them.
    expect(rows.slice(0, 4).map((r) => r.key)).toEqual([
      'property:map_packsize',
      'property:map_iir',
      'property:map_bonus',
      'property:map_magic_monsters',
    ]);
    expect(query(applyMinimumPreset(rows, 10)).filters?.map_filters).toMatchObject({
      filters: { map_bonus: { min: 225 }, map_iir: { min: 72 } },
    });
    expect(rows.some((r) => r.matchWarning)).toBe(false);
    expect(query().filters?.misc_filters).toHaveProperty(
      'filters.corrupted.option',
      'true',
    );
  });
  it('fills unused summary slots from modifiers without duplicating a total', () => {
    const { mods } = check(
      stone +
        'Monster Pack Size: +12%\n--------\n12% increased Pack Size in Map\n23% increased Rarity of Items found in Map',
    );
    expect(mods()).toEqual([{ id: 'explicit.stat_rarity', value: { min: 23 } }]);
  });
  it('edits the tier in both fields, falls back to the name, and restricts any tier to Waystones', () => {
    const { item, rows, query } = check(stone + 'Item Level: 80');
    const edit = (min: number, selected = true) =>
      rows.map((r) => (r.property === 'map_tier' ? { ...r, min, selected } : r));
    expect(query().filters?.map_filters).toHaveProperty('filters.map_tier', {
      min: 15,
      max: 15,
    });
    const baseTypes = new BaseTypeIndex([{ entries: [{ type: 'Waystone (Tier 16)' }] }]);
    const edited = buildQuery(item, edit(16), { game, baseTypes }).query;
    expect(edited.type).toBe('Waystone (Tier 16)');
    expect(edited.filters?.map_filters).toHaveProperty('filters.map_tier', {
      min: 16,
      max: 16,
    });
    expect(() => query(edit(16.5))).toThrow('Waystone tier');
    const any = query(edit(16, false));
    expect(any.type).toBeUndefined();
    expect(any.filters?.map_filters).toBeUndefined();
    expect(any.filters?.type_filters).toHaveProperty(
      'filters.category.option',
      'map.waystone',
    );
  });
});
function unique(name: string, base: string, lines: string) {
  return check(
    'Item Class: Jewels\nRarity: Unique\n' +
      name +
      '\n' +
      base +
      '\n--------\nItem Level: 82\n--------\n' +
      lines,
  );
}
describe('unique jewel identity', () => {
  it.each([' ', '\n'])('protects the specific keystone using separator %j', (sep) => {
    const { rows, mods } = unique(
      'From Nothing',
      'Diamond',
      textById['2422708892|18684']!.replace('\n', sep),
    );
    expect(mods()).toEqual([{ id: 'explicit.stat_2422708892|18684' }]);
    expect(relaxWeakest(rows)).toBeNull();
    expect(rows.some((row) => row.matchWarning)).toBe(false);
  });
  it('keeps equivalent catalogue choices in one group with the same exact skill level', () => {
    const { query } = unique(
      'Prism of Belief',
      'Diamond',
      '+2 to Level of all Skeletal Sniper Skills',
    );
    expect(query().stats[1]).toEqual({
      type: 'count',
      value: { min: 1 },
      filters: [161, 160].map((option) => ({
        id: 'explicit.stat_448592698|' + option,
        value: { min: 2, max: 2 },
      })),
    });
  });
  it('keeps the exact Prism skill and level through minimum presets', () => {
    const { rows, mods } = unique(
      'Prism of Belief',
      'Diamond',
      '+2 to Level of all Spark Skills',
    );
    expect(mods(applyMinimumPreset(rows, 20))).toEqual([
      { id: 'explicit.stat_448592698|154', value: { min: 2, max: 2 } },
    ]);
  });
  it.each([
    ['Heroic Tragedy', 22, 'Medved'],
    ['Undying Hate', 27, 'Tecrod'],
  ] as const)(
    'matches %s by figure with independently editable seed',
    (name, option, figure) => {
      const { rows, mods } = unique(
        name,
        'Timeless Jewel',
        textById['3418580811|' + option]!.replace('#', '1928') + '\nHistoric',
      );
      expect(rows.find((r) => r.label === figure)?.selected).toBe(true);
      const edit = (min: number, selected = true) =>
        rows.map((r) => (r.key === 'jewel:seed' ? { ...r, min, selected } : r));
      expect(mods()).toEqual([
        { id: 'explicit.stat_3418580811|' + option, value: { min: 1928, max: 1928 } },
      ]);
      expect(mods(edit(1584))).toEqual([
        { id: 'explicit.stat_3418580811|' + option, value: { min: 1584, max: 1584 } },
      ]);
      expect(mods(edit(1584, false))).toEqual([
        { id: 'explicit.stat_3418580811|' + option },
      ]);
      expect(() => mods(edit(-1))).toThrow('seed');
    },
  );
  it('matches multiple allocations even when they share a stat id', () => {
    const { mods } = unique(
      'Megalomaniac',
      'Diamond',
      'Allocates Barbaric Strength\nAllocates Wild Storm',
    );
    expect(mods().map((m) => m.id)).toEqual([
      'enchant.stat_2954116742|50562',
      'enchant.stat_2954116742|7809',
    ]);
  });
  it('keeps fixed and variable passive benefits on Against the Darkness', () => {
    const { mods } = unique(
      'Against the Darkness',
      'Time-Lost Diamond',
      'Notable Passive Skills in Radius also grant +1(1-1)% to Maximum Cold Resistance\nSmall Passive Skills in Radius also grant +2% to Lightning Resistance',
    );
    expect(mods().map((m) => m.value?.min)).toEqual([1, 2]);
  });
  it('preselects the ring option from Controlled Metamorphosis', () => {
    expect(
      unique(
        'Controlled Metamorphosis',
        'Diamond',
        'Only affects Passives in Medium Ring',
      ).mods(),
    ).toEqual([{ id: 'explicit.stat_3642528642|4' }]);
  });
  it('warns on an unrecognised variant or an unmatched modifier', () => {
    expect(
      unique('From Nothing', 'Diamond', 'Passives in Radius of Something New').rows[0]
        ?.matchWarning,
    ).toContain('From Nothing');
    expect(
      check(stone + 'Monsters have an unknown power').rows[0]?.matchWarning,
    ).toContain('unknown power');
  });
  it('breaks ties in favour of related jewel rolls', () => {
    const { mods } = check(
      'Item Class: Jewels\nRarity: Rare\nDoom Star\nRuby\n--------\n10% increased Cold Damage\n10% increased Lightning Damage\n10% increased Fire Damage\n10% increased Ignite Damage',
    );
    expect(mods().map((m) => m.id)).toEqual([
      'explicit.stat_cold',
      'explicit.stat_fire',
      'explicit.stat_ignite',
    ]);
  });
});
