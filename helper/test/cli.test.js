import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { collectDiagnostics } from '../lib/diagnostics.js';
import { chromeProfileDir } from '../lib/paths.js';
import { runSignIn } from '../lib/sign-in.js';

test('diagnostics report Application Support paths and never store passwords', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'fb-marketplace-home-'));
  const diagnostics = await collectDiagnostics({ home });

  assert.equal(
    diagnostics.appSupportDir,
    path.join(home, 'Library', 'Application Support', 'FB Marketplace Tracker'),
  );
  assert.equal(diagnostics.chromeProfileDir, chromeProfileDir({ home }));
  assert.equal(diagnostics.passwordStorage, 'never');
});

test('sign-in rejects password flags', async () => {
  const originalArgv = [...process.argv];
  process.argv = ['node', 'cli.js', 'sign-in', '--password', 'secret'];

  await assert.rejects(() => runSignIn(), /password_storage_forbidden/);
  process.argv = originalArgv;
});

test('sign-in uses persistent profile launcher', async () => {
  const originalArgv = [...process.argv];
  process.argv = ['node', 'cli.js', 'sign-in'];

  let launchedProfileDir = '';
  let headless = null;
  let navigatedTo = '';

  await runSignIn({
    profileDir: '/tmp/fb-marketplace-profile',
    launchChromeProfile: async (options) => {
      launchedProfileDir = options.profileDir ?? '';
      headless = options.headless ?? null;
      return {
        pages: () => [
          {
            goto: async (url) => {
              navigatedTo = url;
            },
          },
        ],
        on: (event, handler) => {
          if (event === 'close') {
            handler();
          }
        },
        close: async () => {},
      };
    },
  });

  assert.equal(launchedProfileDir, '/tmp/fb-marketplace-profile');
  assert.equal(headless, false);
  assert.equal(navigatedTo, 'https://www.facebook.com/');
  process.argv = originalArgv;
});
