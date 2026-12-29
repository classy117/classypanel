#!/bin/bash
# Starts the Zomboid server. zomboid.service runs this as the zomboid user, and zomboid2.service for another one, with its folder in PZ_BASE.
# Its name comes from /opt/zomboid/name, its memory from /opt/zomboid/heap (like 4g), and is put back after every Steam update.
# The very first start makes the admin account, with the password in /opt/zomboid/admin.pass.
set -euo pipefail
HOME_DIR=${PZ_BASE:-/opt/zomboid}
NAME=$(tr -dc "a-z0-9_-" < "$HOME_DIR/name")
heap=$(tr -dc '0-9gGmM' < "$HOME_DIR/heap" 2>/dev/null || true)
[[ $heap =~ ^[0-9]+[gGmM]$ ]] || heap=4g
sed -i -E "s/\"-Xmx[0-9]+[gGmM]\"/\"-Xmx$heap\"/" "$HOME_DIR/server/ProjectZomboid64.json"
first=()
if [ ! -e "$HOME_DIR/data/db/$NAME.db" ]; then
  first=(-adminusername admin -adminpassword "$(cat "$HOME_DIR/admin.pass")")
fi
exec "$HOME_DIR/server/start-server.sh" -cachedir="$HOME_DIR/data" -servername "$NAME" "${first[@]}"
