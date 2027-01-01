#!/bin/bash
# Install or update classypanel. Run it with:
#   sudo bash ~/classypanel/install.sh
#
# It adds: a limited "classypanel" user, /opt/classypanel, /etc/classypanel,
# /var/lib/classypanel, one polkit rule and some small systemd units.
# It also adds four settings to minecraft.service: tell players why and save the world before every stop, apply the
# changes you queued when you press "back up and restart", start the version you chose there,
# and run a small stand-in on Minecraft's port that tells players it's off, only while it is off.
# It also raises the number of backups kept from 6 to 12, and starts the noon and midnight backups from systemd instead
# of the minecraft user's crontab, so the panel can see them.
# It does not stop or restart Minecraft, and opens no ports.
# To undo everything: sudo bash ~/classypanel/uninstall.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
# A panel that updated itself from GitHub is newer than an old copy of this folder. Don't put the older one back.
version_of() { sed -n 's/^## \([0-9][0-9.]*\): .*/\1/p' "$1" 2>/dev/null | head -n 1; }
have=$(version_of /opt/classypanel/static/patch-notes.md) this=$(version_of app/static/patch-notes.md)
if [ -n "$have" ] && [ "${CLASSYPANEL_OLDER:-}" != yes ] && python3 -I -c 'import sys
n = lambda v: tuple(int(p) for p in v.split("."))
sys.exit(0 if n(sys.argv[1]) > n(sys.argv[2]) else 1)' "$have" "$this"; then
  echo "This panel is on $have already, which is newer than this copy ($this). Get the newest first: bash $PWD/site/get.sh"
  echo "To put $this back anyway: sudo CLASSYPANEL_OLDER=yes bash $0. Nothing was changed."; exit 1
fi
# Where things are on this computer: the Minecraft entry and "port" in servers.json. See deploy/render.py.
settings=$(python3 -I deploy/render.py --env /etc/classypanel/servers.json deploy/servers.json) || { echo "Nothing was changed."; exit 1; }
eval "$settings"
# The other Minecraft servers, like minecraft2, if there are any.
more=$(python3 -I deploy/render.py --more /etc/classypanel/servers.json deploy/servers.json) || { echo "Nothing was changed."; exit 1; }

# polkit is what lets the panel start and stop the game. A small Debian comes without it, and Ubuntu 22.04 has one that's too old for the
# rule below.
if [ ! -e /etc/polkit-1/rules.d ] && command -v apt-get >/dev/null; then
  echo "Getting polkit, which lets the panel start and stop the game."
  apt-get install -y -qq polkitd >/dev/null 2>&1 || true
fi
if [ ! -e /etc/polkit-1/rules.d ]; then
  echo "This computer's Linux is too old for classypanel. It needs Ubuntu 24.04 or newer, or Debian 12 or newer."
  echo "To see what it has: cat /etc/os-release. The panel wasn't installed."; exit 1
fi
# No Minecraft server here yet: the panel comes first, and its first page builds one (classypanel-build.service).
fresh=no
[ -e "/etc/systemd/system/$MC_UNIT" ] || [ -e "$MC_BASE/server" ] || fresh=yes
for f in "$MC_BASE/tools/backup.sh" "$MC_BASE/tools/rcon.pass" "$MC_BASE/tools/mcrcon/mcrcon" "$MC_BASE/backups" \
         "/etc/systemd/system/$MC_UNIT"; do
  [ "$fresh" = yes ] && continue
  [ -e "$f" ] || { echo "Missing: $f. Nothing was changed."
    [ -e "/etc/systemd/system/$MC_UNIT" ] || { echo "No Minecraft server yet? To build one: sudo bash $PWD/deploy/minecraft/new-minecraft.sh"
      echo "Or to bring in one you have: sudo bash $PWD/deploy/minecraft/new-minecraft.sh --adopt /path/to/its/folder"; }; exit 1; }
done
if ! systemctl is-active --quiet classypanel && ss -Htln "sport = :$PANEL_PORT" | grep -q .; then
  echo "Something else is using port $PANEL_PORT. Nothing was changed."; exit 1
fi
for unit in $(for id in minecraft $more; do echo "$id-test" "$id-test-files"; done); do
  if [ "$(systemctl show "$unit" -p ActiveState --value)" = activating ]; then
    echo "A test start is running. Try again when it's done. Nothing was changed."; exit 1
  fi
done
if systemctl is-active --quiet classypanel && compgen -G '/run/classypanel-notice/busy-*' >/dev/null; then
  echo "The panel is in the middle of an update or restart. Try again when it's done. Nothing was changed."; exit 1
fi

python3 -I -c 'import cryptography' 2>/dev/null || echo "NOTE: notifications and passkeys need this: sudo apt install python3-cryptography"

# Updates from the panel make backups too, so keep more of them. Another number you chose stays.
if [ "$fresh" = no ] && grep -q '^KEEP=6$' "$MC_BASE/tools/backup.sh"; then
  sed -i 's/^KEEP=6$/KEEP=12/' "$MC_BASE/tools/backup.sh"
  echo "Backups: the newest 12 are kept now, instead of 6."
fi

id classypanel >/dev/null 2>&1 || useradd --system --user-group --no-create-home \
  --home-dir /nonexistent --shell /usr/sbin/nologin classypanel

install -d -m 755 /opt/classypanel /opt/classypanel/static /var/lib/classypanel
install -d -m 750 -g classypanel /etc/classypanel
install -m 644 app/*.py app/*.xml /opt/classypanel/
install -m 644 app/static/* /opt/classypanel/static/
# The console's suggestions are made on this computer since 1.33.0 (classypanel-lists@.service). The ones that came with
# an older classypanel stay in use until then. Their version is 0, so the panel asks for new ones.
if [ -e /opt/classypanel/static/names.js ] && [ ! -e /var/lib/classypanel-lists/now/version ]; then
  install -d -m 755 -o classypanel -g classypanel /var/lib/classypanel-lists /var/lib/classypanel-lists/now
  install -m 644 -o classypanel -g classypanel /opt/classypanel/static/commands.js /opt/classypanel/static/names.js /var/lib/classypanel-lists/now/
  echo 0 | install -m 644 -o classypanel -g classypanel /dev/stdin /var/lib/classypanel-lists/now/version
fi
for file in /opt/classypanel/static/*.js; do  # and scripts an older version had, which nothing uses any more
  [ -e "app/static/${file##*/}" ] || rm -f "$file"
done
install -m 755 deploy/mc-restore.sh deploy/mc-delete.sh deploy/list-backups.sh deploy/mc-save.sh deploy/mc-tell.sh deploy/send-backup.sh deploy/download-backup.sh \
  deploy/build-minecraft.sh deploy/build-zomboid.sh deploy/backup-times.sh deploy/memory.sh deploy/java.sh deploy/copies.sh deploy/allow-copies.sh deploy/self-update.sh deploy/door.sh /opt/classypanel/
install -m 644 deploy/trash.py /opt/classypanel/trash.py
install -m 644 deploy/release-signers /opt/classypanel/release-signers  # the key releases from GitHub must be signed with
install -d -m 755 /opt/classypanel/copies  # what the panel hands out to computers that keep backup copies
rm -f /opt/classypanel/copies/install-copies.ps1  # what it was until 1.55.0
install -m 644 windows/set-up-copies.cmd windows/copy-backups.ps1 mac-linux/classypanel-copies.sh /opt/classypanel/copies/
echo "$PWD" > /opt/classypanel/source  # where build-minecraft.sh finds new-minecraft.sh
# Keep your own settings if you've edited them.
if [ -e /etc/classypanel/servers.json ]; then
  # Add settings that are new in this version, and leave the ones you have alone.
  python3 -I - /etc/classypanel/servers.json deploy/servers.json <<'PY'
import json, sys
mine, default = (json.load(open(p)) for p in sys.argv[1:])
before = json.dumps(mine)
if not mine.get("hosts"):
    mine["hosts"] = default["hosts"]
mine.setdefault("name", default["name"])
for new in default["servers"]:
    for server in mine["servers"]:
        if server["id"] == new["id"] and server.get("unit") == new["unit"]:
            for key, value in new.items():
                server.setdefault(key, value)
            server["log_tags"] = server.get("log_tags", []) + [t for t in new.get("log_tags", []) if t not in server.get("log_tags", [])]
            if not server["log_tags"]:
                del server["log_tags"]
if json.dumps(mine) != before:
    text = open(sys.argv[2]).read() if mine == default else json.dumps(mine, indent=2) + "\n"
    open(sys.argv[1], "w").write(text)
PY
  python3 -I deploy/render.py --fill /etc/classypanel/servers.json deploy/servers.json
  cmp -s deploy/servers.json /etc/classypanel/servers.json || {
    install -m 640 -g classypanel deploy/servers.json /etc/classypanel/servers.json.new
    echo "Kept your servers.json. The newer default is in /etc/classypanel/servers.json.new"; }
else
  install -m 640 -g classypanel deploy/servers.json /etc/classypanel/servers.json
fi
if [ "$fresh" = yes ]; then
  # Until they're built, the Minecraft tab and the Zomboid tab offer to build theirs, and have nothing else to do.
  python3 -I - /etc/classypanel/servers.json <<'PY'
import json, sys
path = sys.argv[1]
config = json.load(open(path))
for server in config["servers"]:
    if server["id"] == "minecraft":
        server.update(unit=None, build_unit="classypanel-build.service")
if not any(server["id"] == "zomboid" for server in config["servers"]):
    config["servers"].append({"id": "zomboid", "tab": "zomboid", "name": "zomboid", "unit": None, "players": "zomboid", "build_unit": "classypanel-build-zomboid.service"})
open(path, "w").write(json.dumps(config, indent=2) + "\n")
PY
fi
# The units, drop-ins and rule, with this computer's settings filled in. Read them again in case servers.json just changed.
settings=$(python3 -I deploy/render.py --env /etc/classypanel/servers.json deploy/servers.json) || { echo "Stopped before the units were changed. Fix servers.json, then run this again."; exit 1; }
eval "$settings"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
python3 -I deploy/render.py /etc/classypanel/servers.json deploy/servers.json "$out"
python3 -I deploy/render.py --env /etc/classypanel/servers.json deploy/servers.json > "$out/minecraft.env"
install -m 644 "$out/minecraft.env" /opt/classypanel/minecraft.env
if [ "$fresh" = yes ]; then
  # Only the panel itself, without Minecraft's console password, which doesn't exist yet.
  sed -i '/^\(Load\|Set\)Credential=minecraft-rcon:/d' "$out/classypanel.service"
  install -m 644 "$out/classypanel.service" "$out/classypanel-passwords.service" "$out/classypanel-updates.service" "$out/classypanel-updates.socket" "$out/classypanel-router.service" "$out/classypanel-router.socket" \
    "$out/classypanel-build.service" "$out/classypanel-build-zomboid.service" "$out/classypanel-build-zomboid@.service" "$out/classypanel-backup-times.service" "$out/classypanel-self-update.service" "$out/classypanel-lists@.service" \
    "$out/classypanel-door.socket" "$out/classypanel-door.service" "$out/classypanel-door-switch.service" "$out/classypanel-memory.service" "$out/classypanel-java@.service" "$out/classypanel-trash@.service" /etc/systemd/system/
else
install -m 644 "$out"/*.service "$out"/*.path "$out"/*.socket "$out"/*.timer /etc/systemd/system/
# What goes with one server's own unit, and its folders. $1 is where its drop-ins are, $2 the file with its start command. MC_* says which server.
own_side() {
local folder wanted now
install -d -m 755 "/etc/systemd/system/$MC_UNIT.d"
install -m 644 "$1/classypanel-save.conf" "$1/classypanel-mods.conf" "$1/classypanel-doorman.conf" "/etc/systemd/system/$MC_UNIT.d/"
# Made as the server's own user, because that user can change what's in $MC_BASE. Root only makes them if that user can't.
for folder in "$MC_BASE/panel-files" "$MC_BASE/kept-backups" "$MC_BASE/panel-test"; do
  if runuser -u "$MC_USER" -- test -w "$MC_BASE"; then
    runuser -u "$MC_USER" -- install -d -m 750 "$folder"
  else
    install -d -m 750 -o "$MC_USER" -g "$MC_USER" "$folder"
  fi
done
# The panel picks the version from now on. Until you choose another one, this is the same command as before.
wanted=$(sed -n 's/^ExecStart=//p' "/etc/systemd/system/$MC_UNIT" | tail -n 1)
echo "$wanted" > "$2.new"
if now=$(runuser -u "$MC_USER" -- env MC_BASE="$MC_BASE" MC_COMMAND="$2.new" python3 -I /opt/classypanel/start.py --print) &&
   { [ "$now" = "$wanted" ] || [ -e "$MC_BASE/server/.classypanel.json" ]; }; then
  mv "$2.new" "$2"
  install -m 644 "$1/classypanel-start.conf" "/etc/systemd/system/$MC_UNIT.d/"
  rm -f "/etc/systemd/system/$MC_UNIT.d/version.conf"  # left by uninstall.sh
else
  echo "NOTE: the start command in $MC_UNIT isn't one I know, so I left it alone. Version and mode switching won't work."
fi
}
own_side "$out" /opt/classypanel/minecraft-command
for id in $more; do
  # In a shell of its own, so MC_* stay the first server's out here, and one that doesn't work leaves the others alone. Not with "||" after it:
  # then bash would go on after an error in there.
  set +e
  (
    set -e
    settings=$(python3 -I deploy/render.py --env /etc/classypanel/servers.json deploy/servers.json "$id")
    eval "$settings"
    # Without its password file, systemd wouldn't start the panel at all.
    if [ ! -s "$MC_BASE/tools/rcon.pass" ] || [ ! -e "/etc/systemd/system/$MC_UNIT" ]; then
      rm -f "/etc/systemd/system/classypanel.service.d/$id.conf"
      echo "$MC_BASE isn't complete"; exit 1
    fi
    own_side "$out/$id.d" "/opt/classypanel/$id-command"
    install -m 644 deploy/zomboid/minecraft-room.conf "/etc/systemd/system/$MC_UNIT.d/classypanel-room.conf"
    install -d -m 755 /etc/systemd/system/classypanel.service.d
    install -m 644 "$out/$id.d/panel-console.conf" "/etc/systemd/system/classypanel.service.d/$id.conf"
  )
  worked=$?
  set -e
  [ $worked = 0 ] || echo "NOTE: $id didn't update. The others did. To try again: sudo bash $PWD/install.sh"
done
# With more than one, the first one also checks if there's enough memory before it starts.
[ -z "$more" ] || install -m 644 deploy/zomboid/minecraft-room.conf "/etc/systemd/system/$MC_UNIT.d/classypanel-room.conf"
fi
install -m 644 "$out/50-classypanel.rules" /etc/polkit-1/rules.d/
# Zomboid's side, if it's here. Neither it nor its game is stopped.
for id in zomboid $(python3 -I deploy/render.py --more /etc/classypanel/servers.json deploy/servers.json zomboid); do
  if [ -e "/etc/systemd/system/$id.service" ] && [ -s "/opt/$id/name" ]; then
    bash deploy/zomboid/units.sh "$id" || echo "NOTE: $([ "$id" = zomboid ] && echo Zomboid || echo "$id")'s side didn't update. It works as before. To try again: sudo bash $PWD/deploy/zomboid/units.sh $id"
  fi
done
# Computers that keep backup copies: their SSH settings in this version's shape. Nothing happens if there are none.
if [ "$fresh" = no ]; then
  /opt/classypanel/copies.sh refresh || echo "NOTE: the settings for backup copies didn't change. Copies work as before."
fi

# A new panel is claimed on its first-run page, with a one-time code. A password set here instead goes first.
if [ -e /etc/classypanel/password ] || [ -e /var/lib/classypanel-sessions/owner-password ]; then
  rm -f /etc/classypanel/setup-code
elif [ ! -s /etc/classypanel/setup-code ]; then
  (umask 027; python3 -I -c 'import secrets
letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
code = "".join(secrets.choice(letters) for _ in range(12))
print(code[:4] + "-" + code[4:8] + "-" + code[8:])' > /etc/classypanel/setup-code)
  chgrp classypanel /etc/classypanel/setup-code
fi

systemctl daemon-reload
if [ "$fresh" = yes ]; then
  systemctl enable -q classypanel-updates.socket classypanel-router.socket classypanel.service
  systemctl stop classypanel-updates.service classypanel-router.service
  systemctl restart classypanel-updates.socket classypanel-router.socket classypanel.service
else
systemctl enable -q classypanel-download.socket classypanel-files.socket classypanel-updates.socket classypanel-router.socket minecraft-backup-list.path minecraft-backup-list.service classypanel.service
systemctl start minecraft-backup-list.service
systemctl enable -q --now minecraft-check.timer
for id in $more; do
  { systemctl enable -q "classypanel-download-$id.socket" "classypanel-files-$id.socket" "classypanel-$id-copies.socket" "$id-backup-list.path" "$id-backup-list.service" &&
    systemctl start "$id-backup-list.service" && systemctl enable -q --now "$id-check.timer" "$id-backup.timer" &&
    systemctl stop "classypanel-files-$id.service" && systemctl restart "classypanel-download-$id.socket" "classypanel-files-$id.socket" "classypanel-$id-copies.socket" "$id-backup-list.path"; } ||
    echo "NOTE: something of $id didn't start. See: systemctl --failed"
done

# The scheduled backups: same script, same times, but started by systemd.
cron=$(crontab -u "$MC_USER" -l 2>/dev/null || true)
backup_sh="${MC_BASE//./\\.}/tools/backup\.sh"  # as a pattern
jobs=$(grep -E "^[^#]*$backup_sh" <<<"$cron" || true)
if grep -vE '^[[:space:]]*0[[:space:]]+(0|12|0,12|12,0|\*/12)[[:space:]]+\*[[:space:]]+\*[[:space:]]+\*[[:space:]]' <<<"$jobs" | grep -q .; then
  echo "NOTE: the $MC_USER user's crontab makes backups at other times than I expected, so I left that alone. The panel can't see those."
else
  systemctl enable -q --now minecraft-backup.timer
  if [ -n "$jobs" ]; then
    (umask 077; printf '%s\n' "$cron" > /etc/classypanel/minecraft-crontab.before)
    if printf '%s\n' "$cron" | sed -E "\\|^[^#]*$backup_sh|s|^|# moved to minecraft-backup.timer by classypanel: |" | crontab -u "$MC_USER" -; then
      echo "Backups: noon and midnight are started by systemd now, so the panel shows them."
    else
      systemctl disable -q --now minecraft-backup.timer
      echo "NOTE: I couldn't change the $MC_USER user's crontab, so the scheduled backups stay as they were."
    fi
  fi
fi
systemctl stop classypanel-files.service classypanel-updates.service classypanel-router.service
systemctl restart classypanel-download.socket classypanel-files.socket classypanel-updates.socket classypanel-router.socket minecraft-backup-list.path classypanel.service
fi

systemctl try-restart classypanel-door.service  # only if the friends' door is open

for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS -o /dev/null "http://127.0.0.1:$PANEL_PORT/" 2>/dev/null; then
    here=$(hostname -I 2>/dev/null | awk '{print $1}')
    address() { python3 -I -c 'import json, sys
print(next(iter(json.load(open(sys.argv[1])).get("tailnet_hosts") or []), ""))' /etc/classypanel/servers.json; }
    # A new panel's first visit: Tailscale spares its owner the SSH tunnel, and is how a phone gets in later.
    if [ -s /etc/classypanel/setup-code ] && [ -z "$(address)" ] && [ -t 0 ]; then
      cat <<ASK

The panel is running. The easy way to open it, on your computer and your phone, is Tailscale. It's free for personal
use, and only devices signed in to your own Tailscale account get in. Nothing is opened to the internet.
ASK
      read -r -p "Set it up now? It installs Tailscale from tailscale.com if it isn't here. [Y/n] " answer || answer=n
      case "$answer" in
        ""|y|Y|yes) bash deploy/tailscale.sh --yes || echo "Tailscale isn't set up. Later: sudo bash $PWD/deploy/tailscale.sh" ;;
      esac
    fi
    if [ -n "$(address)" ]; then
      cat <<DONE

The panel is running. To open it:
  1. On your computer or phone, install Tailscale and sign in with the same account as here.
  2. In its browser, go to https://$(address)
DONE
    else
      cat <<DONE

The panel is running. To open it:
  1. On your computer, run this and leave it open:
       ssh -L $PANEL_PORT:127.0.0.1:$PANEL_PORT ${SUDO_USER:-you}@${here:-this-computer}
  2. In your browser, go to http://localhost:$PANEL_PORT
DONE
    fi
    if [ -s /etc/classypanel/setup-code ]; then
      cat <<CODE
  3. It asks for this one-time code, then for the password you'd like:
       $(cat /etc/classypanel/setup-code)
     Or choose the password here instead: sudo python3 /opt/classypanel/panel.py set-password
CODE
    fi
    [ "$fresh" = no ] || { echo "  Then the minecraft tab builds your server: version, mods or not, memory, and Mojang's EULA. Or the zomboid tab, for Project Zomboid."
      echo "  Or bring in a server you already have: sudo bash $PWD/deploy/minecraft/new-minecraft.sh --adopt /path/to/its/folder"; }
    exit 0
  fi
  sleep 1
done
echo "The panel didn't start. See: journalctl -u classypanel -n 30"
exit 1
