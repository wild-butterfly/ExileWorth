import type { Game, ParsedItem } from '@vaaluation/shared-types';
import type { CurrencyRate, ExchangeOffer } from './exchange';
import { TradeError } from './types';

export interface ExchangeItem {
  readonly id: string;
  readonly name: string;
}

/** The same price in another currency, at that league's own rate. */
export interface ExchangeEquivalent {
  readonly currency: string;
  readonly perItem: number;
  readonly stack: number;
}

export interface ExchangeQuote {
  readonly item: ExchangeItem;
  readonly source: 'bulk-exchange' | 'completed-exchange';
  readonly tradedUnits?: number;
  /**
   * The currency `perItemChaos` and `stackChaos` are priced in: chaos for
   * Path of Exile 1, exalted for Path of Exile 2. The field names predate
   * PoE 2 support and are kept so existing callers keep working.
   */
  readonly unit: string;
  readonly perItemChaos: number | null;
  readonly quantity: number;
  readonly stackChaos: number | null;
  /** The game's other main currencies, cheapest first; unknown rates are left out. */
  readonly equivalents: readonly ExchangeEquivalent[];
  readonly rate: CurrencyRate | null;
  readonly offers: readonly ExchangeOffer[];
  readonly updatedAt: number;
  readonly url: string;
}

const normalized = (text: string) =>
  text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

// Uncut levels are separate commodities. Never infer level 1 from the
// parser default, or read a character requirement as the gem level.
export function exchangeName(item: ParsedItem, game: Game): string | null {
  if (item.kind === 'map') return null;
  const uncut =
    game === 'poe2' &&
    /^(Uncut (?:Skill|Support|Spirit) Gem)(?: \(Level (\d+)\))?$/i.exec(item.name.trim());
  if (item.kind === 'gem') {
    if (game !== 'poe2' || item.quality || item.corrupted || item.sockets || item.vaal)
      return null;
    if (
      !uncut &&
      (!/^Support (?:Skill )?Gems?$/i.test(item.itemClass) || item.level !== 1)
    )
      return null;
  }
  if (item.kind === 'equipment') {
    if (
      item.rarity !== 'normal' ||
      !item.identified ||
      item.corrupted ||
      item.mirrored ||
      item.sanctified
    )
      return null;
    if ((item.quality ?? 0) > 0) return null;
    if (
      item.kind === 'equipment' &&
      (item.sockets ||
        item.fractured ||
        item.veiled ||
        item.desecrated ||
        item.influences.length ||
        (!uncut && item.itemLevel !== undefined))
    )
      return null;
  }

  if (uncut) {
    const level =
      uncut[2] ??
      /^(?:Gem )?Level:?\s+(\d+)\b/im.exec(
        item.rawText.split(/^Requirements:/im)[0]!,
      )?.[1];
    return level ? uncut[1] + ' (Level ' + level + ')' : null;
  }
  return item.name;
}

/** Uses every named entry in GGG's exchange catalogue, not a currency whitelist. */
export class ExchangeItemIndex {
  private readonly names = new Map<string, ExchangeItem | null>();

  constructor(body: unknown) {
    const data = body as {
      result?: { entries?: { id?: unknown; text?: unknown }[] }[];
    } | null;
    if (!Array.isArray(data?.result))
      throw new TradeError(
        'unexpected_response',
        'The exchange catalogue could not be read. Try again later.',
      );
    for (const group of data.result) {
      if (!Array.isArray(group?.entries)) continue;
      for (const entry of group.entries) {
        if (
          typeof entry?.id !== 'string' ||
          typeof entry.text !== 'string' ||
          entry.id === 'sep' ||
          !entry.id ||
          !entry.text.trim()
        )
          continue;
        const key = normalized(entry.text);
        const previous = this.names.get(key);
        if (previous === undefined)
          this.names.set(key, { id: entry.id, name: entry.text });
        else if (previous?.id !== entry.id) this.names.set(key, null);
      }
    }
  }

  resolve(item: ParsedItem, game: Game = 'poe1'): ExchangeItem | null {
    const name = exchangeName(item, game);
    if (!name) return null;
    return this.byName(name);
  }

  byName(name: string): ExchangeItem | null {
    return this.names.get(normalized(name)) ?? null;
  }
}

export function exchangeQuantity(item: ParsedItem): number {
  const value = item.stackSize?.current ?? 1;
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}

/** Restates a base-unit price. `rates` holds base units per currency unit. */
export function exchangeEquivalents(
  itemId: string | undefined,
  perItem: number | null,
  quantity: number,
  currencies: readonly string[],
  rates: ReadonlyMap<string, number>,
): ExchangeEquivalent[] {
  if (perItem === null) return [];
  return currencies.flatMap((currency) => {
    // One Divine Orb is exactly one divine, whatever its average trade says.
    const each = currency === itemId ? 1 : perItem / (rates.get(currency) ?? 0);
    const stack = each * quantity;
    return each > 0 && Number.isFinite(stack) ? [{ currency, perItem: each, stack }] : [];
  });
}

/** Preserve sub-chaos rates; a cheap exchange item must never display as zero. */
export function formatExchangeAmount(value: number): string {
  return Number.isFinite(value) && value >= 0
    ? Number(value.toPrecision(4)).toString()
    : '—';
}
