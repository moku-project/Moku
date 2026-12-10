<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/banner.svg">
    <img src="docs/banner-light.svg" width="100%" alt="Moku">
  </picture>
</div>

<br/>

<div align="center">

[![Release](https://www.shieldcn.dev/github/release/moku-project/Moku.svg?variant=outline&size=default)](https://github.com/moku-project/Moku/releases/latest)
![GitHub Downloads](https://www.shieldcn.dev/github/downloads/moku-project/Moku.svg?variant=outline&size=default)
[![Stars](https://www.shieldcn.dev/github/stars/moku-project/Moku.svg?variant=outline&size=default)](https://github.com/moku-project/Moku)
[![Discord](https://www.shieldcn.dev/discord/members/x97hj8zR72.svg?variant=outline&size=default)](https://discord.gg/x97hj8zR72)

</div>

<br/>

Moku is a fast, minimal manga, novel and anime reader. It's a lightweight Tauri frontend for the [Tsunagu](https://github.com/moku-project/Tsunagu) backend — no Electron overhead. The desktop builds bundle Tsunagu and manage it for you.

Need more information? Check out the website/docs: https://moku-project.github.io/

---

## Screenshots

<div align="center">
  <img src="docs/screenshots/Moku-Home.png" width="100%" alt="Home" />
</div>

<div align="center">
  <img src="docs/screenshots/Moku-Search.png" width="49%" alt="Search" />
  <img src="docs/screenshots/Moku-TagSearch.png" width="49%" alt="Tag Search" />
  <img src="docs/screenshots/Moku-Settings.png" width="49%" alt="Settings" />
  <img src="docs/screenshots/Moku-Preview.png" width="49%" alt="Preview" />
  <img src="docs/screenshots/Moku-Downloads.png" width="49%" alt="Downloads" />
  <img src="docs/screenshots/Moku-ReaderSettings.png" width="49%" alt="Reader Settings" />
</div>

<div align="center">
  <a href="docs/screenshots">View all screenshots →</a>
</div>

---

## Features

- **Manga, novels and anime** — one library, one reader shell; the right viewer (pages, scrolling text, or video player) mounts per title
- **Library management** — organize titles into folders, track unread counts, filter by genre
- **Per-folder sorting & filtering** — each folder has its own independent sort (unread, A–Z, recently read, latest chapter, and more) and publication status filter (Ongoing, Completed, Hiatus, etc.)
- **Built-in reader** — single page, long strip, configurable fit modes, customizable keybinds; AniSkip intro/outro markers for anime
- **Tracking** — link titles to AniList, two-way progress sync
- **Moku Sync** — pair your other devices with a code or QR code in Settings → Sync; library, progress, folders and history stay in step over your home network
- **Reading history & stats** — kept on Tsunagu, so every device shows the same history, streaks and activity
- **Extension support** — install and manage source extensions directly from the app; compatible with Mihon/Tachiyomi- and Aniyomi-format extension repositories, plus LNReader
- **Download management** — queue and monitor chapter downloads with progress toasts
- **Automation** — pre-download titles automatically and optionally delete chapters after reading (accessible from Series Detail)
- **Discord Rich Presence** — shows title, current chapter, and elapsed timer in your Discord status; configurable in Settings → General
- **Bundled backend** — the desktop app launches and supervises Tsunagu for you; no separate install
- **Library backup** — export/import your manga & novel library in the Mihon/Tachiyomi `.tachibk` format, plus scheduled SQLite snapshots of the whole server
- **Server auth** — connect to a password-protected Tsunagu instance from anywhere; sessions persist across launches. Separate from the local app-lock PIN / Windows Hello
- **Multiple themes** — Dark, Light, Midnight, Warm, High Contrast, and more
- **Languages** — pick the interface language in Settings → General; to add one, see [`docs/TRANSLATING.md`](docs/TRANSLATING.md)
- **Auto-updates** — in-app update checker with silent background notifications
- **Improved NSFW filtering** — expanded tag parser gives the Hide NSFW setting better coverage across sources

---

## Installation

<div align="center">

![Runs on Windows](https://www.shieldcn.dev/badge/Runs%20on-Windows-0078D4.svg?logo=windows&logoColor=fff)
![Runs on Linux](https://www.shieldcn.dev/badge/Runs%20on-Linux-FCC624.svg?logo=linux&logoColor=000)
![Runs on macOS](https://www.shieldcn.dev/badge/Runs%20on-MacOS-000000.svg?mode=light&logo=apple&logoColor=fff)

</div>

### Windows

**winget:**

```powershell
winget install Moku.Moku
```

> Thanks to [@frozenKelp](https://github.com/frozenKelp) for setting up and maintaining the winget package through v0.9.0.

Or download the `.exe` installer from the [releases page](https://github.com/moku-project/Moku/releases/latest). The Tsunagu backend and a JRE are bundled.

### Linux (Nix)

```bash
nix run github:moku-project/Moku
```

Add to your flake:

```nix
inputs.moku.url = "github:moku-project/Moku";
```

The Nix app pulls the Tsunagu backend from its flake and launches it for you. AppImage / deb packaging is a work in progress.

### Linux (Arch)

Moku isn't on the AUR yet, so build it from the PKGBUILDs here. Moku depends on the `tsunagu` package, which isn't on the AUR either, so build Tsunagu first. These build the latest commits:

```bash
git clone https://github.com/moku-project/Tsunagu
(cd Tsunagu/packaging/tsunagu-git && makepkg -si)

git clone https://github.com/moku-project/Moku
(cd Moku/packaging/moku-git && makepkg -si)
```

To update later, run the same `makepkg -si` again in each folder; it pulls the newest commits itself.

- For the latest tagged release instead, use `packaging/tsunagu` and `packaging/moku`.
- To connect to a Tsunagu running elsewhere without installing one, use `packaging/moku-nobackend-git` and skip Tsunagu.

#### Binary cache (Cachix)

Prebuilt artifacts are pushed to [`moku.cachix.org`](https://app.cachix.org/cache/moku) so you don't have to compile Moku or Tsunagu locally.

The cache is declared in `flake.nix` (`nixConfig`), so `nix run`/`nix develop` against this flake will offer to use it — accept the prompt, or pass `--accept-flake-config`:

```bash
nix run --accept-flake-config github:moku-project/Moku
```

To trust it permanently (recommended for CI and non-interactive use), add to `/etc/nix/nix.conf` (or `~/.config/nix/nix.conf`):

```
extra-substituters = https://moku.cachix.org
extra-trusted-public-keys = moku.cachix.org-1:EnMXp6/uQVI6IRbKW0xEQylSYoV2N4vszOsoW6/Pq1s=
```

Or, with the [Cachix CLI](https://docs.cachix.org/installation):

```bash
cachix use moku
```

On NixOS, add the two lines above under `nix.settings` instead.

### macOS

Download the `.dmg` from the [releases page](https://github.com/moku-project/Moku/releases/latest).

> **Note:** Builds are ad-hoc signed. On first launch you may need to run:
> ```bash
> xattr -rd com.apple.quarantine /Applications/Moku.app
> ```

---

## Requirements

The desktop and Nix builds bundle and launch [Tsunagu](https://github.com/moku-project/Tsunagu) automatically. To run against your own instance instead, start Tsunagu separately — Moku connects to `http://127.0.0.1:6007` by default.

You can point Moku at any Tsunagu instance — local or remote — via **Settings → General → Server URL**. If that server has a password set, Moku will prompt for it once and stay signed in on that device.

---

## Development

**Prerequisites:** [Rust](https://rustup.rs), [Node.js](https://nodejs.org), [pnpm](https://pnpm.io), and [Tauri v2 prerequisites](https://tauri.app/start/prerequisites/).

```bash
git clone https://github.com/moku-project/Moku
cd Moku
pnpm install
pnpm tauri:dev
```

Or with Nix (enable the [binary cache](#binary-cache-cachix) first to skip compiling the toolchain):

```bash
nix develop
pnpm install
pnpm tauri:dev
```

### Backend (Tsunagu) sidecars

The desktop app bundles the [Tsunagu](https://github.com/moku-project/Tsunagu) backend binary and a Java sandbox as Tauri sidecars. Before running `pnpm tauri:dev`, stage them into `src-tauri/resources`:

```bash
./scripts/stage-sidecar.sh
```

The script finds a Tsunagu checkout automatically — it checks `$TSUNAGU_DIR`, siblings of the Moku checkout, `~/Repos/Tsunagu`, `~/Repos/Moku/Tsunagu`, and a nested `Tsunagu/` folder — so it works from plain clones and worktrees like `~/Repos/Moku.worktrees/<anything>/...` without editing anything.

If the Tsunagu checkout doesn't have `dist/sandbox/` built yet, the script runs `make dist` there for you (it needs Gradle + JDK 21, available inside `nix develop`).

If you don't have a local Tsunagu, point Moku at a running instance instead via **Settings → General → Server URL** (defaults to `http://127.0.0.1:6007`).

### VS Code tasks

Open the folder in VS Code and use the tasks in `.vscode/tasks.json`:

- **check: types** — `pnpm check` (default build task)
- **check: i18n** — `pnpm check:i18n`
- **build: frontend (static)** — `pnpm build:static`
- **sidecar: stage tsunagu + sandbox** — `./scripts/stage-sidecar.sh`
- **tsunagu: make dist** — `make dist` in `$TSUNAGU_DIR`
- **tauri: dev** — `pnpm tauri:dev` (runs in the background)

A typical first-time flow:

1. `nix develop` (or install Rust/Node/pnpm directly)
2. Build Tsunagu: `make dist` (in the Tsunagu checkout)
3. Stage sidecars: `./scripts/stage-sidecar.sh` (or the VS Code task)
4. `pnpm install`
5. `pnpm tauri:dev`

---

## Stack

| | |
|---|---|
| [Tauri v2](https://tauri.app) | Native app shell |
| [Svelte 5](https://svelte.dev) + [SvelteKit 2](https://kit.svelte.dev) + [TypeScript](https://www.typescriptlang.org) | UI |
| [Vite 8](https://vitejs.dev) | Frontend bundler |
| [Nixpkgs stdenv](https://nixos.org/manual/nixpkgs/stable/) | Nix builds |

---

## Community

Questions, feedback, or just want to hang out — join the Discord.

[![Discord](https://www.shieldcn.dev/discord/members/x97hj8zR72.svg?variant=secondary&size=large)](https://discord.gg/x97hj8zR72)

</div>

---

## License

Distributed under the [Apache 2.0 License](./LICENSE).

---

## Disclaimer

Moku does not host or distribute any content. The developers have no affiliation with any content providers accessible through connected sources.
