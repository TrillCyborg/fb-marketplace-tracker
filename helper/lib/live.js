import { htmlIndicatesAuthRequired, isAuthRedirectUrl } from './auth.js';
import { launchChromeProfile } from './browser.js';
import { MARKETPLACE_INBOX_URL, MARKETPLACE_SELLING_URL } from './paths.js';

export function normalizeTitle(value) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
}

function stableFallbackId(title, index) {
  const slug = normalizeTitle(title)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return `title-${slug || 'listing'}-${index}`;
}

/**
 * Join privacy-safe thread observations to active listings. A thread carries
 * only the listing identity and unread state; buyer names and snippets never
 * leave the page evaluation scope.
 */
export function mergeListingsWithThreads(listings, threads, inboxReliable) {
  const warnings = [];
  const active = listings.filter((listing) => listing.status === 'active');
  const titleCounts = new Map();
  for (const listing of active) {
    const key = normalizeTitle(listing.title);
    titleCounts.set(key, (titleCounts.get(key) ?? 0) + 1);
  }

  const grouped = new Map();
  for (const thread of threads) {
    const key = thread.listingId || normalizeTitle(thread.listingTitle || '');
    if (!key) continue;
    const values = grouped.get(key) ?? [];
    values.push(thread.unread);
    grouped.set(key, values);
  }

  const next = active.map((listing) => {
    const titleKey = normalizeTitle(listing.title);
    if ((titleCounts.get(titleKey) ?? 0) > 1) {
      warnings.push(`duplicate_title:${listing.title}`);
      return { ...listing, unreadThreads: null };
    }
    if (!inboxReliable) return { ...listing, unreadThreads: null };

    const values = grouped.get(listing.id) ?? grouped.get(titleKey) ?? [];
    if (values.some((value) => value === null)) {
      return { ...listing, unreadThreads: null };
    }
    return {
      ...listing,
      unreadThreads: values.reduce((sum, value) => sum + (value ? 1 : 0), 0),
    };
  });

  if (!inboxReliable) warnings.push('inbox_unread_state_unknown');
  return { listings: next, warnings: [...new Set(warnings)] };
}

export async function fetchLiveMarketplace(options = {}) {
  const launch = options.launchChromeProfile ?? launchChromeProfile;
  const context = await launch({
    headless: true,
    profileDir: options.profileDir,
  });

  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(MARKETPLACE_SELLING_URL, {
      waitUntil: 'domcontentloaded',
      timeout: 45_000,
    });
    await page.waitForTimeout(1_500);

    const sellingHtml = await page.content();
    if (isAuthRedirectUrl(page.url()) || htmlIndicatesAuthRequired(sellingHtml)) {
      return {
        authRequired: true,
        listings: [],
        threads: [],
        listingsReliable: false,
        inboxReliable: false,
        warnings: [],
      };
    }

    const listingResult = await page.evaluate(() => {
      const pricePattern = /^\$[\d,.]+(?:\.\d{2})?(?:\s|$)/;
      const text = (node) => (node?.innerText || '').trim();
      const leaves = (root) =>
        Array.from(root.querySelectorAll('span,div,a'))
          .filter((node) => node.children.length === 0 && text(node))
          .map((node) => text(node));
      const actions = Array.from(document.querySelectorAll('button,[role="button"]'))
        .filter((node) => /^Mark as sold$/i.test(text(node)));
      const cards = [];
      const seen = new Set();

      for (const action of actions) {
        let card = action.parentElement;
        for (let depth = 0; card && depth < 10; depth += 1, card = card.parentElement) {
          const lines = text(card).split('\n').map((line) => line.trim()).filter(Boolean);
          const priceIndex = lines.findIndex((line) => pricePattern.test(line));
          const markCount = (text(card).match(/Mark as sold/gi) || []).length;
          if (priceIndex > 0 && lines.includes('Active') && markCount === 1) {
            const title = lines[priceIndex - 1];
            const anchor = card.querySelector('a[href*="/marketplace/item/"]');
            const href = anchor?.href || '';
            const match = href.match(/\/marketplace\/item\/(\d+)/);
            const key = match?.[1] || `${title}|${lines[priceIndex]}`;
            if (!seen.has(key)) {
              seen.add(key);
              cards.push({
                id: match?.[1] || '',
                title,
                price: lines[priceIndex],
                status: 'active',
                url: href,
                unreadThreads: null,
              });
            }
            break;
          }
        }
      }

      const bodyText = document.body?.innerText || '';
      return {
        cards,
        reliable: cards.length > 0 || /no (active )?listings/i.test(bodyText),
        hasSellingSurface: /Your listings|Manage listings/i.test(bodyText),
      };
    });

    const listings = listingResult.cards.map((listing, index) => ({
      ...listing,
      id: listing.id || stableFallbackId(listing.title, index),
    }));

    await page.goto(MARKETPLACE_INBOX_URL, {
      waitUntil: 'domcontentloaded',
      timeout: 45_000,
    });
    await page.waitForTimeout(1_000);

    const inboxHtml = await page.content();
    if (isAuthRedirectUrl(page.url()) || htmlIndicatesAuthRequired(inboxHtml)) {
      return {
        authRequired: true,
        listings: [],
        threads: [],
        listingsReliable: false,
        inboxReliable: false,
        warnings: [],
      };
    }

    const sellingTab = page.getByRole('tab', { name: 'Selling', exact: true });
    if ((await sellingTab.count()) === 1) {
      const selected = await sellingTab.getAttribute('aria-selected');
      if (selected !== 'true') {
        await sellingTab.click({ force: true, timeout: 10_000 });
        await page.waitForTimeout(800);
      }
    }

    const inboxResult = await page.evaluate(() => {
      const root = document.querySelector('main') || document.body;
      const tab = Array.from(document.querySelectorAll('[role="tab"]'))
        .find((node) => (node.innerText || '').trim() === 'Selling');
      const selected = tab?.getAttribute('aria-selected') === 'true';
      const rows = Array.from(root.querySelectorAll('button,[role="button"]'));
      const threads = [];

      for (const row of rows) {
        const lineNodes = Array.from(row.querySelectorAll('span,div'))
          .filter((node) => node.children.length === 0 && (node.innerText || '').trim());
        const lines = lineNodes.map((node) => (node.innerText || '').trim());
        const dotIndex = lines.indexOf('·');
        const listingTitle = dotIndex >= 0 ? lines[dotIndex + 1] : '';
        if (!listingTitle) continue;

        const semantic = `${row.getAttribute('aria-label') || ''} ${Array.from(row.querySelectorAll('[aria-label]')).map((node) => node.getAttribute('aria-label') || '').join(' ')}`;
        let unread = null;
        if (/\bunread\b/i.test(semantic)) {
          unread = true;
        } else {
          const weights = lineNodes
            .map((node) => Number.parseInt(getComputedStyle(node).fontWeight, 10))
            .filter(Number.isFinite);
          if (weights.length >= 2 && weights.every((weight) => weight <= 500)) unread = false;
          else if (weights.length >= 2 && weights.filter((weight) => weight >= 600).length >= 2) unread = true;
        }
        threads.push({ listingId: '', listingTitle, unread });
      }

      return {
        threads,
        reliable: Boolean(selected && root),
      };
    });

    const warnings = [];
    if (!listingResult.hasSellingSurface) warnings.push('selling_surface_not_found');
    if (!listingResult.reliable) warnings.push('listing_parser_failed');
    if (!inboxResult.reliable) warnings.push('selling_inbox_parser_failed');
    return {
      authRequired: false,
      listings,
      threads: inboxResult.threads,
      listingsReliable: listingResult.reliable,
      inboxReliable: inboxResult.reliable,
      warnings,
    };
  } finally {
    await context.close();
  }
}
