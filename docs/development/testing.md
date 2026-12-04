# Testing and validation for Moku

Run checks from the Moku repository root. Start with the narrowest checks
related to your change; for a UI or desktop change, finish with a manual
smoke test.

## Automated commands available today

| Command | Use it for |
| --- | --- |
| `pnpm check` | Svelte, TypeScript, and SvelteKit diagnostics |
| `pnpm check:i18n` | Translation key changes |
| `pnpm build:static` | Production WebUI/build configuration changes |
| `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` | Rust formatting |
| `pnpm tauri:dev` | Manual desktop test, requires a working Tsunagu backend |

`package.json` currently defines no `pnpm test` or lint script, and the
frontend does not have a configured unit-test runner. Do not spend time
trying to run a test command that the project does not define. If you add a
test tool as part of a proposed change, keep that scope explicit and discuss
it with maintainers.

The repository's GitHub workflows focus on release builds and a manually
triggered static WebUI build; they are not a replacement for running the
checks above before a pull request.

## Manual UI smoke test

Use the development app and verify what your change affects:

1. Navigate to the updated screen or open the affected reader/player mode.
2. Check the normal state and an empty or no-results state.
3. Check loading and server/network error behavior when relevant.
4. Check a narrow window or supported input method if the UI is responsive or
   input-specific.
5. Confirm that switching themes does not make the feature unreadable.
6. For translated text changes, check the locale(s) you modified.

For visible changes, a screenshot in the PR is often the clearest verification.

## API-dependent features

The default server URL is `http://localhost:6007`. Verify the app is connected
to the intended Tsunagu instance before diagnosing an API change as a UI
failure. If both repositories are changing, use a local Tsunagu build as
described in [Moku–Tsunagu development](cross-repo.md).

When the server schema or behavior changes, test the feature against the
affected server version. A frontend type check alone cannot verify that a
GraphQL field exists or that the server applies the expected behavior.

## Native desktop changes

For Rust commands, file access, server management, or window behavior:

1. Run Rust formatting validation.
2. Launch with `pnpm tauri:dev`.
3. Exercise the native action from the UI.
4. Check logs and failure behavior, not only the successful path.
5. Test on the target OS when practical; native behavior can vary by platform.

## Save a checkpoint

After a verification pass, note the command that passed and any manual steps
you completed. When returning to the work later, run `git status --short`
first, then repeat the narrow check for your next change.
