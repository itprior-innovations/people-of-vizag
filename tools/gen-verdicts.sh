#!/usr/bin/env bash
# Regenerate public/row-verdicts.json from the geometry that was just built.
#
# The dock's walkable count is a property of the build, not of a visit, so it ships as data. That
# data is only honest if it is produced from the same geometry it describes: this runs the row probe
# against the freshly built output in a headless browser and writes the verdicts back into public/,
# which the next build copies out. A stale file would quietly lie about the street, so the caller
# always rebuilds after this runs.
set -euo pipefail
REPO=/tmp/vizag-hotfix
SERVE=/tmp/serve
PORT=${1:-8951}
PROFILE=/tmp/cprof-verdicts

# The app is built under the /people-of-vizag base path, so it is served from a parent directory
# rather than from the site root: served at /, every asset request 404s and the probe finds nothing.
rm -rf "$PROFILE" /tmp/verdicts-serve
mkdir -p /tmp/verdicts-serve
cp -r "$SERVE" /tmp/verdicts-serve/people-of-vizag
python3 -m http.server "$PORT" --directory /tmp/verdicts-serve >/tmp/http-verdicts.log 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
sleep 2

CPORT=9750 node "$REPO/tools/genverdicts.mjs" "http://127.0.0.1:$PORT/people-of-vizag/?enter&places=open&time=11:00&rowprobe=1" "$REPO/public/row-verdicts.json"
