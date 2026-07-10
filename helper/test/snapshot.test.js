import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSnapshot,
  computeTotalUnreadThreads,
  serializeSnapshot,
  SNAPSHOT_VERSION,
} from '../lib/snapshot.js';

test('marketplace-snapshot-v1 shape includes required fields', () => {
  const snapshot = buildSnapshot({
    status: 'ok',
    listings: [
      {
        id: '1',
        title: 'Chair',
        price: '$10',
        status: 'active',
        url: 'https://example.com/1',
        unreadThreads: 0,
      },
      {
        id: '2',
        title: 'Table',
        price: '$20',
        status: 'active',
        url: 'https://example.com/2',
        unreadThreads: null,
      },
    ],
    warnings: ['duplicate_active_title_ambiguity'],
    error: null,
  });

  assert.equal(snapshot.version, SNAPSHOT_VERSION);
  assert.equal(snapshot.status, 'ok');
  assert.ok(snapshot.fetchedAt);
  assert.equal(snapshot.totalUnreadThreads, null);
  assert.equal(snapshot.listings.length, 2);
  assert.deepEqual(snapshot.warnings, ['duplicate_active_title_ambiguity']);
  assert.equal(snapshot.error, null);

  const serialized = serializeSnapshot(snapshot);
  const parsed = JSON.parse(serialized);
  assert.equal(parsed.version, 1);
  assert.ok(Array.isArray(parsed.listings));
});

test('total unread sums only when every active listing is known', () => {
  const known = computeTotalUnreadThreads([
    {
      id: '1',
      title: 'A',
      price: '$1',
      status: 'active',
      url: 'https://example.com/a',
      unreadThreads: 2,
    },
    {
      id: '2',
      title: 'B',
      price: '$2',
      status: 'active',
      url: 'https://example.com/b',
      unreadThreads: 1,
    },
  ]);
  assert.equal(known, 3);

  const unknown = computeTotalUnreadThreads([
    {
      id: '1',
      title: 'A',
      price: '$1',
      status: 'active',
      url: 'https://example.com/a',
      unreadThreads: 2,
    },
    {
      id: '2',
      title: 'B',
      price: '$2',
      status: 'active',
      url: 'https://example.com/b',
      unreadThreads: null,
    },
  ]);
  assert.equal(unknown, null);
});
