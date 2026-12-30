import { describe, expect, it } from 'vitest';
import type { ParsedItem } from '@vaaluation/shared-types';
import {
  closestListings,
  compareListings,
  describeMatches,
  listingRolls,
  matchText,
  missingText,
  otherModifiers,
} from '../src/compare';
import type { SelectableFilter } from '../src/query';
import type { PricedListing } from '../src/pricing';

const item = { kind: 'equipment' } as ParsedItem;
const row = (
  statId: string,
  label: string,
  value: number,
  extra: Partial<SelectableFilter> = {},
): SelectableFilter => ({
  key: `0:${statId}`,
  kind: 'stat',
  statId,
  label,
  value,
  min: value,
  max: null,
  selected: false,
  weight: 10,
  ...extra,
});
const mod = (hash: string, description: string) => ({ hash, description });
const listing = (
  id: string,
  amount: number,
  rolls: PricedListing['rolls'] = [],
): PricedListing => ({
  id,
  amount,
  currency: 'divine',
  accountName: id,
  presence: 'online',
  indexed: '',
  rolls,
});

describe('the modifiers a search had no room for', () => {
  it('reads the rolls of a listing, whatever their source', () => {
    expect(
      listingRolls({
        implicitMods: [mod('stat.implicit.stat_1', '+15 to [Spirit|Spirit]')],
        runeMods: [mod('stat.rune.stat_2', '+20 to maximum Life')],
        explicitMods: [
          mod('stat.explicit.stat_2', '+100 to maximum Life'),
          mod(
            'stat.explicit.stat_3',
            'Adds 7 to 20 [Physical] Damage to [Attack|Attacks]',
          ),
          mod('stat.explicit.stat_4', '10% reduced Attribute Requirements'),
        ],
        fracturedMods: [mod('stat.fractured.stat_2', '+11 to maximum Life')],
        utilityMods: ['plain text', null],
      }),
    ).toEqual([
      { stat: 'stat_2', value: 111 },
      { stat: 'stat_3', value: 13.5 },
      { stat: 'stat_4', value: -10 },
    ]);
  });

  it('compares only what the search did not send', () => {
    const filters = [
      row('explicit.stat_1', '+46 to Spirit', 46, { selected: true }),
      row('explicit.stat_2', '+111 to maximum Life', 111, { weight: 76 }),
      row('explicit.stat_3', '+36% to Lightning Resistance', 36, {
        selected: true,
        weight: 78,
      }),
      row('explicit.stat_4', '+140 to Accuracy Rating', 140, { weight: 0 }),
      row('explicit.stat_5', '+20 to maximum Mana', 20, { weight: 0 }),
      row('implicit.stat_1', '+15 to Spirit', 15),
      row('explicit.stat_6', '5% reduced Speed', 5, { inverted: true }),
    ];
    expect(otherModifiers(item, filters).map(({ name }) => name)).toEqual([
      'Life',
      'Accuracy',
    ]);
    // Ticked, but left out to fit the trade site's limit.
    expect(
      otherModifiers(item, filters, ['explicit.stat_3']).map(({ name }) => name),
    ).toEqual(['Lightning Res', 'Life', 'Accuracy']);
    expect(otherModifiers({ kind: 'gem' } as ParsedItem, filters)).toEqual([]);
  });

  it('skips rolls a searched total already covers', () => {
    const cold = row('explicit.stat_1', '+41% to Cold Resistance', 41);
    const filters = [
      row('pseudo.total', 'Total Elemental Resistance: 41%', 41, {
        key: 'combined:elemental-resistance',
        selected: true,
        combinedKeys: [cold.key],
      }),
      cold,
      row('explicit.stat_2', '80% increased Physical Damage', 80),
      row('explicit.stat_3', '90% increased Energy Shield', 90),
      row('explicit.stat_4', '+30 to Strength', 30),
      row('pdps', 'Physical DPS', 300, {
        kind: 'property',
        property: 'pdps',
        selected: true,
      }),
    ];
    expect(otherModifiers(item, filters).map(({ name }) => name)).toEqual(['Strength']);
  });

  it('compares a ticked roll the search left out, even beside a total', () => {
    const filters = [
      row('explicit.stat_1', '24% increased Attack Speed', 24, { selected: true }),
      row('fractured.stat_2', 'Adds 167 to 287 Chaos damage', 227, { selected: true }),
      row('explicit.stat_3', '80% increased Physical Damage', 80),
      row('explicit.stat_4', '+2 to Level of all Attack Skills', 2, { selected: true }),
      row('dps', 'Total DPS', 900, {
        kind: 'property',
        property: 'dps',
        selected: true,
      }),
    ];
    expect(
      otherModifiers(item, filters, ['explicit.stat_1', 'fractured.stat_2']).map(
        ({ name }) => name,
      ),
    ).toEqual(['Attack Speed', 'Added Chaos Damage']);
  });

  it('puts the listings most like the item first and keeps price order otherwise', () => {
    const others = otherModifiers(item, [
      row('explicit.stat_1', '+36% to Lightning Resistance', 36, { weight: 78 }),
      row('explicit.stat_2', '+100 to maximum Life', 100, { weight: 76 }),
    ]);
    const ranked = compareListings(
      [
        listing('bare', 1),
        listing('low', 2, [{ stat: 'stat_2', value: 79 }]),
        listing('life', 10, [{ stat: 'stat_2', value: 80 }]),
        listing('both', 12, [
          { stat: 'stat_2', value: 115 },
          { stat: 'stat_1', value: 38 },
        ]),
      ],
      others,
    );
    expect(ranked.map(({ id }) => id)).toEqual(['both', 'life', 'bare', 'low']);
    expect(ranked[0]!.also).toEqual([
      { name: 'Lightning Res', value: 38 },
      { name: 'Life', value: 115 },
    ]);
    expect(ranked.map(missingText)).toEqual([
      '',
      'no Lightning Res',
      'no Lightning Res, Life',
      'low Life · no Lightning Res',
    ]);
    expect(matchText(ranked[1]!)).toBe('✓ Life 80');
    expect(closestListings(ranked).map(({ id }) => id)).toEqual(['both']);
    expect(closestListings(compareListings([listing('bare', 1)], others))).toEqual([]);
    expect(describeMatches(ranked, others, 4)).toEqual({
      title: 'Closest matches: 12 divine',
      detail: '1 of 4 checked also has 2 of your 2 other modifiers.',
    });
    const life = [{ stat: 'stat_2', value: 100 }];
    const wide = compareListings(
      [listing('a', 1, life), listing('b', 20, life), listing('c', 200, life)],
      others,
    );
    expect(describeMatches(wide, others, 40)).toEqual({
      title: 'Closest matches: about 20 divine',
      detail: '3 of 40 checked also have 1 of your 2 other modifiers, asking 1–200.',
    });
  });
});
