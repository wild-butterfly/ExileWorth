import { hintOf, isTrialKey, trialAreas, trialKeyFilters } from './trialKeys';
import { rankJewelPairs, jewelVariant, missingVariant } from './jewels';
import {
  selectWaystoneRewards,
  isWaystone,
  waystoneTier,
  waystoneTotals,
} from './waystones';
import { tabletType, tabletRows, usesStat } from './tablets';
import { knownTradeCategory, tradeCategory } from './category';
import type { ItemProperties, Modifier, ParsedItem } from '@vaaluation/shared-types';
import { isModifierReminder } from '@vaaluation/item-parser';
import type { StatFilter, TradeQuery } from './types';
import { TradeError } from './types';
import type { StatIndex } from './stats';
import type { BaseTypeIndex } from './baseTypes';
import type { Game, ListingStatus } from '@vaaluation/shared-types';
import { defaultListingStatus } from '@vaaluation/shared-types';
import { conditionRows, itemConditions, type FilterChoice } from './conditions';
import { gameProfile } from './game';

/**
 * Builds a trade query from a parsed item.
 *
 * Nothing here contacts the network — the caller shows the resulting filters
 * to the user before anything is sent.
 */

/**
 * Trade-site filters that search an item's printed totals rather than the
 * rolls behind them. Keys are the API's own; every one was verified against
 * the live search before being listed here.
 */
export type PropertyFilterId =
  | 'r'
  | 'g'
  | 'b'
  | 'w'
  | 'base_defence_percentile'
  | 'ilvl_max'
  | 'quality_max'
  | 'map_packsize'
  | 'map_iir'
  | 'map_iiq'
  | 'map_bonus'
  | 'map_revives'
  | 'map_magic_monsters'
  | 'map_rare_monsters'
  | 'area_level'
  | 'trials'
  | 'ultimatum_hint'
  | 'unidentified_tier'
  | 'sanctum_gold'
  | 'stack_size'
  | 'ilvl'
  | 'quality'
  | 'sockets'
  | 'links'
  | 'total_augment_sockets'
  | 'gem_sockets'
  | 'gem_level'
  | 'map_tier'
  | 'spirit'
  | 'ar'
  | 'ev'
  | 'es'
  | 'ward'
  | 'block'
  | 'pdps'
  | 'edps'
  | 'dps'
  | 'aps'
  | 'crit';

export interface SelectableFilter {
  /** Stable key for UI selection. */
  readonly key: string;
  readonly choices?: readonly FilterChoice[];
  readonly choice?: string;
  readonly combinedKeys?: readonly string[];
  readonly tooltip?: string;
  readonly matchWarning?: string;
  /**
   * Which search this row drives: a modifier on the item, or one of the
   * item's own totals under the trade site's Armour and Weapon filters.
   */
  readonly kind: 'stat' | 'property';
  /** Set for `kind: 'property'`; the API's filter key. */
  readonly property?: PropertyFilterId;
  readonly statId: string;
  /** Human-readable text as shown on the item. */
  readonly label: string;
  readonly selected: boolean;
  /** Ticked by the player, so a search that must shrink keeps it first. */
  readonly picked?: boolean;
  readonly value: number | null;
  readonly min: number | null;
  readonly max: number | null;
  /** A categorical catalogue choice, never a rolled numeric value. */
  readonly option?: number;
  /** Keep positive roll values in the editor and invert only at the API boundary. */
  readonly equivalentOptions?: readonly number[];
  readonly inverted?: boolean;
  /** Send both bounds for exact counts, tiers, and direction-sensitive rolls. */
  readonly exact?: boolean;
  /** Preserve checked rolls and identity filters during automatic retries. */
  readonly relaxable?: boolean;
  /**
   * How strongly this modifier argued for being searched on. Carried through
   * so a search that finds nothing can give up its weakest filter first.
   */
  readonly weight: number;
}

/**
 * Rares roll many modifiers and searching all of them returns nothing, so
 * only a small, high-signal set is preselected. The user adjusts from there.
 *
 * Each rule carries a weight because ranking, not matching, is what decides
 * the selection: an earlier version took the first three modifiers that
 * matched any pattern, so a wand's "+1 to Level of all Lightning Spell Skill
 * Gems" — the line the item is actually worth anything for — lost its place
 * to whatever happened to be printed above it.
 */
interface PreselectRule {
  readonly pattern: RegExp;
  readonly weight: number;
}

const PRESELECT_RULES: readonly PreselectRule[] = [
  // A gem level is worth more than the rest of an item put together.
  { pattern: /to Level of all .*Skill Gems/i, weight: 100 },
  { pattern: /to maximum Life/i, weight: 90 },
  { pattern: /increased Physical Damage/i, weight: 82 },
  { pattern: /increased Spell Damage/i, weight: 80 },
  { pattern: /increased Elemental Damage with Attack Skills/i, weight: 78 },
  { pattern: /to maximum Energy Shield/i, weight: 74 },
  { pattern: /Critical Strike Multiplier/i, weight: 66 },
  { pattern: /increased Attack Speed/i, weight: 62 },
  { pattern: /increased Cast Speed/i, weight: 62 },
  { pattern: /increased Movement Speed/i, weight: 60 },
  { pattern: /Adds \d+ to \d+ .*Damage/i, weight: 52 },
  // One line covering three resistances beats one covering a single one.
  { pattern: /to all Elemental Resistances/i, weight: 50 },
  { pattern: /to Chaos Resistance/i, weight: 44 },
  { pattern: /to (Fire|Cold|Lightning) Resistance/i, weight: 40 },
  { pattern: /increased Critical Strike Chance/i, weight: 34 },
  // Path of Exile 2 wording for the same families.
  { pattern: /to Level of all .*Skills$/i, weight: 100 },
  { pattern: /to Spirit$/i, weight: 70 },
  { pattern: /Critical Damage Bonus/i, weight: 66 },
  { pattern: /increased Critical Hit Chance/i, weight: 34 },
  { pattern: /increased Elemental Damage/i, weight: 32 },
  { pattern: /to maximum Mana/i, weight: 24 },
];

const MAX_PRESELECTED = 3;
/**
 * Jewellery has no totals to search, so more of its modifiers fit the limit.
 * Five would too, but that many exact rolls rarely match any listing.
 */
export const MAX_JEWELLERY = 4;
/** A resistance roll on jewellery, just below its damage. */
export const JEWELLERY_RESISTANCE = 78;

/** What PoE 2 rings, amulets and belts are bought for, best first. */
const JEWELLERY_RULES: readonly PreselectRule[] = [
  { pattern: /^\d+% increased (?:\w+ ){0,2}Damage\b(?! taken)/i, weight: 80 },
  { pattern: /^\+\d+% to .*Resistances?$/i, weight: JEWELLERY_RESISTANCE },
  // Welcome on a good ring, but never the reason to buy one.
  { pattern: /^Leech(?:es)? [\d.]+% of .* as (?:Life|Mana)$/i, weight: 16 },
  { pattern: /^Remnants\b/i, weight: 15 },
];

/** Amulets carry modifiers other jewellery cannot, and buyers want those first. */
const AMULET_RULES: readonly PreselectRule[] = [
  { pattern: /^\+\d+% to Quality of all Skills$/i, weight: 99 },
  { pattern: /^\+\d+ to Spirit$/i, weight: 98 },
  { pattern: /increased Rarity of Items found/i, weight: 97 },
  { pattern: /^\+\d+ to Level of all .*Skills?(?: Gems)?$/i, weight: 96 },
  {
    pattern: /^\+\d+ to (?:all Attributes|Strength|Dexterity|Intelligence)\b/i,
    weight: 77,
  },
  // Life from tier 3 up, as elsewhere, but after what amulets are bought for.
  { pattern: /^\+\d+ to maximum Life$/i, weight: 76 },
];

/**
 * PoE 2 buyers pay for item rarity on any gear: more than for a single
 * resistance or added damage, less than for movement speed.
 */
const RARITY_WEIGHT = 55;
const RARITY = /^\d+(?:\.\d+)?% increased Rarity of Items found$/i;

/**
 * Life and mana sell an item only at tiers 1 to 3. A lower roll is usually
 * filler on an item bought for its other modifiers.
 */
export const LIFE_OR_MANA = /^[+-]?\d+ to maximum (Life|Mana)$/i;
const LOWEST_GOOD_TIER = 3;
/** Above a single resistance, below item rarity. */
const HIGH_MANA_WEIGHT = 52;

/**
 * High tiers sell gear, so a tier 1 to 3 roll no rule names still counts: just
 * above a single resistance, or lower when few builds look for it.
 */
const HIGH_TIER_WEIGHT = 45;
const MINOR_WEIGHT = 35;
const MAGNITUDE = /increased (?:Magnitude of|\w+ Magnitude\b)/i;
const MINOR = /\bAccuracy\b|\bDuration\b/i;
/** Not worth a place in the search at any tier. */
const FILLER =
  /Light Radius|Threshold|Thorns|Regeneration|\bKill(?:ed)?\b|Flask|Charm|Reflect/i;
const ROLLED_TYPES = ['explicit', 'fractured', 'desecrated', 'crafted'];
/** Below this, a roll is only picked when the item has nothing better. */
export const STRONG_WEIGHT = 1;
/** Sought after at any tier. */
const ANY_TIER = /% increased (?:Rarity of Items found|Attack Speed)$/i;

/** Above Mana of unknown tier, below every resistance. */
const ATTRIBUTE_WEIGHT = 30;
const ATTRIBUTE =
  /^[+-]?\d+ to (?:all Attributes|(?:Strength|Dexterity|Intelligence)(?: and (?:Strength|Dexterity|Intelligence))?)$/i;

const ATTRIBUTE_REQUIREMENTS = /^\d+% (?:reduced|increased) Attribute Requirements$/i;

const DEFENCE =
  '(?:Armour|Evasion(?: Rating)?|(?:maximum )?Energy Shield|(?:Runic )?Ward)';
/** A roll that only raises defences the item already prints as totals. */
export const DEFENCE_ROLL = new RegExp(
  `^(?:[+-]?\\d+ to|\\d+(?:\\.\\d+)?% increased) ${DEFENCE}(?:(?:, | and )${DEFENCE})*$`,
  'i',
);

/** "Adds 72 to 128 Chaos damage", in any damage type and to any target. */
export const ADDED_DAMAGE = /^Adds (\d+(?:\.\d+)?) to (\d+(?:\.\d+)?) (.*\bDamage\b.*)$/i;
/** Added damage makes gear, so only life, gem levels and big multipliers beat it. */
const ADDED_DAMAGE_WEIGHT = 75;
/** Puts a unique's added damage ahead of how well its other modifiers rolled. */
const UNIQUE_DAMAGE_BONUS = 600;
/** A roll that raises the damage per second a weapon is compared on. */
const DAMAGE_ROLL =
  /^(?:Adds [\d.]+ to [\d.]+ \w+ Damage|\d+% increased (?:\w+ Damage|Attack Speed))$/i;

/** Whether the item prints the totals its local defence rolls feed into. */
function printsDefences(item: ParsedItem): boolean {
  if (item.kind !== 'equipment' || !usesLocalStats(item)) return false;
  const p = item.properties;
  return !!(p?.armour || p?.evasion || p?.energyShield || p?.ward);
}

/**
 * Item classes that never carry the item's own defences or weapon stats, so
 * their modifiers are the global forms. Inverted deliberately: the list of
 * things that do carry local stats is every armour piece and every weapon
 * type, which is long and grows with the game.
 */
const GLOBAL_ONLY_CLASSES = new Set([
  'rings',
  'amulets',
  'belts',
  'jewels',
  'abyss jewels',
  'cluster jewels',
  'life flasks',
  'mana flasks',
  'hybrid flasks',
  'utility flasks',
  'charms',
  'tinctures',
  // Path of Exile 2
  'relics',
  'tablet',
  'tablets',
]);

/**
 * The item's totals, in the order a player reads them off the tooltip. Only
 * those the item actually prints become rows.
 */
const PROPERTY_ROWS: ReadonlyArray<{
  id: PropertyFilterId;
  label: string;
  read: (properties: ItemProperties, sockets?: number) => number | undefined;
}> = [
  { id: 'ar', label: 'Armour', read: (p) => p.armour },
  { id: 'ev', label: 'Evasion Rating', read: (p) => p.evasion },
  { id: 'es', label: 'Energy Shield', read: (p) => p.energyShield },
  { id: 'ward', label: 'Ward', read: (p) => p.ward },
  { id: 'spirit', label: 'Spirit', read: (p) => p.spirit },
  {
    id: 'total_augment_sockets',
    label: 'Total Augment Sockets',
    read: (_, sockets) => sockets,
  },
  { id: 'block', label: 'Chance to Block', read: (p) => p.block },
  { id: 'pdps', label: 'Physical DPS', read: (p) => p.physicalDps },
  { id: 'edps', label: 'Elemental DPS', read: (p) => p.elementalDps },
  { id: 'dps', label: 'Total DPS', read: (p) => p.totalDps },
  { id: 'aps', label: 'Attacks per Second', read: (p) => p.attacksPerSecond },
  { id: 'crit', label: 'Critical Strike Chance', read: (p) => p.criticalChance },
];

/** Labels Path of Exile 2 prints differently for the same totals. */
const POE2_PROPERTY_LABELS: Partial<Record<PropertyFilterId, string>> = {
  ward: 'Runic Ward',
  crit: 'Critical Hit Chance',
};

// Map totals are printed separately from the individual modifiers.
// The same trade key can mean a different thing in each game.
const MAP_TOTALS: Record<Game, Record<string, PropertyFilterId>> = {
  poe1: {
    'Monster Pack Size': 'map_packsize',
    'Item Quantity': 'map_iiq',
    'Item Rarity': 'map_iir',
    'Atlas Drops': 'map_bonus',
  },
  poe2: {
    'Monster Pack Size': 'map_packsize',
    'Item Rarity': 'map_iir',
    'Revives Available': 'map_revives',
    'Waystone Drop Chance': 'map_bonus',
    'Monster Effectiveness': 'map_magic_monsters',
    'Monster Rarity': 'map_rare_monsters',
  },
};

function mapTotals(
  item: Extract<ParsedItem, { kind: 'map' }>,
  game: Game,
): SelectableFilter[] {
  const rows = new Map<PropertyFilterId, SelectableFilter>();
  for (const line of item.unknownProperties) {
    const match = /^([^:]+):\s*\+?(\d+)(%?)(?:\s+\(augmented\))?$/i.exec(line);
    if (!match) continue;
    const label = match[1]!;
    const property = MAP_TOTALS[game][label];
    const value = Number(match[2]);
    if (typeof property !== 'string' || !Number.isSafeInteger(value) || value < 0)
      continue;
    rows.set(property, {
      key: 'base:' + property,
      kind: 'property',
      property,
      statId: '',
      label: label + (match[3] ? ' (%)' : ''),
      selected: value > 0,
      value,
      min: value,
      max: null,
      weight: 0,
      relaxable: false,
    });
  }
  return [...rows.values()];
}

// These totals describe the finished weapon or defence. Keep their floors
// through automatic retries and let the player change them explicitly.
const DEFAULT_TOTALS = new Set<PropertyFilterId>([
  'pdps',
  'edps',
  'dps',
  'ar',
  'ev',
  'es',
  'block',
  'spirit',
]);

const DAMAGE_TOTALS = new Set<PropertyFilterId>(['pdps', 'edps', 'dps']);
const DEFENCE_TOTALS = new Set<PropertyFilterId>(['ar', 'ev', 'es', 'ward']);

function propertyFilters(item: ParsedItem, game: Game): SelectableFilter[] {
  if (item.kind === 'map') return isWaystone(item, game) ? [] : mapTotals(item, game);
  if (item.kind !== 'equipment') return [];
  const properties = item.properties ?? {};
  // Rolled defences are part of what the item sells for, so their total
  // speaks for those rolls. A plain base's defences say much less.
  const rolled = (pattern: RegExp) =>
    (item.rarity === 'rare' || item.rarity === 'magic') &&
    item.modifiers.some((mod) => mod.type !== 'rune' && pattern.test(mod.text));
  const rolledDefences = printsDefences(item) && rolled(DEFENCE_ROLL);
  const rolledDamage = rolled(DAMAGE_ROLL);
  return PROPERTY_ROWS.flatMap((row) => {
    if (game !== 'poe2' && (row.id === 'spirit' || row.id === 'total_augment_sockets'))
      return [];
    const value = row.read(properties, item.sockets?.total);
    if (value === undefined || value <= 0) return [];
    return [
      {
        key:
          row.id === 'total_augment_sockets'
            ? 'base:total_augment_sockets'
            : `property:${row.id}`,
        kind: 'property' as const,
        property: row.id,
        statId: '',
        label: (game === 'poe2' ? POE2_PROPERTY_LABELS[row.id] : undefined) ?? row.label,
        // In PoE 2 both Runic Ward and augment sockets are optional comparisons.
        selected: DEFAULT_TOTALS.has(row.id) || (game === 'poe1' && row.id === 'ward'),
        relaxable: false,
        value,
        min: value,
        max: null,
        weight:
          (rolledDefences && DEFENCE_TOTALS.has(row.id)) ||
          (rolledDamage && DAMAGE_TOTALS.has(row.id))
            ? 100
            : 0,
      },
    ];
  });
}

// Base properties stay editable but never disappear during automatic retries.
function baseFilters(item: ParsedItem, game: Game): SelectableFilter[] {
  const rows = tabletRows(item, game);
  function add(
    property: PropertyFilterId,
    label: string,
    value: number | undefined,
    selected = true,
    exact = false,
  ) {
    if (value === undefined || (value <= 0 && property !== 'base_defence_percentile'))
      return;
    rows.push({
      key: 'base:' + property,
      ...(property === 'base_defence_percentile' && !selected
        ? {
            tooltip:
              'The copy has no base percentile. Set your own minimum from 0 to 100.',
          }
        : {}),
      kind: 'property',
      property,
      label,
      statId: '',
      value,
      selected,
      min: value,
      max: exact ? value : null,
      exact,
      relaxable: false,
      weight: 0,
    });
  }
  if (item.kind === 'gem') {
    add('gem_level', 'Gem level', item.level, true, true);
    if (game === 'poe2') add('gem_sockets', 'Gem sockets', item.sockets?.total);
  } else if (item.kind === 'equipment' || item.kind === 'map') {
    // Crafting bases depend on item level. Rolled items usually sell for their modifiers.
    add(
      'ilvl',
      'Item level',
      item.itemLevel,
      item.kind === 'equipment' &&
        !tabletType(item, game) &&
        (item.rarity === 'normal' || item.rarity === 'magic' || item.fractured),
    );
    if (item.kind === 'map') {
      add(
        'map_tier',
        isWaystone(item, game) ? 'Waystone tier' : 'Map tier',
        isWaystone(item, game)
          ? waystoneTier(item)
          : (item.mapTier ?? Number(/\(Tier (\d+)\)/i.exec(item.baseType)?.[1] ?? 0)),
        true,
        true,
      );
    } else if (item.sockets) {
      const { total, maxLinks } = item.sockets;
      if (game === 'poe1') {
        add('sockets', 'Sockets', total, total >= 5);
        if (maxLinks > 1) add('links', 'Linked sockets', maxLinks, maxLinks >= 5);
      }
    }
  } else return rows;
  add('quality', 'Quality (%)', item.quality);
  if (item.kind === 'equipment' && game === 'poe1') {
    const colours = item.sockets?.groups.flatMap((group) => group.sockets) ?? [];
    for (const [id, name] of [
      ['w', 'White'],
      ['r', 'Red'],
      ['g', 'Green'],
      ['b', 'Blue'],
    ] as const) {
      const count = colours.filter((colour) => colour === id.toUpperCase()).length;
      add(id, name + ' sockets', count, id === 'w');
    }
    const p = item.properties;
    if (
      item.baseDefencePercentile !== undefined ||
      p?.armour ||
      p?.evasion ||
      p?.energyShield ||
      p?.ward
    ) {
      // An augmented defence total alone cannot determine a base percentile.
      const percentile = item.baseDefencePercentile;
      add(
        'base_defence_percentile',
        percentile === undefined
          ? 'Base percentile target (%)'
          : 'Base defence percentile',
        percentile ?? 90,
        percentile !== undefined,
      );
    }
  }
  // Optional properties are filled from the copied tooltip without narrowing
  // ordinary searches to one map roll or stack size.
  const optional: SelectableFilter[] = [];
  function extra(
    property: PropertyFilterId,
    label: string,
    value: number | undefined,
    selected = false,
  ) {
    if (value === undefined) return;
    optional.push({
      key: 'base:' + property,
      kind: 'property',
      property,
      label,
      statId: '',
      value,
      selected,
      min: value,
      max: null,
      exact: false,
      relaxable: false,
      weight: 0,
    });
  }
  const properties = new Map<string, number>();
  for (const line of item.rawText?.split(/\r?\n/) ?? []) {
    const match = /^([A-Za-z ]+):\s*\+?(\d+)/.exec(line.trim());
    if (match) properties.set(match[1]!.toLowerCase(), Number(match[2]));
  }
  if (item.kind !== 'gem') {
    extra('ilvl_max', 'Item level maximum', item.itemLevel);
    const tier = properties.get('unidentified tier');
    if (!item.identified || tier !== undefined)
      extra(
        'unidentified_tier',
        'Unidentified tier',
        tier ?? 1,
        tier !== undefined && !item.identified,
      );
  }
  if (isWaystone(item, game)) optional.push(...waystoneTotals(properties));
  if (!item.quality) extra('quality', 'Quality minimum (%)', 20);
  extra('quality_max', 'Quality maximum (%)', item.quality || 20);
  extra('stack_size', 'Stack size', item.stackSize?.current);
  extra('area_level', 'Area level', properties.get('area level'));
  if (game === 'poe2')
    extra(
      'sanctum_gold',
      'Barya sacred water',
      properties.get('sacred water') ?? properties.get('barya sacred water'),
    );
  return [...rows, ...conditionRows(item, game), ...optional];
}

/** PoE 2 rings, amulets and belts other than uniques, which have rules of their own. */
export function isJewellery(item: ParsedItem, game: Game): boolean {
  return (
    game === 'poe2' &&
    item.kind === 'equipment' &&
    item.rarity !== 'unique' &&
    !!knownTradeCategory(game, item.itemClass, item.baseType)?.startsWith('accessory.')
  );
}

/** Whether this item's modifiers should resolve to the "(Local)" stats. */
function usesLocalStats(item: ParsedItem): boolean {
  if (item.kind !== 'equipment') return false;
  return !GLOBAL_ONLY_CLASSES.has(item.itemClass.trim().toLowerCase());
}

/** How strongly a modifier argues for being searched on. Zero means never. */
function preselectWeight(
  modifier: Modifier,
  jewel = false,
  values: readonly number[] = [],
): number {
  let best = 0;
  for (const rule of PRESELECT_RULES) {
    if (rule.weight > best && rule.pattern.test(modifier.text)) best = rule.weight;
  }
  if (!jewel || !['explicit', 'fractured', 'desecrated'].includes(modifier.type))
    return best;
  const roll = values[0];
  if (
    values.length !== 1 ||
    roll === undefined ||
    roll <= 0 ||
    directionSensitive(modifier.text, roll)
  )
    return best;
  const important =
    /critical|maximum (?:life|energy shield|mana)|attack speed|cast speed|magnitude|penetrat|ailment|damage|rarity of items|passive skills/i.test(
      modifier.text,
    );
  const tier = modifier.annotation?.tier;
  const range = modifier.range;
  const quality =
    range && range.max > range.min
      ? Math.max(0, Math.min(1, (roll - range.min) / (range.max - range.min)))
      : 0;
  return (
    Math.max(best, important ? 65 : 10) +
    (tier === 1 ? 65 : tier === 2 ? 30 : 0) +
    Math.round(quality * 25)
  );
}

/** The preselect weight on rare and magic items: tiers 1 to 3 first, where the copy has them. */
function rareWeight(...args: Parameters<typeof ruleWeight>): number {
  const [modifier, , defences, jewel, jewellery, , values] = args;
  const { text, type, annotation } = modifier;
  const weight = ruleWeight(...args);
  if (jewel || !ROLLED_TYPES.includes(type) || (defences && DEFENCE_ROLL.test(text)))
    return weight;
  const tier = annotation?.tier;
  if (weight === 0) {
    if (LIFE_OR_MANA.test(text)) return 0;
    if (tier === undefined) return MAGNITUDE.test(text) ? HIGH_TIER_WEIGHT : 0;
    if (tier > LOWEST_GOOD_TIER || values.length !== 1) return 0;
    if (directionSensitive(text, values[0]!) || FILLER.test(text)) return 0;
    return MINOR.test(text) ? MINOR_WEIGHT : HIGH_TIER_WEIGHT;
  }
  // Resistances on jewellery are bought for their sum, whatever each one rolled.
  const summed = jewellery && / Resistances?$/i.test(text);
  return tier === undefined || tier <= LOWEST_GOOD_TIER || summed || ANY_TIER.test(text)
    ? weight
    : weight / 1000;
}

function ruleWeight(
  modifier: Modifier,
  game: Game,
  defences: boolean,
  jewel: boolean,
  jewellery: boolean,
  amulet: boolean,
  values: readonly number[],
): number {
  const { text } = modifier;
  if (jewellery) {
    // Every ring of the same base has the implicit, so it says little.
    if (modifier.type === 'implicit') return Math.min(10, preselectWeight(modifier));
    const rules = amulet ? [...AMULET_RULES, ...JEWELLERY_RULES] : JEWELLERY_RULES;
    const rule = rules.find(({ pattern }) => pattern.test(text));
    const tier = LIFE_OR_MANA.test(text) ? modifier.annotation?.tier : undefined;
    if (rule) return tier !== undefined && tier > LOWEST_GOOD_TIER ? 0 : rule.weight;
  }
  if (defences && DEFENCE_ROLL.test(text)) return 0;
  if (defences && ATTRIBUTE.test(text)) return ATTRIBUTE_WEIGHT;
  if (!jewel) {
    if (ADDED_DAMAGE.test(text)) return ADDED_DAMAGE_WEIGHT;
    if (game === 'poe2' && RARITY.test(text)) return RARITY_WEIGHT;
    // Only the advanced item text prints tiers; without one, the usual rule stands.
    const pool = LIFE_OR_MANA.exec(text)?.[1]?.toLowerCase();
    const tier = modifier.annotation?.tier;
    if (pool && tier !== undefined) {
      if (tier > LOWEST_GOOD_TIER) return 0;
      if (pool === 'mana') return HIGH_MANA_WEIGHT;
    }
  }
  return preselectWeight(modifier, jewel, values);
}

// Prefer high rolls within a known range. With a plain copy, prioritise
// explicit, single-valued bonuses over implicits and fixed effect text.
function directionSensitive(text: string, value: number): boolean {
  return (
    value < 0 ||
    /\b(?:reduced|less|damage taken|lose|loses|cost of|increased .*cost|increased .*taken)\b/i.test(
      text,
    )
  );
}

function uniqueWeight(mod: Modifier, values: readonly number[]): number {
  if (!['explicit', 'implicit', 'desecrated'].includes(mod.type) || values.length !== 1)
    return 0;
  const value = values[0]!;
  if (directionSensitive(mod.text, value)) {
    // A higher number can be worse. Only auto-match a known variable roll,
    // and use equality instead of treating it as a minimum.
    return mod.range && mod.range.min !== mod.range.max ? 150 : 0;
  }
  if (value === 0 || /(?:per \d|for \d+ seconds)/i.test(mod.text)) return 0;
  const priority =
    preselectWeight(mod) ||
    (/to (?:all Attributes|Dexterity|Strength|Intelligence)|rarity of items|quantity of items/i.test(
      mod.text,
    )
      ? 85
      : 1);
  const bonus = mod.type === 'implicit' ? 0 : 100;
  if (!mod.range) return priority + bonus;
  const { min, max } = mod.range;
  if (max <= min) return 0;
  return (
    200 + 300 * Math.max(0, Math.min(1, (value - min) / (max - min))) + priority + bonus
  );
}

/** Turns an item's modifiers into editable trade filters. */
export function buildFilters(
  item: ParsedItem,
  stats: StatIndex,
  options: { game?: Game } = {},
): SelectableFilter[] {
  const game = options.game ?? stats.game;
  if (item.kind === 'gem') return baseFilters(item, game);
  if (isTrialKey(item, game)) return trialKeyFilters(item);
  if (item.kind !== 'equipment' && item.kind !== 'map' && item.kind !== 'catalogue')
    return [];

  const unique = item.kind === 'equipment' && item.rarity === 'unique' && item.identified;
  const catalogueItem = item.kind === 'catalogue';
  const isMap = item.kind === 'map';

  const normalItem = item.kind === 'equipment' && item.rarity === 'normal';
  const implicitCatalogue =
    (catalogueItem || normalItem) && /^Viscera$/i.test(item.itemClass);
  const preselectAllowed =
    !catalogueItem && (item.rarity === 'rare' || item.rarity === 'magic');
  // Like maps, tablets are priced by the combination of rolls. Keep those
  // filters intact until the player chooses to broaden the search.
  const tabletRolls =
    game === 'poe2' &&
    item.kind === 'equipment' &&
    preselectAllowed &&
    knownTradeCategory(game, item.itemClass, item.baseType) === 'map.tablet';
  const local = usesLocalStats(item);
  const defences = printsDefences(item);
  const jewellery = preselectAllowed && isJewellery(item, game);
  const amulet =
    jewellery &&
    item.kind === 'equipment' &&
    knownTradeCategory(game, item.itemClass, item.baseType) === 'accessory.amulet';
  const staff =
    game === 'poe2' &&
    item.kind === 'equipment' &&
    /^(?:staves|staffs?)$/i.test(item.itemClass.trim());
  const cluster =
    item.kind === 'equipment' &&
    item.rarity !== 'unique' &&
    /(?:^|\s)(?:Small|Medium|Large) Cluster Jewel(?:\s|$)/.test(item.baseType);
  if (cluster && item.modifiers.length === 0) {
    throw new TradeError(
      'not_searchable',
      'No cluster-jewel modifiers were recognized. Copy the item again or check it on the trade site.',
    );
  }

  const jewel = !cluster && /^(?:Abyss )?Jewels?$/i.test(item.itemClass);
  const tablet = tabletType(item, game);
  const waystone = isWaystone(item, game);
  const uniqueJewel = game === 'poe2' && jewel && unique && item.kind === 'equipment';
  const unmatched: string[] = [];
  const candidates: {
    key: string;
    required?: boolean;
    seed?: boolean;
    statId: string;
    inverted?: boolean;
    attackSpeed: boolean;
    label: string;
    value: number | null;
    /** Set on added damage, which one row can total over several modifiers. */
    damage?: { low: number; high: number; rolls: number };
    weight: number;
    option?: number;
    equivalentOptions?: readonly number[];
    exact?: boolean;
    tooltip?: string;
  }[] = [];

  let consumed = 0;
  item.modifiers.forEach((modifier, index) => {
    if (index < consumed) return;
    // Also protect callers passing a previously parsed item to the matcher.
    if (isModifierReminder(modifier.text)) return;
    // Nobody pays for these, so they are neither offered nor reported missing.
    if (item.kind === 'equipment' && ATTRIBUTE_REQUIREMENTS.test(modifier.text)) return;
    // Attack speed modifies the item's own attack rate only on weapons.
    // Gloves can have local defences and a global attack speed roll together.
    const attackSpeed =
      item.kind === 'equipment' &&
      /^\d+(?:\.\d+)?% increased Attack Speed$/i.test(modifier.text);
    const localRoll = attackSpeed
      ? (knownTradeCategory(game, item.itemClass, item.baseType)?.startsWith('weapon.') ??
        item.properties?.attacksPerSecond !== undefined)
      : local;
    // Megalomaniac's allocations are enchants, including on plain copies
    // without an explicit group suffix.
    if (uniqueJewel && item.name === 'Megalomaniac' && /^Allocates /i.test(modifier.text))
      modifier = { ...modifier, type: 'enchant' };
    let match = stats.match(
      implicitCatalogue && modifier.type === 'explicit' && !modifier.annotation
        ? { ...modifier, type: 'implicit' }
        : modifier,
      { local: localRoll, staff },
    );
    // Join only when the full text matches a single catalogue entry.
    if (!match && !cluster && !catalogueItem) {
      let text = modifier.text;
      for (let next = index + 1; next < index + 4; next++) {
        const line = item.modifiers[next];
        if (
          !line ||
          (line.annotation && line.annotation !== modifier.annotation) ||
          isModifierReminder(line.text)
        )
          break;
        text += ' ' + line.text;
        const joined = { ...modifier, text };
        match = stats.match(joined, { local: localRoll, staff });
        if (match) {
          modifier = joined;
          consumed = next + 1;
          break;
        }
      }
    }
    if (match === null) {
      if (catalogueItem) {
        throw new TradeError(
          'not_searchable',
          `This item's modifier is not supported yet: “${modifier.text}”. Check this item on the trade site.`,
        );
      }
      if (cluster)
        throw new TradeError(
          'not_searchable',
          `This cluster-jewel modifier is not supported yet: “${modifier.text}”. Check this item on the trade site.`,
        );
      if (
        (jewel || waystone || modifier.annotation || /^[+-]?\d/.test(modifier.text)) &&
        !tablet &&
        !/^(?:Jewel|Waystone|Historic)$/i.test(modifier.text)
      )
        unmatched.push(modifier.text);
      return;
    }
    if (tablet && (match.id === usesStat || /uses? remaining/i.test(modifier.text)))
      return;
    // The trade site compares the average of an added damage roll, and the sum
    // when an item has several of the same kind, so they share one row.
    const added = match.values.length === 2 ? ADDED_DAMAGE.exec(modifier.text) : null;
    const damage = added && { low: Number(added[1]), high: Number(added[2]), rolls: 1 };
    const same =
      damage && candidates.find((row) => row.damage && row.statId === match.id);
    if (damage && same?.damage) {
      damage.low += same.damage.low;
      damage.high += same.damage.high;
      damage.rolls += same.damage.rolls;
      same.damage = damage;
      same.label = `Adds ${damage.low} to ${damage.high} ${added![3]}`;
      same.value = (damage.low + damage.high) / 2;
      same.tooltip = `Total of ${damage.rolls} modifiers. The trade site compares the average.`;
      return;
    }
    const variant = uniqueJewel
      ? jewelVariant(item.baseType, modifier.text, match)
      : undefined;
    candidates.push({
      ...(variant?.required ? { required: true } : {}),
      ...(variant?.exact ? { exact: true } : {}),
      ...(variant?.seed ? { seed: true } : {}),
      key: `${index}:${match.id}`,
      statId: match.id,
      attackSpeed,
      ...(match.inverted ? { inverted: true } : {}),
      label: modifier.text.replace(/\s+/g, ' '),
      value: damage ? (damage.low + damage.high) / 2 : (match.values[0] ?? null),
      ...(damage ? { damage } : {}),
      ...(match.values.length === 0 &&
      /^(?:Map|Area) contains \d+ additional /i.test(modifier.text)
        ? { tooltip: 'Trade checks for this modifier without a minimum count.' }
        : {}),
      ...(uniqueJewel
        ? {
            tooltip:
              modifier.text.replace(/\s+/g, ' ') +
              (modifier.range
                ? ' (' + modifier.range.min + '–' + modifier.range.max + ')'
                : ''),
          }
        : damage
          ? { tooltip: 'The trade site compares the average of the two numbers.' }
          : unique && modifier.range
            ? { tooltip: 'Roll range ' + modifier.range.min + '–' + modifier.range.max }
            : {}),
      // PoE 2 runes and soul cores are socketed by the player and can be
      // swapped at will, so they never argue for a search on their own.
      weight:
        unique && match.option === undefined
          ? damage && !uniqueJewel
            ? uniqueWeight(modifier, [damage.low]) && UNIQUE_DAMAGE_BONUS
            : uniqueWeight(modifier, match.values)
          : preselectAllowed && !(game === 'poe2' && modifier.type === 'rune')
            ? rareWeight(modifier, game, defences, jewel, jewellery, amulet, match.values)
            : 0,
      ...(uniqueJewel && match.equivalentOptions
        ? { equivalentOptions: match.equivalentOptions }
        : {}),
      ...(match.option !== undefined ? { option: match.option } : {}),
      ...(unique &&
      match.values.length === 1 &&
      directionSensitive(modifier.text, match.values[0]!)
        ? { exact: true }
        : {}),
      ...(cluster &&
      /^(?:Adds \d+ Passive Skills|\d+ Added Passive Skills? (?:is a Jewel Socket|are Jewel Sockets))$/.test(
        modifier.text,
      )
        ? { exact: true }
        : {}),
    });
  });

  // Rank first, then pick: the strongest few modifiers get searched on
  // regardless of where they sit on the item.
  if (jewel && preselectAllowed) rankJewelPairs(candidates);
  const chosen = new Set(
    [...candidates]
      .filter((candidate) => !candidate.required && candidate.weight > 0)
      .sort((a, b) => b.weight - a.weight)
      // Low tiers would only hide listings, unless the item has nothing else.
      .filter(
        ({ weight }, _, [best]) =>
          weight >= STRONG_WEIGHT || best!.weight < STRONG_WEIGHT,
      )
      .slice(0, jewellery ? MAX_JEWELLERY : MAX_PRESELECTED)
      .map((candidate) => candidate.key),
  );

  // The item's own totals come first, matching the tooltip: the game prints
  // armour and energy shield above the modifiers that produced them.
  const rows: SelectableFilter[] = [
    ...propertyFilters(item, game),
    ...candidates.flatMap((candidate): SelectableFilter[] => {
      const selected =
        candidate.required ||
        catalogueItem ||
        normalItem ||
        (isMap && !waystone) ||
        tabletRolls ||
        (unique &&
          !uniqueJewel &&
          !item.modifiers.some((mod) => mod.range) &&
          candidate.value !== null) ||
        (!waystone && (cluster ? preselectAllowed : chosen.has(candidate.key)));
      const row: SelectableFilter = {
        key: candidate.key,
        statId: candidate.statId,
        ...(candidate.inverted ? { inverted: true } : {}),
        label: candidate.label,
        selected,
        value: candidate.value,
        // Default to "at least what this item rolled", the usual intent.
        min: selected && candidate.value !== null ? candidate.value : null,
        max: candidate.exact ? candidate.value : null,
        ...(candidate.tooltip ? { tooltip: candidate.tooltip } : {}),
        ...(candidate.equivalentOptions
          ? { equivalentOptions: candidate.equivalentOptions }
          : {}),
        ...(candidate.option !== undefined ? { option: candidate.option } : {}),
        ...(candidate.exact ? { exact: true } : {}),
        ...(candidate.attackSpeed ||
        isMap ||
        tabletRolls ||
        unique ||
        cluster ||
        catalogueItem ||
        normalItem
          ? { relaxable: false }
          : {}),
        weight: candidate.weight,
        kind: 'stat' as const,
      };
      if (!candidate.seed) return [row];
      const figure =
        row.label.match(/(?:line of|tribute to) (.+?) Passives in radius/i)?.[1] ??
        row.label;
      return [
        {
          ...row,
          label: figure,
          value: null,
          min: null,
          max: null,
          exact: false,
          tooltip: row.label,
        },
        {
          ...row,
          key: 'jewel:seed',
          label: 'Exact seed (' + figure + ')',
          combinedKeys: [row.key],
          tooltip: 'Untick to compare all seeds for this figure.',
        },
      ];
    }),
    ...baseFilters(item, game),
  ];
  const missing = uniqueJewel && missingVariant(item.name, candidates);
  if (rows[0] && (unmatched.length || missing)) {
    const detail = missing ? item.name + ' variant' : unmatched[0]!.slice(0, 85);
    rows[0] = {
      ...rows[0],
      matchWarning: 'Unmatched ' + detail + '. Prices may include different variants.',
    };
  }
  return waystone ? selectWaystoneRewards(rows) : rows;
}

export interface QueryOptions {
  readonly onlineOnly?: boolean;
  /**
   * Which sellers to count: Instant Buyout, In Person, or both. Defaults to
   * the game's default; `onlineOnly: false` (any status) takes precedence.
   */
  readonly status?: ListingStatus;
  /**
   * Catalog of searchable base types. Magic items carry affixes in their name
   * ("Nitrate Greater Mana Flask"), which the API rejects, so the base is
   * resolved through this index when available.
   */
  readonly baseTypes?: BaseTypeIndex | undefined;
  /** Which trade site the query is for. Defaults to Path of Exile 1. */
  readonly game?: Game;
}

/**
 * Picks the value to send as `type`. Falls back to the parsed base type when
 * no catalog is loaded, and throws when the catalog is loaded but recognizes
 * nothing — better a clear message than an HTTP 400 from the API.
 */
function resolveType(rawType: string, { baseTypes, game }: QueryOptions): string {
  if (baseTypes === undefined) return rawType;
  const resolved = baseTypes.resolve(rawType);
  if (resolved !== null) return resolved;
  throw new TradeError(
    'not_searchable',
    `"${rawType}" is not a base type in ${game === 'poe2' ? 'PoE 2' : 'PoE 1'}. Check the game selector and try again.`,
  );
}

/**
 * Exact catalogue identity, or a term search for a tiered name GGG's static
 * catalogue omits. Anything else is refused rather than priced as another item.
 */
function catalogueIdentity(
  name: string,
  baseTypes: BaseTypeIndex | undefined,
): { type: string; name?: string } | { term: string } {
  const identity = baseTypes?.identity(name);
  if (identity) return identity;
  const tiered = baseTypes?.tieredName(name);
  if (tiered) return { term: tiered };
  throw new TradeError(
    'not_searchable',
    `“${name}” is not an exact item name in the trade catalogue. Copy the complete item again.`,
  );
}

/**
 * Assembles the request body. Throws `not_searchable` for item kinds the
 * trade search cannot express, rather than sending a query that silently
 * matches nothing.
 */
export function buildQuery(
  item: ParsedItem,
  filters: readonly SelectableFilter[],
  options: QueryOptions = {},
): TradeQuery {
  const baseTypes = options.baseTypes;
  const onlineOnly = options.onlineOnly ?? true;
  const replaced = new Set(
    filters
      .filter((filter) => filter.selected)
      .flatMap((filter) => filter.combinedKeys ?? []),
  );
  // Trade2 indexes jewel variants by the complete id, including the |suffix.
  // Sending the suffix as value.option loses skill levels and Timeless seeds.
  const jewelIds =
    options.game === 'poe2' &&
    item.kind === 'equipment' &&
    item.rarity === 'unique' &&
    /^Jewels?$/i.test(item.itemClass);
  const ranked: { stat: StatFilter; weight: number; picked: boolean }[] = [];
  const alternatives: TradeQuery['query']['stats'][number][] = [];
  for (const filter of filters) {
    if (
      !filter.selected ||
      replaced.has(filter.key) ||
      (filter.kind === 'property' && filter.statId !== usesStat)
    )
      continue;
    const value: { min?: number; max?: number; option?: number } = {};
    if (
      filter.statId === usesStat &&
      (filter.min === null || !Number.isSafeInteger(filter.min) || filter.min < 0)
    )
      throw new TradeError('not_searchable', 'Enter a whole number of remaining uses.');
    if (!jewelIds && filter.option !== undefined) value.option = filter.option;
    if (filter.inverted) {
      if (filter.min !== null) value.max = -filter.min;
      if (filter.max !== null) value.min = -filter.max;
    } else if (filter.min !== null) value.min = filter.min;
    if (
      filter.key === 'jewel:seed' &&
      (!Number.isSafeInteger(filter.min) || filter.min === null || filter.min <= 0)
    )
      throw new TradeError(
        'not_searchable',
        'Enter a positive whole number for the jewel seed.',
      );
    if (filter.exact && filter.min !== null) value.max = filter.min;
    else if (!filter.inverted && filter.max !== null) value.max = filter.max;

    const entry = (option?: number): StatFilter => {
      const id =
        jewelIds && option !== undefined ? filter.statId + '|' + option : filter.statId;
      return Object.keys(value).length ? { id, value } : { id };
    };
    if (jewelIds && filter.equivalentOptions) {
      alternatives.push({
        type: 'count',
        value: { min: 1 },
        filters: filter.equivalentOptions.map(entry),
      });
    } else
      ranked.push({
        stat: entry(filter.option),
        weight: filter.weight,
        picked: filter.picked ?? false,
      });
  }
  // A search over the trade site's limit loses its last modifiers, so those the
  // player ticked go first. The strongest follow where few fit: beside a
  // leading total, and on jewellery, which is searched on more of them.
  const total = leadingTotal(filters);
  const strongestFirst = !!total || isJewellery(item, options.game ?? 'poe1');
  ranked.sort(
    (a, b) =>
      Number(b.picked) - Number(a.picked) || (strongestFirst ? b.weight - a.weight : 0),
  );
  const stats = ranked.map(({ stat }) => stat);

  const game = options.game ?? 'poe1';
  const conditions = (
    isTrialKey(item, game) ? [] : itemConditions(item, game, filters)
  ).filter((row) => row.choice !== 'any');
  const rarity = conditions.find((row) => row.id === 'rarity')?.choice;
  for (const { id } of conditions) {
    if (id.startsWith('pseudo.')) stats.push({ id });
  }
  const tier = filters.find((row) => row.property === 'map_tier');
  const waystone = isWaystone(item, game);
  if (
    waystone &&
    tier?.selected &&
    (!Number.isSafeInteger(tier.min) || !tier.min || tier.min < 1 || tier.min > 16)
  )
    throw new TradeError('not_searchable', 'Enter a Waystone tier from 1 to 16.');
  const base = {
    status: {
      option: onlineOnly
        ? (options.status ?? defaultListingStatus(options.game ?? 'poe1'))
        : ('any' as const),
    },
    stats: [{ type: 'and' as const, filters: stats }, ...alternatives],
    ...queryFilterGroups(item, filters, game, conditions, baseTypes),
  };

  const tablet = tabletType(item, game);
  const choice = filters.find((row) => row.key === 'base:tablet_type');
  const selectedType = choice?.choices?.find((option) => option.id === choice.choice)?.id;
  const typeFor = (base: string) =>
    resolveType(tablet ? (selectedType ?? tablet) : base, options);
  switch (item.kind) {
    case 'catalogue':
      return {
        query: { ...base, ...catalogueIdentity(item.name, baseTypes) },
        sort: { price: 'asc' },
      };
    case 'currency':
    case 'divinationCard':
      return { query: { ...base, type: item.name }, sort: { price: 'asc' } };

    case 'gem':
      return { query: { ...base, type: item.name }, sort: { price: 'asc' } };

    case 'map':
    case 'equipment': {
      if (item.kind === 'equipment' && isTrialKey(item, options.game ?? 'poe1'))
        return { query: { ...base, type: item.baseType }, sort: { price: 'asc' } };
      if (item.rarity === 'unique' && (rarity === 'unique' || rarity === 'uniquefoil')) {
        const identity = baseTypes?.identity(item.name);
        const named = item.name !== item.baseType;
        const hasBase =
          !!tablet ||
          jewelIds ||
          !item.identified ||
          identity?.type === item.baseType ||
          baseTypes?.isKnown(item.baseType);
        return {
          query: {
            ...base,
            ...(named ? { name: item.name } : {}),
            ...(hasBase ? { type: typeFor(item.baseType) } : {}),
          },
          sort: { price: 'asc' },
        };
      }
      // Viscera names are whole identities: "Greater Smuggler's Hand" must
      // never shrink to the different, cheaper "Smuggler's Hand".
      if (item.rarity === 'normal' && /^Viscera$/i.test(item.itemClass))
        return {
          query: { ...base, ...catalogueIdentity(item.baseType, baseTypes) },
          sort: { price: 'asc' },
        };
      if (waystone && tier) {
        return {
          query: tier.selected
            ? { ...base, type: typeFor('Waystone (Tier ' + tier.min + ')') }
            : base,
          sort: { price: 'asc' },
        };
      }
      const resolved = typeFor(item.baseType);
      // A crafting base and every belt must match the actual type as well as rarity.
      const exactBase = matchBase(item);
      return {
        query: { ...base, ...(exactBase ? { type: resolved } : {}) },
        sort: { price: 'asc' },
        ...(!exactBase && baseTypes?.isKnown(resolved) ? { base: resolved } : {}),
        ...(total ? { total } : {}),
      };
    }

    default: {
      const exhaustive: never = item;
      throw new TradeError(
        'not_searchable',
        `Cannot build a trade search for this item (${JSON.stringify(exhaustive)}).`,
      );
    }
  }
}

/**
 * The rolled defence or damage total to search ahead of the modifiers. One is
 * enough: on the same base type, armour, evasion and energy shield rise
 * together, and the highest damage total includes the others.
 */
function leadingTotal(filters: readonly SelectableFilter[]): string | undefined {
  return filters
    .filter(
      (row) =>
        row.selected && row.kind === 'property' && row.weight > 0 && row.min !== null,
    )
    .sort((a, b) => b.min! - a.min!)[0]?.property;
}

/**
 * Loosens the search by one step, weakest modifier first.
 *
 * A rare or magic item searched on three exact rolls routinely matches
 * nothing — the item is one of a kind, which is the point of it. Rather than
 * report no listings and leave the player to guess which checkbox to clear,
 * the search relaxes itself and asks again.
 *
 * A bound is given up before the filter that carries it: "some fire
 * resistance" still describes the item, while dropping the modifier outright
 * stops describing it at all. Only once a filter has no bound left does it
 * come off, so the search degrades toward a looser description of the same
 * item rather than collapsing to the bare base type. Returns `null` when
 * nothing is left to relax. Filters the last search left out are skipped:
 * loosening those would only repeat it.
 */
export function relaxWeakest(
  filters: readonly SelectableFilter[],
  omitted: readonly string[] = [],
): SelectableFilter[] | null {
  const searched = filters.filter(
    (filter) =>
      filter.selected && filter.relaxable !== false && !omitted.includes(filter.statId),
  );
  const bounded = searched.filter((filter) => filter.min !== null || filter.max !== null);
  const pool = bounded.length > 0 ? bounded : searched;
  if (pool.length === 0) return null;

  let weakest = pool[0] as SelectableFilter;
  for (const filter of pool) {
    if (filter.weight < weakest.weight) weakest = filter;
  }

  const target = weakest;
  const dropBound = bounded.length > 0;
  return filters.map((filter) =>
    filter.key === target.key
      ? dropBound
        ? { ...filter, min: null, max: null }
        : { ...filter, selected: false }
      : filter,
  );
}

/**
 * Item state and selected totals. Totals use `armour_filters`
 * and `weapon_filters` on PoE 1, a single `equipment_filters` on PoE 2.
 */
function matchBase(item: Extract<ParsedItem, { kind: 'equipment' | 'map' }>): boolean {
  if (item.kind === 'map') return false;
  if (item.rarity === 'unique' || item.fractured || /^Belts?$/i.test(item.itemClass))
    return true;
  if (/cluster jewel|flask/i.test(item.baseType)) return false;
  if (
    /^(?:Tablets?|Precursor Tablets?)$/i.test(item.itemClass) ||
    /Tablet$/i.test(item.baseType)
  )
    return true;
  return item.rarity === 'normal' || item.rarity === 'magic';
}
function queryFilterGroups(
  item: ParsedItem,
  filters: readonly SelectableFilter[],
  game: Game,
  conditions: ReturnType<typeof itemConditions>,
  baseTypes: BaseTypeIndex | undefined,
): {
  filters?: Record<string, unknown>;
} {
  const profile = gameProfile(game);
  const groups: Record<string, { filters: Record<string, unknown> }> = {};
  const add = (group: string, values: Record<string, unknown>) => {
    if (Object.keys(values).length === 0) return;
    groups[group] = { filters: { ...groups[group]?.filters, ...values } };
  };
  for (const { id, choice } of conditions) {
    if (id.startsWith('pseudo.')) continue;
    const group =
      id === 'rarity'
        ? 'type_filters'
        : id === 'ultimatum_hint'
          ? 'map_filters'
          : 'misc_filters';
    add(group, { [id]: { option: choice } });
  }
  if (
    (item.kind === 'map' || item.kind === 'equipment') &&
    !matchBase(item) &&
    item.rarity !== 'unique'
  ) {
    add('type_filters', {
      category: {
        option: isWaystone(item, game)
          ? 'map.waystone'
          : tradeCategory(
              game,
              item.itemClass,
              resolveType(item.baseType, { game, baseTypes }),
            ),
      },
    });
  }
  if (item.kind === 'map') {
    const tier = item.mapTier ?? Number(/\(Tier (\d+)\)/i.exec(item.baseType)?.[1] ?? 0);
    if (!tier && item.rarity !== 'unique')
      throw new TradeError(
        'not_searchable',
        'Missing map or waystone tier. Copy the complete item again.',
      );
    if (tier && !filters.some((row) => row.property === 'map_tier'))
      add('map_filters', { map_tier: { min: tier, max: tier } });
  }
  const sockets: Record<string, number> = {};
  // When a waystone search has to drop rewards, the weakest go first.
  const ordered = isWaystone(item, game)
    ? [...filters].sort((a, b) => b.weight - a.weight)
    : filters;
  for (const filter of ordered) {
    if (!filter.selected || filter.kind !== 'property' || filter.property === undefined) {
      continue;
    }
    if (filter.property === 'ultimatum_hint') {
      add('map_filters', { ultimatum_hint: { option: hintOf(item) } });
      continue;
    }
    const bound: { min?: number; max?: number } = {};
    if (filter.min !== null) bound.min = filter.min;
    if (filter.exact && filter.min !== null) bound.max = filter.min;
    else if (filter.max !== null) bound.max = filter.max;
    if (Object.keys(bound).length === 0) continue;

    const property = filter.property;
    switch (property) {
      case 'ilvl_max':
      case 'quality_max':
      case 'ilvl':
      case 'quality': {
        const group = game === 'poe2' ? 'type_filters' : 'misc_filters';
        const name = property.replace(/_max$/, '');
        const previous = groups[group]?.filters[name] as
          { min?: number; max?: number } | undefined;
        const limits = {
          ...previous,
          ...(property.endsWith('_max') ? { max: bound.min } : bound),
        };
        if (
          limits.min !== undefined &&
          limits.max !== undefined &&
          limits.min > limits.max
        )
          throw new TradeError(
            'not_searchable',
            (name === 'ilvl' ? 'Item level' : 'Quality') +
              ' minimum exceeds the maximum. Lower the minimum or untick the maximum.',
          );
        add(group, { [name]: limits });
        break;
      }
      case 'map_magic_monsters':
      case 'map_rare_monsters':
      case 'map_revives':
        if (game === 'poe2') add('map_filters', { [property]: bound });
        break;
      case 'map_iiq':
        if (game === 'poe1') add('map_filters', { [property]: bound });
        break;
      case 'map_packsize':
      case 'map_bonus':
      case 'map_iir':
        add('map_filters', { [property]: bound });
        break;
      case 'area_level':
      case 'trials': {
        const group = game === 'poe1' ? 'map_filters' : 'misc_filters';
        const limits: typeof bound | null =
          property === 'trials' ? trialAreas(item, bound.min!) : bound;
        if (!limits)
          throw new TradeError('not_searchable', 'No trial key has that many trials.');
        const other = groups[group]?.filters.area_level as typeof bound | undefined;
        const min = Math.max(limits.min ?? 0, other?.min ?? 0);
        const max = Math.min(limits.max ?? Infinity, other?.max ?? Infinity);
        if (min > max)
          throw new TradeError(
            'not_searchable',
            'That area level has a different number of trials. Untick one of them.',
          );
        add(group, {
          area_level: { ...(min ? { min } : {}), ...(max < Infinity ? { max } : {}) },
        });
        break;
      }
      case 'sanctum_gold':
        if (game === 'poe2') add('misc_filters', { [property]: bound });
        break;
      case 'unidentified_tier':
      case 'stack_size':
        add('misc_filters', { [property]: bound });
        break;
      case 'base_defence_percentile':
        if (game === 'poe1') add('armour_filters', { [property]: bound });
        break;
      case 'r':
      case 'g':
      case 'b':
      case 'w':
        if (filter.min !== null) sockets[property] = filter.min;
        break;
      case 'sockets':
        Object.assign(sockets, bound);
        break;
      case 'links':
        if (game === 'poe1') add('socket_filters', { [property]: bound });
        break;
      case 'spirit':
      case 'total_augment_sockets':
        if (game === 'poe2') add('equipment_filters', { [property]: bound });
        break;
      case 'gem_sockets':
        if (game === 'poe2') add('misc_filters', { [property]: bound });
        break;
      case 'gem_level':
        add('misc_filters', { [property]: bound });
        break;
      case 'map_tier':
        add('map_filters', { [property]: bound });
        break;
      default:
        add(
          ARMOUR_PROPERTIES.has(property)
            ? profile.armourFilterGroup
            : profile.weaponFilterGroup,
          { [property]: bound },
        );
    }
  }

  if (game === 'poe1' && Object.keys(sockets).length) add('socket_filters', { sockets });
  return Object.keys(groups).length > 0 ? { filters: groups } : {};
}

const ARMOUR_PROPERTIES = new Set<PropertyFilterId>(['ar', 'ev', 'es', 'ward', 'block']);
