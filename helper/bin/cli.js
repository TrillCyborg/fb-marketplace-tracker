#!/usr/bin/env node

import { collectDiagnostics } from '../lib/diagnostics.js';
import { pollMarketplace } from '../lib/poll.js';
import { runSignIn } from '../lib/sign-in.js';
import { serializeSnapshot } from '../lib/snapshot.js';

const PASSWORD_FLAGS = new Set(['--password', '-p', '--pass']);

function usage() {
  process.stderr.write(`Usage:
  fb-marketplace-helper sign-in
  fb-marketplace-helper poll
  fb-marketplace-helper diagnostics

Password flags are never accepted or stored.
`);
}

/**
 * @param {string[]} argv
 */
function rejectPasswordFlags(argv) {
  for (const arg of argv) {
    if (PASSWORD_FLAGS.has(arg)) {
      throw new Error('password_storage_forbidden');
    }
  }
}

async function main() {
  rejectPasswordFlags(process.argv);

  const command = process.argv[2];
  if (!command) {
    usage();
    process.exitCode = 1;
    return;
  }

  switch (command) {
    case 'sign-in':
      await runSignIn();
      break;
    case 'poll': {
      const snapshot = await pollMarketplace();
      process.stdout.write(serializeSnapshot(snapshot));
      break;
    }
    case 'diagnostics': {
      const diagnostics = await collectDiagnostics();
      process.stdout.write(`${JSON.stringify(diagnostics, null, 2)}\n`);
      break;
    }
    default:
      usage();
      process.exitCode = 1;
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
