#!/bin/bash
# The part of Zomboid's install that belongs to classypanel: its scripts, services, timers, rule and servers.json entry.
# install-zomboid.sh and install.sh run it, so an update of the panel brings Zomboid's side along.
# It doesn't start, stop or update Zomboid. Whoever runs it reloads systemd and restarts the panel afterwards.
# For another server, say which one, and its name in the panel if it's new: units.sh zomboid2 "friday"
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
ID=${1:-zomboid} CALLED=${2:-}
[[ $ID =~ ^zomboid([2-9]|[1-9][0-9])?$ ]] || { echo "$ID isn't a Zomboid server."; exit 1; }
HOME_DIR=/opt/$ID
NAME=$(runuser -u "$ID" -- cat "$HOME_DIR/name")
RCON_PORT=$(sed -n 's/^RCONPort=\([0-9]\+\).*/\1/p' "$HOME_DIR/data/Server/$NAME.ini" 2>/dev/null | tail -n 1)
RCON_PORT=${RCON_PORT:-27015}
GAME_PORT=$(sed -n 's/^DefaultPort=\([0-9]\+\).*/\1/p' "$HOME_DIR/data/Server/$NAME.ini" 2>/dev/null | tail -n 1)
if [ "$ID" != zomboid ] && [ ! -s "$HOME_DIR/rcon.pass" ]; then
  rm -f "/etc/systemd/system/classypanel.service.d/$ID.conf"  # without that file, systemd wouldn't start the panel at all
  echo "$HOME_DIR isn't complete"; exit 1
fi

# Everything in $HOME_DIR is made as the zomboid user, who can change what's in it, and never as root.
runuser -u "$ID" -- install -d -m 750 "$HOME_DIR/panel-files" "$HOME_DIR/steam"
install -m 755 zomboid-start.sh zomboid-backup.sh zomboid-restore.sh /opt/classypanel/
install -m 644 zomboid-stop.py ../minecraft/rcon.py /opt/classypanel/
copies=""
install -d -m 755 /etc/systemd/system/minecraft.service.d /etc/systemd/system/classypanel.service.d
if [ "$ID" != zomboid ]; then
# The same units, with this server's names in them.
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
python3 -I ../render.py --zomboid "$ID" "$RCON_PORT" "$out"
copies_user=$(. /opt/classypanel/minecraft.env 2>/dev/null; echo "${MC_USER:-minecraft}")
if id "$copies_user" >/dev/null 2>&1; then
  copies=pz-offsite-$ID
  sed -i "s/^SocketUser=.*/SocketUser=$copies_user/" "$out/classypanel-$ID-copies.socket"
else
  rm -f "$out/classypanel-$ID-copies"*
fi
install -m 644 "$out"/*.service "$out"/*.socket "$out"/*.timer "$out"/*.path /etc/systemd/system/
install -m 644 "$out/classypanel-$ID.conf" "/etc/systemd/system/classypanel.service.d/$ID.conf"
install -m 644 "$out/49-classypanel-$ID.rules" /etc/polkit-1/rules.d/
else
install -m 644 zomboid.service zomboid-backup.service zomboid-backup.timer zomboid-restore@.service zomboid-delete@.service \
  zomboid-backup-list.service zomboid-backup-list.path classypanel-zomboid.socket classypanel-zomboid.service \
  classypanel-workshop.socket classypanel-workshop.service classypanel-zomboid-download.socket classypanel-zomboid-download@.service \
  zomboid-check.service zomboid-check.timer /etc/systemd/system/
# Copies on other computers go through the user that Minecraft's copy keys sign in as. Without that user there are none.
copies_user=$(. /opt/classypanel/minecraft.env 2>/dev/null; echo "${MC_USER:-minecraft}")
if id "$copies_user" >/dev/null 2>&1; then
  copies=pz-offsite
  sed "s/^SocketUser=.*/SocketUser=$copies_user/" classypanel-zomboid-copies.socket > /etc/systemd/system/classypanel-zomboid-copies.socket
  install -m 644 classypanel-zomboid-copies@.service /etc/systemd/system/
fi
install -m 644 classypanel-zomboid.conf /etc/systemd/system/classypanel.service.d/zomboid.conf
install -m 644 49-classypanel-zomboid.rules /etc/polkit-1/rules.d/
fi
install -m 644 minecraft-room.conf /etc/systemd/system/minecraft.service.d/classypanel-room.conf
rm -f /etc/systemd/system/minecraft.service.d/classypanel-one-at-a-time.conf  # before 1.55.0, only one game could be on

# The panel's Zomboid tab, in its own servers.json. Settings you changed there stay.
python3 -I - /etc/classypanel/servers.json "$RCON_PORT" "$copies" "$ID" "$CALLED" "${GAME_PORT:-16261}" <<'PY'
import json, sys
path, port, copies, ident, called, game_port = sys.argv[1], int(sys.argv[2]), *sys.argv[3:6], int(sys.argv[6])
tag = "" if ident == "zomboid" else "-" + ident
with open(path) as f:
    config = json.load(f)
entry = next((s for s in config["servers"] if s.get("id") == ident), None)
if entry is None:
    name = called or ("zomboid " + ident.removeprefix("zomboid")).strip()
    entry = {"id": ident, "tab": name, "name": name}
    config["servers"].append(entry)
entry.pop("build_unit", None)  # it's here now
entry.update(unit=f"{ident}.service", players="zomboid", rcon_port=port, rcon_credential=f"{ident}-rcon",
             backup_unit=f"{ident}-backup.service", backup_tag="pz-backup" + tag, backup_list=f"/var/lib/classypanel/{ident}-backups",
             restore_unit=f"{ident}-restore@.service", delete_unit=f"{ident}-delete@.service", options_socket=f"/run/classypanel-{ident}.sock",
             workshop_socket=f"/run/classypanel-workshop{tag}.sock", download_socket=f"/run/classypanel-{ident}-download.sock", check_tag="pz-check" + tag)
if copies:
    entry["copy_tag"] = copies
else:
    entry.pop("copy_tag", None)
for key, value in (("game_port", game_port if tag else 16261), ("max_players", 8), ("backup_hours", [0, 12])):
    entry.setdefault(key, value)
entry["log_tags"] = entry.get("log_tags", []) + [t for t in (one + tag for one in ("pz-backup", "pz-restore", "pz-delete", "pz-check", "pz-offsite")) if t not in entry.get("log_tags", [])]
with open(path + ".new", "w") as f:
    json.dump(config, f, indent=2)
    f.write("\n")
PY
chown --reference=/etc/classypanel/servers.json /etc/classypanel/servers.json.new
chmod --reference=/etc/classypanel/servers.json /etc/classypanel/servers.json.new
mv /etc/classypanel/servers.json.new /etc/classypanel/servers.json

# A server that never started yet: only people with an account on it can join, until you say otherwise in its settings.
ini="$HOME_DIR/data/Server/$NAME.ini"
if [ -f "$ini" ] && ! grep -q '^Open=' "$ini" && ! systemctl is-active -q "$ID.service"; then runuser -u "$ID" -- sh -c 'echo "Open=false" >> "$1"' sh "$ini"; fi

systemctl daemon-reload
workshop=classypanel-workshop
[ "$ID" = zomboid ] || workshop=classypanel-workshop-$ID
systemctl enable -q "$ID-backup-list.path" "$ID-backup-list.service" "classypanel-$ID.socket" "$workshop.socket" "classypanel-$ID-download.socket"
systemctl enable -q --now "$ID-check.timer"
systemctl stop "classypanel-$ID.service" "$workshop.service"
systemctl restart "classypanel-$ID.socket" "$workshop.socket" "classypanel-$ID-download.socket"
if [ -n "$copies" ]; then
  systemctl enable -q "classypanel-$ID-copies.socket"
  systemctl restart "classypanel-$ID-copies.socket"
fi
