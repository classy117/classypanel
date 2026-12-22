#!/bin/bash
# Builds a Project Zomboid server from nothing and puts it in the panel. Run it with:
#   sudo bash ~/classypanel/deploy/zomboid/install-zomboid.sh
#
# It adds: a limited "zomboid" user, /opt/zomboid with the server from Steam (a few GB), zomboid.service (not started,
# and not started at boot), a console password the panel uses, and an admin password for you in the game.
# Backups: checked ones at noon and midnight in /opt/zomboid/backups, the newest 12 kept, and restores from the panel.
# It also makes Minecraft and Zomboid refuse to start while the other one runs, for computers with memory for one,
# lets the panel start, stop and restart Zomboid, and opens Zomboid's two ports (16261 and 16262, UDP) in ufw.
# It doesn't stop Minecraft or start Zomboid. Run it again to update Zomboid from Steam.
# To undo it: sudo bash ~/classypanel/deploy/zomboid/uninstall-zomboid.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
HOME_DIR=/opt/zomboid RCON_PORT=27015
# Its name is the Zomboid tab's name in servers.json, if there is one.
NAME=$(python3 -I -c 'import json,re,sys
s=[s for s in json.load(open(sys.argv[1]))["servers"] if s.get("id")=="zomboid"]
print(re.sub("[^a-z0-9_-]","",(s[0].get("name") if s else "") or "zomboid") or "zomboid")' /etc/classypanel/servers.json)
[ -x /usr/games/steamcmd ] || { echo "Missing steamcmd: sudo apt install steamcmd. Nothing was changed."; exit 1; }
[ -d /opt/classypanel ] || { echo "Install classypanel first (install.sh). Nothing was changed."; exit 1; }
if systemctl is-active -q zomboid.service; then echo "Zomboid is running. Stop it in the panel first. Nothing was changed."; exit 1; fi

id zomboid >/dev/null 2>&1 || useradd --system --user-group --create-home --home-dir "$HOME_DIR" --shell /usr/sbin/nologin zomboid
install -d -m 750 -o zomboid -g zomboid "$HOME_DIR" "$HOME_DIR/server" "$HOME_DIR/data" "$HOME_DIR/data/Server" "$HOME_DIR/backups"
[ -e "$HOME_DIR/backups/.lock" ] || install -m 640 -o zomboid -g zomboid /dev/null "$HOME_DIR/backups/.lock"
secret() { python3 -I -c 'import secrets; print(secrets.token_urlsafe(18))'; }
for f in rcon.pass admin.pass; do
  [ -s "$HOME_DIR/$f" ] || (umask 077; secret > "$HOME_DIR/$f")
  chown zomboid:zomboid "$HOME_DIR/$f"; chmod 600 "$HOME_DIR/$f"
done
[ -s "$HOME_DIR/heap" ] || echo 4g > "$HOME_DIR/heap"
[ -s "$HOME_DIR/name" ] || echo "$NAME" > "$HOME_DIR/name"
NAME=$(cat "$HOME_DIR/name")  # a world keeps the name it was made with

echo "Downloading Zomboid from Steam. The first time takes a few minutes."
runuser -u zomboid -- env HOME="$HOME_DIR" /usr/games/steamcmd +force_install_dir "$HOME_DIR/server" +login anonymous +app_update 380870 validate +quit \
  || { echo "Steam didn't finish. Run this again."; exit 1; }
[ -x "$HOME_DIR/server/start-server.sh" ] || { echo "Steam finished, but start-server.sh isn't there. Run this again."; exit 1; }

# The first settings. Zomboid adds all the others itself on its first start, and keeps these.
ini="$HOME_DIR/data/Server/$NAME.ini"
if [ ! -e "$ini" ]; then
  cat > "$ini" <<INI
PublicName=$NAME
Public=false
MaxPlayers=8
DefaultPort=16261
UDPPort=16262
RCONPort=$RCON_PORT
RCONPassword=$(cat "$HOME_DIR/rcon.pass")
INI
  chown zomboid:zomboid "$ini"; chmod 640 "$ini"
fi

install -m 755 zomboid-start.sh zomboid-backup.sh zomboid-restore.sh /opt/classypanel/
install -m 644 zomboid-stop.py ../minecraft/rcon.py /opt/classypanel/
install -m 644 zomboid.service zomboid-backup.service zomboid-backup.timer zomboid-restore@.service zomboid-delete@.service \
  zomboid-backup-list.service zomboid-backup-list.path /etc/systemd/system/
install -d -m 755 /etc/systemd/system/minecraft.service.d /etc/systemd/system/classypanel.service.d
install -m 644 minecraft-one-at-a-time.conf /etc/systemd/system/minecraft.service.d/classypanel-one-at-a-time.conf
install -m 644 classypanel-zomboid.conf /etc/systemd/system/classypanel.service.d/zomboid.conf
install -m 644 49-classypanel-zomboid.rules /etc/polkit-1/rules.d/

# The panel's Zomboid tab, in its own servers.json. Settings you changed there stay.
python3 -I - /etc/classypanel/servers.json "$RCON_PORT" <<'PY'
import json, sys
path, port = sys.argv[1], int(sys.argv[2])
with open(path) as f:
    config = json.load(f)
entry = next((s for s in config["servers"] if s.get("id") == "zomboid"), None)
if entry is None:
    entry = {"id": "zomboid", "tab": "zomboid", "name": "zomboid"}
    config["servers"].append(entry)
entry.update(unit="zomboid.service", players="zomboid", rcon_port=port, rcon_credential="zomboid-rcon",
             backup_unit="zomboid-backup.service", backup_tag="pz-backup", backup_list="/var/lib/classypanel/zomboid-backups",
             restore_unit="zomboid-restore@.service", delete_unit="zomboid-delete@.service")
for key, value in (("game_port", 16261), ("max_players", 8), ("backup_hours", [0, 12])):
    entry.setdefault(key, value)
entry["log_tags"] = entry.get("log_tags", []) + [t for t in ("pz-backup", "pz-restore", "pz-delete") if t not in entry.get("log_tags", [])]
with open(path + ".new", "w") as f:
    json.dump(config, f, indent=2)
    f.write("\n")
PY
chown --reference=/etc/classypanel/servers.json /etc/classypanel/servers.json.new
chmod --reference=/etc/classypanel/servers.json /etc/classypanel/servers.json.new
mv /etc/classypanel/servers.json.new /etc/classypanel/servers.json

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 16261:16262/udp comment 'Project Zomboid' >/dev/null && echo "Opened 16261 and 16262 (UDP) for Zomboid players."
fi
systemctl daemon-reload
systemctl enable -q zomboid-backup-list.path zomboid-backup-list.service
systemctl start zomboid-backup-list.service
systemctl enable -q --now zomboid-backup.timer zomboid-backup-list.path
systemctl restart classypanel.service

cat <<DONE

Zomboid is installed, and off. To try it:
  1. In the panel, stop Minecraft (nobody should be on).
  2. Open the zomboid tab and press start. The first start takes a few minutes, while it makes the world.
  3. In Zomboid, join $(hostname -I | awk '{print $1}'), port 16261. Your admin account is "admin", with the password from:
       sudo cat $HOME_DIR/admin.pass
  4. When you're done, stop Zomboid in the panel, then start Minecraft again.
DONE
