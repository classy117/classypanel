#!/bin/bash
# Minecraft backup with a built-in check. Installed as @BASE@/tools/backup.sh by new-minecraft.sh
# and started by minecraft-backup.timer, at 00:00 and 12:00 unless other times are set on the panel.
# - A backup only counts once it has been read back in full (gzip -t).
# - Old backups are removed only after a new one passes; the newest $KEEP are kept.
# - Every run is logged: journalctl -t mc-backup@TAG@
set -u
DIR=@BASE@/backups
KEEP=12
MCRCON=@BASE@/tools/mcrcon/mcrcon
export MCRCON_HOST=127.0.0.1 MCRCON_PORT=@RCON_PORT@
MCRCON_PASS=$(cat @BASE@/tools/rcon.pass) || { logger -t mc-backup@TAG@ "ERROR: cannot read rcon.pass"; exit 1; }
export MCRCON_PASS

log()  { logger -t mc-backup@TAG@ "$*"; echo "$*"; }
rcon() { "$MCRCON" "$1" >/dev/null 2>&1; }

mkdir -p "$DIR"
exec 9>"$DIR/.lock"
flock -n 9 || { log "ERROR: another backup is already running"; exit 1; }

name="server-$(date +%F-%H-%M).tar.gz"
tmp="$DIR/.incomplete-$name"
online=no
cleanup() { [ "$online" = yes ] && rcon "save-on"; rm -f "$tmp"; }
trap cleanup EXIT

# If the server is running, pause world saving and flush everything to disk.
if rcon "save-off"; then
  online=yes
  rcon "save-all flush"
  sleep 5
fi

start=$(date +%s)
tar -czpf "$tmp" --warning=no-file-changed -C @BASE@ server
rc=$?
if [ "$online" = yes ]; then rcon "save-on"; online=no; fi
if [ $rc -gt 1 ]; then log "ERROR: $name could not be created (tar exit $rc)"; exit 1; fi

# The check: read the whole archive back.
if ! gzip -t "$tmp" 2>/dev/null; then
  log "ERROR: $name failed its check and was deleted"
  exit 1
fi

mv "$tmp" "$DIR/$name"
( cd "$DIR" && sha256sum "$name" > "$name.sha256" )
log "OK: $name ($(du -h "$DIR/$name" | cut -f1), $(( $(date +%s) - start ))s)"

# Prune: keep the newest $KEEP checked backups (ones with a .sha256 file).
ls -1t "$DIR"/server-*.tar.gz.sha256 2>/dev/null | tail -n +$((KEEP + 1)) | while read -r s; do
  rm -f "${s%.sha256}" "$s"
  log "Removed old backup $(basename "${s%.sha256}")"
done
