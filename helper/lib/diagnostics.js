import fs from 'node:fs/promises';
import path from 'node:path';
import {
  appSupportDir,
  chromeProfileDir,
  snapshotCachePath,
} from './paths.js';
import { readSnapshotCache } from './cache.js';

/**
 * @param {object} [overrides]
 * @returns {Promise<object>}
 */
export async function collectDiagnostics(overrides = {}) {
  const supportDir = appSupportDir(overrides);
  const profileDir = chromeProfileDir(overrides);
  const cachePath = snapshotCachePath(overrides);

  const [supportExists, profileExists, cacheExists] = await Promise.all([
    pathExists(supportDir),
    pathExists(profileDir),
    pathExists(cachePath),
  ]);

  const cache = cacheExists ? await readSnapshotCache(cachePath) : null;

  return {
    appSupportDir: supportDir,
    chromeProfileDir: profileDir,
    cachePath,
    supportDirExists: supportExists,
    profileDirExists: profileExists,
    cacheExists,
    cachedStatus: cache?.status ?? null,
    cachedFetchedAt: cache?.fetchedAt ?? null,
    cachedListingCount: cache?.listings?.length ?? 0,
    passwordStorage: 'never',
  };
}

/**
 * @param {string} target
 */
async function pathExists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}
