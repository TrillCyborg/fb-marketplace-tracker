import os from 'node:os';
import path from 'node:path';

export const APP_NAME = 'FB Marketplace Tracker';

export function appSupportDir(overrides = {}) {
  const home = overrides.home ?? os.homedir();
  return path.join(home, 'Library', 'Application Support', APP_NAME);
}

export function chromeProfileDir(overrides = {}) {
  return path.join(appSupportDir(overrides), 'browser-profile');
}

export function snapshotCachePath(overrides = {}) {
  return path.join(appSupportDir(overrides), 'snapshot-cache.json');
}

export const MARKETPLACE_SELLING_URL =
  'https://www.facebook.com/marketplace/you/selling';

export const MARKETPLACE_INBOX_URL =
  'https://www.facebook.com/marketplace/inbox/';

// Start interactive login outside Marketplace's redirect-heavy route. Once
// Facebook authentication is complete, the next polling pass opens the
// Marketplace pages with the same persistent profile.
export const FACEBOOK_HOME_URL = 'https://www.facebook.com/';
