import type { CurrencyHistoryClient, Market } from './history';
import { CHAOS_ID, DIVINE_ID, marketProfile, type MarketCatalog } from './market';

export interface ExchangeData {
  history: CurrencyHistoryClient;
  catalog: Promise<MarketCatalog>;
}

/** Base-unit value of each major currency from direct trades in one league and hour. */
function baseRates(markets: readonly Market[], league: string, base: string) {
  const rates = new Map([[base, 1]]);
  for (const { league: traded, volume } of markets) {
    if (traded !== league || !volume[base]) continue;
    for (const id of [CHAOS_ID, DIVINE_ID])
      if (id !== base && volume[id]) rates.set(id, volume[base] / volume[id]);
  }
  return rates;
}

/** Those rates by trade id. A currency without a direct trade is absent. */
export async function completedRates(
  { history }: ExchangeData,
  league: string,
): Promise<Map<string, number>> {
  const markets = await history.markets(history.latestHour());
  const rates = baseRates(markets, league, marketProfile(history.game).baseId);
  const byTradeId = new Map<string, number>();
  for (const [currency, id] of [
    ['chaos', CHAOS_ID],
    ['divine', DIVINE_ID],
  ] as const) {
    const rate = rates.get(id);
    if (rate !== undefined) byTradeId.set(currency, rate);
  }
  return byTradeId;
}

// Value trades against the reference currency and against major currencies
// with a direct conversion in the same league and hour. Never chain estimates.
export async function completedPrice(
  data: ExchangeData,
  league: string,
  name: string,
  itemClass?: string,
) {
  const { history } = data;
  const hour = history.latestHour();
  const [catalog, markets] = await Promise.all([data.catalog, history.markets(hour)]);
  const base = marketProfile(history.game).baseId;
  const rates = baseRates(markets, league, base);
  const target = name.trim().toLowerCase();
  const matching = new Set<string>();
  for (const market of markets) {
    if (market.league !== league) continue;
    for (const id of Object.keys(market.volume))
      if (catalog.exactName(id, itemClass)?.toLowerCase() === target) matching.add(id);
  }
  const [id] = matching;
  if (!id || matching.size !== 1 || id === base) return null;
  let units = 0,
    total = 0;
  for (const market of markets) {
    const volume = market.volume;
    if (market.league !== league || !volume[id]) continue;
    const other = Object.keys(volume).find((key) => key !== id);
    if (!other) continue;
    const rate = rates.get(other);
    if (!rate) continue;
    units += volume[id];
    total += volume[other]! * rate;
  }
  const price = total / units;
  return price > 0 && Number.isFinite(price)
    ? { id, price, units, end: hour + 3600000 }
    : null;
}
