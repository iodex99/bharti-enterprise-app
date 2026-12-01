import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * How the office PC finds out about a new release (2026-12-01).
 *
 * The PC asks GitHub anonymously, and GitHub allows 60 API calls per hour per IP —
 * shared by everyone behind the same ISP address. Two rules keep updates flowing:
 *  - at most one GitHub call per minute, however many screens ask;
 *  - when the API refuses, the plain web redirect (no API limit) finds the release.
 */

type Service = typeof import('../../src/services/update.service');
let svc: Service;
let calls: string[];

function mockFetch(api: () => Response, web: () => Response) {
  calls = [];
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url);
    return url.startsWith('https://api.github.com/') ? api() : web();
  });
}

const apiRelease = () =>
  new Response(
    JSON.stringify({
      tag_name: 'v1.0.40',
      body: 'notes',
      assets: [
        {
          name: 'bharti-app-v1.0.40.zip',
          browser_download_url: 'https://example.test/bharti-app-v1.0.40.zip',
        },
        { name: 'checksums.txt', browser_download_url: 'https://example.test/checksums.txt' },
      ],
    }),
    { status: 200 },
  );
const rateLimited = () => new Response('{"message":"API rate limit exceeded"}', { status: 403 });
const webRedirect = () =>
  new Response(null, {
    status: 302,
    headers: { location: 'https://github.com/iodex99/bharti-releases/releases/tag/v1.0.41' },
  });

beforeEach(async () => {
  vi.resetModules();
  delete process.env.UPDATE_FEED_URL;
  svc = await import('../../src/services/update.service');
});
afterEach(() => vi.unstubAllGlobals());

describe('update check', () => {
  it('uses the GitHub API when it answers', async () => {
    mockFetch(apiRelease, webRedirect);
    const status = await svc.checkForUpdate();
    expect(status.latest).toBe('v1.0.40');
    expect(calls.every((u) => u.startsWith('https://api.github.com/'))).toBe(true);
  });

  it('falls back to the web redirect when the API is rate-limited', async () => {
    mockFetch(rateLimited, webRedirect);
    const status = await svc.checkForUpdate();
    expect(status.latest).toBe('v1.0.41');
    expect(
      calls.some((u) => u.endsWith('/releases/latest') && u.startsWith('https://github.com/')),
    ).toBe(true);
  });

  it('asks GitHub at most once a minute, however many screens poll', async () => {
    mockFetch(apiRelease, webRedirect);
    for (let i = 0; i < 10; i++) await svc.checkForUpdate();
    expect(calls).toHaveLength(1);
    svc.resetUpdateCheckThrottleForTest();
    await svc.checkForUpdate();
    expect(calls).toHaveLength(2);
  });

  it('stays quiet (no banner, no crash) when GitHub is unreachable', async () => {
    mockFetch(
      () => {
        throw new Error('offline');
      },
      () => {
        throw new Error('offline');
      },
    );
    const status = await svc.checkForUpdate();
    expect(status.latest).toBeNull();
    expect(status.updateAvailable).toBe(false);
  });
});
