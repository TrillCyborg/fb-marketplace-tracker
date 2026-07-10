import * as cheerio from 'cheerio';

/**
 * @typedef {import('./snapshot.js').Listing} Listing
 */

/**
 * @param {import('cheerio').Cheerio<import('cheerio').Element>} element
 * @returns {{ value: number | null; proven: boolean }}
 */
function parseUnreadThreads(element) {
  const explicitState = element.attr('data-unread-state');
  if (explicitState === 'unknown') {
    return { value: null, proven: false };
  }
  if (explicitState === 'read') {
    return { value: 0, proven: true };
  }

  const rawThreads = element.attr('data-unread-threads');
  if (rawThreads !== undefined) {
    const parsed = Number.parseInt(rawThreads, 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return { value: parsed, proven: true };
    }
    return { value: null, proven: false };
  }

  const badge = element.find('[data-unread-badge]').first();
  if (badge.length > 0) {
    const badgeValue = badge.attr('data-unread-badge') ?? badge.text().trim();
    if (badgeValue === '' || badgeValue === '0') {
      return { value: 0, proven: true };
    }
    const parsed = Number.parseInt(badgeValue, 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return { value: parsed, proven: true };
    }
    return { value: null, proven: false };
  }

  const hasMessaging = element.attr('data-has-messaging');
  if (hasMessaging === 'false') {
    return { value: 0, proven: true };
  }
  if (hasMessaging === 'true') {
    return { value: null, proven: false };
  }

  return { value: null, proven: false };
}

/**
 * @param {import('cheerio').Cheerio<import('cheerio').Element>} element
 * @returns {'active' | 'sold'}
 */
function parseListingStatus(element) {
  const explicit = element.attr('data-listing-status')?.toLowerCase();
  if (explicit === 'sold' || explicit === 'active') {
    return explicit;
  }

  const text = element.text().toLowerCase();
  if (text.includes('sold') || text.includes('marked as sold')) {
    return 'sold';
  }

  return 'active';
}

/**
 * @param {import('cheerio').Cheerio<import('cheerio').Element>} element
 * @returns {string}
 */
function parseListingId(element) {
  return (
    element.attr('data-listing-id') ??
    element.attr('data-testid') ??
    element.find('a[href*="/marketplace/item/"]').attr('href') ??
    ''
  );
}

/**
 * @param {import('cheerio').Cheerio<import('cheerio').Element>} element
 * @returns {string}
 */
function parseListingTitle(element) {
  const explicit = element.attr('data-listing-title');
  if (explicit) {
    return explicit.trim();
  }

  const byAttr = element.find('[data-listing-title]').first();
  if (byAttr.length > 0) {
    return byAttr.text().trim();
  }

  const bySpan = element.find('span[dir="auto"]').first();
  if (bySpan.length > 0) {
    return bySpan.text().trim();
  }

  return element.find('a[href*="/marketplace/item/"]').first().text().trim();
}

/**
 * @param {import('cheerio').Cheerio<import('cheerio').Element>} element
 * @returns {string}
 */
function parseListingPrice(element) {
  const explicit = element.attr('data-listing-price');
  if (explicit) {
    return explicit.trim();
  }

  const priceNode = element.find('[data-listing-price]').first();
  return priceNode.text().trim();
}

/**
 * @param {import('cheerio').Cheerio<import('cheerio').Element>} element
 * @returns {string}
 */
function parseListingUrl(element, baseUrl) {
  const explicit = element.attr('data-listing-url');
  if (explicit) {
    return explicit;
  }

  const href = element.find('a[href*="/marketplace/item/"]').attr('href');
  if (!href) {
    return '';
  }

  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return href;
  }
}

/**
 * @param {string} html
 * @param {object} [options]
 * @param {string} [options.baseUrl]
 * @returns {{ listings: Listing[]; warnings: string[] }}
 */
export function extractListingsFromHtml(html, options = {}) {
  const baseUrl = options.baseUrl ?? 'https://www.facebook.com';
  const warnings = [];

  if (!html || !html.trim()) {
    return { listings: [], warnings: ['empty_html'] };
  }

  let $;
  try {
    $ = cheerio.load(html, { xml: false });
  } catch {
    return { listings: [], warnings: ['malformed_html'] };
  }

  const nodes = $('[data-marketplace-listing]');
  if (nodes.length === 0) {
    return { listings: [], warnings: ['no_listing_nodes'] };
  }

  /** @type {Listing[]} */
  const listings = [];

  nodes.each((_, node) => {
    const element = $(node);
    const id = parseListingId(element);
    const title = parseListingTitle(element);
    const price = parseListingPrice(element);
    const status = parseListingStatus(element);
    const url = parseListingUrl(element, baseUrl);
    const unread = parseUnreadThreads(element);

    if (!id || !title) {
      warnings.push('skipped_incomplete_listing');
      return;
    }

    listings.push({
      id,
      title,
      price,
      status,
      url,
      unreadThreads: unread.proven ? unread.value : null,
    });
  });

  return applyDuplicateTitleAmbiguity(listings, warnings);
}

/**
 * @param {Listing[]} listings
 * @param {string[]} warnings
 * @returns {{ listings: Listing[]; warnings: string[] }}
 */
export function applyDuplicateTitleAmbiguity(listings, warnings = []) {
  const titleCounts = new Map();
  for (const listing of listings) {
    if (listing.status !== 'active') {
      continue;
    }
    const key = listing.title.trim().toLowerCase();
    titleCounts.set(key, (titleCounts.get(key) ?? 0) + 1);
  }

  const ambiguousTitles = new Set(
    [...titleCounts.entries()]
      .filter(([, count]) => count > 1)
      .map(([title]) => title),
  );

  if (ambiguousTitles.size === 0) {
    return { listings, warnings };
  }

  const nextWarnings = [...warnings, 'duplicate_active_title_ambiguity'];
  const adjusted = listings.map((listing) => {
    if (
      listing.status === 'active' &&
      ambiguousTitles.has(listing.title.trim().toLowerCase())
    ) {
      return { ...listing, unreadThreads: null };
    }
    return listing;
  });

  return { listings: adjusted, warnings: nextWarnings };
}
