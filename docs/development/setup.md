# Moku setup

This page explains the setup options and what each one runs. Commands assume
you have cloned the repository and are in its root unless a step says
otherwise.

## Choose what you want to run

| Goal | Command | What it starts |
| --- | --- | --- |
| Work on the UI in a browser | `pnpm dev` | Vite at `http://localhost:1420` |
| Work on the native desktop app | `pnpm tauri:dev` | Tauri desktop window and Vite |
| Check the frontend without opening the app | `pnpm check` | Svelte and TypeScript diagnostics |
| Build the WebUI served by Tsunagu | `pnpm build:static` | Static files in `dist/` |

Moku normally connects to Tsunagu at `http://localhost:6007`. A running server
is needed to exercise server-backed features.

## Linux: Nix development shell

The Moku flake supports `x86_64-linux` and `aarch64-linux`. It supplies Node.js
24, pnpm, Rust, Tauri's native libraries, and a Tsunagu binary pinned by
Moku's `flake.lock`.

1. Install Git and Nix with flakes enabled.
2. Clone Moku:

   ```sh
   git clone https://github.com/moku-project/Moku.git
   cd Moku
   ```

3. Enter the shell and install dependencies:

   ```sh
   nix develop
   pnpm install
   ```

4. Start the desktop app:

   ```sh
   pnpm tauri:dev
   ```

The shell exports `TSUNAGU_BIN` to the pinned backend. Nix may offer to use the
project's binary cache; it is optional, but can save build time. The pinned
backend is not automatically your separate Tsunagu working copy; see
[Moku–Tsunagu development](cross-repo.md) for that case.

## Windows, macOS, or manual Linux setup

Install:

- Node.js 24.
- pnpm 12.9, as declared in `package.json`.
- Rust stable using [rustup](https://rustup.rs/).
- The native dependencies for your OS from
  [Tauri v2's prerequisites](https://v2.tauri.app/start/prerequisites/).

Then run:

```sh
pnpm install
pnpm check
pnpm dev
```

This gives you the browser-based frontend. To run the desktop shell:

```sh
pnpm tauri:dev
```

The Tauri development config does not include a Tsunagu executable. Choose
one of these backend options before expecting server-backed screens to load:

1. Point `TSUNAGU_BIN` at a built Tsunagu executable so Moku can launch it.
2. Start a Tsunagu server separately, turn **Auto-start server** off in Moku,
   and set **Server URL** under **Settings → General**.

PowerShell:

```powershell
$env:TSUNAGU_BIN = "C:\path\to\tsunagu.exe"
pnpm tauri:dev
```

macOS or Linux:

```sh
export TSUNAGU_BIN="/path/to/tsunagu"
pnpm tauri:dev
```

The server can also be remote; use its base URL in **Server URL**. If the
server requires authentication, sign in through Moku.

## If setup fails

- **`pnpm` is missing or the lockfile install fails:** confirm Node.js and
  pnpm are installed, then retry `pnpm install` from the Moku root.
- **Tauri reports a missing library/compiler:** install the OS-specific
  prerequisites linked above. Frontend-only `pnpm dev` does not need the
  native desktop toolchain.
- **Moku opens but cannot reach a server:** check that Tsunagu is running,
  verify the URL and port, and check the Auto-start setting.
- **The Tauri splash says the server binary is missing:** configure
  `TSUNAGU_BIN`, use the Nix shell on a supported Linux system, or disable
  auto-start and connect to a separately running server.

For commands that validate changes after setup, see [Testing](testing.md).
