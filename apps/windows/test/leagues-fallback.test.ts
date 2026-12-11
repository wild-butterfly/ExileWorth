import { describe, expect, it } from 'vitest';
import { TradeClient, type FetchLike } from '@vaaluation/trade-client';
import { PriceCheckEngine } from '../src/engine';

/**
 * On 2026-12-11 the trade site served a cached, empty PoE 2 league list for
 * hours while searches on Standard worked. A Windows check must still run.
 */
describe('Windows price check with an empty league list', () => {
  it('searches the permanent PoE 2 league instead of failing', async () => {
    const searched: string[] = [];
    const fetch: FetchLike = async (url) => {
      const { pathname } = new URL(url);
      let body: unknown = { result: [] };
      if (pathname === '/api/trade2/data/stats') {
        body = {
          result: [
            {
              label: 'Explicit',
              entries: [
                {
                  id: 'explicit.stat_3299347043',
                  text: '# to maximum Life',
                  type: 'explicit',
                },
              ],
            },
          ],
        };
      } else if (pathname === '/api/trade2/data/items') {
        body = { result: [{ entries: [{ type: 'Sapphire Ring' }] }] };
      } else if (pathname.startsWith('/api/trade2/search/')) {
        searched.push(pathname);
        body = { id: 'q', result: [], total: 0 };
      } else if (pathname.startsWith('/api/trade2/exchange/')) {
        body = { id: 'rates', result: [] };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify(body),
      };
    };
    const engine = new PriceCheckEngine(
      new TradeClient({ fetch, userAgent: 'ExileWorth/test', game: 'poe2' }),
    );
    const leagues = await engine.leagues('Hardcore');
    expect(leagues.leagues.map(({ id }) => id)).toEqual(['Standard', 'Hardcore']);
    expect(leagues.selected).toBe('Hardcore');

    const result = await engine.check(
      'Item Class: Rings\nRarity: Rare\nVortex Loop\nSapphire Ring\n--------\nItem Level: 79\n--------\n+70 to maximum Life',
      null,
      null,
    );
    expect(result.selected).toBe('Standard');
    expect(searched[0]).toBe('/api/trade2/search/poe2/Standard');
  });
});
