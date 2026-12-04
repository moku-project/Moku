# Moku architecture and code map

Moku is the client application in a two-repository project. The UI can be
packaged as a native desktop app with Tauri or served as a WebUI by Tsunagu.

## Request and startup flow

```text
Svelte page/component
        │
        ├── UI state in src/lib/state/
        │
        └── Tsunagu adapter and GraphQL client
                    │ HTTP: /api/graphql (usually port 6007)
                    ▼
             Tsunagu Go server
```

In the desktop app, Rust/Tauri exposes native commands to the UI and can start
and supervise a Tsunagu child process. The web build does not use those native
commands; it connects to a server URL. The platform adapters separate those
differences so most interface code can be shared.

Moku's GraphQL client sends query strings directly. It does not generate
TypeScript API bindings from the server schema. Response types and operations
are therefore part of the client code and need to stay aligned with Tsunagu.

## Where to look

| Concern | Directory or file |
| --- | --- |
| Route-level pages | `src/routes/` |
| Feature screens and reusable UI | `src/lib/components/` |
| Reactive application state | `src/lib/state/` |
| GraphQL transport | `src/lib/graphql/client.ts` |
| Tsunagu operations and domain adapters | `src/lib/server-adapters/tsunagu/` |
| Common server adapter types | `src/lib/server-adapters/types.ts` |
| Platform-specific implementations | `src/lib/platform-adapters/` and `src/lib/platform-service/` |
| Shared app types and default settings | `src/lib/types/` |
| Native Tauri commands | `src-tauri/src/commands/` |
| Tsunagu process lifecycle | `src-tauri/src/backend.rs` |
| Theme definitions | `src/lib/styles/` |
| Translation runtime and locale files | `src/lib/i18n/` |

## Trace a feature before editing

For a visible feature, follow the path from the page to the server rather than
editing the first matching file only:

1. Find the route in `src/routes/`.
2. Find the feature component under `src/lib/components/`.
3. Find the state owner under `src/lib/state/`.
4. Find the operation or adapter under `src/lib/server-adapters/tsunagu/`.
5. Check how errors and loading/empty states are shown in nearby components.
6. If the operation is unsupported by the server, follow the API change in
   [Moku–Tsunagu development](cross-repo.md).

For native behavior, trace the UI platform service to the relevant Tauri
command in `src-tauri/src/commands/`. Browser execution cannot validate
desktop-only file access, process management, or window behavior.

## Data and state boundaries

- Components render features and handle view-level interaction.
- State modules retain and coordinate feature state.
- Server adapters group calls by domain so UI components do not have to build
  GraphQL requests themselves.
- The GraphQL client handles HTTP transport, authentication headers, and
  GraphQL errors.
- Platform adapters provide desktop and web implementations behind shared
  interfaces.

When modifying behavior, reuse the existing owner for that behavior rather
than introducing a second state cache or issuing a one-off API call from a
component. Check adjacent code before choosing where logic belongs.

## UI text and visual behavior

Moku has translated interface text. Add or change user-facing strings through
the translation system and follow [the translation guide](../TRANSLATING.md).
Run `pnpm check:i18n` after translation changes.

The app supports multiple themes and reader layouts. Prefer existing theme
tokens and component patterns over hard-coded colors or one-off layout
behavior. For a visual change, include a screenshot in the pull request when
it makes the result easier to review.

## Related guides

- [Frontend development](frontend.md)
- [Tauri and desktop integration](desktop.md)
- [Testing and smoke checks](testing.md)
- [Moku–Tsunagu integration](cross-repo.md)
