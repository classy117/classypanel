#!/bin/bash
# Remove classypanel. Minecraft, its worlds and its backups are not touched.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
# Where things are on this computer, the same way install.sh found them.
settings=$(python3 -I deploy/render.py --env /etc/classypanel/servers.json deploy/servers.json) || { echo "Nothing was removed."; exit 1; }
eval "$settings"
more=$(python3 -I deploy/render.py --more /etc/classypanel/servers.json deploy/servers.json) || { echo "Nothing was removed."; exit 1; }
# If the panel switched versions, Minecraft's unit has to keep starting that one: an older
# version could damage the world.
for id in minecraft $more; do
  (
    settings=$(python3 -I deploy/render.py --env /etc/classypanel/servers.json deploy/servers.json "$id") && eval "$settings" || exit 1
    [ -e "$MC_BASE/server/.classypanel.json" ] || exit 0
    now=$(runuser -u "$MC_USER" -- env MC_BASE="$MC_BASE" MC_COMMAND="/opt/classypanel/$id-command" python3 -I /opt/classypanel/start.py --print) || exit 1
    printf '# The version and mode chosen in classypanel, before it was removed.\n[Service]\nExecStart=\nExecStart=%s\n' "$now" \
      > "/etc/systemd/system/$MC_UNIT.d/version.conf" || exit 1
    echo "Minecraft keeps its version and mode: see $MC_UNIT.d/version.conf"
  ) || { echo "Couldn't tell which Minecraft version to keep. Nothing was removed."; exit 1; }
done
# The friends' door closes first, so nothing of this stays on the internet.
if [ -e /var/lib/classypanel/door.json ] || systemctl is-enabled --quiet classypanel-door.socket 2>/dev/null; then
  bash deploy/door.sh off || { echo "The friends' door didn't close. Nothing was removed. See: tailscale funnel status"; exit 1; }
fi
# And so does the way in for players, if the panel opened it in the router.
systemctl stop classypanel.service || true  # or it would ask for it again
python3 -I /opt/classypanel/router.py --forget /var/lib/classypanel-sessions/far.json || true
systemctl stop minecraft-doorman.service classypanel-files.service classypanel-updates.service classypanel-router.service || true
# The scheduled backups go back to the $MC_USER user's crontab.
if crontab -u "$MC_USER" -l 2>/dev/null | grep -q '^# moved to minecraft-backup.timer by classypanel: '; then
  crontab -u "$MC_USER" -l | sed 's/^# moved to minecraft-backup.timer by classypanel: //' | crontab -u "$MC_USER" -
fi
systemctl disable --now minecraft-backup.timer minecraft-check.timer classypanel.service classypanel-download.socket classypanel-files.socket classypanel-updates.socket classypanel-router.socket minecraft-backup-list.path minecraft-backup-list.service || true
rm -f /etc/systemd/system/{classypanel.service,classypanel-passwords.service,classypanel-download.socket,classypanel-download@.service,classypanel-files.service,classypanel-files.socket,classypanel-updates.service,classypanel-updates.socket,classypanel-router.service,classypanel-router.socket,minecraft-backup.service,minecraft-backup.timer,minecraft-check.service,minecraft-check.timer,minecraft-test.service,minecraft-doorman.service,minecraft-test-files.service,minecraft-restore@.service,minecraft-delete@.service,minecraft-backup-list.service,minecraft-backup-list.path,classypanel-build.service,classypanel-build@.service,classypanel-build-zomboid.service,classypanel-build-zomboid@.service,classypanel-backup-times.service,classypanel-memory.service,classypanel-trash@.service,classypanel-java@.service,classypanel-copies.service,classypanel-self-update.service,classypanel-lists@.service,classypanel-door.socket,classypanel-door.service,classypanel-door-switch.service}
rm -f /etc/systemd/system/minecraft-backup.timer.d/classypanel-times.conf  # backup times chosen on the panel
rmdir --ignore-fail-on-non-empty /etc/systemd/system/minecraft-backup.timer.d 2>/dev/null || true
rm -f "/etc/systemd/system/$MC_UNIT.d/"{classypanel-doorman,classypanel-save,classypanel-mods,classypanel-start,classypanel-room}.conf
rmdir --ignore-fail-on-non-empty "/etc/systemd/system/$MC_UNIT.d" 2>/dev/null || true
for id in $more; do  # each other server keeps its own unit, folder and backups, like the first one
  systemctl stop "$id-doorman.service" "classypanel-files-$id.service" || true
  systemctl disable --now "$id-backup.timer" "$id-check.timer" "classypanel-download-$id.socket" "classypanel-files-$id.socket" "classypanel-$id-copies.socket" "$id-backup-list.path" "$id-backup-list.service" || true
  rm -f /etc/systemd/system/"$id"-{backup.service,backup.timer,check.service,check.timer,test.service,test-files.service,doorman.service,restore@.service,delete@.service,backup-list.service,backup-list.path} \
    /etc/systemd/system/classypanel-{download,files}-"$id".socket "/etc/systemd/system/classypanel-download-$id@.service" "/etc/systemd/system/classypanel-files-$id.service" "/etc/systemd/system/classypanel-$id-copies.socket" "/etc/systemd/system/classypanel-$id-copies@.service" \
    "/etc/systemd/system/$id.service.d/"{classypanel-doorman,classypanel-save,classypanel-mods,classypanel-start,classypanel-room,classypanel-memory}.conf \
    "/etc/systemd/system/$id-backup.timer.d/classypanel-times.conf" "/etc/systemd/system/classypanel.service.d/$id.conf"
  rmdir --ignore-fail-on-non-empty "/etc/systemd/system/$id.service.d" "/etc/systemd/system/$id-backup.timer.d" /etc/systemd/system/classypanel.service.d 2>/dev/null || true
done
rm -f /etc/polkit-1/rules.d/50-classypanel.rules
# Stop sharing the panel on Tailscale, if tailscale.sh did. Tailscale itself stays.
if command -v tailscale >/dev/null && grep -q '"tailnet_hosts"' /etc/classypanel/servers.json 2>/dev/null; then
  port=$(python3 -I -c 'import json, sys; print(int(json.load(open(sys.argv[1])).get("port", 8090)))' /etc/classypanel/servers.json)
  tailscale serve --https=443 "http://127.0.0.1:$port" off || true
fi
rm -rf /run/classypanel-passwords /opt/classypanel /etc/classypanel /var/lib/classypanel /var/lib/classypanel-sessions /var/lib/classypanel-lists
if [ -e /etc/ssh/sshd_config.d/classypanel.conf ]; then
  rm -f /etc/ssh/sshd_config.d/classypanel.conf /etc/ssh/classypanel-backup-key
  systemctl reload ssh
fi
systemctl daemon-reload
id classypanel >/dev/null 2>&1 && userdel classypanel
echo "classypanel is gone. Old file versions and removed mods are still in $MC_BASE/panel-files, and backups from before upgrades in $MC_BASE/kept-backups."
[ -z "$(ls -A /opt/classypanel-trash 2>/dev/null)" ] || echo "Servers you deleted in the panel are still in its trash, /opt/classypanel-trash. To delete them for good: sudo rm -rf /opt/classypanel-trash"
