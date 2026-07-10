import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeListingsWithThreads, normalizeTitle } from '../lib/live.js';

const listing = (id, title) => ({
  id,
  title,
  price: '$10',
  status: 'active',
  url: '',
  unreadThreads: null,
});

test('joins unread selling threads by normalized listing title', () => {
  const result = mergeListingsWithThreads(
    [listing('1', 'Coffee  Table'), listing('2', 'Futon')],
    [
      { listingId: '', listingTitle: 'coffee table', unread: true },
      { listingId: '', listingTitle: 'Coffee Table', unread: false },
    ],
    true,
  );
  assert.equal(result.listings[0].unreadThreads, 1);
  assert.equal(result.listings[1].unreadThreads, 0);
  assert.equal(normalizeTitle(' Coffee   Table '), 'coffee table');
});

test('unknown thread state fails the affected listing closed', () => {
  const result = mergeListingsWithThreads(
    [listing('1', 'Futon')],
    [{ listingId: '', listingTitle: 'Futon', unread: null }],
    true,
  );
  assert.equal(result.listings[0].unreadThreads, null);
});

test('unreliable inbox and duplicate titles never produce false zeroes', () => {
  const unreliable = mergeListingsWithThreads([listing('1', 'Desk')], [], false);
  assert.equal(unreliable.listings[0].unreadThreads, null);

  const duplicate = mergeListingsWithThreads(
    [listing('1', 'Desk'), listing('2', 'desk')],
    [],
    true,
  );
  assert.ok(duplicate.listings.every((item) => item.unreadThreads === null));
  assert.ok(duplicate.warnings.some((warning) => warning.startsWith('duplicate_title:')));
});
