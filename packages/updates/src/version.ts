/**
 * ExileWorth versions are plain dotted numbers ("0.1.28"). Windows reports
 * four parts ("0.1.28.0") and .NET may append build metadata ("+abc123"), and
 * release tags carry a leading "v" and, for the Mac, a "-macos" suffix that
 * {@link releaseVersion} strips first.
 */
export type Version = readonly number[];

const VERSION = /^v?(\d{1,9}(?:\.\d{1,9}){0,3})$/;

/** Parses "0.1.28", "v0.1.28", "0.1.28.0" or "0.1.28+build"; null for anything else. */
export function parseVersion(text: string): Version | null {
  const match = VERSION.exec(text.trim().split('+')[0] ?? '');
  return match?.[1] ? match[1].split('.').map(Number) : null;
}

/**
 * Negative when a is older than b, positive when newer, 0 when equal.
 * Missing parts count as zero, so "0.1.28" equals "0.1.28.0".
 */
export function compareVersions(a: Version, b: Version): number {
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

/** True when `candidate` is a newer version than `current`. Unparseable input is never newer. */
export function isNewer(candidate: string, current: string): boolean {
  const next = parseVersion(candidate),
    installed = parseVersion(current);
  return next !== null && installed !== null && compareVersions(next, installed) > 0;
}

/** "0.1.28.0" → "0.1.28": drops trailing zero parts beyond the third. */
export function formatVersion(version: Version): string {
  const parts = [...version];
  while (parts.length > 3 && parts[parts.length - 1] === 0) parts.pop();
  return parts.join('.');
}
