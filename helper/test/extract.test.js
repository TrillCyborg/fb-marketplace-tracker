import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { isAuthRedirectUrl, htmlIndicatesAuthRequired } from '../lib/auth.js';
import { extractListingsFromHtml } from '../lib/extract.js';
import { buildSnapshot, filterActiveListings } from '../lib/snapshot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(__dirname, 'fixtures');

async function readFixture(name) {
  return fs.readFile(path.join(fixturesDir, name), 'utf8');
}

test('filters active listings and excludes sold rows', async () => {
  const html = await readFixture('active-and-sold.html');
  const { listings } = extractListingsFromHtml(html);
  const active = filterActiveListings(listings);

  assert.equal(listings.length, 3);
  assert.equal(active.length, 2);
  assert.ok(active.every((listing) => listing.status === 'active'));
  assert.ok(!active.some((listing) => listing.title === 'Old Chair'));
});

test('unread, read, and unknown rows fail closed on unread ambiguity', async () => {
  const html = await readFixture('unread-read-unknown.html');
  const snapshot = buildSnapshot({
    status: 'ok',
    listings: extractListingsFromHtml(html).listings,
  });

  const unread = snapshot.listings.find((listing) => listing.id === 'unread-1');
  const read = snapshot.listings.find((listing) => listing.id === 'read-1');
  const unknown = snapshot.listings.find((listing) => listing.id === 'unknown-1');

  assert.equal(unread?.unreadThreads, 3);
  assert.equal(read?.unreadThreads, 0);
  assert.equal(unknown?.unreadThreads, null);
  assert.equal(snapshot.totalUnreadThreads, null);
});

test('duplicate active titles force unknown unread counts', async () => {
  const html = await readFixture('duplicate-titles.html');
  const { listings, warnings } = extractListingsFromHtml(html);
  const snapshot = buildSnapshot({ status: 'ok', listings, warnings });

  const dupA = snapshot.listings.find((listing) => listing.id === 'dup-a');
  const dupB = snapshot.listings.find((listing) => listing.id === 'dup-b');
  const unique = snapshot.listings.find((listing) => listing.id === 'unique-1');

  assert.ok(warnings.includes('duplicate_active_title_ambiguity'));
  assert.equal(dupA?.unreadThreads, null);
  assert.equal(dupB?.unreadThreads, null);
  assert.equal(unique?.unreadThreads, 0);
  assert.equal(snapshot.totalUnreadThreads, null);
});

test('auth redirect and login markup are detected', async () => {
  assert.equal(
    isAuthRedirectUrl('https://www.facebook.com/login/?next=/marketplace'),
    true,
  );
  assert.equal(
    isAuthRedirectUrl('https://www.facebook.com/marketplace/you/selling'),
    false,
  );

  const html = await readFixture('auth-login.html');
  assert.equal(htmlIndicatesAuthRequired(html), true);
});

test('malformed markup returns warnings without throwing', async () => {
  const html = await readFixture('malformed.html');
  const { listings, warnings } = extractListingsFromHtml(html);

  assert.deepEqual(listings, []);
  assert.ok(warnings.includes('no_listing_nodes'));
});
