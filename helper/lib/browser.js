import fs from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { chromeProfileDir } from './paths.js';

/**
 * @typedef {import('playwright-core').BrowserContext} BrowserContext
 */

/**
 * @param {object} [options]
 * @param {boolean} [options.headless]
 * @param {string} [options.profileDir]
 * @param {typeof chromium.launchPersistentContext} [options.launchPersistentContext]
 * @returns {Promise<BrowserContext>}
 */
export async function launchChromeProfile(options = {}) {
  const profileDir = options.profileDir ?? chromeProfileDir();
  const launchPersistentContext =
    options.launchPersistentContext ?? chromium.launchPersistentContext.bind(chromium);

  await fs.mkdir(profileDir, { recursive: true, mode: 0o700 });
  await fs.chmod(profileDir, 0o700);

  return launchPersistentContext(profileDir, {
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: options.headless ?? false,
    viewport: { width: 1280, height: 900 },
    args: ['--disable-blink-features=AutomationControlled'],
  });
}

/**
 * @param {BrowserContext} context
 */
export async function closeChromeProfile(context) {
  await context.close();
}
