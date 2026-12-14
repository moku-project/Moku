# Contributing

Setup is in the [README](README.md#development). Moku is the app; the server it talks to is
[Tsunagu](https://github.com/moku-project/Tsunagu), so most data bugs belong there.

## Before you open a pull request

- Open or find an issue first for anything bigger than a small fix, so we can agree on the approach.
- Fix the cause, not the symptom. If a fix needs a workaround, say why in the pull request.
- Keep it to one change. Unrelated clean-ups go in their own pull request.
- Run `pnpm check`, `pnpm check:i18n` and `pnpm test`; all must pass.

## Code

- Interface text goes through `t()`, with the key added to `en.json`. Translations are in
  [docs/TRANSLATING.md](docs/TRANSLATING.md).
- Overlays use the stacking layers in `src/app.css` (`--z-modal`, `--z-popover`, …), never a raw
  `z-index` above single digits.
- Reuse what's there before adding a helper, a component or a dependency.
- Comments say why, not what.

## Commits

Title Case, with a type: `Fix: Keep Search Results When Loading More`, `Feat: …`, `Clean Up: …`.
Reference the issue in the body (`Fixes #145`) so it closes when merged.
