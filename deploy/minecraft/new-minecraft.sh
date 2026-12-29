#!/bin/bash
# Builds a new Minecraft server from nothing, or takes in one you already have, then installs classypanel to run it.
# Run it with:
#   sudo bash ~/classypanel/deploy/minecraft/new-minecraft.sh
#   sudo bash ~/classypanel/deploy/minecraft/new-minecraft.sh --adopt /home/you/my-server
#
# --adopt copies that folder to where the panel keeps its server, and leaves the folder itself as it was, so you can
# always go back. It finds the version from the world, and whether it runs mods (Fabric, NeoForge) or plugins (Paper,
# Spigot, Purpur), and keeps the world, settings, mods, plugins and whitelist. It downloads checked files for that same
# version, turns on the console for the panel on this computer only, and gets its own backups. Stop the server first.
# Forge and Quilt servers aren't supported yet.
#
# It asks which version, with mods (Fabric or NeoForge), with plugins (Paper) or plain, and how much memory, and asks you to agree
# to Minecraft's EULA. Or give the answers up front:
#   --version 26.4.1  --plain (or --paper, or --neoforge)  --memory 4G  --agree-eula  --yes (get Java if it's missing)
# The panel's first page does that, through classypanel-build.service.
#
# For another server next to the one you have, add --another (and --name "friday" if you like). It gets a folder, a user, a service, ports and
# backups of its own, with a number: /opt/minecraft2 and minecraft2.service. The one you have isn't stopped or changed. The panel does
# that with "add another server" in the menu at the top right, through classypanel-build@.service, which gives its number: --id minecraft2.
#
# It adds: a limited "minecraft" user, /opt/minecraft with the server, its backup script and console password,
# minecraft.service (started now, and at every boot), Java if it's missing, and Minecraft's port in ufw if ufw is on.
# Then it runs install.sh, which adds the panel. Every file from Mojang and Paper is checked against its fingerprint.
# It refuses to run if this computer already has a Minecraft server where it would put one: use install.sh for that.
# To undo it: sudo bash ~/classypanel/uninstall.sh, then sudo systemctl disable --now minecraft and
# delete /opt/minecraft by hand, once you're sure you don't want the world.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
cd "$(dirname "$(readlink -f "$0")")/../.."

version=latest mode=modded memory="" eula=no yes=no adopt="" picked=no id=minecraft called=""
while [ $# -gt 0 ]; do
  case $1 in
    --version) version=${2:?}; shift ;;
    --plain) mode=datapacks picked=yes ;;
    --paper) mode=paper picked=yes ;;
    --fabric) mode=modded picked=yes ;;
    --neoforge) mode=neoforge picked=yes ;;
    --adopt) adopt=${2:?}; shift ;;
    --memory) memory=${2:?}; shift ;;
    --agree-eula) eula=yes ;;
    --yes) yes=yes ;;
    --another) id=next ;;
    --id) id=${2:?}; shift ;;
    --name) called=${2:?}; shift ;;
    *) echo "I don't know $1. See the top of this file. Nothing was changed."; exit 1 ;;
  esac
  shift
done

if [ "$id" = minecraft ]; then
  settings=$(python3 -I deploy/render.py --env /etc/classypanel/servers.json deploy/servers.json) || { echo "Nothing was changed."; exit 1; }
else
  wish=""
  [ -z "$adopt" ] || wish=$(sed -n 's/^server-port=\([0-9]*\)[[:space:]]*$/\1/p' "$adopt/server.properties" 2>/dev/null | tail -n 1)
  settings=$(python3 -I deploy/render.py --new /etc/classypanel/servers.json deploy/servers.json "$id" $wish) || { echo "Nothing was changed."; exit 1; }
fi
eval "$settings"
[ -z "$called" ] || python3 -I -c 'import re, sys; sys.exit(not re.fullmatch(r"\w[\w .&!()\x27-]{0,23}", sys.argv[1]))' "$called" || { echo "A name can have letters, numbers and spaces, at most 24. Nothing was changed."; exit 1; }
if [ -e "/etc/systemd/system/$MC_UNIT" ] || [ -e "$MC_BASE/server" ]; then
  echo "This computer already has a Minecraft server ($MC_UNIT, $MC_BASE/server)."
  echo "To run it from the panel: sudo bash $PWD/install.sh. To add one next to it, use --another. Nothing was changed."; exit 1
fi
command -v curl >/dev/null || { echo "Missing curl: sudo apt install curl. Nothing was changed."; exit 1; }
ask() { local answer; read -r -p "$1 " answer </dev/tty || true; printf '%s' "$answer"; }
field() { python3 -I -c 'import json, sys; v = json.loads(sys.argv[1]).get(sys.argv[2]); print("" if v is None else str(v).lower() if isinstance(v, bool) else v)' "$found" "$1"; }

if [ -n "$adopt" ]; then
  src=$(readlink -f -- "$adopt" 2>/dev/null || true)
  [ -n "$src" ] && [ -f "$src/server.properties" ] || { echo "$adopt isn't a Minecraft server folder: it has no server.properties. Nothing was changed."; exit 1; }
  case $src/ in "$(readlink -m "$MC_BASE")"/*) echo "$src is already inside $MC_BASE. Nothing was changed."; exit 1 ;; esac
  # It has to be off, so its world is saved and nothing writes to it while it's copied.
  for p in /proc/[0-9]*; do
    cwd=$(readlink "$p/cwd" 2>/dev/null || true)
    if [ "$cwd" = "$src" ] || [[ $cwd == "$src"/* ]]; then
      echo "Something is running in $src: $(tr '\0' ' ' <"$p/cmdline" | cut -c1-120) (process ${p#/proc/})."
      echo "Stop the server first, the way you usually do, so its world is saved. Nothing was changed."; exit 1
    fi
  done
  owner=$(stat -c %U -- "$src")
  look=$(mktemp -d)
  chmod 755 "$look"  # the folder's owner reads the folder, not root, and needs to read this
  install -m 644 deploy/minecraft/new_server.py "$look/"
  install -d -m 755 "$look/app" && install -m 644 app/*.py "$look/app/"
  mkdir -p "$look/deploy/minecraft" && mv "$look/new_server.py" "$look/deploy/minecraft/"
  found=$(runuser -u "$owner" -- python3 -I "$look/deploy/minecraft/new_server.py" look "$src") || { rm -rf "$look"; echo "Nothing was changed."; exit 1; }
  rm -rf "$look"
  kind=$(field mode)
  if [ "$picked" = yes ] && { [ "$kind" = paper ] || [ "$mode" = paper ]; } && [ "$kind" != "$mode" ]; then
    echo "This is a $([ "$kind" = paper ] && echo "Paper or Spigot" || echo "Fabric, NeoForge or Mojang") server, and it stays one:"
    echo "Paper keeps the nether and the end in folders of their own, which the others don't read. Nothing was changed."; exit 1
  fi
  [ "$picked" = yes ] || mode=$kind
  if [ "$version" = latest ]; then
    version=$(field version)
    [ -n "$version" ] || { echo "I couldn't tell which Minecraft version this world is on. Say it: --version 1.21.4. Nothing was changed."; exit 1; }
  elif [ -n "$(field world_version)" ] && [ "$(field world_version)" != "$version" ]; then
    echo "Note: the world was last saved by Minecraft $(field world_version). A world can't go back to an older version."
  fi
  [ -n "$memory" ] || memory=$(field memory)
  [ "$(field eula)" = true ] && eula=yes
  port=$(field port)
  if [ "$id" != minecraft ] && [ "$port" != "$MC_GAME_PORT" ]; then
    echo "Port $port is taken by something else here, so this server gets port $MC_GAME_PORT. Tell your players."
    port=$MC_GAME_PORT
  fi
  if ss -Htln "sport = :$port" | grep -q .; then
    echo "Something is using port $port, the port this server plays on. Stop it first. Nothing was changed."; exit 1
  fi
  need=$(du -sk -- "$src" | awk '{print $1}')
  room=$(df -Pk "$(dirname "$MC_BASE")" | awk 'NR == 2 {print $4}')
  if [ "$room" -lt $(( need + 2 * 1048576 )) ]; then
    echo "The copy needs $(( need / 1048576 + 1 )) GB, plus room to spare, and $(dirname "$MC_BASE") has $(( room / 1048576 )) GB free. Nothing was changed."; exit 1
  fi
  echo "Found Minecraft $version, $(case $mode in modded) echo "with mods (Fabric)";; neoforge) echo "with mods (NeoForge)";; paper) echo "with plugins (Paper)";; *) echo "plain";; esac), playing on port $port, in $src."
fi

if [ -z "$adopt" ] && [ -t 0 ] && [ "$version" = latest ]; then
  pick=$(ask "Which Minecraft version? Press Enter for the newest:")
  version=${pick:-latest}
fi
if [ -z "$adopt" ] && [ -t 0 ] && [ "$mode" = modded ]; then
  case $(ask "Mods (Fabric or NeoForge), plugins (Paper) or neither? F/neo/p/n:") in
    neo|NEO|Neo) mode=neoforge ;;
    p|P) mode=paper ;;
    n|N) mode=datapacks ;;
  esac
fi
java_needed=$(python3 -I deploy/minecraft/new_server.py java "$version" "$mode") || { echo "Nothing was changed."; exit 1; }
total=$(awk '/^MemTotal:/ {print int($2 / 1048576 + 0.5)}' /proc/meminfo)
suggest=$(( total > 14 ? 12 : total > 3 ? total - 2 : 1 ))G  # what's left is for the computer and the panel
if [ -z "$memory" ]; then
  memory=$suggest
  if [ -t 0 ]; then pick=$(ask "Memory for Minecraft? This computer has ${total} GB. Press Enter for $suggest:"); memory=${pick:-$suggest}; fi
fi
memory=${memory^^}; memory=${memory%B}
[[ $memory =~ ^[1-9][0-9]{0,2}[MG]$ ]] || { echo "Memory looks like 4G or 2048M. Nothing was changed."; exit 1; }

java=$(ls -d /usr/lib/jvm/java-"$java_needed"-openjdk-*/bin/java 2>/dev/null | head -n 1 || true)
if [ -z "$java" ]; then
  echo "This Minecraft needs Java $java_needed, which isn't installed."
  if [ "$yes" = no ] && [ "$(ask "Install it now (openjdk-$java_needed-jre-headless)? y/N:")" != y ]; then
    echo "To do it yourself: sudo apt install openjdk-$java_needed-jre-headless. Nothing was changed."; exit 1
  fi
  if [ "$id" != minecraft ]; then
    bash deploy/java.sh "$java_needed" || { echo "Nothing else was changed."; exit 1; }  # it never restarts the server that's on
  else
  # A new computer's list of packages can be missing or old, and it may be busy with its own first updates: wait for those.
  apt-get -q -o DPkg::Lock::Timeout=300 update || echo "NOTE: the list of packages couldn't be refreshed. Trying with the one that's here."
  DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=300 install -y -q "openjdk-$java_needed-jre-headless"
  fi
  java=$(ls -d /usr/lib/jvm/java-"$java_needed"-openjdk-*/bin/java 2>/dev/null | head -n 1 || true)
  [ -n "$java" ] || { echo "Java $java_needed didn't install. Nothing else was changed."; exit 1; }
fi

if [ "$eula" != yes ]; then
  echo
  echo "Minecraft's server only runs once you agree to Mojang's EULA: https://aka.ms/MinecraftEULA"
  [ "$(ask "Do you agree to it? Type yes:")" = yes ] || { echo "Nothing was changed."; exit 1; }
fi

name=$(python3 -I -c 'import json,sys
try: n=json.load(open(sys.argv[1])).get("name")
except OSError: n=""
print((n or "").strip())' /etc/classypanel/servers.json 2>/dev/null || true)
name="A classypanel server${name:+ on $name}"
[ -z "$called" ] || name=$called

id "$MC_USER" >/dev/null 2>&1 || useradd --system --user-group --home-dir "$MC_BASE" --shell /usr/sbin/nologin "$MC_USER"
made_base=no
[ -e "$MC_BASE" ] || made_base=yes
install -d -m 750 -o "$MC_USER" -g "$MC_USER" "$MC_BASE"
# A server that's already there: the panel's own copy of it, made by root, then the server's user's.
if [ -n "$adopt" ]; then
  echo "Copying $src to $MC_BASE/server. The folder you have stays as it is."
  cp -a --reflink=auto -- "$src" "$MC_BASE/server.part"
  chown -R "$MC_USER:$MC_USER" "$MC_BASE/server.part"
  chmod -R o-rwx "$MC_BASE/server.part"
  mv "$MC_BASE/server.part" "$MC_BASE/server"
fi
# The server's user can't read this folder, so it gets a copy of the few files it needs.
work=$(mktemp -d)
undo() {
  rm -rf "$work"
  if [ "${done:-no}" != yes ]; then  # only what this run made, so the next run starts clean
    rm -rf "$MC_BASE/server" "$MC_BASE/server.part" "$MC_BASE/tools" "$MC_BASE/backups"
    [ "$id" = minecraft ] || rm -f "/etc/systemd/system/$MC_UNIT"
    [ "$made_base" = no ] || rmdir "$MC_BASE" 2>/dev/null || true
    echo "Stopped. What this made was taken away again, so it's safe to run again."
  fi
}
trap undo EXIT
install -d -m 755 "$work/app" "$work/deploy/minecraft"
install -m 644 app/*.py "$work/app/"
install -m 644 deploy/minecraft/new_server.py deploy/minecraft/backup.sh deploy/minecraft/rcon.py deploy/minecraft/minecraft.service "$work/deploy/minecraft/"
chown "$MC_USER" "$work"
if [ -n "$adopt" ]; then
  runuser -u "$MC_USER" -- env HOME="$MC_BASE" python3 -I "$work/deploy/minecraft/new_server.py" adopt \
    "$MC_BASE" "$version" "$mode" "$memory" "$java" "$port" "$MC_RCON_PORT" "$MC_USER" "$work/unit"
else
runuser -u "$MC_USER" -- env HOME="$MC_BASE" python3 -I "$work/deploy/minecraft/new_server.py" make \
  "$MC_BASE" "$version" "$mode" "$memory" "$java" "$MC_GAME_PORT" "$MC_RCON_PORT" "$name" "$MC_USER" "$work/unit"
fi
install -m 644 "$work/unit" "/etc/systemd/system/$MC_UNIT"
systemctl daemon-reload
# From here on the panel's settings know it. It's the last thing that can go wrong, and then all of it is taken away again.
[ "$id" = minecraft ] || python3 -I deploy/render.py --add /etc/classypanel/servers.json deploy/servers.json "$id" "$MC_GAME_PORT" "$MC_RCON_PORT" "$called"
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then
  ufw allow "${port:-$MC_GAME_PORT}/tcp" comment Minecraft >/dev/null
  echo "Opened port ${port:-$MC_GAME_PORT} in ufw, so you can join from home."
fi
done=yes

# A server that came with its own port keeps it: the panel's settings get it before install.sh reads them.
if [ -n "$adopt" ] && [ "$port" != "$MC_GAME_PORT" ] && [ ! -e /etc/classypanel/servers.json ]; then
  id classypanel >/dev/null 2>&1 || useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin classypanel
  install -d -m 750 -g classypanel /etc/classypanel
  install -m 640 -g classypanel deploy/servers.json /etc/classypanel/servers.json
fi
# If the panel came first, its Minecraft tab waits for this unit. From now on it runs the server.
if [ "$id" = minecraft ] && [ -e /etc/classypanel/servers.json ]; then
  python3 -I - /etc/classypanel/servers.json "$MC_UNIT" "${port:-}" <<'PY'
import json, sys
path, unit, port = sys.argv[1:]
config = json.load(open(path))
for server in config["servers"]:
    if server["id"] == "minecraft" and not server.get("unit"):
        server["unit"] = unit
        server.pop("build_unit", None)
    if server["id"] == "minecraft" and port:
        server["game_port"] = int(port)
open(path, "w").write(json.dumps(config, indent=2) + "\n")
PY
fi
# What started it before, so the old copy doesn't start too and take its port. A unit is turned off only if you say so.
if [ -n "$adopt" ]; then
  for old in $(grep -lsF -- "$src" /etc/systemd/system/*.service || true); do
    old=$(basename "$old")
    [ "$old" = "$MC_UNIT" ] && continue
    systemctl is-enabled --quiet "$old" 2>/dev/null || continue
    if [ "$yes" = yes ] || [ "$(ask "$old started the old copy at boot. Turn that off, so only the panel's copy starts? Y/n:")" != n ]; then
      systemctl disable -q "$old" && echo "Turned off $old. To turn it back on: sudo systemctl enable $old"
    else
      echo "NOTE: $old still starts the old copy at boot. Both use port $port, so whichever starts second won't."
    fi
  done
  if crontab -u "$owner" -l 2>/dev/null | grep -v '^[[:space:]]*#' | grep -qF -- "$src"; then
    echo "NOTE: $owner's crontab mentions $src. If it starts the old copy at boot, take that line out: crontab -u $owner -e"
  fi
fi
echo; echo "The server is ready. Now the panel."
# The first server may be in the middle of an update or a restart with a countdown. install.sh waits for no one, so wait here.
for _ in $(seq 120); do
  [ "$id" != minecraft ] && compgen -G '/run/classypanel-notice/busy-*' >/dev/null || break
  sleep 5
done
bash install.sh || { echo "The panel didn't finish. Fix what it says, then: sudo bash $PWD/install.sh"; }
if [ "$id" != minecraft ]; then
  # It only starts at boot if all of them fit together. And not now if it doesn't fit next to what's on: nobody who's playing should notice.
  if python3 -I /opt/classypanel/room.py --all "$MC_UNIT"; then systemctl enable -q "$MC_UNIT"; else echo "It doesn't start by itself at boot: there isn't enough memory for all your servers at once."; fi
  if ! python3 -I /opt/classypanel/room.py "$MC_UNIT"; then
    echo "It's built, and off until you start it in the panel."
    exit 0
  fi
else
systemctl enable -q "$MC_UNIT"
fi
if systemctl start "$MC_UNIT"; then
  here=$(hostname -I 2>/dev/null | awk '{print $1}')
  if [ -n "$adopt" ]; then
    cat <<DONE

Minecraft is starting, from the panel's copy in $MC_BASE/server. Players join the way they did before.
  The folder you had, $src, is as it was. Once you're happy, you can delete it to get the room back.
DONE
    exit 0
  fi
  # Worked out before the text: bash 5.2 (Ubuntu 24.04, Debian 12) stops at an apostrophe inside ${...} in it.
  join=${here:-"the address of this computer"}
  [ "$MC_GAME_PORT" = 25565 ] || join=$join:$MC_GAME_PORT
  cat <<DONE

Minecraft is starting. The first start makes the world, which takes a minute or two.
  Join from Minecraft: $join
  Only players on the whitelist can join. Once it's up, add yourself under "whitelist" in the panel.
DONE
else
  echo "Minecraft didn't start. See: journalctl -u $MC_UNIT -n 30"
fi
