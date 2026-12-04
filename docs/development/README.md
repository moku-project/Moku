# Moku development handbook

Use this page as a map. You can follow one route and return here when you need
details; you do not have to read the whole handbook in order.

## Pick a route

### New to Moku development

1. Read [How Moku and Tsunagu fit together](architecture.md).
2. Follow [First-time setup](setup.md).
3. Use the short [contribution workflow](contributing.md) to choose an issue,
   make a branch, and open a pull request.
4. Keep [checking your work](testing.md) as you go.

### Familiar with web development

Start with [the frontend map](frontend.md). Read [Tauri and desktop
integration](desktop.md) only if the change uses native features or starts the
backend. Use [the testing guide](testing.md) for project-specific checks.

### Changing an API feature or server behavior

Read [Moku–Tsunagu development](cross-repo.md), then the
[Tsunagu development handbook](https://github.com/moku-project/Tsunagu/blob/main/docs/development/README.md).

## Topic guides

- [Setup by platform and development mode](setup.md)
- [Architecture and tracing a feature through the code](architecture.md)
- [Svelte, TypeScript, state, themes, and translations](frontend.md)
- [Tauri, Rust, and launching Tsunagu](desktop.md)
- [Validation and manual smoke tests](testing.md)
- [Coordinating changes with Tsunagu](cross-repo.md)
- [Issues, branches, and pull requests](contributing.md)
- [Language, tools, and glossary](tools-and-glossary.md)

## At a glance

| You want to… | Start here |
| --- | --- |
| Get the app running | [Setup](setup.md) |
| Find where a screen or behavior lives | [Architecture](architecture.md) |
| Change UI, application state, or translations | [Frontend guide](frontend.md) |
| Change native desktop behavior or server startup | [Desktop guide](desktop.md) |
| Decide which checks to run | [Testing guide](testing.md) |
| Change GraphQL behavior or use a local Tsunagu checkout | [Cross-repository guide](cross-repo.md) |
| Learn Git, TypeScript, Svelte, Rust, or Tauri | [Tools and glossary](tools-and-glossary.md) |

The root [contributor guide](../../CONTRIBUTING.md) is the quick start. This
handbook contains the longer project-specific explanations.
