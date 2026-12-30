import type { ParsedItem } from '@vaaluation/shared-types';
import { formatAmount, summarize, type PricedListing } from './pricing';
import { ADDED_DAMAGE, DEFENCE_ROLL, LIFE_OR_MANA, type SelectableFilter } from './query';
import type { ListingRoll } from './types';

/**
 * Compares listings with the modifiers a search had no room for.
 *
 * The trade site limits how many modifiers one search may use, but returns
 * every modifier of the listings it finds. Reading them here tells a listing
 * that shares the item's other rolls from a cheap one that does not, without
 * another request.
 */
export interface OtherModifier {
  /** The stat number, shared by explicit, fractured and desecrated rolls. */
  readonly stat: string;
  readonly name: string;
  readonly value: number;
  readonly weight: number;
}

export interface ComparedListing extends PricedListing {
  /** The item's other modifiers this listing has, most valuable first. */
  readonly also: readonly { readonly name: string; readonly value: number }[];
  /** The ones it does not have, or has with a much lower roll. */
  readonly lacks: readonly { readonly name: string; readonly low: boolean }[];
}

/**
 * How many listings are compared without being asked. Each ten cost a request,
 * and the trade site allows 50 in five minutes.
 */
export const AUTO_COMPARED = 40;

/** A listing's roll counts when it reaches this share of the item's own. */
const CLOSE_ENOUGH = 0.8;

// Implicits come with the base, and runes and enchants can be swapped.
const ROLLED = /^(?:stat\.)?(?:explicit|fractured|desecrated|crafted)\.(stat_\d+)$/;
const NUMBER = /\d+(?:\.\d+)?/g;
/** What a weapon's searched damage per second already accounts for. */
const DPS_ROLL =
  /^(?:\d+% increased (?:Physical Damage|Attack Speed)|Adds \d+ to \d+ \w+ Damage)$/i;

function shortName(label: string): string {
  return label
    .replace(/^Adds \d+ to \d+ (.*) Damage\b/i, 'Added $1 Damage')
    .replace(/^[+-]?\d+(?:\.\d+)?%? (?:to |increased )?/i, '')
    .replace(/^maximum /i, '')
    .replace(/ Resistances?$/i, ' Res')
    .replace(/ Rating$/i, '')
    .replace(/^Rarity of Items found$/i, 'Rarity');
}

/** The rolled modifiers that the finished search did not send. */
export function otherModifiers(
  item: ParsedItem,
  filters: readonly SelectableFilter[],
  omitted: readonly string[] = [],
): OtherModifier[] {
  if (item.kind !== 'equipment') return [];
  const searched = filters.filter(
    (row) => row.selected && !omitted.includes(row.property ?? row.statId),
  );
  const covered = new Set(searched.flatMap((row) => row.combinedKeys ?? []));
  const totals = searched.filter((row) => row.kind === 'property');
  const dps = totals.some((row) => /dps/.test(row.property ?? ''));
  const used = new Set(searched.map((row) => ROLLED.exec(row.statId)?.[1]));
  const others = new Map<string, OtherModifier>();
  for (const row of filters) {
    const stat = ROLLED.exec(row.statId)?.[1];
    if (!stat || row.kind !== 'stat' || used.has(stat) || covered.has(row.key)) continue;
    if (row.inverted || row.exact || row.option !== undefined) continue;
    if (row.value === null || row.value <= 0) continue;
    const { label } = row;
    if (!ADDED_DAMAGE.test(label) && label.match(NUMBER)?.length !== 1) continue;
    // A ticked row the search left out is always compared: the player asked for it.
    if (!row.selected) {
      if (totals.length && DEFENCE_ROLL.test(label)) continue;
      if (dps && DPS_ROLL.test(label)) continue;
      // Low-tier life and mana are not what such an item is bought for.
      if (row.weight === 0 && LIFE_OR_MANA.test(label)) continue;
    }
    const same = others.get(stat);
    others.set(stat, {
      stat,
      name: shortName(label),
      value: row.value + (same?.value ?? 0),
      weight: Math.max(row.weight, same?.weight ?? 0),
    });
  }
  return [...others.values()].sort((a, b) => b.weight - a.weight);
}

/** Reads the rolled modifiers of a listed item, ignoring shapes it does not know. */
export function listingRolls(item: Record<string, unknown>): ListingRoll[] {
  const rolls = new Map<string, number>();
  for (const [group, mods] of Object.entries(item)) {
    if (!group.endsWith('Mods') || !Array.isArray(mods)) continue;
    for (const mod of mods as unknown[]) {
      const { hash, description } = (mod ?? {}) as Record<string, unknown>;
      if (typeof hash !== 'string' || typeof description !== 'string') continue;
      const stat = ROLLED.exec(hash)?.[1];
      // "[Critical|Critically Hit]" is shown as "Critically Hit".
      const text = description.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1');
      const numbers = (text.match(NUMBER) ?? []).map(Number);
      if (!stat || !numbers.length) continue;
      const roll = ADDED_DAMAGE.test(text)
        ? (numbers[0]! + numbers[1]!) / 2
        : /^-|\b(?:reduced|less)\b/i.test(text)
          ? -numbers[0]!
          : numbers[0]!;
      rolls.set(stat, (rolls.get(stat) ?? 0) + roll);
    }
  }
  return [...rolls].map(([stat, value]) => ({ stat, value }));
}

/** Puts the listings most like the item first; equal ones keep the site's price order. */
export function compareListings(
  listings: readonly PricedListing[],
  others: readonly OtherModifier[],
): ComparedListing[] {
  const worth = new Map(others.map((other) => [other.name, other.weight]));
  const weigh = ({ also }: ComparedListing) =>
    also.reduce((sum, { name }) => sum + (worth.get(name) ?? 0), 0);
  return listings
    .map((listing) => {
      const also: { name: string; value: number }[] = [];
      const lacks: { name: string; low: boolean }[] = [];
      for (const { stat, name, value } of others) {
        const roll = listing.rolls?.find((entry) => entry.stat === stat)?.value ?? 0;
        if (roll >= value * CLOSE_ENOUGH) also.push({ name, value: roll });
        else lacks.push({ name, low: roll > 0 });
      }
      return { ...listing, also, lacks };
    })
    .sort((a, b) => b.also.length - a.also.length || weigh(b) - weigh(a));
}

/** The listings sharing the most modifiers, or none when no listing shares any. */
export function closestListings(listings: readonly ComparedListing[]): ComparedListing[] {
  const best = Math.max(0, ...listings.map((listing) => listing.also.length));
  return best ? listings.filter((listing) => listing.also.length === best) : [];
}

/** "✓ Life 115   ✓ Lightning Res 38", or nothing when the listing shares none. */
export function matchText({ also }: ComparedListing): string {
  return also.map(({ name, value }) => `✓ ${name} ${formatAmount(value)}`).join('   ');
}

/** "low Life · no Accuracy, Mana": why a listing that shares some rolls may still differ in price. */
export function missingText({ lacks }: ComparedListing): string {
  const names = (low: boolean) =>
    lacks.filter((entry) => entry.low === low).map(({ name }) => name);
  return [['low', names(true)] as const, ['no', names(false)] as const]
    .filter(([, list]) => list.length)
    .map(([word, list]) => `${word} ${list.join(', ')}`)
    .join(' · ');
}

/** What the closest listings ask, in words, or null when there is nothing to compare. */
export function describeMatches(
  listings: readonly ComparedListing[],
  others: readonly OtherModifier[],
  checked: number,
): { title: string; detail: string } | null {
  if (others.length === 0 || listings.length === 0) return null;
  const closest = closestListings(listings);
  const price = summarize(closest);
  if (price === null)
    return {
      title: 'No close matches yet',
      detail: `None of the ${checked} checked has ${others.map(({ name }) => name).join(', ')}.`,
    };
  const range =
    price.max > price.min
      ? `${formatAmount(price.min)}–${formatAmount(price.max)}`
      : formatAmount(price.min);
  // One overpriced seller stretches the range, so lead with the middle price.
  const middle = price.count > 2 && price.max > price.min;
  const share =
    others.length === 1
      ? 'your other modifier'
      : `${closest[0]!.also.length} of your ${others.length} other modifiers`;
  return {
    title: `Closest matches: ${middle ? `about ${formatAmount(price.median)}` : range} ${price.currency}`,
    detail: `${closest.length} of ${checked} checked also ${
      closest.length === 1 ? 'has' : 'have'
    } ${share}${middle ? `, asking ${range}` : ''}.`,
  };
}
