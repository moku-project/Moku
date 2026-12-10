#!/usr/bin/env bash
set -euo pipefail

# Stage the Tsunagu backend binary + Java sandbox into src-tauri/resources so
# `pnpm tauri:dev` / `pnpm build` can bundle them as Tauri sidecars.
#
# Tsunagu is expected as a sibling checkout somewhere nearby. We search several
# candidate locations so this works from plain clones, worktrees
# (~/Repos/Moku.worktrees/<anything>/...), and other layouts:
#
#   $TSUNAGU_DIR                        (explicit override)
#   <moku>/../Tsunagu                   (sibling of the Moku checkout)
#   <moku>/../../Tsunagu                (one level up from the Moku checkout)
#   ~/Repos/Tsunagu
#   ~/Repos/Moku/Tsunagu
#   <moku>/Tsunagu                      (nested inside the Moku checkout)
#
# The first candidate that contains backend/ wins; dist/sandbox/ is built
# automatically if missing.

MOKU_DIR="$(cd "$(dirname "$0")/.." && pwd)"
RES="$MOKU_DIR/src-tauri/resources"

candidates=(
  "${TSUNAGU_DIR:-}"
  "$MOKU_DIR/../Tsunagu"
  "$MOKU_DIR/../../Tsunagu"
  "$MOKU_DIR/Tsunagu"
  "$HOME/Repos/Tsunagu"
  "$HOME/Repos/Moku/Tsunagu"
  "$HOME/Documents/Tsunagu"
  "$HOME/Documents/Moku/Tsunagu"
  "$HOME/Documents/Repos/Tsunagu"
  "$HOME/Documents/Repos/Moku/Tsunagu"
  "$HOME/Documents/Github/Tsunagu"
  "$HOME/Documents/Github/Moku/Tsunagu"
  "$HOME/Github/Tsunagu"
  "$HOME/Github/Moku/Tsunagu"
)

TSUNAGU_DIR=""
for c in "${candidates[@]}"; do
  [ -n "$c" ] || continue
  c="$(cd "$c" 2>/dev/null && pwd || true)"
  [ -n "$c" ] || continue
  if [ -d "$c/backend" ]; then
    TSUNAGU_DIR="$c"
    break
  fi
done

[ -n "$TSUNAGU_DIR" ] || {
  echo "no Tsunagu checkout found — set TSUNAGU_DIR or place a checkout at one of:" >&2
  for c in "${candidates[@]}"; do
    [ -n "$c" ] && echo "  $c" >&2
  done
  exit 1
}

if [ ! -d "$TSUNAGU_DIR/dist/sandbox/runtime" ]; then
  echo "==> $TSUNAGU_DIR/dist/sandbox missing — running 'make dist' in Tsunagu"
  ( cd "$TSUNAGU_DIR" && nix develop --command sh -c 'make dist' )
fi
[ -d "$TSUNAGU_DIR/dist/sandbox/runtime" ] || {
  echo "no $TSUNAGU_DIR/dist/sandbox after 'make dist' — something failed" >&2; exit 1;
}

[ -d "$TSUNAGU_DIR/backend" ] || { echo "no backend/ in $TSUNAGU_DIR" >&2; exit 1; }

mkdir -p "$RES"
VER="$(cd "$TSUNAGU_DIR" && git describe --tags --always --dirty 2>/dev/null || echo dev)"

echo "==> using Tsunagu at $TSUNAGU_DIR"
echo "==> building tsunagu ($VER) for this host"
( cd "$TSUNAGU_DIR" && nix develop --command sh -c \
  "cd backend && go build -trimpath -ldflags '-s -w -X main.serverVersion=$VER' -o '$RES/tsunagu' ./cmd/server" )

echo "==> copying sandbox.jar + jlink runtime"
rm -rf "$RES/sandbox"
cp -r "$TSUNAGU_DIR/dist/sandbox" "$RES/sandbox"
chmod -R u+rwX "$RES/sandbox"

echo "==> staged:"
ls -la "$RES"
"$RES/tsunagu" --version
