# Moku tools and glossary

This page is a short orientation, not a prerequisite course. Use the project
guides for exact commands and return here when a term is unfamiliar.

## What each tool does here

| Tool or language | Role in Moku | Learn more |
| --- | --- | --- |
| Git | Tracks changes and supports branches and pull requests | [Git book](https://git-scm.com/book/en/v2) |
| Node.js | Runs the JavaScript/TypeScript development tools | [Node.js learning](https://nodejs.org/en/learn) |
| pnpm | Installs JavaScript packages and runs project scripts | [pnpm docs](https://pnpm.io/motivation) |
| TypeScript | Adds static types to JavaScript application logic | [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/intro.html) |
| Svelte | Builds interactive UI components | [Svelte tutorial](https://svelte.dev/tutorial) |
| SvelteKit | Provides Moku's route and app structure | [SvelteKit introduction](https://svelte.dev/docs/kit/introduction) |
| Rust | Implements native desktop-side functionality | [The Rust Book](https://doc.rust-lang.org/book/) |
| Tauri | Connects the web UI to native desktop APIs and packages the app | [Tauri v2 docs](https://v2.tauri.app/) |
| GraphQL | Defines requests between Moku and the Tsunagu server | [GraphQL learn](https://graphql.org/learn/) |
| Nix | Provides a repeatable Linux development shell and pinned dependencies | [Nix flakes overview](https://nixos.wiki/wiki/Flakes) |

## Glossary

- **API:** an interface one program uses to request data or actions from
  another.
- **Backend/server:** Tsunagu, which stores data and performs server-side work.
- **Frontend/client:** Moku's UI, which displays data and sends requests.
- **GraphQL operation:** a query or mutation Moku sends to Tsunagu.
- **GraphQL schema:** the types and operations the server offers.
- **Pull request (PR):** a proposal to review and merge a branch.
- **Smoke test:** a short manual check that the changed feature works in a
  running app.
- **Toolchain:** the compiler, runtime, and utilities needed to build a
  project.
- **WebUI:** the Moku interface served by Tsunagu for browser use.

## Continue learning

- [First-time setup](setup.md)
- [Architecture and feature tracing](architecture.md)
- [Frontend development](frontend.md)
- [Desktop development](desktop.md)
- [Testing](testing.md)
