#!/bin/bash
# Preview extension pages in the browser for UI development.
# Tailwind watcher auto-recompiles styles.css on changes — just refresh the tab.
#
# Usage:
#   ./scripts/preview.sh              # open all pages individually + start watcher
#   ./scripts/preview.sh popup        # open just the popup
#   ./scripts/preview.sh --all        # open the combined preview (all pages + state toggles)
#   ./scripts/preview.sh --urls       # print URLs only

set -e
cd "$(dirname "$0")/.."

PAGES="popup.html options.html blocked.html onboarding.html"

start_watcher() {
  if ! pgrep -f "tailwindcss.*--watch" > /dev/null 2>&1; then
    echo "Starting Tailwind watcher..."
    npm run dev &
    echo "Watcher running (PID $!). Refresh browser tabs after edits."
  else
    echo "Tailwind watcher already running."
  fi
}

if [ "$1" = "--urls" ]; then
  for page in $PAGES; do
    echo "file://$(pwd)/$page"
  done
  echo ""
  echo "All-in-one: http://localhost:3210/scripts/preview-all.html"
  exit 0
fi

if [ "$1" = "--all" ]; then
  start_watcher
  echo "Starting local server on port 3210..."
  python3 -m http.server 3210 --bind 127.0.0.1 &
  SERVER_PID=$!
  sleep 0.5
  open "http://localhost:3210/scripts/preview-all.html"
  echo "Preview: http://localhost:3210/scripts/preview-all.html"
  echo "Server PID: $SERVER_PID (kill to stop)"
  wait
  exit 0
fi

if [ -n "$1" ]; then
  page="$1.html"
  if [ ! -f "$page" ]; then
    echo "Unknown page: $1"
    echo "Available: popup, options, blocked, onboarding"
    echo "Or use --all for the combined preview"
    exit 1
  fi
  open "$page"
else
  for page in $PAGES; do
    open "$page"
  done
fi

start_watcher
