import type { StatMatch } from './stats';

// Shared affix themes break ties without allowing a weak combination to
// displace top-tier rolls. Count each partner once, even with overlapping tags.
const themes = [
  /critical/i,
  /spell|cast speed/i,
  /attack|melee/i,
  /projectile|bow/i,
  /minion/i,
  /fire|ignit/i,
  /cold|freez|chill/i,
  /lightning|shock/i,
  /chaos|poison/i,
  /physical|bleed/i,
  /energy shield/i,
  /passive skills in radius/i,
];

export function rankJewelPairs(rows: { label: string; weight: number }[]) {
  const ranked = rows.filter((row) => row.weight > 0);
  for (const row of ranked) {
    const partners = ranked.filter(
      (other) =>
        other !== row &&
        themes.some((pattern) => pattern.test(row.label) && pattern.test(other.label)),
    );
    row.weight += Math.min(2, partners.length) * 12;
  }
}

export function jewelVariant(name: string, text: string, match: StatMatch) {
  const seed =
    /^Timeless Jewel$/i.test(name) &&
    match.option !== undefined &&
    match.values.length === 1;
  const skill = match.option !== undefined && /to Level of all .* Skills$/i.test(text);
  const passive = /^(?:Small|Notable) Passive Skills in Radius also grant /i.test(text);
  return { seed, exact: seed || skill, required: match.option !== undefined || passive };
}

const expected: Record<string, RegExp> = {
  'From Nothing': /^Passives in Radius of /i,
  'Heroic Tragedy': /^Remembrancing /i,
  'Undying Hate': /^Glorifying /i,
  Megalomaniac: /^Allocates /i,
  'Controlled Metamorphosis': /^Only affects Passives /i,
  'Prism of Belief': /to Level of all .* Skills$/i,
  'Against the Darkness': /^(Small|Notable) Passive Skills in Radius also grant /i,
};

export function missingVariant(
  name: string,
  rows: readonly { label: string; option?: number }[],
) {
  const pattern = Object.hasOwn(expected, name) ? expected[name] : undefined;
  return (
    pattern &&
    !rows.some(
      (row) =>
        pattern.test(row.label) &&
        (name === 'Against the Darkness' || row.option !== undefined),
    )
  );
}
