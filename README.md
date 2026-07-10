# FB Marketplace Tracker

A local macOS menu-bar app built with Native SDK. It shows active Facebook
Marketplace listings and a per-listing count of unread buyer conversations.
It is intended for personal use with your own Facebook account.

The app uses a separate Chrome profile at
`~/Library/Application Support/FB Marketplace Tracker/browser-profile` and
never stores Facebook passwords, buyer names, message snippets, or bodies in
its snapshot cache. Facebook’s markup can change; unknown unread state is
shown as `—`, never reported as zero.

## Setup

Requirements: macOS, Xcode command-line tools, Node.js 20+, Google Chrome at
`/Applications/Google Chrome.app`, and Native SDK CLI 0.4+.

```sh
npm install -g @native-sdk/cli
scripts/link-native-sdk.sh
npm --prefix helper ci
npm --prefix helper test
native check
native test
scripts/install-local.sh
```

`install-local.sh` installs the app into `~/Applications`, creates a user
LaunchAgent, and starts it. Use **Sign In** from the menu bar to complete
Facebook login in the dedicated visible Chrome window; close Chrome afterwards.
Polling then runs headlessly every 60 seconds, with five-minute retries after
failures.

## Development

```sh
scripts/build-local.sh
scripts/verify-package.sh
scripts/helper-diagnostics.sh
scripts/uninstall-local.sh
```

The helper uses `playwright-core` with the locally installed Chrome binary; it
does not download a browser. Packaging includes a local Node runtime, sets
`LSUIElement`, and ad-hoc signs the app.

## Sharing and privacy

This repository deliberately excludes browser profiles, cookies, cached
snapshots, generated runtimes, logs, and machine-specific workspace metadata.
Never commit `~/Library/Application Support/FB Marketplace Tracker/` or a
personal Chrome profile. Review Facebook’s terms and your local policies before
using automation against an account.
