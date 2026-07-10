import {
  htmlIndicatesAuthRequired,
  isAuthNavigationFailure,
  isAuthRedirectUrl,
} from './auth.js';
import { readSnapshotCache, writeSnapshotCache } from './cache.js';
import { extractListingsFromHtml } from './extract.js';
import { launchChromeProfile } from './browser.js';
import { MARKETPLACE_SELLING_URL, snapshotCachePath } from './paths.js';
import { buildSnapshot } from './snapshot.js';
import { fetchLiveMarketplace, mergeListingsWithThreads } from './live.js';

/**
 * @typedef {import('./snapshot.js').MarketplaceSnapshot} MarketplaceSnapshot
 */

const RECOVERABLE_EXTRACTION_WARNINGS = new Set([
  'malformed_html',
  'empty_html',
  'no_listing_nodes',
]);

/**
 * @param {string[]} warnings
 * @returns {boolean}
 */
function hasRecoverableExtractionFailure(warnings) {
  return warnings.some((warning) =>
    RECOVERABLE_EXTRACTION_WARNINGS.has(warning),
  );
}

/**
 * @param {object} [options]
 * @param {string} [options.cachePath]
 * @param {string} [options.profileDir]
 * @param {typeof launchChromeProfile} [options.launchChromeProfile]
 * @param {(url: string) => Promise<{ url: string; html: string }>} [options.fetchPage]
 * @returns {Promise<MarketplaceSnapshot>}
 */
export async function pollMarketplace(options = {}) {
  const cachePath = options.cachePath ?? snapshotCachePath();
  const cached = await readSnapshotCache(cachePath);

  try {
    if (!options.fetchPage) {
      const live = await fetchLiveMarketplace({
        profileDir: options.profileDir,
        launchChromeProfile: options.launchChromeProfile,
      });

      if (live.authRequired) {
        return buildSnapshot({
          status: 'auth_required',
          listings: [],
          warnings: live.warnings,
          error: 'facebook_authentication_required',
        });
      }

      if (!live.listingsReliable) {
        return buildStaleOrErrorSnapshot({
          cached,
          listings: [],
          warnings: live.warnings,
          error: 'facebook_listing_markup_changed',
        });
      }

      const merged = mergeListingsWithThreads(
        live.listings,
        live.threads,
        live.inboxReliable,
      );
      const snapshot = buildSnapshot({
        status: 'ok',
        listings: merged.listings,
        warnings: [...live.warnings, ...merged.warnings],
        error: null,
      });
      await writeSnapshotCache(cachePath, snapshot);
      return snapshot;
    }

    const pageResult = await options.fetchPage(MARKETPLACE_SELLING_URL);

    if (isAuthRedirectUrl(pageResult.url) || htmlIndicatesAuthRequired(pageResult.html)) {
      return buildSnapshot({
        status: 'auth_required',
        listings: [],
        warnings: [],
        error: 'facebook_authentication_required',
      });
    }

    const { listings, warnings } = extractListingsFromHtml(pageResult.html, {
      baseUrl: pageResult.url,
    });

    if (hasRecoverableExtractionFailure(warnings)) {
      return buildStaleOrErrorSnapshot({
        cached,
        listings: [],
        warnings,
        error: 'malformed_marketplace_markup',
      });
    }

    const snapshot = buildSnapshot({
      status: 'ok',
      listings,
      warnings,
      error: null,
    });

    await writeSnapshotCache(cachePath, snapshot);
    return snapshot;
  } catch (error) {
    if (isAuthNavigationFailure(error)) {
      return buildSnapshot({
        status: 'auth_required',
        listings: [],
        warnings: ['facebook_redirect_loop'],
        error: 'facebook_authentication_required',
      });
    }
    const message =
      error instanceof Error ? error.message : 'marketplace_poll_failed';
    return buildStaleOrErrorSnapshot({
      cached,
      listings: [],
      warnings: ['poll_failed'],
      error: message,
    });
  }
}

/**
 * @param {object} input
 * @param {MarketplaceSnapshot | null} input.cached
 * @param {import('./snapshot.js').Listing[]} input.listings
 * @param {string[]} input.warnings
 * @param {string} input.error
 * @returns {MarketplaceSnapshot}
 */
function buildStaleOrErrorSnapshot({ cached, listings, warnings, error }) {
  // A successful empty snapshot is still last-good data. Preserve its
  // freshness/status as stale instead of turning a transient scrape failure
  // into a misleading first-run error.
  if (cached) {
    return buildSnapshot({
      status: 'stale',
      listings: cached.listings,
      warnings: [...warnings, 'served_from_cache'],
      error,
      fetchedAt: cached.fetchedAt,
    });
  }

  return buildSnapshot({
    status: 'error',
    listings,
    warnings,
    error,
  });
}

/**
 * @param {object} options
 * @param {string} [options.profileDir]
 * @param {typeof launchChromeProfile} [options.launchChromeProfile]
 */
/**
 * @param {string} html
 * @param {object} [options]
 * @param {string} [options.baseUrl]
 * @param {string} [options.cachePath]
 * @param {MarketplaceSnapshot | null} [options.cached]
 * @returns {Promise<MarketplaceSnapshot>}
 */
export async function pollFromHtml(html, options = {}) {
  const cachePath = options.cachePath ?? snapshotCachePath();
  const cached =
    options.cached === undefined
      ? await readSnapshotCache(cachePath)
      : options.cached;
  const baseUrl = options.baseUrl ?? MARKETPLACE_SELLING_URL;

  if (htmlIndicatesAuthRequired(html)) {
    return buildSnapshot({
      status: 'auth_required',
      listings: [],
      error: 'facebook_authentication_required',
    });
  }

  const { listings, warnings } = extractListingsFromHtml(html, { baseUrl });

  if (hasRecoverableExtractionFailure(warnings)) {
    return buildStaleOrErrorSnapshot({
      cached,
      listings: [],
      warnings,
      error: 'malformed_marketplace_markup',
    });
  }

  const snapshot = buildSnapshot({
    status: 'ok',
    listings,
    warnings,
    error: null,
  });

  await writeSnapshotCache(cachePath, snapshot);
  return snapshot;
}

/**
 * @param {object} input
 * @param {MarketplaceSnapshot | null} input.cached
 * @param {string} input.error
 * @param {string[]} [input.warnings]
 * @returns {MarketplaceSnapshot}
 */
export function buildForcedStaleSnapshot({ cached, error, warnings = [] }) {
  if (!cached) {
    return buildSnapshot({
      status: 'error',
      listings: [],
      warnings,
      error,
    });
  }

  return buildSnapshot({
    status: 'stale',
    listings: cached.listings,
    warnings: [...warnings, 'served_from_cache'],
    error,
    fetchedAt: cached.fetchedAt,
  });
}
