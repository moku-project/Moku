# Contributing to Moku

Welcome! Moku is the desktop/WebUI client for
[Tsunagu](https://github.com/moku-project/Tsunagu). The guides linked here are
split by topic so you can read what you need, pause, and pick up later.

## Choose your starting point

- **New to this project or its tools:** begin with the
  [development handbook](docs/development/README.md), read its
  [architecture overview](docs/development/architecture.md), then follow
  [setup](docs/development/setup.md).
- **Know web development but not Moku:** use the
  [frontend guide](docs/development/frontend.md) and
  [testing guide](docs/development/testing.md).
- **Changing Rust, Tauri, or process startup:** read
  [desktop development](docs/development/desktop.md).
- **Changing data or an API feature:** read
  [Moku–Tsunagu development](docs/development/cross-repo.md) and the
  [Tsunagu handbook](https://github.com/moku-project/Tsunagu/blob/main/docs/development/README.md).
- **Ready to open a PR:** follow the
  [Moku contribution workflow](docs/development/contributing.md).

## Quick setup

On Linux, the flake provides a development shell with the native libraries,
Node.js, pnpm, Rust, and a pinned Tsunagu binary:

```sh
git clone https://github.com/moku-project/Moku.git
cd Moku
nix develop
pnpm install
pnpm tauri:dev
```

For Windows, macOS, browser-only development, and backend choices, see
[setup by platform](docs/development/setup.md).

## Quick checks

From the Moku repository root:

```sh
pnpm check
pnpm check:i18n
pnpm build:static
```

Run the relevant checks for your change; `pnpm check:i18n` is especially
useful when changing interface text. Moku currently has no `pnpm test` or
lint script. The [testing guide](docs/development/testing.md) explains
available validation and manual smoke tests.

## Where should my change go?

- UI, reader/player behavior, settings, and client state: Moku.
- API behavior, persistence, extensions, and downloads: Tsunagu.
- GraphQL contract changes: usually both repositories.

The [architecture guide](docs/development/architecture.md) maps Moku's code;
the [cross-repository guide](docs/development/cross-repo.md) describes how to
test both projects together.

## Contribution basics

Search existing issues and pull requests before starting. Use the issue
templates where appropriate, and discuss broad or behavior-changing work with
maintainers before building a large change. There is no documented Moku branch
or commit naming convention; keep the change focused, explain what it solves,
and report how you verified it.

For UI changes, include a screenshot when useful. For API work, link the
related Tsunagu PR. See [the full workflow](docs/development/contributing.md)
for fork, branch, review, and pause/resume steps.

## Keep learning

The [tools and glossary page](docs/development/tools-and-glossary.md) explains
the role of Git, Node/pnpm, TypeScript, Svelte, Rust, Tauri, GraphQL, and Nix
and links to their official learning materials.
