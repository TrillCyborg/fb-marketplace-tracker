import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readSnapshotCache, writeSnapshotCache } from '../lib/cache.js';
import {
  buildForcedStaleSnapshot,
  pollFromHtml,
  pollMarketplace,
} from '../lib/poll.js';
import { buildSnapshot } from '../lib/snapshot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(__dirname, 'fixtures');

async function tempCacheDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'fb-marketplace-cache-'));
}

async function readFixture(name) {
  return fs.readFile(path.join(fixturesDir, name), 'utf8');
}

test('cache writes are atomic and readable', async () => {
  const dir = await tempCacheDir();
  const cachePath = path.join(dir, 'snapshot-cache.json');
  const snapshot = buildSnapshot({
    status: 'ok',
    listings: [
      {
        id: '1',
        title: 'Test',
        price: '$1',
        status: 'active',
        url: 'https://example.com/1',
        unreadThreads: 0,
      },
    ],
  });

  await writeSnapshotCache(cachePath, snapshot);
  const cached = await readSnapshotCache(cachePath);
  assert.deepEqual(cached, snapshot);
});

test('pollFromHtml caches successful snapshots', async () => {
  const dir = await tempCacheDir();
  const cachePath = path.join(dir, 'snapshot-cache.json');
  const html = await readFixture('active-and-sold.html');

  const snapshot = await pollFromHtml(html, { cachePath });
  assert.equal(snapshot.status, 'ok');
  assert.equal(snapshot.listings.length, 2);

  const cached = await readSnapshotCache(cachePath);
  assert.equal(cached?.status, 'ok');
  assert.equal(cached?.listings.length, 2);
});

test('stale fallback serves last-good listings on recoverable failure', async () => {
  const cached = buildSnapshot({
    status: 'ok',
    fetchedAt: '2026-07-10T10:00:00.000Z',
    listings: [
      {
        id: 'cached-1',
        title: 'Cached Listing',
        price: '$20',
        status: 'active',
        url: 'https://example.com/cached',
        unreadThreads: 1,
      },
    ],
  });

  const stale = buildForcedStaleSnapshot({
    cached,
    error: 'network_unreachable',
    warnings: ['poll_failed'],
  });

  assert.equal(stale.status, 'stale');
  assert.equal(stale.listings.length, 1);
  assert.equal(stale.listings[0].title, 'Cached Listing');
  assert.equal(stale.fetchedAt, cached.fetchedAt);
  assert.equal(stale.error, 'network_unreachable');
});

test('stale fallback preserves a successful empty snapshot', () => {
  const cached = buildSnapshot({
    status: 'ok',
    fetchedAt: '2026-07-10T10:05:00.000Z',
    listings: [],
  });

  const stale = buildForcedStaleSnapshot({
    cached,
    error: 'network_unreachable',
  });

  assert.equal(stale.status, 'stale');
  assert.deepEqual(stale.listings, []);
  assert.equal(stale.fetchedAt, cached.fetchedAt);
});

test('pollMarketplace returns auth_required without touching cache', async () => {
  const dir = await tempCacheDir();
  const cachePath = path.join(dir, 'snapshot-cache.json');
  const good = buildSnapshot({
    status: 'ok',
    listings: [
      {
        id: 'keep',
        title: 'Keep Me',
        price: '$5',
        status: 'active',
        url: 'https://example.com/keep',
        unreadThreads: 0,
      },
    ],
  });
  await writeSnapshotCache(cachePath, good);

  const snapshot = await pollMarketplace({
    cachePath,
    fetchPage: async () => ({
      url: 'https://www.facebook.com/login/?next=/marketplace',
      html: await readFixture('auth-login.html'),
    }),
  });

  assert.equal(snapshot.status, 'auth_required');
  assert.deepEqual(snapshot.listings, []);

  const cached = await readSnapshotCache(cachePath);
  assert.equal(cached?.listings[0]?.title, 'Keep Me');
});

test('Facebook redirect loops enter the sign-in state instead of scraper error', async () => {
  const snapshot = await pollMarketplace({
    cachePath: path.join(await tempCacheDir(), 'snapshot-cache.json'),
    fetchPage: async () => {
      throw new Error(
        'page.goto: net::ERR_TOO_MANY_REDIRECTS at https://www.facebook.com/marketplace/you/selling/',
      );
    },
  });

  assert.equal(snapshot.status, 'auth_required');
  assert.equal(snapshot.error, 'facebook_authentication_required');
  assert.ok(snapshot.warnings.includes('facebook_redirect_loop'));
});

test('malformed poll falls back to stale cache when available', async () => {
  const dir = await tempCacheDir();
  const cachePath = path.join(dir, 'snapshot-cache.json');
  const cached = buildSnapshot({
    status: 'ok',
    fetchedAt: '2026-07-10T11:00:00.000Z',
    listings: [
      {
        id: 'stale-1',
        title: 'Stale Listing',
        price: '$30',
        status: 'active',
        url: 'https://example.com/stale',
        unreadThreads: 2,
      },
    ],
  });
  await writeSnapshotCache(cachePath, cached);

  const snapshot = await pollFromHtml(await readFixture('malformed.html'), {
    cachePath,
    cached,
  });

  assert.equal(snapshot.status, 'stale');
  assert.equal(snapshot.listings[0].title, 'Stale Listing');
  assert.ok(snapshot.warnings.includes('served_from_cache'));
});
