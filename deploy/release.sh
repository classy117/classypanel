#!/bin/bash
# Makes a release of classypanel that every panel can update to from its settings page: a signed tag, vX.Y.Z, on
# GitHub. The version is the newest one in app/static/patch-notes.md. Run it from a clean checkout of main:
#   bash ~/classypanel/deploy/release.sh
#
# It signs "classypanel X.Y.Z" and the git tree of the files with ~/.ssh/classypanel-release, which asks for its
# password, and pushes only the tag. Panels check the signature against deploy/release-signers, and check every file
# they download against the tree, so nothing GitHub or anyone else changed gets installed.
#
# If the release fixes a security problem, add --security. That pushes a second signed tag, security-vX.Y.Z, and panels
# that are older close their friends' door until they're updated:
#   bash ~/classypanel/deploy/release.sh --security
#
# The first time, make the key: bash deploy/release.sh --new-key
# That writes its public half to deploy/release-signers. Commit that, and panels trust releases from then on.
# To take a release back before anyone has it: git push origin :refs/tags/vX.Y.Z && git tag -d vX.Y.Z
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
key=${CLASSYPANEL_RELEASE_KEY:-$HOME/.ssh/classypanel-release}
remote=${CLASSYPANEL_REMOTE:-origin}

if [ "${1:-}" = --new-key ]; then
  [ ! -e "$key" ] || { echo "There's already a key at $key. Nothing was changed."; exit 1; }
  install -d -m 700 "$(dirname "$key")"
  echo "Choose a password for the release key. Every release asks for it."
  ssh-keygen -q -t ed25519 -C classypanel-release -f "$key"
  { echo "# The key that signs classypanel releases. deploy/release.sh --new-key made it."
    echo "classypanel-release namespaces=\"classypanel-release\" $(cut -d' ' -f1,2 "$key.pub")"; } > deploy/release-signers
  echo "Done. Commit and push deploy/release-signers. Keep $key safe: whoever has it, and its password, can release."
  exit 0
fi
security=no
if [ "${1:-}" = --security ]; then security=yes; shift; fi
[ $# -eq 0 ] || { echo "I don't know $1. See the top of this file."; exit 1; }

[ -z "$(git status --porcelain)" ] || { echo "Some changes aren't committed. Commit them first. Nothing was released."; exit 1; }
version=$(sed -n 's/^## \([0-9][0-9.]*\): .*/\1/p' app/static/patch-notes.md | head -n 1)
[[ $version =~ ^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$ ]] || { echo "The newest patch note doesn't start with a version like 1.31.0. Nothing was released."; exit 1; }
grep -q '^classypanel-release ' deploy/release-signers || { echo "There's no release key yet: bash deploy/release.sh --new-key. Nothing was released."; exit 1; }
# What must never get out, one on each line, such as this computer's name. The list itself stays on this computer.
private=${CLASSYPANEL_PRIVATE:-${HOME:-}/.config/classypanel/private-names}
if [ -s "$private" ]; then
  found=$(git grep -lIiFf "$private" || true; git ls-files | grep -iFf "$private" || true
          git log --format='%h %an %ae %cn %ce %B' | grep -iFf "$private" | cut -c1-80 || true)
  [ -z "$found" ] || { printf 'Something private is in these files or commits:\n%s\nNothing was released.\n' "$found"; exit 1; }
fi
git fetch -q "$remote" main
[ "$(git rev-parse HEAD)" = "$(git rev-parse FETCH_HEAD)" ] || { echo "This isn't what's on GitHub's main. Push it there first. Nothing was released."; exit 1; }
! git ls-remote --exit-code --tags "$remote" "refs/tags/v$version" >/dev/null || { echo "v$version is already released. Add a new patch note first."; exit 1; }

tree=$(git rev-parse 'HEAD^{tree}')
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
printf 'classypanel %s\ntree %s\n' "$version" "$tree" > "$work/said"
ssh-keygen -q -Y sign -f "$key" -n classypanel-release "$work/said"
ssh-keygen -Y verify -f deploy/release-signers -I classypanel-release -n classypanel-release -s "$work/said.sig" < "$work/said" >/dev/null ||
  { echo "That key isn't the one in deploy/release-signers. Nothing was released."; exit 1; }
cat "$work/said" "$work/said.sig" > "$work/message"
if [ $security = yes ]; then
  printf 'classypanel %s fixes a security problem\n' "$version" > "$work/urgent"
  ssh-keygen -q -Y sign -f "$key" -n classypanel-release "$work/urgent"
  cat "$work/urgent" "$work/urgent.sig" > "$work/urgent-message"
fi
# Who made the tag: git's own settings. Without any, it says only classypanel, not this computer's name.
tag() {
  TZ=UTC git -c user.name="$(git config user.name || echo classypanel)" -c user.email="$(git config user.email || echo releases@classypanel.invalid)" \
    tag -a --cleanup=verbatim -F "$1" "$2"
}
tag "$work/message" "v$version"
git push -q "$remote" "refs/tags/v$version" || { git tag -d "v$version" >/dev/null; echo "The tag didn't reach GitHub. Nothing was released."; exit 1; }
if [ $security = yes ]; then
  tag "$work/urgent-message" "security-v$version"
  git push -q "$remote" "refs/tags/security-v$version" || { git tag -d "security-v$version" >/dev/null
    echo "WARNING: v$version is released, but older panels don't know it's a security fix: that tag didn't reach GitHub."; exit 1; }
  echo "Older panels close their friends' door until they have it."
fi
echo "Released classypanel $version. Panels see it within 6 hours, or straight away with \"check now\"."
