import { describe, expect, it } from 'vitest';
import { parseItemText } from '@vaaluation/item-parser';
import { CurrencyHistoryClient } from '../src/history';
import { MarketCatalog, CHAOS_ID, EXALTED_ID, DIVINE_ID } from '../src/market';
import { TradeClient, type FetchLike } from '../src/client';
import { exchangeEquivalents, formatExchangeAmount } from '../src/exchangeItems';
const name = 'Omen of Whittling';
const league = 'Current';
function market(volume: Record<string, number>, realm = league) {
  return { league: realm, market_pair: Object.keys(volume), volume_traded: volume };
}
function setup(
  markets: unknown[],
  listed = true,
  extraNames: Record<string, { name: string; item_class?: string }> = {},
  game: 'poe1' | 'poe2' = 'poe2',
) {
  const requests: string[] = [];
  const fetch: FetchLike = async (url) => {
    requests.push(url);
    const data = url.endsWith('/data/static')
      ? { result: [{ entries: listed ? [{ id: 'omen', text: name }] : [] }] }
      : url.includes('currency-exchange')
        ? { next_change_id: 7200, markets }
        : {
            result: {
              seller: {
                listing: {
                  account: { online: {} },
                  offers: [
                    {
                      item: { currency: 'omen', amount: 2, stock: 2 },
                      exchange: { currency: 'exalted', amount: 8 },
                    },
                  ],
                },
              },
            },
          };
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => JSON.stringify(data),
    };
  };
  const options = { fetch, game, userAgent: 'test', now: () => 7200000 };
  const history = new CurrencyHistoryClient(options);
  const catalog = Promise.resolve(
    new MarketCatalog({ omen: { name }, duplicate: { name }, ...extraNames }, {}),
  );
  const client = new TradeClient({
    ...options,
    exchangeData: () => ({ history, catalog }),
  });
  const parsed = parseItemText(
    'Item Class: Stackable Currency\nRarity: Currency\n' +
      name +
      '\n--------\nStack Size: 3/10',
  );
  if (!parsed.ok) throw Error(parsed.message);
  return { client, requests, quote: () => client.quoteExchangeItem(parsed.item, league) };
}
it.each([true, false])(
  'uses completed Omen trades by league, volume and stack, bulk listed = %s',
  async (listed) => {
    const { requests, quote } = setup(
      [
        market({ [EXALTED_ID]: 100, [DIVINE_ID]: 1 }),
        market({ [EXALTED_ID]: 10, [CHAOS_ID]: 2 }),
        market({ omen: 1, [DIVINE_ID]: 1 }),
        market({ omen: 2, [CHAOS_ID]: 20 }),
        market({ omen: 1, [EXALTED_ID]: 40 }),
        market({ omen: 1, [EXALTED_ID]: 10000 }, 'Other'),
        market({ omen: 1, unknown: 500 }),
      ],
      listed,
    );
    expect(await quote()).toMatchObject({
      source: 'completed-exchange',
      unit: 'exalted',
      tradedUnits: 4,
      perItemChaos: 60,
      stackChaos: 180,
      updatedAt: 7200000,
      equivalents: [
        { currency: 'chaos', perItem: 12, stack: 36 },
        { currency: 'divine', perItem: 0.6, stack: expect.closeTo(1.8) },
      ],
    });
    await quote();
    expect(requests).toHaveLength(2);
  },
);
it('falls back to actual bulk offers if completed trades cannot be valued', async () => {
  for (const markets of [
    [],
    [market({ omen: 1, [DIVINE_ID]: 1 })],
    [market({ omen: 1, [EXALTED_ID]: 10 }), market({ duplicate: 2, [EXALTED_ID]: 15 })],
  ]) {
    expect(await setup(markets).quote()).toMatchObject({
      source: 'bulk-exchange',
      perItemChaos: 4,
      stackChaos: 12,
    });
  }
});

function copy(text: string) {
  const result = parseItemText(text);
  if (!result.ok) throw Error(result.message);
  return result.item;
}
it.each(['Skill', 'Spirit', 'Support'])(
  'prices Uncut %s Gems by the copied level and stack',
  async (family) => {
    const base = 'Uncut ' + family + ' Gem';
    const { client } = setup(
      [market({ low: 2, [EXALTED_ID]: 1 }), market({ high: 1, [EXALTED_ID]: 20 })],
      false,
      { low: { name: base + ' (Level 4)' }, high: { name: base + ' (Level 5)' } },
    );
    for (const rarity of ['Gem', 'Currency', 'Normal']) {
      const head = 'Item Class: Uncut Gems\nRarity: ' + rarity + '\n' + base;
      const one = await client.quoteExchangeItem(
        copy(head + ' (Level 4)\n--------\nStack Size: 2/10'),
        league,
      );
      expect(one).toMatchObject({
        source: 'completed-exchange',
        perItemChaos: 0.5,
        stackChaos: 1,
      });
      const two = await client.quoteExchangeItem(
        copy(head + '\n--------\nLevel: 5\nStack Size: 3/10'),
        league,
      );
      expect(two).toMatchObject({
        source: 'completed-exchange',
        perItemChaos: 20,
        stackChaos: 60,
      });
      expect(
        await client.quoteExchangeItem(
          copy(head + '\n--------\nRequires: Level 5'),
          league,
        ),
      ).toBeNull();
    }
  },
);
it('prices named lineage supports even without a bulk entry and protects cut gem variants', async () => {
  const { client } = setup(
    [market({ support: 2, [EXALTED_ID]: 6 }), market({ other: 1, [EXALTED_ID]: 55 })],
    false,
    {
      support: { name: "Helbrym's Hide", item_class: 'Support Skill Gem' },
      other: { name: 'Spark', item_class: 'StackableCurrency' },
    },
  );
  const head =
    "Item Class: Support Gems\nRarity: Gem\nHelbrym's Hide\n--------\nSupport, Lineage\n--------\nRequires: Level 65";
  expect(await client.quoteExchangeItem(copy(head), league)).toMatchObject({
    source: 'completed-exchange',
    perItemChaos: 3,
  });
  for (const suffix of ['Corrupted', 'Quality: +20%', 'Level: 2'])
    expect(
      await client.quoteExchangeItem(copy(head + '\n--------\n' + suffix), league),
    ).toBeNull();
  for (const family of ['Skill', 'Spirit', 'Support'])
    expect(
      await client.quoteExchangeItem(
        copy('Item Class: ' + family + ' Gems\nRarity: Gem\nSpark\n--------\nLevel: 1'),
        league,
      ),
    ).toBeNull();
});

const currency = (name: string, stack: number) =>
  copy(
    `Item Class: Stackable Currency\nRarity: Currency\n${name}\n--------\nStack Size: ${stack}/20`,
  );
describe('exchange prices in other currencies', () => {
  it('leaves out a currency not traded for the base unit in the same league', async () => {
    const { quote } = setup([
      market({ omen: 1, [EXALTED_ID]: 40 }),
      market({ [EXALTED_ID]: 100, [DIVINE_ID]: 1 }),
      market({ [EXALTED_ID]: 10, [CHAOS_ID]: 2 }, 'Other'),
      market({ [DIVINE_ID]: 1, [CHAOS_ID]: 20 }),
    ]);
    expect((await quote())?.equivalents).toEqual([
      { currency: 'divine', perItem: 0.4, stack: 1.2000000000000002 },
    ]);
    const none = setup([market({ omen: 1, [EXALTED_ID]: 40 })]);
    expect((await none.quote())?.equivalents).toEqual([]);
  });

  it('prices PoE 1 items in Chaos and Divine only', async () => {
    const { quote } = setup(
      [
        market({ omen: 4, [CHAOS_ID]: 1 }),
        market({ [CHAOS_ID]: 200, [DIVINE_ID]: 1 }),
        market({ [CHAOS_ID]: 10, [EXALTED_ID]: 1 }),
      ],
      true,
      {},
      'poe1',
    );
    const result = await quote();
    expect(result).toMatchObject({
      unit: 'chaos',
      perItemChaos: 0.25,
      equivalents: [{ currency: 'divine', perItem: 0.00125, stack: 0.00375 }],
    });
    expect(formatExchangeAmount(result!.equivalents[0]!.perItem)).toBe('0.00125');
  });

  it('converts bulk offers with the same hourly rates', async () => {
    const { quote, requests } = setup([market({ [EXALTED_ID]: 100, [DIVINE_ID]: 1 })]);
    expect(await quote()).toMatchObject({
      source: 'bulk-exchange',
      equivalents: [{ currency: 'divine', perItem: 0.04, stack: 0.12 }],
    });
    expect(requests.filter((url) => url.includes('/api/trade2/exchange/'))).toHaveLength(
      1,
    );
  });

  it('converts the base currency and keeps one Divine Orb at exactly one divine', () => {
    const rates = new Map([
      ['chaos', 5],
      ['divine', 400],
    ]);
    const list = ['chaos', 'divine'];
    expect(exchangeEquivalents('exalted', 1, 20, list, rates)).toEqual([
      { currency: 'chaos', perItem: 0.2, stack: 4 },
      { currency: 'divine', perItem: 0.0025, stack: 0.05 },
    ]);
    expect(exchangeEquivalents('divine', 410, 3, list, rates)).toEqual([
      { currency: 'chaos', perItem: 82, stack: 246 },
      { currency: 'divine', perItem: 1, stack: 3 },
    ]);
    expect(exchangeEquivalents('omen', null, 3, list, rates)).toEqual([]);
    expect(exchangeEquivalents('omen', 5, 1, list, new Map([['chaos', 0]]))).toEqual([]);
  });

  it('still quotes the price when the hourly rates are unavailable', async () => {
    const { client } = setup([]);
    const quote = await client.quoteExchangeItem(currency(name, 3), 'Missing');
    expect(quote).toMatchObject({ perItemChaos: 4, stackChaos: 12, equivalents: [] });
  });
});
