import { describe, expect, it } from 'vitest';
import { parseItemText } from '@vaaluation/item-parser';
import {
  StatIndex,
  applyMinimumPreset,
  buildPriceFilters,
  buildQuery,
  fitQuery,
  type SelectableFilter,
} from '../src';

const read = (
  level: number,
  trials: number,
  hint = '',
  name = 'Inscribed Ultimatum',
  rarity = 'Currency',
) => {
  const parsed = parseItemText(`Item Class: Trial Coins
Rarity: ${rarity}
${name}
--------
Area Level: ${level}
Number of Trials: ${trials}
${hint}
--------
Item Level: ${level}
--------
Take this item to a trial.`);
  if (!parsed.ok) throw new Error(parsed.message);
  const { item } = parsed;
  const rows = buildPriceFilters(item, new StatIndex([], { game: 'poe2' }));
  const query = (edited: readonly SelectableFilter[] = rows) =>
    fitQuery(buildQuery(item, edited, { game: 'poe2' }), 50);
  return { rows, query };
};
const area = (bound: object) => ({ misc_filters: { filters: { area_level: bound } } });

describe('Inscribed Ultimatums and Djinn Barya', () => {
  it.each(['Inscribed Ultimatum', 'Djinn Barya'])(
    'reads a normal-rarity %s too',
    (name) => {
      const trials = name === 'Djinn Barya' ? 4 : 10;
      const { rows, query } = read(80, trials, '', name, 'Normal');
      expect(rows.map((row) => row.label)).toEqual(['Number of trials', 'Area level']);
      expect(query()).toMatchObject({
        omitted: [],
        query: { query: { type: name, filters: area({ min: 80 }) } },
      });
    },
  );

  it('searches a Barya by its trials and area level', () => {
    const { rows, query } = read(79, 4, '', 'Djinn Barya');
    expect(rows.map((row) => row.label)).toEqual(['Number of trials', 'Area level']);
    expect(query().query.query).toMatchObject({
      type: 'Djinn Barya',
      filters: area({ min: 79 }),
    });
    const three = read(64, 3, '', 'Djinn Barya');
    expect(three.query().query.query.filters).toEqual(area({ min: 64, max: 74 }));
    const five = rows.map((row) =>
      row.property === 'trials' ? { ...row, min: 5 } : row,
    );
    expect(() => query(five)).toThrow('that many trials');
  });

  it('searches the hint, the number of trials and the area level', () => {
    const { rows, query } = read(80, 10, 'Deadly');
    expect(rows.map((row) => [row.label, row.value, row.selected])).toEqual([
      ['Trial hint: Deadly', null, true],
      ['Number of trials', 10, true],
      ['Area level', 80, true],
    ]);
    expect(query()).toMatchObject({
      omitted: [],
      query: {
        query: {
          type: 'Inscribed Ultimatum',
          filters: {
            map_filters: { filters: { ultimatum_hint: { option: 'Deadly' } } },
            ...area({ min: 80 }),
          },
        },
      },
    });
  });

  it('keeps the number of trials when the area level is loosened or unticked', () => {
    const { rows, query } = read(62, 7);
    expect(rows).toHaveLength(2);
    expect(query().query.query.filters).toEqual(area({ min: 62, max: 74 }));
    expect(query(applyMinimumPreset(rows, 10)).query.query.filters).toEqual(
      area({ min: 60, max: 74 }),
    );
    const only = (property: string) =>
      rows.map((row) => ({ ...row, selected: row.property === property }));
    expect(query(only('trials')).query.query.filters).toEqual(area({ min: 60, max: 74 }));
    expect(query(only('area_level')).query.query.filters).toEqual(area({ min: 62 }));
    const edited = rows.map((row) =>
      row.property === 'trials' ? { ...row, min: 4 } : row,
    );
    expect(() => query(edited)).toThrow('different number of trials');
  });
});
