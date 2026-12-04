# Moku contribution workflow

This page covers the repository-specific steps after you have chosen an issue
and completed [setup](setup.md).

## Before coding

1. Read the [Moku README](../../README.md) and search open issues and pull
   requests for related work.
2. Use the bug or feature issue templates when appropriate.
3. For a broad feature or a change that alters expected behavior, discuss the
   approach before investing in a large implementation.
4. Decide whether the work belongs in Moku, Tsunagu, or both. See
   [Moku–Tsunagu development](cross-repo.md).

No repository-specific branch naming or commit-message format is documented.
Use clear descriptive names and follow the existing code style in the area
you touch.

## Fork and branch

Replace `YOUR-NAME` with your GitHub account name:

```sh
git clone https://github.com/YOUR-NAME/Moku.git
cd Moku
git remote add upstream https://github.com/moku-project/Moku.git
git switch -c fix/short-description
```

Keep the branch focused on one change. Check `git status --short` before
committing so generated files, build output, and local data are not included
by accident.

## Open a pull request

Before opening a PR:

1. Run the relevant commands in [Testing](testing.md).
2. Manually exercise the affected feature.
3. For UI changes, include a screenshot when it helps reviewers understand
   the result.
4. For API work, link the related Tsunagu pull request.

The PR description should state:

- What problem is being solved and why.
- What changed, including any behavior or compatibility change.
- Commands and manual steps used to verify it.
- Related issues or cross-repository PRs.

If a check fails, say which command failed and include the useful error
context; do not report an unrun check as passing.

## Resume later

At the end of a work session, note the branch, files changed, last passing
check, and next small action in the issue or your task notes. On return, start
with `git status --short` and use that checkpoint.
