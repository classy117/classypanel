#!/bin/bash
# Builds a Project Zomboid server from nothing and puts it in the panel. Run it with:
#   sudo bash ~/classypanel/deploy/zomboid/install-zomboid.sh
#
# Or give the answers up front. The panel's zomboid tab does that, through classypanel-build-zomboid.service:
#   --memory 6 (GB for the game, 4 if you don't say)  --agree-steam (to Steam's Subscriber Agreement)  --yes (get what's missing)
#
# For another server next to the one you have, add --another (and --name "friday" if you like). It gets a folder, a user, a service, ports and
# backups of its own, with a number: /opt/zomboid2 and zomboid2.service. The one you have isn't stopped or changed. The panel does that with
# "add another server" in the menu at the top right, through classypanel-build-zomboid@.service, which gives its number: --id zomboid2.
# With --id you also update that one from Steam, or go on with one that stopped halfway.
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
memory="" agreed=no yes=no id=zomboid called=""
while [ $# -gt 0 ]; do
  case $1 in
    --memory) memory=${2:?}; shift ;;
    --agree-steam) agreed=yes ;;
    --yes) yes=yes ;;
    --another) id=next-zomboid ;;
    --id) id=${2:?}; shift ;;
    --name) called=${2:?}; shift ;;
    *) echo "I don't know $1. See the top of this file. Nothing was changed."; exit 1 ;;
  esac
  shift
done
[[ -z $memory || $memory =~ ^([2-9]|[1-5][0-9]|6[0-4])$ ]] || { echo "The memory is a number of GB, from 2 to 64. Nothing was changed."; exit 1; }
[[ $id =~ ^(next-zomboid|zomboid([2-9]|[1-9][0-9])?)$ ]] || { echo "Another server is called zomboid2, zomboid3 and so on, not $id. Nothing was changed."; exit 1; }
[ -z "$called" ] || python3 -I -c 'import re, sys; sys.exit(not re.fullmatch(r"\w[\w .&!()\x27-]{0,23}", sys.argv[1]))' "$called" || { echo "A name can have letters, numbers and spaces, at most 24. Nothing was changed."; exit 1; }
PZ_GAME_PORT=16261 PZ_RCON_PORT=27015
new=no
if [ "$id" != zomboid ] && [ ! -e "/etc/systemd/system/$id.service" ]; then
  # Ports that nothing else has. It stops here if there's no first one.
  settings=$(python3 -I ../render.py --new /etc/classypanel/servers.json ../servers.json "$id") || { echo "Nothing was changed."; exit 1; }
  eval "$settings"
  new=yes
fi
HOME_DIR=/opt/$id RCON_PORT=$PZ_RCON_PORT
unfinished=/var/lib/classypanel/unfinished-$id
# Its name is the Zomboid tab's name in servers.json, if there is one.
NAME=$(python3 -I -c 'import json,re,sys
s=[s for s in json.load(open(sys.argv[1]))["servers"] if s.get("id")=="zomboid"]
print(re.sub("[^a-z0-9_-]","",(s[0].get("name") if s else "") or "zomboid") or "zomboid")' /etc/classypanel/servers.json)
if [ "$id" != zomboid ]; then
  NAME=$id
  if [ "$new" = yes ] && [ -e "$HOME_DIR" ] && [ ! -e "$unfinished" ]; then echo "There's a $HOME_DIR already, from a server that was here before. Move it away first, or use --another. Nothing was changed."; exit 1; fi
fi
[ -d /opt/classypanel ] || { echo "Install classypanel first (install.sh). Nothing was changed."; exit 1; }
if systemctl is-active -q "$id.service"; then echo "Zomboid is running. Stop it in the panel first. Nothing was changed."; exit 1; fi
[ "$(uname -m)" = x86_64 ] || { echo "Zomboid's server only runs on 64-bit Intel and AMD computers, and this one is $(uname -m). Nothing was changed."; exit 1; }
if [ ! -d "$HOME_DIR/server/java" ] && [ "$(df --output=avail -B1G "$(dirname "$HOME_DIR")" | tail -n 1)" -lt 15 ]; then
  echo "Zomboid needs about 15 GB of free disk space, with room for its backups. Nothing was changed."; exit 1
fi
# steamcmd downloads the game. If Ubuntu's own isn't here, it comes from Valve, into $HOME_DIR/steam.
STEAMCMD=/usr/games/steamcmd
if [ ! -x "$STEAMCMD" ]; then
  STEAMCMD=$HOME_DIR/steam/cmd/steamcmd.sh
  if [ ! -x "$STEAMCMD" ] && [ "$agreed" = no ]; then
    read -r -p "Steam's downloader comes with the Steam Subscriber Agreement (https://store.steampowered.com/subscriber_agreement/). Do you agree? [y/N] " answer </dev/tty || answer=n
    [[ $answer =~ ^[yY] ]] || { echo "Nothing was changed."; exit 1; }
  fi
  command -v curl >/dev/null || { echo "Missing curl: sudo apt install curl. Nothing was changed."; exit 1; }
  if [ ! -e /lib/ld-linux.so.2 ] || ! compgen -G '/usr/lib32/libgcc_s.so.1' >/dev/null && ! compgen -G '/usr/lib/i386-linux-gnu/libgcc_s.so.1' >/dev/null; then
    [ "$yes" = yes ] || { echo "Missing a small library steamcmd needs: sudo apt install lib32gcc-s1. Nothing was changed."; exit 1; }
    echo "Getting a small library that Steam's downloader needs."
    apt-get -q -o DPkg::Lock::Timeout=300 update || echo "NOTE: the list of packages couldn't be refreshed. Trying with the one that's here."
    DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=300 install -y -q lib32gcc-s1
  fi
fi

[ "$new" = no ] || touch "$unfinished"
id "$id" >/dev/null 2>&1 || useradd --system --user-group --create-home --home-dir "$HOME_DIR" --shell /usr/sbin/nologin "$id"
install -d -m 750 -o "$id" -g "$id" "$HOME_DIR"
# Everything in it is made as the zomboid user, who can change what's in there, and never as root.
as_zomboid() { runuser -u "$id" -- "$@"; }
put() { as_zomboid sh -c 'umask "$2"; cat > "$1"' sh "$1" "${2:-027}"; }
as_zomboid install -d -m 750 "$HOME_DIR/server" "$HOME_DIR/data" "$HOME_DIR/data/Server" "$HOME_DIR/backups"
[ -e "$HOME_DIR/backups/.lock" ] || put "$HOME_DIR/backups/.lock" </dev/null
secret() { python3 -I -c 'import secrets; print(secrets.token_urlsafe(18))'; }
as_zomboid install -d -m 750 "$HOME_DIR/steam"
if [ ! -x "$STEAMCMD" ]; then
  echo "Getting Steam's downloader from Valve."
  # As the zomboid user, so nothing in it can touch the rest of this computer.
  runuser -u "$id" -- sh -c 'set -e; rm -rf "$1/cmd.new"; mkdir "$1/cmd.new"; cd "$1/cmd.new"
    curl -fsSL --proto =https --max-time 300 -o ../cmd.tar.gz https://steamcdn-a.akamaihd.net/client/installer/steamcmd_linux.tar.gz
    tar xzf ../cmd.tar.gz; rm ../cmd.tar.gz; [ -x steamcmd.sh ]; rm -rf ../cmd; mv ../cmd.new ../cmd' sh "$HOME_DIR/steam" \
    || { echo "Steam's downloader couldn't be fetched. Run this again."; exit 1; }
fi
for f in rcon.pass admin.pass; do
  [ -s "$HOME_DIR/$f" ] || secret | put "$HOME_DIR/$f" 077
  as_zomboid chmod 600 "$HOME_DIR/$f"
done
if [ -n "$memory" ]; then echo "${memory}g" | put "$HOME_DIR/heap"; elif [ ! -s "$HOME_DIR/heap" ]; then echo 4g | put "$HOME_DIR/heap"; fi
[ -s "$HOME_DIR/name" ] || echo "$NAME" | put "$HOME_DIR/name"
NAME=$(as_zomboid cat "$HOME_DIR/name")  # a world keeps the name it was made with

echo "Downloading Zomboid from Steam. The first time takes a few minutes."
# Steam's downloader often stops the first time it runs, with "Missing configuration". Trying again helps, and it goes on where it was.
for left in 3 2 1 0; do
  runuser -u "$id" -- env HOME="$HOME_DIR" "$STEAMCMD" +force_install_dir "$HOME_DIR/server" +login anonymous +app_update 380870 validate +quit && break
  [ "$left" != 0 ] || { echo "Steam didn't finish. Run this again."; exit 1; }
  echo "Steam stopped early. Trying again."; sleep "${STEAM_PAUSE:-5}"
done
[ -x "$HOME_DIR/server/start-server.sh" ] || { echo "Steam finished, but start-server.sh isn't there. Run this again."; exit 1; }

# The first settings. Zomboid adds all the others itself on its first start, and keeps these.
ini="$HOME_DIR/data/Server/$NAME.ini"
if [ ! -e "$ini" ]; then
  put "$ini" <<INI
PublicName=${called:-$NAME}
Public=false
Open=false
MaxPlayers=8
DefaultPort=$PZ_GAME_PORT
UDPPort=$((PZ_GAME_PORT + 1))
UPnP=false
RCONPort=$RCON_PORT
RCONPassword=$(as_zomboid cat "$HOME_DIR/rcon.pass")
INI
fi
if [ "$id" != zomboid ]; then PZ_GAME_PORT=$(as_zomboid sed -n 's/^DefaultPort=\([0-9]\+\).*/\1/p' "$ini" | tail -n 1); PZ_GAME_PORT=${PZ_GAME_PORT:-16261}; fi  # what it has is what counts

# The whole server may use 2 GB on top of what the game gets. zomboid.service itself says 6, which fits the 4 it starts with.
if [ -n "$memory" ]; then
  install -d -m 755 "/etc/systemd/system/$id.service.d"
  printf '%s\n' "# How much memory Zomboid may use, chosen when it was built: $HOME_DIR/heap and 2 GB." "[Service]" "MemoryMax=$((memory + 2))G" \
    > "/etc/systemd/system/$id.service.d/classypanel-memory.conf"
fi
bash ./units.sh "$id" "$called"
rm -f "$unfinished"

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow "$PZ_GAME_PORT:$((PZ_GAME_PORT + 1))/udp" comment 'Project Zomboid' >/dev/null && echo "Opened $PZ_GAME_PORT and $((PZ_GAME_PORT + 1)) (UDP) for Zomboid players."
fi
systemctl start "$id-backup-list.service"
systemctl enable -q --now "$id-backup.timer" "$id-backup-list.path"
# Another server may be in the middle of an update or a restart with a countdown, which the panel does. Wait for that.
for _ in $(seq 120); do
  compgen -G '/run/classypanel-notice/busy-*' >/dev/null || break
  sleep 5
done
systemctl restart classypanel.service

cat <<DONE

Zomboid is installed, and off. To try it:
  1. Open $([ "$id" = zomboid ] && echo "the zomboid tab" || echo "its tab in the panel") and press start. The first start takes a few minutes, while it makes the world.
  2. In Zomboid, join $(hostname -I | awk '{print $1}'), port $PZ_GAME_PORT. Your admin account is "admin", with the password from:
       sudo cat $HOME_DIR/admin.pass
  3. Only people with an account can join. To give a friend one, type this in the panel's console: adduser "name" "password"
     Or let everyone in: on its tab, open settings, then joining.
  Your other servers can stay on if there's memory for all of them. If there isn't, the panel says so when you press start.
DONE
