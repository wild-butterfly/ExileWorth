import { describe, expect, it } from 'vitest';
import {
  AUTOMATIC_INTERVAL_MS,
  checkForUpdate,
  compareVersions,
  formatVersion,
  isNewer,
  parseVersion,
  releaseVersion,
  selectLatestRelease,
  type FetchResponse,
  type GitHubRelease,
  type UpdateCache,
  type UpdateFetch,
} from '../src';
import published from './fixtures/releases.json';

const releases = published as GitHubRelease[];

describe('version comparison', () => {
  it('parses the forms the apps and tags use', () => {
    expect(parseVersion('0.1.28')).toEqual([0, 1, 28]);
    expect(parseVersion('v0.1.28')).toEqual([0, 1, 28]);
    expect(parseVersion('0.1.28.0')).toEqual([0, 1, 28, 0]);
    expect(parseVersion('0.1.28+4f2a9c1')).toEqual([0, 1, 28]);
    expect(parseVersion(' 1.0 ')).toEqual([1, 0]);
  });

  it('rejects anything that is not a dotted number', () => {
    for (const text of ['', 'v', '0.1.x', '0.1.28-beta', 'latest', '1.2.3.4.5', '-1.0'])
      expect(parseVersion(text)).toBeNull();
  });

  it('compares numerically, not as text', () => {
    expect(compareVersions([0, 1, 10], [0, 1, 9])).toBe(1);
    expect(compareVersions([0, 1, 9], [0, 1, 10])).toBe(-1);
    expect(compareVersions([0, 2, 0], [0, 1, 99])).toBe(1);
    expect(compareVersions([1, 0, 0], [0, 99, 99])).toBe(1);
  });

  it('treats missing parts as zero', () => {
    expect(compareVersions([0, 1, 28], [0, 1, 28, 0])).toBe(0);
    expect(compareVersions([0, 1, 28, 1], [0, 1, 28])).toBe(1);
  });

  it('only calls a parseable, higher version newer', () => {
    expect(isNewer('0.1.29', '0.1.28')).toBe(true);
    expect(isNewer('0.1.28', '0.1.28.0')).toBe(false);
    expect(isNewer('0.1.27', '0.1.28')).toBe(false);
    expect(isNewer('garbage', '0.1.28')).toBe(false);
    expect(isNewer('0.1.29', 'unknown')).toBe(false);
  });

  it('formats four-part Windows versions like the tags', () => {
    expect(formatVersion([0, 1, 28, 0])).toBe('0.1.28');
    expect(formatVersion([0, 1, 28, 2])).toBe('0.1.28.2');
    expect(formatVersion([1, 0])).toBe('1.0');
  });
});

describe('release tags', () => {
  it('reads each platform from its own tag style only', () => {
    expect(releaseVersion('v0.1.28', 'windows')).toBe('0.1.28');
    expect(releaseVersion('v0.1.28', 'macos')).toBeNull();
    expect(releaseVersion('v0.1.15-macos', 'macos')).toBe('0.1.15');
    expect(releaseVersion('v0.1.15-macos', 'windows')).toBeNull();
    expect(releaseVersion('v0.1.15-macos-beta', 'macos')).toBeNull();
    expect(releaseVersion('0.1.28', 'windows')).toBeNull();
  });
});

describe('release selection', () => {
  it('picks the newest Windows release from the published list', () => {
    const latest = selectLatestRelease(releases, 'windows');
    expect(latest).toMatchObject({
      platform: 'windows',
      version: '0.1.28',
      tag: 'v0.1.28',
      download: {
        name: 'ExileWorth-0.1.28-Windows-x64.zip',
        url: 'https://github.com/wild-butterfly/ExileWorth/releases/download/v0.1.28/ExileWorth-0.1.28-Windows-x64.zip',
      },
    });
    expect(latest?.download.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('picks the newest Mac release even though Windows releases are newer and higher', () => {
    expect(selectLatestRelease(releases, 'macos')).toMatchObject({
      platform: 'macos',
      version: '0.1.15',
      tag: 'v0.1.15-macos',
      download: { name: 'ExileWorth-0.1.15-macOS.zip' },
    });
  });

  const release = (tag: string, asset: string, extra: Partial<GitHubRelease> = {}) =>
    ({
      tag_name: tag,
      html_url: `https://github.com/wild-butterfly/ExileWorth/releases/tag/${tag}`,
      assets: [
        {
          name: asset,
          browser_download_url: `https://github.com/wild-butterfly/ExileWorth/releases/download/${tag}/${asset}`,
          size: 1000,
          digest: `sha256:${'A'.repeat(64)}`,
        },
      ],
      ...extra,
    }) satisfies GitHubRelease;

  it('orders by version, not by list position', () => {
    const list = [
      release('v0.1.9', 'ExileWorth-0.1.9-Windows-x64.zip'),
      release('v0.1.10', 'ExileWorth-0.1.10-Windows-x64.zip'),
      release('v0.1.8', 'ExileWorth-0.1.8-Windows-x64.zip'),
    ];
    expect(selectLatestRelease(list, 'windows')?.version).toBe('0.1.10');
  });

  it('skips drafts, pre-releases and releases without this platform’s ZIP', () => {
    const list = [
      release('v0.2.0', 'ExileWorth-0.2.0-Windows-x64.zip', { draft: true }),
      release('v0.1.40', 'ExileWorth-0.1.40-Windows-x64.zip', { prerelease: true }),
      release('v0.1.39', 'ExileWorth-0.1.39-macOS.zip'),
      release('v0.1.38', 'ExileWorth-0.1.37-Windows-x64.zip'),
      release('v0.1.36', 'ExileWorth-0.1.36-Windows-x64.zip'),
    ];
    expect(selectLatestRelease(list, 'windows')?.version).toBe('0.1.36');
  });

  it('never offers a download from outside this repository', () => {
    const elsewhere = release('v0.9.0', 'ExileWorth-0.9.0-Windows-x64.zip');
    elsewhere.assets[0]!.browser_download_url =
      'https://example.com/ExileWorth-0.9.0-Windows-x64.zip';
    expect(selectLatestRelease([elsewhere], 'windows')).toBeNull();
  });

  it('keeps the digest only when it is a SHA-256', () => {
    const lower = selectLatestRelease(
      [release('v0.1.30', 'ExileWorth-0.1.30-Windows-x64.zip')],
      'windows',
    );
    expect(lower?.download.sha256).toBe('a'.repeat(64));
    const none = release('v0.1.30', 'ExileWorth-0.1.30-Windows-x64.zip');
    none.assets[0]!.digest = 'md5:abc';
    expect(selectLatestRelease([none], 'windows')?.download.sha256).toBeNull();
  });

  it('returns null when the platform has no release', () => {
    expect(
      selectLatestRelease(
        [release('v0.1.28', 'ExileWorth-0.1.28-Windows-x64.zip')],
        'macos',
      ),
    ).toBeNull();
  });
});

describe('update check', () => {
  const now = Date.UTC(2026, 11, 11, 12);

  function respond(
    status: number,
    body: unknown = releases,
    headers: Record<string, string> = {},
  ): FetchResponse {
    return {
      status,
      headers: { get: (name) => headers[name.toLowerCase()] ?? null },
      json: async () => body,
    };
  }

  function fetcher(...replies: (FetchResponse | Error)[]) {
    const calls: Record<string, string>[] = [];
    const fetch: UpdateFetch = async (_url, init) => {
      calls.push(init.headers);
      const reply = replies.shift();
      if (!reply) throw new Error('unexpected request');
      if (reply instanceof Error) throw reply;
      return reply;
    };
    return { fetch, calls };
  }

  const base = { platform: 'windows' as const, userAgent: 'ExileWorth/test', now };

  it('reports a newer Windows release and remembers the ETag', async () => {
    const { fetch, calls } = fetcher(respond(200, releases, { etag: '"abc"' }));
    const { status, cache } = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch,
    });
    expect(status).toMatchObject({
      updateAvailable: true,
      problem: null,
      fromCache: false,
      checkedAt: now,
      latest: { version: '0.1.28' },
    });
    expect(calls[0]?.['User-Agent']).toBe('ExileWorth/test');
    expect(calls[0]?.['If-None-Match']).toBeUndefined();
    expect(cache).toMatchObject({ etag: '"abc"', checkedAt: now, platform: 'windows' });
  });

  it('says nothing is new on the latest version', async () => {
    const { fetch } = fetcher(respond(200));
    const { status } = await checkForUpdate({
      ...base,
      currentVersion: '0.1.28.0',
      fetch,
    });
    expect(status.updateAvailable).toBe(false);
    expect(status.latest?.version).toBe('0.1.28');
  });

  it('does not offer the Mac app a Windows version', async () => {
    const { fetch } = fetcher(respond(200));
    const { status } = await checkForUpdate({
      ...base,
      platform: 'macos',
      currentVersion: '0.1.15',
      fetch,
    });
    expect(status.updateAvailable).toBe(false);
    expect(status.latest?.tag).toBe('v0.1.15-macos');
  });

  it('does not ask GitHub again within the automatic interval', async () => {
    const first = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch: fetcher(respond(200)).fetch,
    });
    const { fetch, calls } = fetcher();
    const { status } = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch,
      cache: first.cache,
      now: now + AUTOMATIC_INTERVAL_MS - 1,
    });
    expect(calls).toHaveLength(0);
    expect(status).toMatchObject({ fromCache: true, updateAvailable: true });
  });

  it('asks again on a manual check and sends the ETag', async () => {
    const first = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch: fetcher(respond(200, releases, { etag: '"abc"' })).fetch,
    });
    const { fetch, calls } = fetcher(respond(304));
    const { status, cache } = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch,
      manual: true,
      cache: first.cache,
      now: now + 5 * 60 * 1000,
    });
    expect(calls[0]?.['If-None-Match']).toBe('"abc"');
    expect(status).toMatchObject({ updateAvailable: true, fromCache: false });
    expect(cache.checkedAt).toBe(now + 5 * 60 * 1000);
  });

  it('works offline: keeps the last result and backs off', async () => {
    const saved: UpdateCache = {
      platform: 'windows',
      checkedAt: now - AUTOMATIC_INTERVAL_MS * 2,
      latest: (
        await checkForUpdate({
          ...base,
          currentVersion: '0.1.26',
          fetch: fetcher(respond(200)).fetch,
        })
      ).cache.latest!,
    };
    const offline = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch: fetcher(new TypeError('fetch failed')).fetch,
      cache: saved,
    });
    expect(offline.status).toMatchObject({ problem: 'offline', updateAvailable: true });
    expect(offline.cache.failures).toBe(1);
    expect(offline.cache.retryAt).toBe(now + 15 * 60 * 1000);

    // Within the back-off, even a manual check makes no request.
    const { fetch, calls } = fetcher();
    const waiting = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch,
      manual: true,
      cache: offline.cache,
      now: now + 60 * 1000,
    });
    expect(calls).toHaveLength(0);
    expect(waiting.status.fromCache).toBe(true);

    // A second failure waits twice as long.
    const again = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch: fetcher(new TypeError('fetch failed')).fetch,
      cache: offline.cache,
      now: now + 16 * 60 * 1000,
    });
    expect(again.cache.retryAt).toBe(now + 16 * 60 * 1000 + 30 * 60 * 1000);
  });

  it('waits until GitHub’s rate limit resets', async () => {
    const reset = Math.floor(now / 1000) + 1800;
    const { status, cache } = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch: fetcher(
        respond(
          403,
          {},
          { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) },
        ),
      ).fetch,
    });
    expect(status.problem).toBe('rate-limited');
    expect(cache.retryAt).toBe(reset * 1000);

    const retry = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch: fetcher(respond(429, {}, { 'retry-after': '120' })).fetch,
    });
    expect(retry.cache.retryAt).toBe(now + 120_000);
  });

  it('treats a server error or a malformed reply as unavailable', async () => {
    const server = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch: fetcher(respond(502)).fetch,
    });
    expect(server.status).toMatchObject({ problem: 'unavailable', latest: null });
    const malformed = await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch: fetcher(respond(200, { message: 'nope' })).fetch,
    });
    expect(malformed.status.problem).toBe('unavailable');
  });

  it('ignores a cache saved by the other platform', async () => {
    const { fetch, calls } = fetcher(respond(200));
    await checkForUpdate({
      ...base,
      currentVersion: '0.1.26',
      fetch,
      cache: { platform: 'macos', checkedAt: now, etag: '"mac"', latest: null },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.['If-None-Match']).toBeUndefined();
  });
});
