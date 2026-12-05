# Tauri and desktop development

Moku uses Tauri v2. The web UI is shared with the browser build; Rust commands
provide native features and manage the desktop app's Tsunagu process.

## Where desktop behavior lives

- Rust application and command registration: `src-tauri/src/lib.rs`
- Native command modules: `src-tauri/src/commands/`
- Backend process start/stop and log forwarding: `src-tauri/src/backend.rs`
- Tauri permissions/capabilities: `src-tauri/capabilities/`
- Desktop/web abstractions used by UI code:
  `src/lib/platform-adapters/` and `src/lib/platform-service/`
- Development Tauri settings: `src-tauri/tauri.dev.conf.json`
- Platform and bundle settings: `src-tauri/tauri.*.conf.json`

The frontend should call native functionality through the existing platform
service/adapter rather than importing a Tauri plugin throughout UI components.
When adding a command, follow the existing command registration and capability
patterns.

## Desktop development configuration

Run the app with:

```sh
pnpm tauri:dev
```

The development config starts Vite at `http://localhost:1420`. It does not
bundle the Tsunagu server. For a local backend, `src-tauri/src/backend.rs`
checks `TSUNAGU_BIN`, then looks for a bundled executable. If neither exists,
Moku cannot start its managed server.

Choose one:

- Set `TSUNAGU_BIN` to a built server executable.
- On a supported Linux system, use Moku's `nix develop` shell, which exports
  the flake-pinned server path.
- Turn off **Auto-start server** in Moku and connect to a server started
  separately.

If extension execution needs a locally built JVM runtime, set
`TSUNAGU_RESOURCE_DIR` to the directory containing `sandbox/sandbox.jar` and
`sandbox/runtime/`. The matching Tsunagu build process is described in the
[cross-repository guide](cross-repo.md).

## Staging a local sidecar

The repository includes `scripts/stage-sidecar.sh`, which expects
`Tsunagu/dist/sandbox/` to exist before it runs. The script's current
prerequisite is not a reliable first-time setup: Tsunagu's `make dist` calls a
root `./gradlew` that is absent in the current checkout. The mismatch is
described in the [Tsunagu packaging guide](https://github.com/moku-project/Tsunagu/blob/main/docs/development/tools-and-packaging.md).

For ordinary cross-repository feature work, run the local Tsunagu server
separately and connect Moku to it; see
[Moku–Tsunagu development](cross-repo.md). If you are specifically changing
the sidecar staging or bundle process, coordinate with maintainers and verify
the Gradle wrapper, artifact names, and output layout together before relying
on the helper script.

Staged server/runtime files are build output. Check `git status --short` and
do not add generated resources to a feature pull request unless the change
explicitly requires them.

## Process and data behavior

The desktop app normally manages a local Tsunagu process. The setting
**Auto-start server** can disable this behavior; a remote or manually started
server can be selected in **Settings → General**.

For isolated local testing, `TSUNAGU_DATA_DIR` can direct the child server to
a separate data directory. This avoids reusing an existing library/database.
The backend process and data directory are separate concerns: setting
`TSUNAGU_BIN` chooses the executable, while `TSUNAGU_DATA_DIR` chooses its
data location.

When changing process lifecycle behavior, test startup, a failed startup,
normal application exit, and a server that has already stopped. Windows,
macOS, and Linux use different process-lifetime mechanisms, so a change to
`backend.rs` should be checked on the affected operating system when possible.

## Native build prerequisites

Rust formatting can be checked with:

```sh
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
```

For a full desktop build, install the platform-specific dependencies from
[Tauri v2's prerequisites](https://v2.tauri.app/start/prerequisites/). A
successful browser build does not prove that native commands, plugins, or
packaging work on every platform.

See [Testing](testing.md) for the full check list.
