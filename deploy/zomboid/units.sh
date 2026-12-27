#!/bin/bash
# The part of Zomboid's install that belongs to classypanel: its scripts, services, timers, rule and servers.json entry.
# install-zomboid.sh and install.sh run it, so an update of the panel brings Zomboid's side along.
# It doesn't start, stop or update Zomboid. Whoever runs it reloads systemd and restarts the panel afterwards.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
HOME_DIR=/opt/zomboid
NAME=$(cat "$HOME_DIR/name")
RCON_PORT=$(sed -n 's/^RCONPort=\([0-9]\+\).*/\1/p' "$HOME_DIR/data/Server/$NAME.ini" 2>/dev/null | tail -n 1)
RCON_PORT=${RCON_PORT:-27015}

# Everything in $HOME_DIR is made as the zomboid user, who can change what's in it, and never as root.
runuser -u zomboid -- install -d -m 750 "$HOME_DIR/panel-files" "$HOME_DIR/steam"
install -m 755 zomboid-start.sh zomboid-backup.sh zomboid-restore.sh /opt/classypanel/
install -m 644 zomboid-stop.py ../minecraft/rcon.py /opt/classypanel/
install -m 644 zomboid.service zomboid-backup.service zomboid-backup.timer zomboid-restore@.service zomboid-delete@.service \
  zomboid-backup-list.service zomboid-backup-list.path classypanel-zomboid.socket classypanel-zomboid.service \
  classypanel-workshop.socket classypanel-workshop.service classypanel-zomboid-download.socket classypanel-zomboid-download@.service \
  zomboid-check.service zomboid-check.timer /etc/systemd/system/
# Copies on other computers go through the user that Minecraft's copy keys sign in as. Without that user there are none.
copies=""
copies_user=$(. /opt/classypanel/minecraft.env 2>/dev/null; echo "${MC_USER:-minecraft}")
if id "$copies_user" >/dev/null 2>&1; then
  copies=pz-offsite
  sed "s/^SocketUser=.*/SocketUser=$copies_user/" classypanel-zomboid-copies.socket > /etc/systemd/system/classypanel-zomboid-copies.socket
  install -m 644 classypanel-zomboid-copies@.service /etc/systemd/system/
fi
install -d -m 755 /etc/systemd/system/minecraft.service.d /etc/systemd/system/classypanel.service.d
install -m 644 minecraft-room.conf /etc/systemd/system/minecraft.service.d/classypanel-room.conf
rm -f /etc/systemd/system/minecraft.service.d/classypanel-one-at-a-time.conf  # before 1.55.0, only one game could be on
install -m 644 classypanel-zomboid.conf /etc/systemd/system/classypanel.service.d/zomboid.conf
install -m 644 49-classypanel-zomboid.rules /etc/polkit-1/rules.d/

# The panel's Zomboid tab, in its own servers.json. Settings you changed there stay.
python3 -I - /etc/classypanel/servers.json "$RCON_PORT" "$copies" <<'PY'
import json, sys
path, port, copies = sys.argv[1], int(sys.argv[2]), sys.argv[3]
with open(path) as f:
    config = json.load(f)
entry = next((s for s in config["servers"] if s.get("id") == "zomboid"), None)
if entry is None:
    entry = {"id": "zomboid", "tab": "zomboid", "name": "zomboid"}
    config["servers"].append(entry)
entry.pop("build_unit", None)  # it's here now
entry.update(unit="zomboid.service", players="zomboid", rcon_port=port, rcon_credential="zomboid-rcon",
             backup_unit="zomboid-backup.service", backup_tag="pz-backup", backup_list="/var/lib/classypanel/zomboid-backups",
             restore_unit="zomboid-restore@.service", delete_unit="zomboid-delete@.service", options_socket="/run/classypanel-zomboid.sock",
             workshop_socket="/run/classypanel-workshop.sock", download_socket="/run/classypanel-zomboid-download.sock", check_tag="pz-check")
if copies:
    entry["copy_tag"] = copies
else:
    entry.pop("copy_tag", None)
for key, value in (("game_port", 16261), ("max_players", 8), ("backup_hours", [0, 12])):
    entry.setdefault(key, value)
entry["log_tags"] = entry.get("log_tags", []) + [t for t in ("pz-backup", "pz-restore", "pz-delete", "pz-check", "pz-offsite") if t not in entry.get("log_tags", [])]
with open(path + ".new", "w") as f:
    json.dump(config, f, indent=2)
    f.write("\n")
PY
chown --reference=/etc/classypanel/servers.json /etc/classypanel/servers.json.new
chmod --reference=/etc/classypanel/servers.json /etc/classypanel/servers.json.new
mv /etc/classypanel/servers.json.new /etc/classypanel/servers.json

# A server that never started yet: only people with an account on it can join, until you say otherwise in its settings.
ini="$HOME_DIR/data/Server/$NAME.ini"
if [ -f "$ini" ] && ! grep -q '^Open=' "$ini" && ! systemctl is-active -q zomboid.service; then runuser -u zomboid -- sh -c 'echo "Open=false" >> "$1"' sh "$ini"; fi

systemctl daemon-reload
systemctl enable -q zomboid-backup-list.path zomboid-backup-list.service classypanel-zomboid.socket classypanel-workshop.socket classypanel-zomboid-download.socket
systemctl enable -q --now zomboid-check.timer
systemctl stop classypanel-zomboid.service classypanel-workshop.service
systemctl restart classypanel-zomboid.socket classypanel-workshop.socket classypanel-zomboid-download.socket
if [ -n "$copies" ]; then
  systemctl enable -q classypanel-zomboid-copies.socket
  systemctl restart classypanel-zomboid-copies.socket
fi
