#!/bin/bash
# Builds a Project Zomboid server from nothing and puts it in the panel. Run it with:
#   sudo bash ~/classypanel/deploy/zomboid/install-zomboid.sh
#
# Or give the answers up front. The panel's zomboid tab does that, through classypanel-build-zomboid.service:
#   --memory 6 (GB for the game, 4 if you don't say)  --agree-steam (to Steam's Subscriber Agreement)  --yes (get what's missing)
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
memory="" agreed=no yes=no
while [ $# -gt 0 ]; do
  case $1 in
    --memory) memory=${2:?}; shift ;;
    --agree-steam) agreed=yes ;;
    --yes) yes=yes ;;
    *) echo "I don't know $1. See the top of this file. Nothing was changed."; exit 1 ;;
  esac
  shift
done
[[ -z $memory || $memory =~ ^([2-9]|[1-5][0-9]|6[0-4])$ ]] || { echo "The memory is a number of GB, from 2 to 64. Nothing was changed."; exit 1; }
HOME_DIR=/opt/zomboid RCON_PORT=27015
# Its name is the Zomboid tab's name in servers.json, if there is one.
NAME=$(python3 -I -c 'import json,re,sys
s=[s for s in json.load(open(sys.argv[1]))["servers"] if s.get("id")=="zomboid"]
print(re.sub("[^a-z0-9_-]","",(s[0].get("name") if s else "") or "zomboid") or "zomboid")' /etc/classypanel/servers.json)
[ -d /opt/classypanel ] || { echo "Install classypanel first (install.sh). Nothing was changed."; exit 1; }
if systemctl is-active -q zomboid.service; then echo "Zomboid is running. Stop it in the panel first. Nothing was changed."; exit 1; fi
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

id zomboid >/dev/null 2>&1 || useradd --system --user-group --create-home --home-dir "$HOME_DIR" --shell /usr/sbin/nologin zomboid
install -d -m 750 -o zomboid -g zomboid "$HOME_DIR"
# Everything in it is made as the zomboid user, who can change what's in there, and never as root.
as_zomboid() { runuser -u zomboid -- "$@"; }
put() { as_zomboid sh -c 'umask "$2"; cat > "$1"' sh "$1" "${2:-027}"; }
as_zomboid install -d -m 750 "$HOME_DIR/server" "$HOME_DIR/data" "$HOME_DIR/data/Server" "$HOME_DIR/backups"
[ -e "$HOME_DIR/backups/.lock" ] || put "$HOME_DIR/backups/.lock" </dev/null
secret() { python3 -I -c 'import secrets; print(secrets.token_urlsafe(18))'; }
as_zomboid install -d -m 750 "$HOME_DIR/steam"
if [ ! -x "$STEAMCMD" ]; then
  echo "Getting Steam's downloader from Valve."
  # As the zomboid user, so nothing in it can touch the rest of this computer.
  runuser -u zomboid -- sh -c 'set -e; rm -rf "$1/cmd.new"; mkdir "$1/cmd.new"; cd "$1/cmd.new"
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
NAME=$(cat "$HOME_DIR/name")  # a world keeps the name it was made with

echo "Downloading Zomboid from Steam. The first time takes a few minutes."
# Steam's downloader often stops the first time it runs, with "Missing configuration". Trying again helps, and it goes on where it was.
for left in 3 2 1 0; do
  runuser -u zomboid -- env HOME="$HOME_DIR" "$STEAMCMD" +force_install_dir "$HOME_DIR/server" +login anonymous +app_update 380870 validate +quit && break
  [ "$left" != 0 ] || { echo "Steam didn't finish. Run this again."; exit 1; }
  echo "Steam stopped early. Trying again."; sleep "${STEAM_PAUSE:-5}"
done
[ -x "$HOME_DIR/server/start-server.sh" ] || { echo "Steam finished, but start-server.sh isn't there. Run this again."; exit 1; }

# The first settings. Zomboid adds all the others itself on its first start, and keeps these.
ini="$HOME_DIR/data/Server/$NAME.ini"
if [ ! -e "$ini" ]; then
  put "$ini" <<INI
PublicName=$NAME
Public=false
Open=false
MaxPlayers=8
DefaultPort=16261
UDPPort=16262
UPnP=false
RCONPort=$RCON_PORT
RCONPassword=$(cat "$HOME_DIR/rcon.pass")
INI
fi

# The whole server may use 2 GB on top of what the game gets. zomboid.service itself says 6, which fits the 4 it starts with.
if [ -n "$memory" ]; then
  install -d -m 755 /etc/systemd/system/zomboid.service.d
  printf '%s\n' "# How much memory Zomboid may use, chosen when it was built: /opt/zomboid/heap and 2 GB." "[Service]" "MemoryMax=$((memory + 2))G" \
    > /etc/systemd/system/zomboid.service.d/classypanel-memory.conf
fi
bash ./units.sh

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 16261:16262/udp comment 'Project Zomboid' >/dev/null && echo "Opened 16261 and 16262 (UDP) for Zomboid players."
fi
systemctl start zomboid-backup-list.service
systemctl enable -q --now zomboid-backup.timer zomboid-backup-list.path
systemctl restart classypanel.service

cat <<DONE

Zomboid is installed, and off. To try it:
  1. Open the zomboid tab and press start. The first start takes a few minutes, while it makes the world.
  2. In Zomboid, join $(hostname -I | awk '{print $1}'), port 16261. Your admin account is "admin", with the password from:
       sudo cat $HOME_DIR/admin.pass
  3. Only people with an account can join. To give a friend one, type this in the panel's console: adduser "name" "password"
     Or let everyone in: on the zomboid tab, open settings, then joining.
  Minecraft can stay on if there's memory for both. If there isn't, the panel says so when you press start.
DONE
