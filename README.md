# Nitro Blocks

A native-first component kit for [NitroUI](https://nitro-ui.com) apps: 89 component families with typed primitives and controllers, an agent registry, a semantic design system and Liquid Glass on iOS 26 with an opaque fallback everywhere else.

Docs and catalog: **https://nitroblocks.dev**

[Try it on iPhone (TestFlight)](https://testflight.apple.com/join/dD1K2Zys)

| Path | What it is |
| --- | --- |
| [`packages/nitro-blocks`](packages/nitro-blocks) | The kit: `src/{core,parts,theme,agent,testing,native,components}`, Swift in `ios/`, Kotlin in `android/`, Nitro specs in `src/**/*.nitro.ts`. |
| [`apps/example`](apps/example) | The Nitro Blocks example app: every component on its own screen, light/dark and glass on/off. |
| [`apps/site`](apps/site) | The documentation site and landing page (TanStack Start and Fumadocs, served by Cloudflare Workers). |
| [`apps/nitro-cloud`](apps/nitro-cloud) | Nitro Cloud: a self-hostable dashboard for builds, submissions, OTA updates and launch health (TanStack Start, D1 and R2 on Workers). |
| [`packages/nitro-blocks-observe`](packages/nitro-blocks-observe) | Native launch and OTA health events for Nitro Cloud, recorded before JavaScript starts. |
| [`packages/nitro-blocks-cloud-contract`](packages/nitro-blocks-cloud-contract) | The versioned report and event schemas shared by Nitro Cloud, `nitro-blocks-ship` and `nitro-blocks-observe`. |

## Install

In a NitroUI 0.6.1 app, install [Nitro Blocks from npm](https://www.npmjs.com/package/nitro-blocks) and prepare the native modules.

```sh
bun add nitro-blocks nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

Rebuild the native app. See the [installation guide](https://nitroblocks.dev/docs/installation/) for a first screen or [build from source](packages/nitro-blocks/INSTALL.md#from-source) to test local changes.

## Develop

Requirements: Node.js 26.15.0 or later, pnpm 12, and Bun 1.4. To run the example on iOS, use Xcode 27 with an iOS 26 simulator.

Set `SIMULATOR_UDID` to an installed simulator’s identifier from `xcrun simctl list devices`.

```sh
./scripts/setup-git.sh           # register the translation JSON merge driver once per clone
pnpm install                     # also runs `nitro-ui prepare` for the example app
pnpm check:all                  # run the full non-native suite before opening a PR
pnpm --filter nitro-blocks test  # unit tests (Bun)
pnpm typecheck                   # every workspace
pnpm --filter example ios --device "$SIMULATOR_UDID"       # build and run the example app
pnpm --filter example test:ios --device "$SIMULATOR_UDID"  # iOS harness tests
pnpm --filter example test:ios-ui --device "$SIMULATOR_UDID"  # XCUITest UI tests (NitroUIUITests)
pnpm docs:dev                    # docs site on localhost
```

The full suite also needs Python 3, Google Chrome, and a C++20 compiler for the chart unit tests. It runs workspace typechecks and unit tests, tests the translation merge driver, checks the kit docs and skill examples, and builds and audits the documentation site using a local Wrangler preview.

Git uses the translation merge driver for `apps/site/content/translations/*.json`
and `apps/site/src/i18n/*.json`. Setup installs the driver and registers these
paths in Git's shared metadata so it can also run from older branches and linked
worktrees. Run `./scripts/setup-git.sh` again to update the installed copy.

The driver compares both versions with their common ancestor. It combines
independent additions, edits, and deletions in stable key order, including inside
nested landing-page sections. Arrays are compared as whole values. Different
edits to the same value or a deletion on one side and an edit on the other leave
the file unmerged and print the affected keys. Review the ancestor, current, and
incoming versions with `git show :1:<path>`, `git show :2:<path>`, and
`git show :3:<path>` where those stages exist. Then edit and stage the resolved
catalog. Run the driver tests on their own with `pnpm test:merge-i18n`.

iOS has simulator and harness coverage. The `NitroUIUITests` XCUITest target (`apps/example/ios/NitroUIUITests`) drives real controls with XCUITest's own gestures, such as turning one DatePicker wheel. `test:ios-ui` builds a Release app, so it needs no dev server. Add `--record <file.mov>` to record the simulator and `--only <Class/test>` to run one test. These tests need macOS and a simulator, so `check:all` does not run them. Android has an isolated Kotlin editor harness and a first-launch smoke test. Broader Android behavior, including TalkBack, still needs device verification.

The external app check scaffolds a standalone NitroUI app and installs the packed kit. The build check runs typecheck and creates Release JavaScript bundles for both platforms. The device smoke builds and launches the installation guide's Switch screen and a screen with Button, TextField, ListGroup, and LineChart. Use a booted simulator or emulator reserved for the run. The iOS smoke needs `agent-device` (0.21.46 or newer) for its accessibility checks.

```sh
pnpm check:external-app-build
pnpm smoke:external-app --platform ios --device "$SIMULATOR_UDID" --out "$SMOKE_OUTPUT"
pnpm smoke:external-app --platform android --device "$ANDROID_SERIAL" --out "$SMOKE_OUTPUT"
```

`--out` saves screenshots and accessibility data, plus the launch console on iOS. Use `--keep` to retain the scratch app after a successful run. Failed runs retain it automatically.

## Checks before a PR or merge

Nothing runs in CI/CD; there are no GitHub Actions workflows. Run the checks locally before opening or merging a PR:

```sh
pnpm release:check   # release tests, registry tests, kit and foldable build, typecheck and tests, pack:check
pnpm check:all       # the full non-native suite, including the docs site
```

`release:check` runs what the removed CI workflow ran. Releases are published by hand by the owner; see [docs/RELEASING.md](docs/RELEASING.md).

## Component model

Each interactive family exposes named parts and typed styles. A controller drives the mounted control, and the foreground agent registry exposes its supported actions.

## Acknowledgements

The chart families (LineChart, BarChart, RingChart, Sparkline and LiveLine) take their design vocabulary from [Bklit UI](https://github.com/bklit/bklit-ui) by uixmat, MIT licensed: smooth monotone lines, gradient areas that fade toward the baseline, a left-to-right draw-in, a crosshair and tooltip that snap from point to point, bars that grow in turn, rounded ring segments, sparklines and a streaming line. No Bklit code is copied. LiveLine follows the design and behaviour of [Liveline](https://github.com/benjitaylor/liveline) by Benji Taylor, MIT licensed; its notice ships with the component. The scales, ticks, monotone cubic interpolation (after Steffen, 1990) and the native Core Animation and Canvas drawing are written for Nitro Blocks.

Nitro Blocks is inspired by the approach of [UI SDK](https://ui-sdk.dev), a Vercel Labs project: each component starts as a primitive that declares its behavior and its named parts. Nitro Blocks is an independent project and is not affiliated with or endorsed by Vercel.

## License

Nitro Blocks and the source copied through its registry are available under the [MIT License](LICENSE), copyright © 2026 Carlos Ziegler. The native package layout follows NitroUI’s glass module and retains [Margelo’s separate MIT notice](packages/nitro-blocks/LICENSE.nitro-ui-glass). Third-party notices are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), and the provenance of images, media and fonts in [ASSETS.md](ASSETS.md).
