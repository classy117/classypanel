#!/bin/bash
# Builds the Project Zomboid server that someone asked for on the panel's first page. classypanel-build-zomboid.service
# runs this as root; the panel itself can only start that unit. The answers come from a file the panel wrote, so every one
# of them is checked again here before install-zomboid.sh gets it. backup-times.sh then sets the backup times chosen with it.
# It does nothing on a computer that has a Zomboid server.
# Progress: journalctl -t pz-build
set -euo pipefail
answers=${BUILD_ANSWERS:-/var/lib/classypanel-sessions/build-zomboid.json}  # the tests point these elsewhere
[ -r "$answers" ] || { echo "ERROR: nothing was asked for"; exit 1; }
args=$(python3 -I - "$answers" <<'PY'
import json, re, sys
wish = json.load(open(sys.argv[1]))
memory, hours = wish.get("memory"), wish.get("hours", "0,12")
if not (isinstance(memory, str) and re.fullmatch(r"[2-9]|[1-5][0-9]|6[0-4]", memory)) or wish.get("terms") is not True or \
        not (isinstance(hours, str) and re.fullmatch(r"([0-9]|1[0-9]|2[0-3])(,([0-9]|1[0-9]|2[0-3])){0,23}", hours)):
    sys.exit("ERROR: the answers from the panel don't look right")
print(memory, hours)
PY
)
rm -f "$answers"
read -r memory hours <<<"$args"
if [ -e "${CLASSYPANEL_UNIT_DIR:-/etc/systemd/system}/zomboid.service" ]; then echo "ERROR: this computer already has a Zomboid server"; exit 1; fi
source=$(cat "${BUILD_SOURCE:-/opt/classypanel/source}")
echo "Building a Project Zomboid server ($memory GB of memory)"
if bash "$source/deploy/zomboid/install-zomboid.sh" --memory "$memory" --agree-steam --yes; then
  # Its backups at the times chosen with it. The timer is there now.
  bash "$(dirname "$0")/backup-times.sh" zomboid-backup.timer "$hours" ||
    echo "The backups stay at noon and midnight. Their times can be changed on the panel's settings page."
  echo "OK: the Zomboid server is built. Press start when you want to play."
else
  echo "ERROR: building the Zomboid server stopped. What it said is above. You can try again, it goes on where it was."
  exit 1
fi
