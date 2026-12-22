#!/bin/bash
# Sets the hours of the day a game server's backups run at, as chosen on the panel. classypanel-backup-times.service
# runs this as root; the panel itself can only start that unit, so the answer it wrote is checked again here. It writes
# one small drop-in next to the backup timer (classypanel-times.conf), so the timer file stays as install.sh put it.
#   By hand: sudo /opt/classypanel/backup-times.sh minecraft-backup.timer 0,12
#   Back to the timer's own times: sudo rm /etc/systemd/system/minecraft-backup.timer.d/classypanel-times.conf
# Only a backup timer of a server in servers.json, and only one that's switched on. What it did: journalctl -t backup-times
set -euo pipefail
config=${CLASSYPANEL_CONFIG:-/etc/classypanel/servers.json}  # the tests point these elsewhere
units=${CLASSYPANEL_UNIT_DIR:-/etc/systemd/system}
if [ $# -eq 2 ]; then
  timer=$1 hours=$2
else
  answers=${TIMES_ANSWERS:-/var/lib/classypanel-sessions/backup-times.json}
  [ -r "$answers" ] || { echo "ERROR: nothing was asked for"; exit 1; }
  read -r timer hours < <(python3 -I -c '
import json, sys
a = json.load(open(sys.argv[1]))
words = [a.get("timer"), a.get("hours")]
if all(isinstance(w, str) and w and w.isprintable() and not any(c.isspace() for c in w) for w in words):
    print(*words)' "$answers") || true
  rm -f "$answers"
fi
python3 -I - "$config" "${timer:-}" "${hours:-}" <<'PY' || exit 1
import json, re, sys
path, timer, hours = sys.argv[1:]
servers = json.load(open(path)).get("servers", [])
timers = {s.get("backup_timer") or (s.get("backup_unit") or "").replace(".service", ".timer") for s in servers}
if timer not in timers or not re.fullmatch(r"[A-Za-z0-9_.-]+-backup\.timer", timer):
    sys.exit(f"ERROR: {timer!r} isn't one of the backup timers in servers.json")
if not re.fullmatch(r"([0-9]|1[0-9]|2[0-3])(,([0-9]|1[0-9]|2[0-3])){0,23}", hours) or len(set(hours.split(","))) != hours.count(",") + 1:
    sys.exit(f"ERROR: {hours!r} isn't a list of hours")
PY
if [ ! -e "$units/timers.target.wants/$timer" ]; then
  echo "ERROR: $timer isn't switched on here, so I left it alone"
  exit 1
fi
hours=$(tr , '\n' <<<"$hours" | sort -n | paste -sd,)
mkdir -p "$units/$timer.d"
printf '%s\n' "# When backups run, as chosen on the panel. Written by classypanel's backup-times.sh: change it there." \
  "[Timer]" "OnCalendar=" "OnCalendar=*-*-* $hours:00:00" > "$units/$timer.d/classypanel-times.conf.new"
chmod 644 "$units/$timer.d/classypanel-times.conf.new"
mv "$units/$timer.d/classypanel-times.conf.new" "$units/$timer.d/classypanel-times.conf"
systemctl daemon-reload
systemctl restart "$timer"
echo "OK: $timer now runs at $(sed 's/\([0-9]*\)/\1:00/g; s/,/, /g' <<<"$hours")"
