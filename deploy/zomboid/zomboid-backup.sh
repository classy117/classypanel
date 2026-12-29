#!/bin/bash
# Back up the Zomboid world, with a check. zomboid-backup.timer runs it (noon and midnight unless set otherwise on the panel), and the panel's
# "back up now" button starts it too. By hand: sudo systemctl start zomboid-backup
# - The world, its players and its settings (/opt/zomboid/data) go in. The game itself doesn't, Steam has that.
# - A backup only counts once it has been read back in full (gzip -t).
# - Old backups are removed only after a new one passes; the newest $KEEP are kept.
# - At the scheduled times, while Zomboid is off and nothing changed since the last backup, it makes no new one.
# - Every run is logged: journalctl -t pz-backup
set -u
BASE=${PZ_BASE:-/opt/zomboid}  # another server's units and the tests point these elsewhere
ID=${PZ_ID:-zomboid} TAG=pz-backup${PZ_TAG:-}
RCON=${PZ_RCON:-/opt/classypanel/rcon.py}
DIR=$BASE/backups
KEEP=12
export MCRCON_HOST=127.0.0.1 MCRCON_PORT=${PZ_RCON_PORT:-27015}
MCRCON_PASS=$(cat "$BASE/rcon.pass") || { logger -t "$TAG" "ERROR: cannot read rcon.pass"; exit 1; }
export MCRCON_PASS

log()  { logger -t "$TAG" "$*"; echo "$*"; }
rcon() { timeout 120 python3 -I "$RCON" "$@" >/dev/null 2>&1; }

mkdir -p "$DIR"
exec 9>"$DIR/.lock"
flock -n 9 || { log "ERROR: another backup or a restore is already running"; exit 1; }

# Only the scheduled ones skip. "Back up now" always makes one.
fired=$(date -d "$(systemctl show -P LastTriggerUSec "$ID-backup.timer" 2>/dev/null)" +%s 2>/dev/null || echo 0)
newest=$(ls -1t "$DIR"/server-*.tar.gz.sha256 2>/dev/null | head -n 1)
if [ $(( $(date +%s) - fired )) -lt 120 ] && ! systemctl is-active -q "$ID.service" && [ -n "$newest" ] &&
   [ -z "$(find "$BASE/data" -newer "$newest" -not -path "$BASE/data/Logs*" -print -quit)" ]; then
  log "Skipped: Zomboid was off, and nothing changed since the last backup"
  exit 0
fi

name="server-$(date +%F-%H-%M).tar.gz"
tmp="$DIR/.incomplete-$name"
trap 'rm -f "$tmp"' EXIT

# If the server is running, tell everyone, and have it write everything to disk first.
if systemctl is-active -q "$ID.service" && rcon "servermsg \"The world is being backed up.\"" "save"; then
  sleep 5
fi

start=$(date +%s)
# Zomboid's own logs and its own backups stay out: they'd only make every backup bigger.
tar -czpf "$tmp" --warning=no-file-changed --exclude=data/Logs --exclude=data/backups -C "$BASE" data
rc=$?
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
