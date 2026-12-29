#!/bin/bash
# Takes Zomboid out of the panel and off this computer's services. Its world, backups and files stay in /opt/zomboid.
#   sudo bash ~/classypanel/deploy/zomboid/uninstall-zomboid.sh
# To also delete the world and the server files afterwards: sudo rm -rf /opt/zomboid && sudo userdel zomboid
# If you have more of them, this takes out the first one and leaves the others. For another one, say which: uninstall-zomboid.sh zomboid2
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
ID=${1:-zomboid}
[[ $ID =~ ^zomboid([2-9]|[1-9][0-9])?$ ]] || { echo "$ID isn't a Zomboid server. Nothing was changed."; exit 1; }
units=/etc/systemd/system workshop=classypanel-workshop
[ "$ID" = zomboid ] || workshop=classypanel-workshop-$ID
[ "$ID" = zomboid ] || [ -e "$units/$ID.service" ] || { echo "There's no $ID here. Nothing was changed."; exit 1; }
# What the others use stays.
others=$(python3 -I ../render.py --more /etc/classypanel/servers.json ../servers.json zomboid | grep -vxF "$ID" || true)
[ "$ID" = zomboid ] || [ ! -e "$units/zomboid.service" ] || others="zomboid $others"
port=16261
[ "$ID" = zomboid ] || port=$(sed -n 's/^DefaultPort=\([0-9]\+\).*/\1/p' "/opt/$ID/data/Server/$ID.ini" 2>/dev/null | tail -n 1)
systemctl stop "$ID.service" 2>/dev/null || true
systemctl disable -q --now "$ID-backup.timer" "$ID-check.timer" "$ID-backup-list.path" "$ID-backup-list.service" "classypanel-$ID.socket" "$workshop.socket" "classypanel-$ID-download.socket" 2>/dev/null || true
[ ! -e "$units/classypanel-$ID-copies.socket" ] || systemctl disable -q --now "classypanel-$ID-copies.socket" 2>/dev/null || true
systemctl stop "classypanel-$ID.service" "$workshop.service" 2>/dev/null || true
rm -f "$units/$ID.service" "$units/$ID"-{backup.service,backup.timer,restore@.service,delete@.service,backup-list.service,backup-list.path,check.service,check.timer} \
      "$units/classypanel-$ID".{socket,service} "$units/$workshop".{socket,service} "$units/classypanel-$ID"-{download.socket,download@.service,copies.socket,copies@.service} \
      "$units/classypanel.service.d/$ID.conf" "/etc/polkit-1/rules.d/49-classypanel-$ID.rules" "/var/lib/classypanel/$ID-backups" \
      "$units/$ID-backup.timer.d/classypanel-times.conf" "$units/$ID.service.d/classypanel-memory.conf"
if [ -z "$others" ]; then
  rm -f /opt/classypanel/zomboid-start.sh /opt/classypanel/zomboid-stop.py /opt/classypanel/zomboid-backup.sh /opt/classypanel/zomboid-restore.sh /opt/classypanel/rcon.py
  rm -f "$units/minecraft.service.d/classypanel-one-at-a-time.conf"
  # The check for enough memory stays if there are more Minecraft servers.
  [ -n "$(python3 -I ../render.py --more /etc/classypanel/servers.json ../servers.json)" ] || rm -f "$units/minecraft.service.d/classypanel-room.conf"
fi
rmdir --ignore-fail-on-non-empty "$units/$ID.service.d" "$units/$ID-backup.timer.d" "$units/classypanel.service.d" 2>/dev/null || true
if [ -e /etc/classypanel/servers.json ]; then
  python3 -I - /etc/classypanel/servers.json "$ID" <<'PY'
import json, sys
path, ident = sys.argv[1:]
with open(path) as f:
    config = json.load(f)
if ident != "zomboid":
    config["servers"] = [server for server in config["servers"] if server.get("id") != ident]
for server in config["servers"]:
    if server.get("id") == ident:
        server["unit"] = None
        server["build_unit"] = "classypanel-build-zomboid.service"  # its tab can build a new one
        for key in ("backup_unit", "restore_unit", "delete_unit", "options_socket", "workshop_socket", "download_socket", "check_tag", "copy_tag"):
            server.pop(key, None)
with open(path + ".new", "w") as f:
    json.dump(config, f, indent=2)
    f.write("\n")
PY
  chown --reference=/etc/classypanel/servers.json /etc/classypanel/servers.json.new
  chmod --reference=/etc/classypanel/servers.json /etc/classypanel/servers.json.new
  mv /etc/classypanel/servers.json.new /etc/classypanel/servers.json
fi
if command -v ufw >/dev/null; then ufw delete allow "$port:$((port + 1))/udp" >/dev/null 2>&1 || true; fi
systemctl daemon-reload
[ "${PANEL_LATER:-}" = yes ] || systemctl restart classypanel.service 2>/dev/null || true  # trash.py does it itself
echo "$([ "$ID" = zomboid ] && echo Zomboid || echo "$ID") is out of the panel. Its world and files are still in /opt/$ID."
