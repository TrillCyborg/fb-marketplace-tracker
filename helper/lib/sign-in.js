import { launchChromeProfile } from './browser.js';
import { FACEBOOK_HOME_URL } from './paths.js';

/**
 * @param {object} [options]
 * @param {string} [options.profileDir]
 * @param {typeof import('./browser.js').launchChromeProfile} [options.launchChromeProfile]
 */
export async function runSignIn(options = {}) {
  const passwordFlags = ['--password', '-p', '--pass'];
  for (const flag of passwordFlags) {
    if (process.argv.includes(flag)) {
      throw new Error('password_storage_forbidden');
    }
  }

  const launch = options.launchChromeProfile ?? launchChromeProfile;
  const context = await launch({
    headless: false,
    profileDir: options.profileDir,
  });

  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(FACEBOOK_HOME_URL, {
    waitUntil: 'domcontentloaded',
    timeout: 120_000,
  });

  process.stderr.write(
    'Sign in with Facebook in the opened Chrome window. Close the browser when finished.\n',
  );

  await new Promise((resolve) => {
    context.on('close', resolve);
  });
}
