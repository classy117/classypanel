#!/bin/bash
# Updates classypanel to a signed release from GitHub, as chosen under "panel updates" on the settings page.
# classypanel-self-update.service runs it as root. It reads the version the panel asked for, checks it again, and
# downloads and checks the release itself, without trusting what the panel was told. Then it runs that release's
# install.sh, which never stops or restarts Minecraft. Or by hand:
#   sudo /opt/classypanel/self-update.sh 1.31.0
# Releases are kept in /var/lib/classypanel/releases, the newest two.
set -euo pipefail
answers=${SELF_UPDATE_ANSWERS:-/var/lib/classypanel-sessions/self-update.json}
releases=${SELF_UPDATE_DIR:-/var/lib/classypanel/releases}
here=${CLASSYPANEL_HOME:-/opt/classypanel}
version=${1:-}
if [ -z "$version" ]; then
  [ -f "$answers" ] || { echo "ERROR: nothing was asked for"; exit 1; }
  version=$(python3 -I -c 'import json, sys
v = json.load(open(sys.argv[1])).get("version")
print(v if isinstance(v, str) else "")' "$answers" 2>/dev/null || true)
  rm -f "$answers"  # used once
fi
[[ $version =~ ^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$ ]] || { echo "ERROR: that isn't a version"; exit 1; }
now=$(sed -n 's/^## \([0-9][0-9.]*\): .*/\1/p' "$here/static/patch-notes.md" | head -n 1)
python3 -I -c 'import sys
n = lambda v: tuple(int(p) for p in v.split("."))
sys.exit(0 if n(sys.argv[1]) > n(sys.argv[2]) else 1)' "$version" "$now" || { echo "ERROR: classypanel is on $now already, which isn't older than $version"; exit 1; }

install -d -m 755 "$releases"
folder="$releases/$version"
rm -rf "$folder" "$folder.part"  # one from an earlier try is fetched and checked again
echo "Downloading classypanel $version from GitHub, and checking its signature and every file."
CLASSYPANEL_SIGNERS="$here/release-signers" python3 -I "$here/release.py" get "$version" "$folder" >/dev/null
echo "Checked. Installing it."
if ! bash "$folder/install.sh"; then
  echo "ERROR: the install of $version stopped. What it said is above. The panel you had keeps running."; exit 1
fi
# The newest two stay, so the one that's running is always among them.
ls -1 "$releases" | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | head -n -2 | while read -r old; do rm -rf "${releases:?}/$old"; done
echo "OK: classypanel is on $version now"
