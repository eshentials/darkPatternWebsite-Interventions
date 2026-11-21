#!/usr/bin/env bash
# Starts the three study sites and the session runner. Ctrl+C stops all four.
# Expects the three repos side by side:
#   <folder>/darkPatternWebsite-Interventions   (this repo, TechBuy, port 5182)
#   <folder>/c2-darkpatterns                    (PaperNook, port 5181)
#   <folder>/c3-nodarkpatterns                  (NutriNova, port 5183)
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
PARENT="$(dirname "$HERE")"
LOG_DIR="$HERE/study/.logs"
mkdir -p "$LOG_DIR"

pids=()
cleanup() { kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

start() {
  local name="$1" dir="$2"; shift 2
  (cd "$dir" && "$@") >"$LOG_DIR/$name.log" 2>&1 &
  pids+=($!)
  echo "started $name (log: study/.logs/$name.log)"
}

# Each shop is BUILT and served with "vite preview", which never reloads open
# pages when code changes (audit B7: "npm run dev" hot-reloaded pages during P001).
# Run this script fresh before every session.
for dir in "$PARENT/c2-darkpatterns" "$HERE" "$PARENT/c3-nodarkpatterns"; do
  echo "building $(basename "$dir")…"
  (cd "$dir" && npm run build >/dev/null)
done

start bag-c2      "$PARENT/c2-darkpatterns"    npx vite preview
start techbuy-c1  "$HERE"                       npx vite preview
start protein-c3  "$PARENT/c3-nodarkpatterns"  npx vite preview
start runner      "$HERE"                       node study/session-runner/server.mjs

echo
echo "Session runner: http://localhost:5180"
echo "Press Ctrl+C to stop everything."
wait
