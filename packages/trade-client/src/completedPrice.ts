import type { CurrencyHistoryClient } from './history';
import { CHAOS_ID, DIVINE_ID, marketProfile, type MarketCatalog } from './market';

export interface ExchangeData {
  history: CurrencyHistoryClient;
  catalog: Promise<MarketCatalog>;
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
  const rates = new Map([[base, 1]]);
  const target = name.trim().toLowerCase();
  const matching = new Set<string>();
  for (const market of markets) {
    if (market.league !== league) continue;
    const volume = market.volume;
    for (const id of Object.keys(volume)) {
      if (catalog.exactName(id, itemClass)?.toLowerCase() === target) matching.add(id);
      if ((id === CHAOS_ID || id === DIVINE_ID) && id !== base && volume[base])
        rates.set(id, volume[base] / volume[id]!);
    }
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
