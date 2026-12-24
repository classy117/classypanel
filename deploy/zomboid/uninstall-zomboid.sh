#!/bin/bash
# Takes Zomboid out of the panel and off this computer's services. Its world, backups and files stay in /opt/zomboid.
#   sudo bash ~/classypanel/deploy/zomboid/uninstall-zomboid.sh
# To also delete the world and the server files afterwards: sudo rm -rf /opt/zomboid && sudo userdel zomboid
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
systemctl stop zomboid.service 2>/dev/null || true
systemctl disable -q --now zomboid-backup.timer zomboid-check.timer zomboid-backup-list.path zomboid-backup-list.service classypanel-zomboid.socket classypanel-workshop.socket classypanel-zomboid-download.socket classypanel-zomboid-copies.socket 2>/dev/null || true
systemctl stop classypanel-zomboid.service classypanel-workshop.service 2>/dev/null || true
rm -f /etc/systemd/system/zomboid.service /etc/systemd/system/minecraft.service.d/classypanel-one-at-a-time.conf /etc/systemd/system/minecraft.service.d/classypanel-room.conf \
      /etc/systemd/system/classypanel.service.d/zomboid.conf /etc/polkit-1/rules.d/49-classypanel-zomboid.rules \
      /etc/systemd/system/zomboid-backup.service /etc/systemd/system/zomboid-backup.timer /etc/systemd/system/zomboid-restore@.service \
      /etc/systemd/system/zomboid-delete@.service /etc/systemd/system/zomboid-backup-list.service /etc/systemd/system/zomboid-backup-list.path \
      /opt/classypanel/zomboid-start.sh /opt/classypanel/zomboid-stop.py /opt/classypanel/zomboid-backup.sh /opt/classypanel/zomboid-restore.sh \
      /etc/systemd/system/classypanel-zomboid.socket /etc/systemd/system/classypanel-zomboid.service \
      /etc/systemd/system/classypanel-workshop.socket /etc/systemd/system/classypanel-workshop.service \
      /etc/systemd/system/classypanel-zomboid-download.socket /etc/systemd/system/classypanel-zomboid-download@.service \
      /etc/systemd/system/classypanel-zomboid-copies.socket /etc/systemd/system/classypanel-zomboid-copies@.service \
      /etc/systemd/system/zomboid-check.service /etc/systemd/system/zomboid-check.timer \
      /opt/classypanel/rcon.py /var/lib/classypanel/zomboid-backups \
      /etc/systemd/system/zomboid-backup.timer.d/classypanel-times.conf /etc/systemd/system/zomboid.service.d/classypanel-memory.conf
rmdir --ignore-fail-on-non-empty /etc/systemd/system/zomboid.service.d 2>/dev/null || true
rmdir --ignore-fail-on-non-empty /etc/systemd/system/zomboid-backup.timer.d 2>/dev/null || true
rmdir --ignore-fail-on-non-empty /etc/systemd/system/classypanel.service.d 2>/dev/null || true
if [ -e /etc/classypanel/servers.json ]; then
  python3 -I - /etc/classypanel/servers.json <<'PY'
import json, sys
path = sys.argv[1]
with open(path) as f:
    config = json.load(f)
for server in config["servers"]:
    if server.get("id") == "zomboid":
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
if command -v ufw >/dev/null; then ufw delete allow 16261:16262/udp >/dev/null 2>&1 || true; fi
systemctl daemon-reload
systemctl restart classypanel.service 2>/dev/null || true
echo "Zomboid is out of the panel. Its world and files are still in /opt/zomboid."
