# Developing across Moku and Tsunagu

Moku and Tsunagu are separate repositories with a client/server contract.
Use this guide when a feature touches both or when you want Moku to run against
your local Tsunagu changes.

## Decide which repository owns the change

| Change | Repository |
| --- | --- |
| Layout, reader UI, preferences, client-side navigation | Moku |
| API behavior, persistence, extension source execution, download service | Tsunagu |
| GraphQL field or operation behavior | Usually both |
| Extension host RPC behavior | Tsunagu Go server, shared `proto/`, and Kotlin sandbox |
| Desktop process lifecycle or native integration | Moku; coordinate with Tsunagu if server behavior changes |

## GraphQL flow

Moku sends GraphQL requests to Tsunagu at `/api/graphql`. In Moku, start with:

- `src/lib/graphql/client.ts` for HTTP transport, authentication, and
  GraphQL error handling.
- `src/lib/server-adapters/tsunagu/` for domain operations and adapters.
- `src/lib/state/` and `src/lib/components/` for the user-facing behavior.

In Tsunagu, the schema and resolver implementations are under
`backend/internal/api/graph/`. The backend guide's
[GraphQL page](https://github.com/moku-project/Tsunagu/blob/main/docs/development/graphql.md)
explains schema changes and code generation.

For a new field or behavior:

1. Confirm the request/response shape and compatibility expectations.
2. Implement and test the server behavior in Tsunagu.
3. Update Moku's query, TypeScript response type, and UI behavior.
4. Link both pull requests and explain the intended merge order.

Moku has no generated TypeScript schema bindings, so client operations and
response types must be updated by hand. Keep optionality and nullability
consistent with the server schema.

## Test Moku against a local Tsunagu build

The Moku Nix shell uses the Tsunagu revision pinned in `flake.lock`, not a
separate local clone. To use your local Tsunagu checkout with the desktop app,
build the server and sandbox through Tsunagu's development process. When the
build produces `Tsunagu/dist/tsunagu-server` and `Tsunagu/dist/sandbox/`, run
Moku with:

```sh
export TSUNAGU_BIN="/path/to/Tsunagu/dist/tsunagu-server"
export TSUNAGU_RESOURCE_DIR="/path/to/Tsunagu/dist"
pnpm tauri:dev
```

PowerShell:

```powershell
$env:TSUNAGU_BIN = "C:\path\to\Tsunagu\dist\tsunagu-server.exe"
$env:TSUNAGU_RESOURCE_DIR = "C:\path\to\Tsunagu\dist"
pnpm tauri:dev
```

The resource directory is needed when the server must find the bundled
`sandbox/sandbox.jar` and `sandbox/runtime/`. If you only need to exercise
Moku's UI against a server that is already running, disable **Auto-start
server** and set its URL in **Settings → General** instead.

## Compatibility and review

The desktop release and server release may not move in lockstep. Avoid
assuming every user has the newest server when adding a client dependency on
a new field. For a breaking contract change, discuss migration or fallback
behavior with maintainers first.

The Moku and Tsunagu guides are maintained separately:
[Moku development handbook](README.md) ·
[Tsunagu development handbook](https://github.com/moku-project/Tsunagu/blob/main/docs/development/README.md).
