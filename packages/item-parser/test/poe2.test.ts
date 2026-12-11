import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseItemText } from '../src';

/**
 * Path of Exile 2 clipboard copies. They follow the PoE 1 layout but print
 * requirements on one "Requires:" line, call critical strikes "Critical Hit",
 * list each elemental damage type on its own line, use "Waystone Tier", and
 * mark augment (rune) and desecrated modifiers.
 */
function parseOk(name: string) {
  const result = parseItemText(readFileSync(join(__dirname, 'fixtures', name), 'utf8'));
  if (!result.ok) throw new Error(`${name}: ${result.code} ${result.message}`);
  return result.item;
}

describe('parseItemText — Path of Exile 2', () => {
  it('parses a rare ring with the one-line requirement and typed modifiers', () => {
    const item = parseOk('poe2-rare-ring.txt');
    expect(item).toMatchObject({
      kind: 'equipment',
      itemClass: 'Rings',
      rarity: 'rare',
      name: 'Vortex Loop',
      baseType: 'Sapphire Ring',
      itemLevel: 79,
      requirements: { level: 52 },
    });
    if (item.kind !== 'equipment') throw new Error('expected equipment');
    expect(item.modifiers).toEqual([
      { text: '+25% to Cold Resistance', type: 'implicit' },
      { text: '+152 to Accuracy Rating', type: 'explicit' },
      { text: '+34 to maximum Life', type: 'explicit' },
      { text: '+12% to Fire Resistance', type: 'explicit' },
      { text: '-5% to Lightning Resistance', type: 'explicit' },
      { text: '+18% to Chaos Resistance', type: 'desecrated' },
    ]);
  });

  it('reads weapon totals, summing separate elemental damage lines', () => {
    const item = parseOk('poe2-rare-spear.txt');
    if (item.kind !== 'equipment') throw new Error('expected equipment');
    expect(item.quality).toBe(20);
    expect(item.requirements).toEqual({ level: 45, str: 54, dex: 54 });
    expect(item.properties).toEqual({
      attacksPerSecond: 1.6,
      criticalChance: 6.5,
      // (45 + 84) / 2 × 1.6
      physicalDps: 103.2,
      // ((10 + 16) / 2 + (4 + 8) / 2) × 1.6
      elementalDps: 30.4,
      totalDps: 133.6,
    });
    expect(item.modifiers[0]).toEqual({
      text: '10% increased Attack Speed',
      type: 'rune',
    });
    expect(item.modifiers.map((modifier) => modifier.text)).toContain(
      '+3 to Level of all Melee Skills',
    );
    // "Grants Skill" and the weapon-type line are item properties, not mods.
    expect(item.modifiers.map((modifier) => modifier.text)).not.toContain('Spear');
    expect(item.unknownLines).toContain('Grants Skill: Spear Throw');
  });

  it('parses armour with a rune socket modifier', () => {
    const item = parseOk('poe2-body-armour-rune.txt');
    if (item.kind !== 'equipment') throw new Error('expected equipment');
    expect(item.properties).toEqual({ evasion: 245 });
    expect(item.requirements).toEqual({ level: 33, dex: 25 });
    expect(item.modifiers).toContainEqual({
      text: '+12% to Fire Resistance',
      type: 'rune',
    });
    expect(item.modifiers).toContainEqual({ text: '+38 to Spirit', type: 'explicit' });
  });

  it('treats waystones as maps with a tier', () => {
    const item = parseOk('poe2-waystone-rare.txt');
    expect(item).toMatchObject({
      kind: 'map',
      itemClass: 'Waystones',
      rarity: 'rare',
      name: 'Mysterious Haven',
      baseType: 'Waystone (Tier 15)',
      mapTier: 15,
      corrupted: true,
    });
  });

  it('parses stackable currency and gems', () => {
    expect(parseOk('poe2-currency-divine.txt')).toMatchObject({
      kind: 'currency',
      name: 'Divine Orb',
      stackSize: { current: 3, max: 20 },
    });
    expect(parseOk('poe2-gem-spark.txt')).toMatchObject({
      kind: 'gem',
      name: 'Spark',
      level: 19,
      quality: 20,
      requirements: { level: 86, int: 180 },
    });
  });
});
