import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseItemText } from '@vaaluation/item-parser';
import {
  BaseTypeIndex,
  StatIndex,
  TradeClient,
  buildPriceFilters,
  buildQuery,
  fitQuery,
  limitWarnings,
  lookupWatch,
  noMatchHint,
  queryComplexity,
  relaxWeakest,
  type FetchLike,
  type SelectableFilter,
  type TradeQuery,
} from '../src';
import { parseStatGroups } from '../src/validate';

const read = (path: string) => readFileSync(join(__dirname, path), 'utf8');
const stats = new StatIndex(
  parseStatGroups(JSON.parse(read('fixtures/poe2/stats-response.json'))),
  { game: 'poe2' },
);
const baseTypes = new BaseTypeIndex([
  {
    entries: [
      { type: 'Dragonscale Boots' },
      { type: 'Noble Sabatons' },
      { type: 'Diamond' },
      { type: 'Waystone (Tier 15)' },
      { type: 'Diamond', name: 'Heart of the Well' },
    ],
  },
]);
const LIMIT = 50;
const bootsText = read('../../item-parser/test/fixtures/poe2-rare-boots.txt');

function search(text: string) {
  const parsed = parseItemText(text);
  if (!parsed.ok) throw new Error(parsed.message);
  const rows = buildPriceFilters(parsed.item, stats);
  return { rows, query: buildQuery(parsed.item, rows, { baseTypes, game: 'poe2' }) };
}

/** The stat fixture has no added weapon damage, so these supply it. */
const weaponStats = new StatIndex(
  parseStatGroups({
    result: [
      {
        label: 'Explicit',
        entries: [
          {
            id: 'explicit.stat_2223678961',
            text: 'Adds # to # Chaos damage',
            type: 'explicit',
          },
          { id: 'explicit.speed', text: '#% increased Attack Speed', type: 'explicit' },
        ],
      },
    ],
  }),
  { game: 'poe2' },
);

function weapon(text: string) {
  const parsed = parseItemText(text);
  if (!parsed.ok) throw new Error(parsed.message);
  const rows = buildPriceFilters(parsed.item, weaponStats);
  return { rows, query: buildQuery(parsed.item, rows, { baseTypes, game: 'poe2' }) };
}

/** Answers like the live site: HTTP 400 for any search scoring over the limit. */
function site(limit: number) {
  const sent: TradeQuery[] = [];
  const fetch: FetchLike = async (_url, init) => {
    const query = JSON.parse(init?.body ?? '{}') as TradeQuery;
    sent.push(query);
    const ok = queryComplexity(query) <= limit;
    return {
      ok,
      status: ok ? 200 : 400,
      headers: { get: () => null },
      text: async () =>
        JSON.stringify(
          ok
            ? { id: 'q', result: [], total: 0 }
            : {
                error: {
                  code: 2,
                  message:
                    'Query is too complex. Please reduce the amount of filters used.\nLogging in will increase this limit.',
                },
              },
        ),
    };
  };
  return { sent, fetch };
}

describe('trade search complexity', () => {
  it('searches the rare boots that every default filter pushed over the limit', async () => {
    const { rows, query } = search(bootsText);
    expect(queryComplexity(query)).toBeGreaterThan(LIMIT);

    const { sent, fetch } = site(LIMIT);
    const client = new TradeClient({ fetch, userAgent: 'test', game: 'poe2' });
    const result = await client.search('Conquerors of Wraeclast', query);
    // Accepted first time: a rejected attempt would spend rate limit.
    expect(sent).toHaveLength(1);
    expect(sent[0]!.query).toEqual({
      status: { option: 'securable' },
      stats: [
        {
          type: 'and',
          filters: [
            { id: 'explicit.stat_2250533757', value: { min: 30 } },
            { id: 'explicit.stat_3917489142', value: { min: 15 } },
            { id: 'explicit.stat_3372524247', value: { min: 34 } },
          ],
        },
      ],
      filters: { type_filters: { filters: { category: { option: 'armour.boots' } } } },
    });
    expect(limitWarnings(result, rows)).toEqual([
      {
        kind: 'search-limit',
        message: "To fit the trade site's limit: not matched on Evasion Rating.",
      },
    ]);
    // Repeating the search reuses the result and still explains it.
    expect(await client.search('Conquerors of Wraeclast', query)).toEqual(result);
    expect(sent).toHaveLength(1);
  });

  it('keeps both defences by comparing the exact base', () => {
    const { query } = search(
      'Item Class: Boots\nRarity: Rare\nKraken Slippers\nNoble Sabatons\n--------\nArmour: 199\nEvasion Rating: 180\n--------\nItem Level: 80\n--------\n+37% to Cold Resistance',
    );
    const { query: fitted, omitted, matchedBase } = fitQuery(query, LIMIT);
    expect(queryComplexity(fitted)).toBe(LIMIT);
    expect(matchedBase).toBe('Noble Sabatons');
    expect(fitted.query).toMatchObject({
      type: 'Noble Sabatons',
      stats: [{ filters: [{ value: { min: 37 } }] }],
      filters: { equipment_filters: { filters: { ar: { min: 199 }, ev: { min: 180 } } } },
    });
    expect(omitted).toContain('rarity');
    // The hint is ours alone; the trade site would not know the field.
    expect(fitted).not.toHaveProperty('base');
  });

  it('searches a rolled defence by its total, then resistances and attributes', () => {
    const robe = `Item Class: Body Armours
Rarity: Rare
Soul Ward
Dragonscale Boots
--------
Energy Shield: 971 (augmented)
--------
Item Level: 81
--------
54% increased Armour, Evasion and Energy Shield
+92 to maximum Energy Shield
84% increased Energy Shield
+31 to Intelligence
+35% to Fire Resistance`;
    const { rows, query } = search(robe);
    expect(
      rows.filter((r) => r.selected && r.kind === 'stat').map((r) => r.label),
    ).toEqual(['+31 to Intelligence', '+35% to Fire Resistance']);
    const { query: fitted, matchedBase, omitted } = fitQuery(query, LIMIT);
    expect(queryComplexity(fitted)).toBeLessThanOrEqual(LIMIT);
    expect(matchedBase).toBe('Dragonscale Boots');
    expect(fitted.query.filters).toEqual({
      equipment_filters: { filters: { es: { min: 971 } } },
    });
    expect(fitted.query.stats[0]!.filters).toHaveLength(2);
    expect(omitted).not.toContain('es');
    expect(fitted).not.toHaveProperty('total');
    expect(fitted).not.toHaveProperty('base');
  });

  it('searches item rarity ahead of a single resistance', () => {
    const { rows, query } = search(`Item Class: Boots
Rarity: Rare
Soul Trail
Dragonscale Boots
--------
Energy Shield: 249 (augmented)
--------
Item Level: 82
--------
35% increased Movement Speed
80% increased Energy Shield
+27 to maximum Energy Shield
18% increased Rarity of Items found
+37% to Lightning Resistance`);
    expect(
      rows.filter((r) => r.selected && r.kind === 'stat').map((r) => r.label),
    ).toEqual([
      '35% increased Movement Speed',
      '18% increased Rarity of Items found',
      '+37% to Lightning Resistance',
    ]);
    const { query: fitted } = fitQuery(query, LIMIT);
    expect(fitted.query.stats[0]!.filters.map((stat) => stat.value?.min)).toEqual([
      35, 18,
    ]);
    expect(fitted.query.filters).toHaveProperty('equipment_filters.filters.es');
  });

  it('picks attributes over mana and offers the totals as swaps', () => {
    const { rows, query } = search(`Item Class: Helmets
Rarity: Rare
Soul Crown
Dragonscale Boots
--------
Energy Shield: 377 (augmented)
--------
Item Level: 82
--------
+24 to maximum Mana
95% increased Energy Shield
+25 to Intelligence
18% increased Rarity of Items found
+39% to Fire Resistance`);
    expect(
      rows.filter((r) => r.selected && r.kind === 'stat').map((r) => r.label),
    ).toEqual([
      '+25 to Intelligence',
      '18% increased Rarity of Items found',
      '+39% to Fire Resistance',
    ]);
    const total = (label: string, replaces: string): SelectableFilter => ({
      ...rows.find((row) => row.label === replaces)!,
      key: 'combined:' + label,
      label: label + ': 1',
      selected: false,
      combinedKeys: [rows.find((row) => row.label === replaces)!.key],
    });
    const totals = [
      total('Total Attributes', '+25 to Intelligence'),
      total('Total Elemental Resistance', '+39% to Fire Resistance'),
    ];
    expect(noMatchHint([...totals, ...rows])).toBe(
      'No matches. Lower or untick a minimum, then Search. Or tick Total Attributes or Total Elemental Resistance instead of the exact roll.',
    );
    // Intelligence did not fit, so loosening it would repeat the same search.
    const { omitted } = fitQuery(query, LIMIT);
    const intelligence = rows.find((row) => row.label === '+25 to Intelligence')!;
    expect(omitted).toContain(intelligence.statId);
    const loosened = relaxWeakest(rows, omitted)!;
    expect(
      loosened.filter((row) => row.kind === 'stat' && row.selected && row.min === null),
    ).toMatchObject([{ label: '+39% to Fire Resistance' }]);
  });

  it('picks life and mana only from tier 1 to 3', () => {
    const picked = (life: string, mana: string) =>
      search(`Item Class: Gloves
Rarity: Rare
Ghoul Talons
Noble Sabatons
--------
Armour: 98
--------
Item Level: 80
--------
${life}+90 to maximum Life
${mana}+80 to maximum Mana
+36% to Fire Resistance
+24% to Cold Resistance`)
        .rows.filter((row) => row.selected && row.kind === 'stat')
        .map((row) => row.label);
    const tier = (name: string, value: number) =>
      `{ Prefix Modifier "${name}" (Tier: ${value}) — ${name} }\n`;
    const [life, mana] = ['+90 to maximum Life', '+80 to maximum Mana'];
    const fire = '+36% to Fire Resistance';
    const cold = '+24% to Cold Resistance';

    expect(picked(tier('Life', 3), tier('Mana', 1))).toEqual([life, mana, fire]);
    expect(picked(tier('Life', 4), tier('Mana', 3))).toEqual([mana, fire, cold]);
    expect(picked(tier('Life', 4), tier('Mana', 4))).toEqual([fire, cold]);
    // A standard copy prints no tiers, so life still counts and mana comes last.
    expect(picked('', '')).toEqual([life, fire, cold]);
  });

  it('picks tier 1 to 3 rolls first on gloves, and rarity and attack speed at any tier', () => {
    const texts = [
      '#% increased Ignite Magnitude',
      '#% increased Magnitude of Bleeding you inflict',
      '#% to Cold Resistance',
      '#% to Fire Resistance',
      '#% increased Duration of Damaging Ailments on Enemies',
      '#% increased Light Radius',
      '#% increased Rarity of Items found',
      '#% increased Attack Speed',
      '# to maximum Life',
    ];
    const gloveStats = new StatIndex(
      parseStatGroups({
        result: [
          {
            label: 'Explicit',
            entries: texts.map((text, i) => ({
              id: `explicit.${i}`,
              text,
              type: 'explicit',
            })),
          },
        ],
      }),
      { game: 'poe2' },
    );
    const picked = (...mods: [string, number?][]) => {
      const parsed = parseItemText(`Item Class: Gloves
Rarity: Rare
Ghoul Talons
Noble Sabatons
--------
Evasion Rating: 139
--------
Item Level: 80
--------
${mods
  .map(
    ([text, tier]) => (tier ? `{ Prefix Modifier "Test" (Tier: ${tier}) }\n` : '') + text,
  )
  .join('\n')}`);
      if (!parsed.ok) throw new Error(parsed.message);
      return buildPriceFilters(parsed.item, gloveStats)
        .filter((row) => row.selected && row.kind === 'stat')
        .map((row) => row.label);
    };
    const life = '+93 to maximum Life';
    const ignite = '44% increased Ignite Magnitude';
    const bleed = '42% increased Magnitude of Bleeding you inflict';
    const cold = '+38% to Cold Resistance';
    const fire = '+12% to Fire Resistance';
    const duration = '23% increased Duration of Damaging Ailments on Enemies';
    const light = '15% increased Light Radius';
    const rarity = '8% increased Rarity of Items found';
    const speed = '7% increased Attack Speed';

    expect(picked([life, 5], [ignite, 1], [bleed, 2], [cold, 2], [duration, 1])).toEqual([
      ignite,
      bleed,
      cold,
    ]);
    // Low tiers stay out even with room left, except what sells at any tier.
    expect(picked([ignite, 4], [cold, 2], [fire, 7])).toEqual([cold]);
    expect(picked([cold, 6], [rarity, 5], [speed, 4], [light, 1])).toEqual([
      rarity,
      speed,
    ]);
    // With nothing better, the best of the low tiers are still a start.
    expect(picked([cold, 6], [fire, 7])).toEqual([cold, fire]);
    // A plain copy prints no tiers.
    expect(picked([ignite], [bleed], [cold], [duration])).toEqual([ignite, bleed, cold]);
  });

  it('totals added damage the way the trade site compares it', () => {
    const { rows, query } = weapon(`Item Class: Daggers
Rarity: Rare
Doom Edge
Dragonscale Boots
--------
Physical Damage: 26-46
Chaos Damage: 167-287 (augmented)
Critical Hit Chance: 15.00%
Attacks per Second: 2.17 (augmented)
--------
Item Level: 82
--------
Adds 72 to 128 Chaos damage
Adds 69 to 108 Chaos damage
Adds 26 to 51 Chaos damage
24% increased Attack Speed`);
    // 36 physical and 227 chaos on average, at 2.17 attacks per second.
    expect(rows.find((row) => row.property === 'dps')).toMatchObject({
      value: 570.7,
      selected: true,
    });
    const added = rows.filter((row) => row.label.startsWith('Adds'));
    expect(added).toMatchObject([
      { label: 'Adds 167 to 287 Chaos damage', value: 227, min: 227, selected: true },
    ]);
    const { query: fitted } = fitQuery(query, LIMIT);
    expect(fitted.query.filters).toEqual({
      equipment_filters: { filters: { dps: { min: 570.7 } } },
    });
    expect(fitted.query.stats[0]!.filters[0]).toEqual({
      id: 'explicit.stat_2223678961',
      value: { min: 227 },
    });
  });

  it('keeps a modifier the player ticked ahead of the automatic ones', () => {
    const parsed = parseItemText(`Item Class: Helmets
Rarity: Rare
Soul Crown
Dragonscale Boots
--------
Energy Shield: 377 (augmented)
--------
Item Level: 82
--------
95% increased Energy Shield
18% increased Rarity of Items found
+39% to Fire Resistance
+25 to Intelligence
+24 to maximum Mana`);
    if (!parsed.ok) throw new Error(parsed.message);
    const rows = buildPriceFilters(parsed.item, stats);
    const mana = rows.find((row) => row.label === '+24 to maximum Mana')!;
    expect(mana.selected).toBe(false);
    const sent = (picked: boolean) => {
      const ticked = rows.map((row) =>
        row === mana ? { ...row, selected: true, picked } : row,
      );
      const query = buildQuery(parsed.item, ticked, { baseTypes, game: 'poe2' });
      const { query: fitted } = fitQuery(query, LIMIT);
      expect(fitted.query.filters).toHaveProperty('equipment_filters.filters.es');
      return fitted.query.stats[0]!.filters.map((stat) => stat.id);
    };
    expect(sent(false)).not.toContain(mana.statId);
    expect(sent(true)).toHaveLength(2);
    expect(sent(true)[0]).toBe(mana.statId);
  });

  it('searches a ring by its damage, resistance and rarity ahead of leech and remnants', () => {
    const entry = (text: string, index: number) => ({
      id: `explicit.${index}`,
      text,
      type: 'explicit',
    });
    const ringStats = new StatIndex(
      parseStatGroups({
        result: [
          {
            label: 'Implicit',
            entries: [
              {
                id: 'implicit.rarity',
                text: '#% increased Rarity of Items found',
                type: 'implicit',
              },
            ],
          },
          {
            label: 'Explicit',
            entries: [
              'Adds # to # Lightning damage to Attacks',
              '#% increased Chaos Damage',
              'Remnants you create have #% increased effect',
              '#% to Cold Resistance',
              '#% increased Rarity of Items found',
              'Leech #% of Physical Attack Damage as Mana',
            ].map(entry),
          },
        ],
      }),
      { game: 'poe2' },
    );
    const text = `Item Class: Rings
Rarity: Rare
Kraken Band
Gold Ring
--------
Item Level: 81
--------
12% increased Rarity of Items found (implicit)
--------
Adds 2 to 44 Lightning damage to Attacks
39% increased Chaos Damage
Remnants you create have 11% increased effect
+35% to Cold Resistance
12% increased Rarity of Items found
Leech 6.14% of Physical Attack Damage as Mana`;
    const read = (copied: string) => {
      const parsed = parseItemText(copied);
      if (!parsed.ok) throw new Error(parsed.message);
      return parsed.item;
    };
    let ring = read(text);
    const index = new BaseTypeIndex([{ entries: [{ type: 'Gold Ring' }] }]);
    const rows = buildPriceFilters(ring, ringStats);
    const send = (filters: readonly SelectableFilter[]) => {
      const { query } = fitQuery(
        buildQuery(ring, filters, { baseTypes: index, game: 'poe2' }),
        LIMIT,
      );
      expect(query.query.type).toBe('Gold Ring');
      return query.query.stats[0]!.filters.map((stat) => stat.id);
    };
    const [added, damage, remnants, cold, rarity, leech] = [0, 1, 2, 3, 4, 5].map(
      (id) => `explicit.${id}`,
    );
    expect(send(rows)).toEqual([damage, cold, added, rarity]);
    // One more fits when ticked; after that the weakest makes way.
    const tick = (...ids: (string | undefined)[]) =>
      rows.map((row) =>
        ids.includes(row.statId) ? { ...row, selected: true, picked: true } : row,
      );
    expect(send(tick(remnants))).toEqual([remnants, damage, cold, added, rarity]);
    expect(send(tick(remnants, leech))).toEqual([leech, remnants, damage, cold, added]);
    // They fill the space when the ring has fewer of the main modifiers.
    ring = read(text.replace(/^.*(?:Cold|Lightning).*\n/gm, ''));
    expect(send(buildPriceFilters(ring, ringStats))).toEqual([
      damage,
      rarity,
      leech,
      remnants,
    ]);
  });

  it('searches several resistances on a ring as one total, keeping rarity', () => {
    const texts = [
      'Adds # to # Physical Damage to Attacks',
      '#% increased Chaos Damage',
      'Remnants you create have #% increased effect',
      '#% to Cold Resistance',
      '#% increased Rarity of Items found',
      '#% to Fire Resistance',
    ];
    const ringStats = new StatIndex(
      parseStatGroups({
        result: [
          {
            label: 'Pseudo',
            entries: [
              {
                id: 'pseudo.pseudo_total_elemental_resistance',
                text: '+#% total Elemental Resistance',
                type: 'pseudo',
              },
            ],
          },
          {
            label: 'Implicit',
            entries: [
              { id: 'implicit.fire', text: '#% to Fire Resistance', type: 'implicit' },
            ],
          },
          {
            label: 'Explicit',
            entries: texts.map((text, i) => ({
              id: `explicit.${i}`,
              text,
              type: 'explicit',
            })),
          },
        ],
      }),
      { game: 'poe2' },
    );
    const parsed = parseItemText(`Item Class: Rings
Rarity: Rare
Test Loop
Ruby Ring
--------
Item Level: 82
--------
+27% to Fire Resistance (implicit)
--------
33% increased Chaos Damage
Adds 7 to 20 Physical Damage to Attacks
Remnants you create have 15% increased effect
+41% to Cold Resistance
16% increased Rarity of Items found
+21% to Fire Resistance`);
    if (!parsed.ok) throw new Error(parsed.message);
    const rows = buildPriceFilters(parsed.item, ringStats);
    const picked = rows.filter((row) => row.selected && row.kind === 'stat');
    expect(picked.map((row) => [row.label, row.min])).toEqual([
      ['Total Elemental Resistance: 89%', 89],
      ['33% increased Chaos Damage', 33],
      ['Adds 7 to 20 Physical Damage to Attacks', 13.5],
      ['16% increased Rarity of Items found', 16],
    ]);
    const index = new BaseTypeIndex([{ entries: [{ type: 'Ruby Ring' }] }]);
    const { query } = fitQuery(
      buildQuery(parsed.item, rows, { baseTypes: index, game: 'poe2' }),
      LIMIT,
    );
    expect(query.query.stats[0]!.filters.map((stat) => stat.id)).toEqual([
      'explicit.1',
      'pseudo.pseudo_total_elemental_resistance',
      'explicit.0',
      'explicit.4',
    ]);
  });

  it('searches an amulet by skill quality, spirit, rarity and skill levels first', () => {
    const texts = [
      '# to Spirit',
      '# to Accuracy Rating',
      '# to maximum Life',
      '#% to Lightning Resistance',
      '#% to Quality of all Skills',
      '#% increased Rarity of Items found',
      '# to Level of all Spell Skills',
      '# to Intelligence',
    ];
    const entries = (type: string) =>
      texts.map((text, i) => ({ id: `${type}.${i}`, text, type }));
    const amuletStats = new StatIndex(
      parseStatGroups({
        result: [
          { label: 'Implicit', entries: entries('implicit') },
          { label: 'Explicit', entries: entries('explicit') },
        ],
      }),
      { game: 'poe2' },
    );
    const picked = (mods: string) => {
      const parsed = parseItemText(`Item Class: Amulets
Rarity: Rare
Test Pendant
Solar Amulet
--------
Item Level: 82
--------
+15 to Spirit (implicit)
--------
${mods}`);
      if (!parsed.ok) throw new Error(parsed.message);
      return buildPriceFilters(parsed.item, amuletStats)
        .filter((row) => row.selected && row.kind === 'stat')
        .sort((a, b) => b.weight - a.weight)
        .map((row) => row.label);
    };
    expect(
      picked(`+46 to Spirit
+140 to Accuracy Rating
+111 to maximum Life
+36% to Lightning Resistance
+5% to Quality of all Skills
16% increased Rarity of Items found`),
    ).toEqual([
      '+5% to Quality of all Skills',
      '+46 to Spirit',
      '16% increased Rarity of Items found',
      '+36% to Lightning Resistance',
    ]);
    expect(
      picked(`+111 to maximum Life
+36% to Lightning Resistance
+3 to Level of all Spell Skills
+30 to Intelligence
16% increased Rarity of Items found`),
    ).toEqual([
      '16% increased Rarity of Items found',
      '+3 to Level of all Spell Skills',
      '+36% to Lightning Resistance',
      '+30 to Intelligence',
    ]);
  });

  it('ignores reduced attribute requirements without a warning', () => {
    const parsed = parseItemText(`Item Class: Boots
Rarity: Rare
Kraken Slippers
Noble Sabatons
--------
Item Level: 80
--------
35% reduced Attribute Requirements
+37% to Cold Resistance`);
    if (!parsed.ok) throw new Error(parsed.message);
    const bootStats = new StatIndex(
      parseStatGroups({
        result: [
          {
            label: 'Explicit',
            entries: [
              { id: 'explicit.cold', text: '#% to Cold Resistance', type: 'explicit' },
            ],
          },
        ],
      }),
      { game: 'poe2' },
    );
    const rows = buildPriceFilters(parsed.item, bootStats);
    expect(rows.map((row) => row.label).join()).not.toContain('Attribute Requirements');
    expect(rows.some((row) => row.matchWarning)).toBe(false);
    expect(rows.find((row) => row.statId === 'explicit.cold')?.selected).toBe(true);
  });

  it('picks the added damage of a unique weapon', () => {
    const { rows } = weapon(`Item Class: Spears
Rarity: Unique
Test Spear
Dragonscale Boots
--------
Physical Damage: 38-75
Chaos Damage: 184-360 (augmented)
Attacks per Second: 1.45
--------
Item Level: 82
--------
{ Unique Modifier }
Adds 184(167-201) to 360(267-333) Chaos damage`);
    expect(rows.find((row) => row.label.startsWith('Adds'))).toMatchObject({
      label: 'Adds 184 to 360 Chaos damage',
      value: 272,
      selected: true,
    });
  });

  it('keeps modifiers ahead of defences that were not rolled', () => {
    const { query } = search(`Item Class: Gloves
Rarity: Rare
Ghoul Talons
Noble Sabatons
--------
Armour: 98
Evasion Rating: 90
--------
Item Level: 80
--------
+154 to maximum Life
+33 to Strength
+36% to Fire Resistance
+24% to Cold Resistance`);
    expect(query).not.toHaveProperty('total');
    // Life leads and Strength, the weakest, is not among the three picked.
    expect(query.query.stats[0]!.filters.map((stat) => stat.value?.min)).toEqual([
      154, 36, 24,
    ]);
  });

  it('keeps up to five modifiers by comparing the exact base', () => {
    const { query } = search(bootsText);
    const withStats = (count: number): TradeQuery => ({
      ...query,
      query: {
        ...query.query,
        stats: [
          {
            type: 'and',
            filters: Array.from({ length: count }, (_, i) => ({ id: 'stat' + i })),
          },
        ],
      },
    });
    const kept = (count: number) => {
      const { query: fitted, matchedBase } = fitQuery(withStats(count), LIMIT);
      expect(queryComplexity(fitted)).toBeLessThanOrEqual(LIMIT);
      return [fitted.query.stats[0]!.filters.length, matchedBase];
    };
    expect(kept(3)).toEqual([3, undefined]);
    expect(kept(4)).toEqual([4, 'Dragonscale Boots']);
    expect(kept(5)).toEqual([5, 'Dragonscale Boots']);
    expect(kept(6)).toEqual([5, 'Dragonscale Boots']);
  });

  it('compares the whole category when the exact base saves nothing', () => {
    const { query } = search(bootsText);
    const { equipment_filters: _totals, ...filters } = query.query.filters!;
    const plain = { ...query, query: { ...query.query, filters } };
    const fitted = fitQuery(plain, LIMIT);
    expect(fitted.matchedBase).toBeUndefined();
    expect(fitted.query.query).not.toHaveProperty('type');
    expect(fitted.query.query.filters).toHaveProperty('type_filters.filters.category');
  });

  it('names only what matters when filters are left out', () => {
    const { rows } = search(bootsText);
    const states = ['rarity', 'corrupted', 'identified', 'sanctified', 'mirrored'];
    expect(limitWarnings({ omitted: states }, rows)).toEqual([]);
    expect(limitWarnings({ omitted: ['ev', ...states] }, rows)[0]?.message).toBe(
      "To fit the trade site's limit: not matched on Evasion Rating.",
    );
    // A state the player is actually looking for is worth mentioning.
    const corrupted = search(bootsText + '--------\nCorrupted\n').rows;
    expect(limitWarnings({ omitted: states }, corrupted)[0]?.message).toBe(
      "To fit the trade site's limit: not matched on Corrupted.",
    );
  });

  it('scores searches as the live site did', () => {
    const score = (stats: number, filters: object, type?: string) =>
      queryComplexity({
        query: {
          status: { option: 'securable' },
          ...(type ? { type } : {}),
          stats: [{ type: 'and', filters: Array(stats).fill({ id: 'x' }) }],
          filters: filters as Record<string, unknown>,
        },
        sort: { price: 'asc' },
      });
    const category = { option: 'armour.boots' };
    const rarity = { option: 'rare' };
    const base = 'Dragonscale Boots';
    expect(score(0, {}, base)).toBe(25);
    expect(score(2, {}, base)).toBe(35);
    expect(score(2, { type_filters: { filters: { rarity } } }, base)).toBe(50);
    expect(score(2, { type_filters: { filters: { category } } })).toBe(45);
    expect(score(2, { type_filters: { filters: { category, rarity } } })).toBe(50);
    expect(score(0, { type_filters: { filters: { rarity, ilvl: {} } } }, base)).toBe(45);
    const corrupted = { filters: { corrupted: { option: 'true' } } };
    const total = { filters: { es: { min: 50 } } };
    const gloves = { type_filters: { filters: { category } }, equipment_filters: total };
    expect(score(1, gloves)).toBe(50);
    expect(score(2, gloves)).toBe(55);
    expect(
      score(1, { type_filters: { filters: { rarity } }, misc_filters: corrupted }, base),
    ).toBe(55);
  });

  it('keeps unusual states ahead of common ones', () => {
    const { query } = search(bootsText + '--------\nCorrupted\n');
    expect(fitQuery(query, queryComplexity(query) - 15).omitted).toEqual([
      'identified',
      'sanctified',
      'mirrored',
    ]);
  });

  it('drops tier and category filters a waystone base already implies', () => {
    const { query } = search(
      'Item Class: Waystones\nRarity: Rare\nStorm Road\nWaystone (Tier 15)\n--------\nWaystone Tier: 15\nMonster Pack Size: +22% (augmented)\nItem Rarity: +30% (augmented)\nWaystone Drop Chance: +90% (augmented)',
    );
    const { query: fitted, omitted } = fitQuery(query, LIMIT);
    expect(fitted.query.type).toBe('Waystone (Tier 15)');
    expect(fitted.query.filters).toEqual({
      map_filters: {
        filters: {
          map_packsize: { min: 22 },
          map_iir: { min: 30 },
          map_bonus: { min: 90 },
        },
      },
      type_filters: { filters: { rarity: { option: 'rare' } } },
    });
    expect(omitted).not.toContain('map_tier');
    expect(omitted).not.toContain('category');
  });

  it('searches a corrupted waystone by tier and all five rewards', () => {
    const text =
      'Item Class: Waystones\nRarity: Rare\nStorm Road\nWaystone (Tier 15)\n--------\nWaystone Tier: 15\nRevives Available: 1\nMonster Pack Size: +16%\nItem Rarity: +13%\nWaystone Drop Chance: +95%\nMonster Effectiveness: +13%\nMonster Rarity: +41%\n--------\nCorrupted';
    const { query } = search(text);
    const { query: fitted, omitted } = fitQuery(query, LIMIT);
    expect(fitted.query.type).toBe('Waystone (Tier 15)');
    expect(fitted.query.filters).toEqual({
      map_filters: {
        filters: {
          map_packsize: { min: 16 },
          map_iir: { min: 13 },
          map_bonus: { min: 95 },
          map_magic_monsters: { min: 13 },
          map_rare_monsters: { min: 41 },
        },
      },
    });
    expect(queryComplexity(fitted)).toBe(LIMIT);
    // An empty modifier list would cost as much as two rewards.
    expect(fitted.query).not.toHaveProperty('stats');
    expect(omitted).toContain('corrupted');
    // A sixth filter makes the weakest reward give way.
    const { rows } = search(text);
    const revives = rows.map((row) =>
      row.property === 'map_revives' ? { ...row, selected: true, weight: 99 } : row,
    );
    const parsed = parseItemText(text);
    if (!parsed.ok) throw new Error(parsed.message);
    const six = fitQuery(
      buildQuery(parsed.item, revives, { baseTypes, game: 'poe2' }),
      LIMIT,
    );
    expect(
      six.omitted.filter((id) => id.startsWith('map_') && id !== 'map_tier'),
    ).toEqual(['map_magic_monsters']);
  });

  it('keeps a named unique and its unidentified state', () => {
    const { query } = search(
      'Item Class: Jewels\nRarity: Unique\nHeart of the Well\nDiamond\n--------\nItem Level: 82\n--------\nUnidentified',
    );
    const fitted = fitQuery(query, 50).query.query;
    expect(fitted).toMatchObject({
      name: 'Heart of the Well',
      type: 'Diamond',
      filters: { misc_filters: { filters: { identified: { option: 'false' } } } },
    });
    expect(queryComplexity(fitQuery(query, 50).query)).toBeLessThanOrEqual(50);
  });

  it('keeps linked sockets, then as many modifiers as fit', () => {
    const query: TradeQuery = {
      query: {
        status: { option: 'available' },
        stats: [{ type: 'and', filters: ['a', 'b', 'c'].map((id) => ({ id })) }],
        type: 'Astral Plate',
        filters: { socket_filters: { filters: { links: { min: 6 } } } },
      },
      sort: { price: 'asc' },
    };
    const { query: fitted, omitted } = fitQuery(query, LIMIT);
    expect(omitted).toEqual(['c']);
    expect(fitted.query.stats[0]!.filters).toHaveLength(2);
    expect(fitted.query.filters).toEqual(query.query.filters);
  });

  it('leaves searches within the limit untouched', () => {
    const { query } = search(bootsText);
    const { base, ...sent } = query;
    expect(base).toBe('Dragonscale Boots');
    expect(fitQuery(query, Infinity)).toEqual({ query: sent, omitted: [] });
  });

  it('retries once if the site lowers its limit, then remembers it', async () => {
    const { query } = search(bootsText);
    const { sent, fetch } = site(40);
    const client = new TradeClient({ fetch, userAgent: 'test', game: 'poe1' });
    const first = await client.search('Standard', query);
    expect(sent.map(queryComplexity)).toEqual([50, 35]);
    expect(first.omitted).toContain('ev');
    await client.search('Hardcore', query);
    expect(sent).toHaveLength(3);
  });

  it('stops after one retry and explains what to do', async () => {
    const { query } = search(bootsText);
    const { sent, fetch } = site(0);
    const client = new TradeClient({ fetch, userAgent: 'test', game: 'poe2' });
    await expect(client.search('Standard', query)).rejects.toMatchObject({
      code: 'too_complex',
      message: expect.stringContaining('Untick some'),
    });
    expect(sent).toHaveLength(2);
  });

  it('fits Watchlist searches saved before the limit applied', async () => {
    const { query } = search(bootsText.replace(/^.*Rarity of Items found\n/m, ''));
    const { sent, fetch } = site(LIMIT);
    const client = new TradeClient({ fetch, userAgent: 'test', game: 'poe2' });
    await lookupWatch(client, async () => '', 'poe2', 'Standard', {
      url: 'https://www.pathofexile.com/trade2/search/poe2/Standard/abc',
      name: 'Boots',
      currency: 'exalted',
      query,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.query.type).toBe('Dragonscale Boots');
  });
});
