# Moku frontend development

The frontend is SvelteKit, Svelte 5, and TypeScript. Most features can be
worked on in a browser with `pnpm dev`; a running Tsunagu server is still
needed for server-backed screens.

## Project-specific Svelte and TypeScript details

- Svelte components use `.svelte`; shared logic and types use `.ts`.
- Reactive state modules use `.svelte.ts` and Svelte 5 runes. The Vite
  configuration enables runes for project Svelte files.
- The `#lib/*` import alias points to `src/lib/*`.
- SvelteKit routes live under `src/routes/`; feature UI and state are grouped
  under `src/lib/components/` and `src/lib/state/`.
- GraphQL operations are written in the Tsunagu server adapters and passed to
  `gql<T>()`. There is no generated frontend GraphQL client.

When adding an operation, keep the query, its TypeScript response type, and
the feature's loading/error behavior together in the existing adapter/state
patterns. See [the architecture guide](architecture.md) for a feature trace.

## A practical UI change loop

1. Start the frontend and server using [the setup guide](setup.md).
2. Locate the route and feature component.
3. Check the owning state module and server adapter before changing component
   state or calling the API.
4. Implement the smallest change that preserves existing platform behavior.
5. Run `pnpm check`; run `pnpm check:i18n` if text or locale data changed.
6. Exercise normal, empty, loading, and error states that apply to the feature.
7. Check the result at a narrow window size and include a screenshot if the
   change is visual.

## Translations

User-facing labels belong in the locale files under `src/lib/i18n/locales/`
and should use the existing translation helper. The project includes English
and Simplified Chinese locale files.

1. Add or update the message in the relevant locale JSON.
2. Use the same key through the translation helper in the component.
3. Run:

   ```sh
   pnpm check:i18n
   ```

4. Read [the detailed translation instructions](../TRANSLATING.md) for
   translation-specific conventions.

## Themes and reusable controls

Theme tokens and theme behavior live under `src/lib/styles/` and
`src/lib/core/theme.ts`. Prefer existing semantic tokens over fixed colors so
the UI remains legible across themes. Look for an existing shared control
before adding a new one; reusable UI is generally under
`src/lib/components/shared/`.

Reader and player changes may affect different content types and input
devices. Check the related manga, novel, and anime feature modules and include
a manual test for the mode you changed.

## Related guides

- [Architecture and code map](architecture.md)
- [Testing and visual smoke checks](testing.md)
- [Tauri/native feature development](desktop.md)
- [Tsunagu API changes](cross-repo.md)
