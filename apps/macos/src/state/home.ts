import { notifyWatch, watchNotifications } from '../native/VLTrade';
import { Settings } from 'react-native';
import { atTarget, tradeLink, type WatchItem } from '@vaaluation/trade-client';
export {
  atTarget,
  tradeLink,
  itemIcon,
  refreshable,
  type WatchItem,
} from '@vaaluation/trade-client';
import type { Game } from '@vaaluation/shared-types';

export function duration(seconds: number) {
  const m = Math.floor(seconds / 60);
  if (!m) return seconds > 0 ? '<1m' : '0m';
  return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm';
}

export function readWatch(game: Game, league: string): WatchItem[] {
  try {
    const data = JSON.parse(Settings.get('ew.watch.' + game + '.' + league) ?? '[]');
    return Array.isArray(data)
      ? data.filter(
          (x) =>
            typeof x?.name === 'string' &&
            typeof x.url === 'string' &&
            tradeLink(x.url, game, league) === x.url,
        )
      : [];
  } catch {
    return [];
  }
}
const listeners = new Set<() => void>();
export function onWatchChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function saveWatch(game: Game, league: string, items: WatchItem[]) {
  const previous = readWatch(game, league);
  const alerts: WatchItem[] = [];
  const saved = items.map((item) => {
    if (!item.target) return { ...item, alerted: false };
    const old = previous.find((i) => i.url === item.url);
    const same =
      old?.target === item.target &&
      old.sellerStatus === item.sellerStatus &&
      (old.targetCurrency ?? old.currency) === (item.targetCurrency ?? item.currency);
    const hit = atTarget(item);
    const fresh = item.checked !== undefined && Date.now() - item.checked < 60000;
    const notified = same && old.alerted === true;
    if (hit && fresh && !notified) alerts.push(item);
    return { ...item, alerted: hit && (fresh || notified) };
  });
  Settings.set({ ['ew.watch.' + game + '.' + league]: JSON.stringify(saved) });
  listeners.forEach((fn) => fn());
  if (alerts.length)
    void watchNotifications(false)
      .then((allowed) => {
        if (allowed)
          for (const item of alerts)
            notifyWatch(
              item.name + ' reached your target',
              league +
                ' · ' +
                item.price +
                ' ' +
                item.currency +
                ' (target ' +
                item.target +
                ')',
            );
      })
      .catch(() => {});
}

export function validAmount(value: string) {
  return (
    /^\d+(?:[.,]\d{1,4})?$/.test(value.trim()) &&
    Number.isFinite(Number(value.replace(',', '.')))
  );
}
export function amount(value: string) {
  return Number(value.replace(',', '.'));
}
export function dailyProfit(sales: number, basis: number, expenses: number) {
  return Math.round((sales - basis - expenses) * 10000) / 10000;
}
