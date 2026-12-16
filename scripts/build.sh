#!/bin/sh
# The build, and the one rule that has nearly shipped twice: a deploy must not run on a tree with
# uncommitted changes. A dirty build stamps itself "<sha>-dirty", the marker stops matching the commit
# it claims to be, and the read-back that catches it is a person remembering to look. So the refusal
# lives here, in the build, where it cannot be forgotten.
#
#   sh scripts/build.sh              build; refuses if the tree is dirty
#   sh scripts/build.sh --allow-dirty  build for a local look only, stamped "-dirty"
set -e
cd "$(dirname "$0")/.."
if ! git diff --quiet || ! git diff --cached --quiet; then
  if [ "$1" != "--allow-dirty" ]; then
    echo "build refused: the working tree has uncommitted changes, so any stamp would be <sha>-dirty." >&2
    echo "commit them, or pass --allow-dirty for a local build you will not deploy." >&2
    exit 3
  fi
fi
B=$(git rev-parse --short HEAD)
if ! git diff --quiet || ! git diff --cached --quiet; then B="$B-dirty"; fi
# The export directory is removed first. Turbopack's cache reused out/index.html on 16 Dec and the
# deploy shipped a page whose meta said ed59cf7 under a build-id.txt that said b9b1f54: a stale page
# with a fresh marker is worse than a stale marker, because the marker is what everyone checks.
rm -rf out
STATIC_EXPORT=1 NEXT_PUBLIC_BUILD_ID="$B" npx next build > /tmp/build-last.log 2>&1
rc=$?
if [ $rc -eq 0 ]; then
  node scripts/check-walkable-places.mjs >> /tmp/build-last.log 2>&1 || rc=$?
  node scripts/assert-static.mjs >> /tmp/build-last.log 2>&1 || rc=$?
  NEXT_PUBLIC_BUILD_ID="$B" node scripts/stamp-build.mjs >> /tmp/build-last.log 2>&1 || rc=$?
fi
echo "build exit=$rc id=$B"
exit $rc
