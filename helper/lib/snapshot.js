export const SNAPSHOT_VERSION = 1;

/**
 * @typedef {'ok' | 'stale' | 'auth_required' | 'error'} SnapshotStatus
 */

/**
 * @typedef {object} Listing
 * @property {string} id
 * @property {string} title
 * @property {string} price
 * @property {'active' | 'sold'} status
 * @property {string} url
 * @property {number | null} unreadThreads
 */

/**
 * @typedef {object} MarketplaceSnapshot
 * @property {number} version
 * @property {SnapshotStatus} status
 * @property {string} fetchedAt
 * @property {number | null} totalUnreadThreads
 * @property {Listing[]} listings
 * @property {string[]} warnings
 * @property {string | null} error
 */

/**
 * @param {Listing[]} listings
 * @returns {number | null}
 */
export function computeTotalUnreadThreads(listings) {
  let total = 0;
  for (const listing of listings) {
    if (listing.unreadThreads === null) {
      return null;
    }
    total += listing.unreadThreads;
  }
  return total;
}

/**
 * @param {Listing[]} listings
 * @returns {Listing[]}
 */
export function filterActiveListings(listings) {
  return listings.filter((listing) => listing.status === 'active');
}

/**
 * @param {object} input
 * @param {SnapshotStatus} input.status
 * @param {Listing[]} input.listings
 * @param {string[]} [input.warnings]
 * @param {string | null} [input.error]
 * @param {string} [input.fetchedAt]
 * @returns {MarketplaceSnapshot}
 */
export function buildSnapshot({
  status,
  listings,
  warnings = [],
  error = null,
  fetchedAt = new Date().toISOString(),
}) {
  const activeListings = filterActiveListings(listings);
  return {
    version: SNAPSHOT_VERSION,
    status,
    fetchedAt,
    totalUnreadThreads: computeTotalUnreadThreads(activeListings),
    listings: activeListings,
    warnings,
    error,
  };
}

/**
 * @param {MarketplaceSnapshot} snapshot
 * @returns {string}
 */
export function serializeSnapshot(snapshot) {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}
