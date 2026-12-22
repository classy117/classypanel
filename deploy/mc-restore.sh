#!/bin/bash
# Put a Minecraft backup back in place. Started by the panel, or by hand:
#   sudo systemctl start minecraft-restore@2026-12-18-12-00.service
# Progress: journalctl -t mc-restore
# To only test a backup, without stopping or changing anything:
#   sudo /opt/classypanel/mc-restore.sh --check 2026-12-18-12-00
# minecraft-check.timer does that every month with "newest".
#
# The backup is checked and unpacked before the server is stopped. The current world is
# renamed to server-before-restore-<time>, never deleted. If the swap fails, it is put back.
set -euo pipefail
[ -n "${MC_BASE:-}" ] || [ ! -r /opt/classypanel/minecraft.env ] || . /opt/classypanel/minecraft.env  # where things are on this computer
BASE=${MC_BASE:-/opt/minecraft}
UNIT=${MC_UNIT:-minecraft.service}
RUNAS=${MC_USER:-minecraft}
check=no
if [ "${1:-}" = --check ]; then check=yes; shift; fi
id=${1:-}
if [ "$check$id" = yesnewest ]; then
  id=$(cd "$BASE/backups" && printf '%s\n' server-*.tar.gz.sha256 | sort | tail -n 1)
  id=${id#server-}
  id=${id%.tar.gz.sha256}
fi
[[ $id =~ ^[0-9]{4}(-[0-9]{2}){4}$ ]] || { echo "ERROR: not a backup name: $id"; exit 1; }
name="server-$id.tar.gz"
stamp=$(date +%F-%H-%M-%S)
new="$BASE/.restore-$stamp"
aside="$BASE/server-before-restore-$stamp"
was_running=no
moved=no

finish() {
  rc=$?
  trap - EXIT
  if [ $rc -ne 0 ]; then
    if [ "$moved" = yes ]; then
      [ ! -e "$BASE/server" ] || mv -T "$BASE/server" "$new/failed"
      mv -T "$aside" "$BASE/server" && echo "The world you had is back in place."
    fi
    if [ "$check" = yes ]; then
      echo "ERROR: $name didn't pass its test. Make a new backup, and test that one."
    else
      echo "ERROR: the restore of $name failed. Nothing was lost."
    fi
  fi
  rm -rf -- "$new"
  if [ $rc -ne 0 ] && [ "$check$was_running" = nono ] && grep -qs "earlier backup" "${NOTICE_FILE:-/run/classypanel-notice/notice}"; then
    # The panel told players this was coming.
    runuser -u "$RUNAS" -- bash "$(dirname "$(readlink -f "$0")")/mc-tell.sh" "Never mind, the server stays as it is." || true
  fi
  if [ "$was_running" = yes ]; then
    systemctl start "$UNIT" || { echo "ERROR: the server did not start again"; rc=1; }
  fi
  exit $rc
}

# Backups from before an upgrade are set aside in their own folder.
from="$BASE/backups"
[ -f "$from/$name" ] || from="$BASE/kept-backups"

# Share the backup script's lock, so a backup and a restore can't overlap.
exec 9<"$BASE/backups/.lock"
wait=0; [ "$check" = no ] || wait=900
flock -w "$wait" 9 || { echo "ERROR: a backup is running. Try again when it is done."; exit 1; }

trap finish EXIT
echo "Checking $name"
# Everything that reads the archive runs as the minecraft user, not as root.
runuser -u "$RUNAS" -- sh -c 'cd "$1" && sha256sum --status -c "$2.sha256"' sh "$from" "$name"
install -d -o "$RUNAS" -g "$RUNAS" -m 750 "$new"
echo "Unpacking $name"
runuser -u "$RUNAS" -- tar -xzpf "$from/$name" -C "$new"
[ -d "$new/server" ] && [ ! -L "$new/server" ] && [ -f "$new/server/server.properties" ]
if [ "$check" = yes ]; then
  # Is there really a world in it, in one piece?
  world=$(sed -n 's/^level-name=//p' "$new/server/server.properties" | tr -d '\r' | head -n 1)
  world="$new/server/${world:-world}"
  runuser -u "$RUNAS" -- gzip -t "$world/level.dat" || { echo "The world in it is damaged or missing."; exit 1; }
  [ -n "$(find "$world" -name '*.mca' -size +0 -print -quit)" ] || { echo "The world in it is empty."; exit 1; }
  echo "OK: $name is intact and unpacks fully ($(du -sh "$new/server" | cut -f1)). Nothing was changed."
  exit 0
fi

if systemctl is-active --quiet "$UNIT"; then
  was_running=yes
  echo "Stopping the server"
  systemctl stop "$UNIT"
fi
if systemctl is-active --quiet "$UNIT"; then echo "ERROR: the server is still running"; exit 1; fi

mv -T "$BASE/server" "$aside"
moved=yes
mv -T "$new/server" "$BASE/server"
moved=no
echo "OK: restored $name. The world from before is in $aside"
