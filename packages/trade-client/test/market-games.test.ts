import { describe, expect, it } from 'vitest';
import {
  CHAOS_ID,
  DIVINE_ID,
  EXALTED_ID,
  MARKET_CATEGORIES,
  MarketCatalog,
  POE2_MARKET_CATEGORIES,
  REPOE_BASE_ITEMS_URL,
  REPOE_POE2_BASE_ITEMS_URL,
  inUnit,
  loadMarket,
  loadMarketCatalog,
  marketProfile,
  priceHours,
} from '../src/market';
import { CurrencyHistoryClient, historyDigestUrl } from '../src/history';
import type { Market } from '../src/history';

const RUNE = 'Metadata/Items/SoulCores/StrengthRune1';
const market = (league: string, volume: Record<string, number>): Market => ({
  league,
  volume,
});

describe('Currency page per game', () => {
  it('reads each game from its own GGG digest', () => {
    const hour = Date.UTC(2026, 11, 11, 10);
    expect(historyDigestUrl(hour)).toBe(
      `https://web.poecdn.com/api/currency-exchange/${hour / 1000}`,
    );
    expect(historyDigestUrl(hour, 'poe2')).toBe(
      `https://web.poecdn.com/api/currency-exchange/poe2/${hour / 1000}`,
    );
  });

  it('asks the PoE 2 feed only from a PoE 2 client, and caches each apart', async () => {
    const hour = Date.UTC(2026, 11, 11, 10);
    const urls: string[] = [];
    const fetch = async (url: string) => {
      urls.push(url);
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        text: async () =>
          JSON.stringify({ next_change_id: hour / 1000 + 3600, markets: [] }),
      };
    };
    const poe1 = new CurrencyHistoryClient({ fetch, userAgent: 'test' });
    const poe2 = new CurrencyHistoryClient({ fetch, userAgent: 'test', game: 'poe2' });
    expect(poe1.game).toBe('poe1');
    expect(poe2.game).toBe('poe2');
    await poe1.markets(hour);
    await poe2.markets(hour);
    await poe2.markets(hour); // cached
    expect(urls).toEqual([
      historyDigestUrl(hour, 'poe1'),
      historyDigestUrl(hour, 'poe2'),
    ]);
  });

  it('prices PoE 2 in Exalted Orbs and PoE 1 in Chaos Orbs', () => {
    expect(marketProfile('poe1').baseId).toBe(CHAOS_ID);
    expect(marketProfile('poe2').baseId).toBe(EXALTED_ID);
    expect(marketProfile('poe2').categories).toBe(POE2_MARKET_CATEGORIES);
    expect(marketProfile('poe1').categories).toBe(MARKET_CATEGORIES);

    const prices = priceHours(
      [
        [
          market('Standard', { [EXALTED_ID]: 3000, [DIVINE_ID]: 10 }), // 300 ex per Divine
          market('Standard', { [RUNE]: 10, [EXALTED_ID]: 20 }),
          market('Standard', { [RUNE]: 30, [DIVINE_ID]: 1 }), // 30 for 300 ex
          market('Standard', { [RUNE]: 5, [CHAOS_ID]: 1 }), // cannot be valued in ex
        ],
      ],
      'Standard',
      EXALTED_ID,
    );
    expect(prices.get(EXALTED_ID)).toEqual({ chaos: 1, volume: 0 });
    expect(prices.get(DIVINE_ID)).toEqual({ chaos: 300, volume: 10 });
    expect(prices.get(RUNE)!.chaos).toBeCloseTo(320 / 40);
    expect(prices.has(CHAOS_ID)).toBe(false);
  });

  it('shows PoE 2 values in Exalted, or Divines once worth one', () => {
    const rates = new Map([
      [EXALTED_ID, 1],
      [DIVINE_ID, 300],
      [CHAOS_ID, 20],
    ]);
    expect(inUnit(600, 'auto', rates, EXALTED_ID)).toEqual({
      amount: 2,
      unit: DIVINE_ID,
    });
    expect(inUnit(40, 'auto', rates, EXALTED_ID)).toEqual({
      amount: 40,
      unit: EXALTED_ID,
    });
    expect(inUnit(40, EXALTED_ID, rates, EXALTED_ID)).toEqual({
      amount: 40,
      unit: EXALTED_ID,
    });
    expect(inUnit(40, CHAOS_ID, rates, EXALTED_ID)).toEqual({
      amount: 2,
      unit: CHAOS_ID,
    });
  });

  it('builds a PoE 2 snapshot in Exalted from a PoE 2 history client', async () => {
    const latest = Date.UTC(2026, 11, 11, 10);
    const history = {
      game: 'poe2',
      latestHour: () => latest,
      markets: async () => [
        market('Standard', { [EXALTED_ID]: 300, [DIVINE_ID]: 1 }),
        market('Standard', { [RUNE]: 10, [EXALTED_ID]: 20 }),
      ],
    } as unknown as CurrencyHistoryClient;
    const catalog = new MarketCatalog(
      { [RUNE]: { name: 'Lesser Desert Rune' }, [DIVINE_ID]: { name: 'Divine Orb' } },
      {
        result: [{ id: 'Runes', entries: [{ id: 'rune', text: 'Lesser Desert Rune' }] }],
      },
      POE2_MARKET_CATEGORIES,
    );
    const snapshot = await loadMarket(history, catalog, 'Standard', '24h');
    expect(snapshot.game).toBe('poe2');
    expect(snapshot.base).toBe(EXALTED_ID);
    expect(snapshot.rows.map((row) => [row.item.name, row.chaos])).toEqual([
      ['Divine Orb', 300],
      ['Lesser Desert Rune', 2],
    ]);
    expect(snapshot.rows.some((row) => row.item.id === EXALTED_ID)).toBe(false);
    expect(snapshot.rows[1]!.item.category).toBe('Runes');
  });

  it('loads PoE 2 item names from the PoE 2 RePoE table', async () => {
    const urls: string[] = [];
    const fetch = async (url: string) => {
      urls.push(url);
      return { ok: true, status: 200, headers: new Headers(), text: async () => '{}' };
    };
    await loadMarketCatalog(fetch, 'test', Promise.resolve({ result: [] }), 'poe2');
    await loadMarketCatalog(fetch, 'test', Promise.resolve({ result: [] }));
    expect(urls).toEqual([REPOE_POE2_BASE_ITEMS_URL, REPOE_BASE_ITEMS_URL]);
  });
});
