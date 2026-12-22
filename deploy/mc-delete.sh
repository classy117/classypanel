#!/bin/bash
# Delete one Minecraft backup. Started by the panel when someone asks for that, or by hand:
#   sudo systemctl start minecraft-delete@2026-12-18-12-00.service
# It can't be undone. The last backup that passed its check is never deleted.
set -euo pipefail
shopt -s nullglob
[ -n "${MC_BASE:-}" ] || [ ! -r /opt/classypanel/minecraft.env ] || . /opt/classypanel/minecraft.env  # where things are on this computer
BASE=${MC_BASE:-/opt/minecraft}
id=${1:-}
[[ $id =~ ^[0-9]{4}(-[0-9]{2}){4}$ ]] || { echo "ERROR: not a backup name: $id"; exit 1; }
name="server-$id.tar.gz"

# Share the backup script's lock, so this can't run during a backup or a restore.
exec 9<"$BASE/backups/.lock"
flock -n 9 || { echo "ERROR: a backup or a restore is running. Try again when it is done."; exit 1; }

found=no others=0
for sum in "$BASE"/backups/server-*.tar.gz.sha256 "$BASE"/kept-backups/server-*.tar.gz.sha256; do
  [ -s "$sum" ] && [ -f "${sum%.sha256}" ] || continue
  if [ "${sum##*/}" = "$name.sha256" ]; then found=yes; else others=$((others + 1)); fi
done
[ "$found" = yes ] || { echo "ERROR: there is no backup called $name"; exit 1; }
[ "$others" -gt 0 ] || { echo "ERROR: $name is the only backup left, so it stays"; exit 1; }

# The check file goes first: without it, a half-deleted backup is never listed or restored.
rm -f -- "$BASE/backups/$name.sha256" "$BASE/kept-backups/$name.sha256"
rm -f -- "$BASE/backups/$name" "$BASE/kept-backups/$name"
echo "OK: deleted $name because someone asked for that in the panel"
