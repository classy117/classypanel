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
# That user can change what's in $BASE, and could put a link there that leads anywhere. So root only stops and starts the server here,
# and everything that touches those files runs as that user, who only gets at what's theirs.
as_user() { (cd / && exec runuser -u "$RUNAS" -- "$@"); }  # from /, because that user may not look in the folder you're in

finish() {
  rc=$?
  trap - EXIT
  if [ $rc -ne 0 ]; then
    if [ "$moved" = yes ]; then
      [ ! -e "$BASE/server" ] || as_user mv -T "$BASE/server" "$new/failed" || true
      as_user mv -T "$aside" "$BASE/server" && echo "The world you had is back in place."
    fi
    if [ "$check" = yes ]; then
      echo "ERROR: $name didn't pass its test. Make a new backup, and test that one."
    else
      echo "ERROR: the restore of $name failed. Nothing was lost."
    fi
  fi
  as_user rm -rf -- "$new" || echo "NOTE: $new couldn't be deleted. It can go."
  if [ $rc -ne 0 ] && [ "$check$was_running" = nono ] && grep -qs "earlier backup" "${NOTICE_FILE:-/run/classypanel-notice/notice}"; then
    # The panel told players this was coming.
    as_user bash "$(dirname "$(readlink -f "$0")")/mc-tell.sh" "Never mind, the server stays as it is." || true
  fi
  if [ "$was_running" = yes ]; then
    systemctl start "$UNIT" || { echo "ERROR: the server did not start again"; rc=1; }
  fi
  exit $rc
}

# Backups from before an upgrade are set aside in their own folder.
from="$BASE/backups"
[ -f "$from/$name" ] || from="$BASE/kept-backups"

wait=0; [ "$check" = no ] || wait=900
# Share the backup script's lock, so a backup and a restore can't overlap. The server's own user holds it, until this script ends.
coproc LOCK { as_user flock -w "$wait" "$BASE/backups/.lock" sh -c 'echo locked; exec cat' 2>/dev/null; }
read -r held <&"${LOCK[0]:-}" 2>/dev/null || held=no
[ "$held" = locked ] || { echo "ERROR: a backup is running. Try again when it is done."; exit 1; }

trap finish EXIT
echo "Checking $name"
as_user sh -c 'cd "$1" && sha256sum --status -c "$2.sha256"' sh "$from" "$name"
as_user install -d -m 750 "$new"
echo "Unpacking $name"
as_user tar -xzpf "$from/$name" -C "$new"
as_user sh -c '[ -d "$1" ] && [ ! -L "$1" ] && [ -f "$1/server.properties" ]' sh "$new/server"
if [ "$check" = yes ]; then
  # Is there really a world in it, in one piece?
  world=$(as_user sed -n 's/^level-name=//p' "$new/server/server.properties" | tr -d '\r' | head -n 1)
  world="$new/server/${world:-world}"
  as_user gzip -t "$world/level.dat" || { echo "The world in it is damaged or missing."; exit 1; }
  [ -n "$(as_user find "$world" -name '*.mca' -size +0 -print -quit)" ] || { echo "The world in it is empty."; exit 1; }
  echo "OK: $name is intact and unpacks fully ($(as_user du -sh "$new/server" | cut -f1)). Nothing was changed."
  exit 0
fi

if systemctl is-active --quiet "$UNIT"; then
  was_running=yes
  echo "Stopping the server"
  systemctl stop "$UNIT"
fi
if systemctl is-active --quiet "$UNIT"; then echo "ERROR: the server is still running"; exit 1; fi

as_user mv -T "$BASE/server" "$aside"
moved=yes
as_user mv -T "$new/server" "$BASE/server"
moved=no
echo "OK: restored $name. The world from before is in $aside"
