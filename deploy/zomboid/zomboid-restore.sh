#!/bin/bash
# Put a Zomboid backup back in place. Started by the panel, or by hand:
#   sudo systemctl start zomboid-restore@2026-12-21-12-00.service
# Progress: journalctl -t pz-restore
# To only test a backup, without stopping or changing anything:
#   sudo /opt/classypanel/zomboid-restore.sh --check 2026-12-21-12-00
# zomboid-check.timer does that every month with "newest". For another server, like zomboid2: sudo PZ_ID=zomboid2 PZ_BASE=/opt/zomboid2 and then the same.
#
# The backup is checked and unpacked before the server is stopped. The current world is
# renamed to data-before-restore-<time>, never deleted. If the swap fails, it is put back.
set -euo pipefail
BASE=${PZ_BASE:-/opt/zomboid} UNIT=${PZ_ID:-zomboid}.service RUNAS=${PZ_ID:-zomboid}  # another server's units and the tests point these elsewhere
RCON=${PZ_RCON:-/opt/classypanel/rcon.py}
# That user can change what's in $BASE, and could put a link there that leads anywhere. So root only stops and starts the server here,
# and everything that touches those files runs as that user, who only gets at what's theirs.
as_zomboid() { if [ "$(id -u)" = 0 ]; then (cd / && exec runuser -u "$RUNAS" -- "$@"); else "$@"; fi; }
check=no
if [ "${1:-}" = --check ]; then check=yes; shift; fi
id=${1:-}
if [ "$check$id" = yesnewest ]; then
  id=$(as_zomboid find "$BASE/backups" -maxdepth 1 -name 'server-*.tar.gz.sha256' -printf '%f\n' | sort | tail -n 1)
  [ -n "$id" ] || { echo "There's no backup to test yet."; exit 0; }
  id=${id#server-}
  id=${id%.tar.gz.sha256}
fi
[[ $id =~ ^[0-9]{4}(-[0-9]{2}){4}$ ]] || { echo "ERROR: not a backup name: $id"; exit 1; }
name="server-$id.tar.gz"
world=$(as_zomboid cat "$BASE/name")
stamp=$(date +%F-%H-%M-%S)
new="$BASE/.restore-$stamp"
aside="$BASE/data-before-restore-$stamp"
was_running=no
moved=no

finish() {
  rc=$?
  trap - EXIT
  if [ $rc -ne 0 ]; then
    if [ "$moved" = yes ]; then
      [ ! -e "$BASE/data" ] || as_zomboid mv -T "$BASE/data" "$new/failed" || true
      as_zomboid mv -T "$aside" "$BASE/data" && echo "The world you had is back in place."
    fi
    if [ "$check" = yes ]; then
      echo "ERROR: $name didn't pass its test. Make a new backup, and test that one."
    else
      echo "ERROR: the restore of $name failed. Nothing was lost."
    fi
  fi
  as_zomboid rm -rf -- "$new" || echo "NOTE: $new couldn't be deleted. It can go."
  if [ "$was_running" = yes ]; then
    systemctl start "$UNIT" || { echo "ERROR: the server did not start again"; rc=1; }
  fi
  exit $rc
}

# Share the backup script's lock, so a backup and a restore can't overlap. The server's own user holds it, until this script ends.
coproc LOCK { as_zomboid flock -n "$BASE/backups/.lock" sh -c 'echo locked; exec cat' 2>/dev/null; }
read -r held <&"${LOCK[0]:-}" 2>/dev/null || held=no
[ "$held" = locked ] || { echo "ERROR: a backup is running. Try again when it is done."; exit 1; }

trap finish EXIT
echo "Checking $name"
as_zomboid sh -c 'cd "$1" && sha256sum --status -c "$2.sha256"' sh "$BASE/backups" "$name"
as_zomboid install -d -m 750 "$new"
echo "Unpacking $name"
as_zomboid tar -xzpf "$BASE/backups/$name" -C "$new"
# Is this world in it?
as_zomboid sh -c '[ -d "$1" ] && [ ! -L "$1" ] && [ -d "$1/Saves/Multiplayer/$2" ] && [ -s "$1/db/$2.db" ]' sh "$new/data" "$world" ||
  { echo "There's no world called $world in it."; exit 1; }
if [ "$check" = yes ]; then
  echo "OK: $name is intact and unpacks fully ($(as_zomboid du -sh "$new/data" | cut -f1)). Nothing was changed."
  exit 0
fi

if systemctl is-active --quiet "$UNIT"; then
  was_running=yes
  # Anyone playing gets a 30 second countdown across their screen first, like on Minecraft.
  export MCRCON_HOST=127.0.0.1 MCRCON_PORT=${PZ_RCON_PORT:-27015} MCRCON_PASS
  MCRCON_PASS=$(as_zomboid cat "$BASE/rcon.pass")
  say() { timeout 10 python3 -I "$RCON" "servermsg \"$1\"" >/dev/null 2>&1 || true; }
  here=$(timeout 10 python3 -I "$RCON" players 2>/dev/null || true)
  if [[ $here =~ \(([0-9]+)\) ]] && [ "${BASH_REMATCH[1]}" -gt 0 ]; then
    for left in 30 20 10 5; do
      say "Going back to an earlier backup in $left seconds."
      sleep $(( left > 10 ? 10 : 5 ))
    done
  fi
  echo "Stopping the server"
  systemctl stop "$UNIT"
fi
if systemctl is-active --quiet "$UNIT"; then echo "ERROR: the server is still running"; exit 1; fi

as_zomboid mv -T "$BASE/data" "$aside"
moved=yes
as_zomboid mv -T "$new/data" "$BASE/data"
moved=no
echo "OK: restored $name. The world from before is in $aside"
