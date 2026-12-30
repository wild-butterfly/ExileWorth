import { describe, expect, it } from 'vitest';
import { TradeClient, type FetchLike } from '@vaaluation/trade-client';
import { PriceCheckEngine } from '../src/engine';

describe('Windows price check', () => {
  it('prices a copied item in Covens when the saved league is gone', async () => {
    const calls: string[] = [];
    const fetch: FetchLike = async (url, init) => {
      const path = new URL(url).pathname;
      calls.push(path);
      let body: unknown = { result: [] };
      if (path.endsWith('/data/leagues')) {
        body = {
          result: [
            { id: 'Standard', realm: 'pc' },
            { id: 'Covens', realm: 'xbox' },
            { id: 'Covens', realm: 'pc' },
          ],
        };
      } else if (path.endsWith('/data/stats')) {
        body = { result: [{ entries: [] }] };
      } else if (path.endsWith('/data/items')) {
        body = { result: [{ entries: [{ type: 'Divine Orb' }] }] };
      } else if (path.endsWith('/search/Covens')) {
        const query = JSON.parse(init?.body ?? '{}');
        expect(query.query.type).toBe('Divine Orb');
        expect(query.sort).toEqual({ price: 'asc' });
        if (query.query.filters) {
          expect(query.query.filters.trade_filters.filters.price.option).toBe('chaos');
          body = { result: ['cheap', 'dear'], total: 2, id: 'filtered-query' };
        } else {
          body = { result: ['listing'], total: 1, id: 'test-query' };
        }
      } else if (path.endsWith('/fetch/cheap,dear')) {
        body = {
          result: [
            {
              id: 'dear',
              item: {},
              listing: {
                account: { name: 'B' },
                price: { amount: 44, currency: 'chaos' },
              },
            },
            {
              id: 'cheap',
              item: {},
              listing: {
                account: { name: 'A' },
                price: { amount: 42, currency: 'chaos' },
              },
            },
          ],
        };
      } else if (path.endsWith('/fetch/listing')) {
        body = {
          result: [
            {
              id: 'listing',
              item: {},
              listing: {
                indexed: '2026-11-14T00:00:00Z',
                account: { name: 'A seller' },
                price: { amount: 42, currency: 'chaos' },
              },
            },
          ],
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify(body),
      };
    };
    const engine = new PriceCheckEngine(
      new TradeClient({ fetch, userAgent: 'ExileWorth/test' }),
    );
    const result = await engine.check(
      'Item Class: Stackable Currency\r\nRarity: Currency\r\nDivine Orb',
      'Allflame',
      null,
    );
    expect(result.selected).toBe('Covens');
    expect(result.listings).toMatchObject([{ amount: 42, currency: 'chaos' }]);
    expect(result.tradeUrl).toBe(
      'https://www.pathofexile.com/trade/search/Covens/test-query',
    );
    expect(calls).toContain('/api/trade/search/Covens');
    const filtered = await engine.check(null, 'Covens', [], 'chaos');
    expect(filtered.listings.map(({ amount }) => amount)).toEqual([42, 44]);
    expect(filtered.tradeUrl).toContain('/Covens/filtered-query');
  });
});

describe('editable minimums', () => {
  it('sends edited stat and weapon minimums and retains them for later searches', async () => {
    const queries: ReturnType<typeof JSON.parse>[] = [];
    const fetch: FetchLike = async (url, init) => {
      const path = new URL(url).pathname;
      let body: unknown = { result: [] };
      if (path.endsWith('/data/leagues'))
        body = { result: [{ id: 'Standard', realm: 'pc' }] };
      if (path.endsWith('/data/items'))
        body = {
          result: [{ entries: [{ type: 'Driftwood Wand' }, { type: 'Heavy Belt' }] }],
        };
      if (path.endsWith('/data/stats'))
        body = {
          result: [
            {
              label: 'Explicit',
              entries: [
                { id: 'explicit.life', text: '+# to maximum Life', type: 'explicit' },
              ],
            },
          ],
        };
      if (path.endsWith('/search/Standard')) {
        queries.push(JSON.parse(init?.body ?? '{}'));
        body = { result: [], total: 0, id: 'edited' };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify(body),
      };
    };
    const engine = new PriceCheckEngine(new TradeClient({ fetch, userAgent: 'test' }));
    const initial = await engine.check(
      'Item Class: Wands\nRarity: Rare\nTest Wand\nDriftwood Wand\n--------\nPhysical Damage: 10-20\nAttacks per Second: 1.50\n--------\n+80 to maximum Life',
      'Standard',
      [],
    );
    const life = initial.filters.find((f) => f.label.includes('maximum Life'))!;
    const dps = initial.filters.find((f) => f.key === 'property:pdps')!;
    expect(life.value).toBe(80);
    expect(dps.value).toBe(22.5);
    const edited = await engine.check(null, 'Standard', [life.key, dps.key], undefined, {
      [life.key]: 70,
      [dps.key]: 20.25,
    });
    expect(queries.at(-1).query.stats[0].filters).toContainEqual({
      id: 'explicit.life',
      value: { min: 70 },
    });
    // Both fit the trade site's limit beside the whole category.
    expect(queries.at(-1).query).not.toHaveProperty('type');
    expect(queries.at(-1).query).toMatchObject({
      filters: { weapon_filters: { filters: { pdps: { min: 20.25 } } } },
    });
    expect(edited.limitNotice).toBeNull();
    expect(edited.filters.find((f) => f.key === life.key)).toMatchObject({
      value: 80,
      min: 70,
    });
    expect(edited.tradeUrl).toContain('/Standard/edited');
    await engine.check(null, 'Standard', [dps.key]);
    expect(queries.at(-1).query.filters.weapon_filters.filters.pdps.min).toBe(20.25);
    await engine.check(null, 'Standard', [life.key]);
    expect(queries.at(-1).query.stats[0].filters[0].value.min).toBe(70);

    for (const [rarity, name] of [
      ['Normal', 'Heavy Belt'],
      ['Magic', 'Heavy Belt of the Titan'],
    ] as const) {
      await engine.check(
        `Item Class: Belts\nRarity: ${rarity}\n${name}\n--------\nItem Level: 82`,
        'Standard',
        null,
      );
      expect(queries.at(-1).query).toMatchObject({
        type: 'Heavy Belt',
        filters: {
          type_filters: { filters: { rarity: { option: rarity.toLowerCase() } } },
        },
      });
    }

    // The first search has no matches. Retrying with a lower level or
    // clearing it entirely must preserve the other item conditions.
    const plain = await engine.check(
      'Item Class: Wands\nRarity: Normal\nDriftwood Wand\n--------\nItem Level: 82',
      'Standard',
      null,
    );
    expect(queries.at(-1).query.filters).toMatchObject({
      type_filters: { filters: { rarity: { option: 'normal' } } },
      misc_filters: { filters: { ilvl: { min: 82 } } },
    });
    expect(plain.limitNotice).toBeNull();
    await engine.check(null, 'Standard', ['base:rarity=any', 'base:ilvl'], undefined, {
      'base:ilvl': 81,
    });
    expect(queries.at(-1).query.filters.misc_filters.filters.ilvl).toEqual({ min: 81 });
    await engine.check(null, 'Standard', ['base:rarity=normal'], 'chaos');
    expect(queries.at(-1).query.filters.misc_filters?.filters.ilvl).toBeUndefined();
    expect(queries.at(-1).query.filters.type_filters.filters.rarity.option).toBe(
      'normal',
    );
    const changed = await engine.check(
      null,
      'Standard',
      ['base:identified=false', 'base:corrupted=any', 'base:rarity=any', 'base:ilvl'],
      undefined,
      { 'base:ilvl': 81 },
    );
    expect(queries.at(-1).query.filters).toMatchObject({
      misc_filters: { filters: { identified: { option: 'false' }, ilvl: { min: 81 } } },
    });
    expect(queries.at(-1).query.filters.misc_filters.filters).not.toHaveProperty(
      'corrupted',
    );
    expect(changed.filters.find((row) => row.key === 'base:corrupted')).toMatchObject({
      choice: 'any',
      enabled: false,
    });
    const reset = await engine.check(
      'Item Class: Wands\nRarity: Normal\nDriftwood Wand\n--------\nItem Level: 82',
      'Standard',
      null,
    );
    // The original query is cached, so inspect the editor returned for the new copy.
    expect(reset.filters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'base:identified', choice: 'true' }),
        expect.objectContaining({ key: 'base:corrupted', choice: 'false' }),
        expect.objectContaining({ key: 'base:rarity', choice: 'normal' }),
        expect.objectContaining({ key: 'base:ilvl', min: 82, enabled: true }),
      ]),
    );
  });
});

it('filters by currency itself when that no longer fits the search', async () => {
  const queries: ReturnType<typeof JSON.parse>[] = [];
  const offer = (id: string, currency: string) => ({
    id,
    item: {},
    listing: { account: { name: id }, price: { amount: 5, currency } },
  });
  const engine = new PriceCheckEngine(
    new TradeClient({
      userAgent: 'test',
      fetch: async (url, init) => {
        const path = new URL(url).pathname;
        let body: unknown = { result: [] };
        if (path.endsWith('/data/leagues'))
          body = { result: [{ id: 'Standard', realm: 'pc' }] };
        if (path.endsWith('/data/items'))
          body = { result: [{ entries: [{ type: 'Driftwood Wand' }] }] };
        if (path.endsWith('/data/stats'))
          body = {
            result: [
              {
                label: 'Explicit',
                entries: [
                  { id: 'explicit.life', text: '+# to maximum Life', type: 'explicit' },
                ],
              },
            ],
          };
        if (path.endsWith('/search/Standard')) {
          queries.push(JSON.parse(init?.body ?? '{}'));
          body = { id: 'q', total: 2, result: ['a', 'b'] };
        }
        if (path.includes('/fetch/'))
          body = { result: [offer('a', 'divine'), offer('b', 'chaos')] };
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          text: async () => JSON.stringify(body),
        };
      },
    }),
  );
  const result = await engine.check(
    'Item Class: Wands\nRarity: Rare\nTest Wand\nDriftwood Wand\n--------\nPhysical Damage: 10-20\nAttacks per Second: 1.50\n--------\n+80 to maximum Life\n50% increased Physical Damage',
    'Standard',
    null,
    'chaos',
  );
  expect(queries[0].query.stats[0].filters).toHaveLength(1);
  expect(queries[0].query.filters.trade_filters).toBeUndefined();
  expect(result.listings.map((listing) => listing.currency)).toEqual(['chaos']);
  expect(result.limitNotice).toContain('Listing currency');
});

it('compares listings with the modifiers it did not search, and more on request', async () => {
  const ids = Array.from({ length: 15 }, (_, i) => String(i));
  let offline = false;
  let used = 1;
  const fetch: FetchLike = async (url) => {
    const path = new URL(url).pathname;
    let body: unknown = { result: [] };
    if (path.endsWith('/data/leagues'))
      body = { result: [{ id: 'Standard', realm: 'poe2' }] };
    if (path.endsWith('/data/items'))
      body = { result: [{ entries: [{ type: 'Gold Ring' }] }] };
    if (path.endsWith('/data/stats'))
      body = {
        result: [
          {
            label: 'Explicit',
            entries: [{ id: 'explicit.stat_4', text: '# to Strength', type: 'explicit' }],
          },
        ],
      };
    if (path.includes('/search/')) body = { id: 'ring', result: ids, total: 15 };
    if (path.includes('/fetch/')) {
      if (offline) throw new Error('offline');
      body = {
        result: path
          .split('/')
          .pop()!
          .split(',')
          .map((id) => ({
            id,
            item:
              id === '14'
                ? {
                    explicitMods: [
                      { hash: 'stat.explicit.stat_4', description: '+33 to Strength' },
                    ],
                  }
                : {},
            listing: {
              account: { name: `Seller${id}` },
              price: { amount: 10 + Number(id), currency: 'divine' },
            },
          })),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: {
        get: (name) =>
          !path.includes('/fetch/')
            ? null
            : name === 'x-rate-limit-ip'
              ? '50:300:300'
              : name === 'x-rate-limit-ip-state'
                ? `${used}:300:0`
                : null,
      },
      text: async () => JSON.stringify(body),
    };
  };
  const engine = new PriceCheckEngine(
    new TradeClient({ fetch, userAgent: 'ExileWorth/test', game: 'poe2' }),
  );
  await expect(engine.more()).rejects.toThrow('No more listings');
  const first = await engine.check(
    'Item Class: Rings\nRarity: Rare\nTest Loop\nGold Ring\n--------\nItem Level: 82\n--------\n+30 to Strength',
    'Standard',
    null,
  );
  // Near the request limit, the app stops asking for more by itself.
  used = 46;
  const spent = await new PriceCheckEngine(
    new TradeClient({ fetch, userAgent: 'ExileWorth/test', game: 'poe2' }),
  ).check(
    'Item Class: Rings\nRarity: Rare\nTest Loop\nGold Ring\n--------\nItem Level: 82\n--------\n+30 to Strength',
    'Standard',
    null,
  );
  expect(spent).toMatchObject({ comparison: { more: true, auto: false } });
  expect(first).toMatchObject({
    comparison: {
      title: 'No close matches yet',
      detail: 'None of the 10 checked has Strength.',
      more: true,
      auto: true,
    },
  });
  offline = true;
  await expect(engine.more()).rejects.toThrow('Could not load more listings');
  offline = false;
  used = 1;
  const all = await engine.more();
  expect(all.listings).toHaveLength(15);
  expect(all.listings[0]).toMatchObject({
    accountName: 'Seller14',
    match: { text: '✓ Strength 33', missing: '' },
  });
  expect(all.listings[0]).not.toHaveProperty('rolls');
  expect(all.comparison).toEqual({
    title: 'Closest matches: 24 divine',
    detail: '1 of 15 checked also has your other modifier.',
    more: false,
    auto: false,
  });
});
