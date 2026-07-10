import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * @param {string} cachePath
 * @returns {Promise<import('./snapshot.js').MarketplaceSnapshot | null>}
 */
export async function readSnapshotCache(cachePath) {
  try {
    const raw = await fs.readFile(cachePath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

/**
 * @param {string} cachePath
 * @param {import('./snapshot.js').MarketplaceSnapshot} snapshot
 */
export async function writeSnapshotCache(cachePath, snapshot) {
  const dir = path.dirname(cachePath);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  await fs.chmod(dir, 0o700);
  const tempPath = path.join(
    dir,
    `.snapshot-${process.pid}-${Date.now()}.tmp`,
  );
  const payload = `${JSON.stringify(snapshot, null, 2)}\n`;
  await fs.writeFile(tempPath, payload, { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tempPath, cachePath);
}
