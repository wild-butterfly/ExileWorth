import { describe, expect, it } from 'vitest';
import { permanentLeagues, resolveLeagueId } from '@vaaluation/shared-types';
import { TradeClient } from '../src';
import type { FetchLike } from '../src';

const UA = 'ExileWorth/test (+https://github.com/wild-butterfly/ExileWorth)';

/**
 * A leagues endpoint whose answers are scripted per URL, in order. On
 * 2026-12-11 www.pathofexile.com served a CDN-cached `{"result":[]}` for
 * /api/trade2/data/leagues for hours, while `?realm=poe2` was current.
 */
function leaguesFetch(script: Record<string, (unknown | number)[]>) {
  const calls: string[] = [];
  const fetch: FetchLike = async (url) => {
    calls.push(url);
    const queue = script[url] ?? [];
    const next = queue.length > 1 ? queue.shift() : queue[0];
    const status = typeof next === 'number' ? next : 200;
    return {
      ok: status === 200,
      status,
      headers: { get: () => null },
      text: async () =>
        typeof next === 'number' ? '<html>502</html>' : JSON.stringify(next),
    };
  };
  return { fetch, calls };
}

const POE2 = 'https://www.pathofexile.com/api/trade2/data/leagues';
const POE1 = 'https://www.pathofexile.com/api/trade/data/leagues';
const empty = { result: [] };
const poe2Live = {
  result: [
    { id: 'Standard', realm: 'poe2', text: 'Standard' },
    { id: 'Hardcore', realm: 'poe2', text: 'Hardcore' },
  ],
};

describe('league list fallback', () => {
  it('asks again with ?realm= when the cached PoE 2 list is empty', async () => {
    const { fetch, calls } = leaguesFetch({
      [POE2]: [empty],
      [`${POE2}?realm=poe2`]: [poe2Live],
    });
    const client = new TradeClient({ fetch, userAgent: UA, game: 'poe2' });
    const leagues = await client.getLeagues();
    expect(calls).toEqual([POE2, `${POE2}?realm=poe2`]);
    expect(leagues).toEqual([
      { id: 'Standard', text: 'Standard', realm: 'poe2' },
      { id: 'Hardcore', text: 'Hardcore', realm: 'poe2' },
    ]);
  });

  it('falls back to the permanent PoE 2 leagues when both answers are empty', async () => {
    const { fetch } = leaguesFetch({ [POE2]: [empty], [`${POE2}?realm=poe2`]: [empty] });
    const client = new TradeClient({ fetch, userAgent: UA, game: 'poe2' });
    const leagues = await client.getLeagues();
    expect(leagues).toEqual([
      { id: 'Standard', text: 'Standard', realm: 'poe2', fallback: true },
      { id: 'Hardcore', text: 'Hardcore', realm: 'poe2', fallback: true },
    ]);
    expect(resolveLeagueId(leagues, null)).toBe('Standard');
    // A saved choice that is still a real league is kept.
    expect(resolveLeagueId(leagues, 'Hardcore')).toBe('Hardcore');
  });

  it('falls back on an unreadable PoE 1 list too, even when ?realm= fails', async () => {
    const { fetch } = leaguesFetch({
      [POE1]: [{ nope: true }],
      [`${POE1}?realm=pc`]: [502],
    });
    const client = new TradeClient({ fetch, userAgent: UA });
    const leagues = await client.getLeagues();
    expect(leagues.map(({ id }) => id)).toEqual([
      'Standard',
      'Hardcore',
      'Ruthless',
      'Hardcore Ruthless',
    ]);
    expect(
      leagues.every((league) => league.fallback === true && league.realm === 'pc'),
    ).toBe(true);
  });

  it('asks again after a minute, so a newly listed league appears', async () => {
    let now = 1_000_000;
    const launch = {
      result: [
        { id: 'Vaal Ascent', realm: 'poe2', text: 'Vaal Ascent' },
        ...poe2Live.result,
      ],
    };
    const { fetch, calls } = leaguesFetch({
      [POE2]: [empty, launch],
      [`${POE2}?realm=poe2`]: [empty],
    });
    const client = new TradeClient({
      fetch,
      userAgent: UA,
      game: 'poe2',
      now: () => now,
    });
    expect((await client.getLeagues())[0]?.fallback).toBe(true);

    now += 30_000;
    await client.getLeagues();
    expect(calls).toHaveLength(2); // still the fallback, not re-asked yet

    now += 31_000;
    const leagues = await client.getLeagues();
    expect(leagues.map(({ id }) => id)).toEqual(['Vaal Ascent', 'Standard', 'Hardcore']);
    expect(resolveLeagueId(leagues, null)).toBe('Vaal Ascent');
    // A real list is then kept for the usual fifteen minutes.
    now += 10 * 60_000;
    await client.getLeagues();
    expect(calls).toHaveLength(3);
  });

  it('still reports a network failure rather than inventing leagues', async () => {
    const { fetch } = leaguesFetch({ [POE2]: [503] });
    const client = new TradeClient({ fetch, userAgent: UA, game: 'poe2' });
    await expect(client.getLeagues()).rejects.toThrow();
  });

  it('lists the permanent leagues of each realm', () => {
    expect(permanentLeagues('poe2').map(({ id }) => id)).toEqual([
      'Standard',
      'Hardcore',
    ]);
    expect(permanentLeagues('pc')).toHaveLength(4);
  });
});
