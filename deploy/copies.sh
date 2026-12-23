#!/bin/bash
# Which other computers may download backups, to keep copies of them. classypanel-copies.service runs this as root
# when the owner adds or removes a computer on the panel's settings page; the panel itself can only start that unit,
# so the answer it wrote is checked again here. By hand:
#   sudo /opt/classypanel/copies.sh add NAME 'ssh-ed25519 AAAA...'    let a computer in, under a name like "laptop"
#   sudo /opt/classypanel/copies.sh remove NAME                      take it out again
#   sudo /opt/classypanel/copies.sh refresh                          write the SSH settings again (install.sh does)
# Each computer's key can only list and download checked backups, and say how its copy went (send-backup.sh), as the
# server's own user. It reloads the SSH server's settings, and puts the old ones back if they don't pass sshd -t.
# Open SSH sessions stay connected. What it did: journalctl -t backup-copies
set -euo pipefail
keys=${COPIES_KEYS:-/etc/ssh/classypanel-backup-key}  # the tests point these elsewhere
conf=${COPIES_SSHD_CONF:-/etc/ssh/sshd_config.d/classypanel.conf}
config=${CLASSYPANEL_CONFIG:-/etc/classypanel/servers.json}
env_file=${COPIES_ENV:-/opt/classypanel/minecraft.env}
MAX=10
name_ok='^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$'
key_ok='^ssh-ed25519 [A-Za-z0-9+/]{60,80}=*$'

if [ $# -eq 0 ]; then  # the panel's answer
  answers=${COPIES_ANSWERS:-/var/lib/classypanel-sessions/copies.json}
  [ -r "$answers" ] || { echo "ERROR: nothing was asked for"; exit 1; }
  words=$(python3 -I -c '
import json, re, sys
a = json.load(open(sys.argv[1]))
do, name, key = a.get("do"), a.get("name"), a.get("key") or ""
ok = lambda w: isinstance(w, str) and w.isprintable() and "\n" not in w
key = " ".join(key.split()[:2]) if ok(key) else None  # a whole line ends with its own name
if do in ("add", "remove") and ok(name) and ok(key) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,29}", name) and \
        (do == "remove" or re.fullmatch(r"ssh-ed25519 [A-Za-z0-9+/]{60,80}=*", key)):
    print(do, name, key)' "$answers") || true
  rm -f "$answers"
  [ -n "$words" ] || { echo "ERROR: the answer from the panel doesn't look right"; exit 1; }
  read -r do name blob_type blob <<<"$words"
  set -- "$do" "$name" "${blob_type:+$blob_type $blob}"
fi
do=${1:-} name=${2:-} key=${3:-}
key=$(awk '{print $1, $2}' <<<"$key")  # a pasted line may end with the other computer's own comment

[ -r "$env_file" ] || { echo "ERROR: run install.sh first"; exit 1; }
. "$env_file"  # where things are on this computer, from install.sh

# What's there now, one "NAME KEY" per line. The first key ever added was named "classypanel-backup", or
# "COPY_TO-backup" by the very first PC script: that one gets the name in servers.json's copy_to, from before
# there could be more than one.
legacy=$(python3 -I -c 'import json, sys
try: print(next((s["copy_to"] for s in json.load(open(sys.argv[1])).get("servers", []) if s.get("copy_to")), ""))
except (OSError, ValueError): print("")' "$config" 2>/dev/null || true)
[[ $legacy =~ $name_ok ]] || legacy=other-computer
now=$( [ -r "$keys" ] && awk -v legacy="$legacy" '$1 == "restrict" && $2 == "ssh-ed25519" { n = $4; if (n == "" || n == "classypanel-backup" || n == legacy "-backup") n = legacy; print n, $2, $3 }' "$keys" || true)

case "$do" in
  add)
    [[ $name =~ $name_ok ]] || { echo "ERROR: a name has up to 30 letters, numbers, dots, dashes or underscores"; exit 1; }
    [[ $key =~ $key_ok ]] || { echo "ERROR: that doesn't look like the key line from the other computer"; exit 1; }
    owner=$(awk -v b="${key#ssh-ed25519 }" '$3 == b {print $1}' <<<"$now")
    [ -z "$owner" ] || [ "$owner" = "$name" ] || { echo "ERROR: that key is already let in, as $owner"; exit 1; }
    others=$(awk -v n="$name" '$1 != n' <<<"$now" | sed '/^$/d')
    [ "$(sed '/^$/d' <<<"$others" | wc -l)" -lt "$MAX" ] || { echo "ERROR: $MAX computers is the most"; exit 1; }
    now=$(printf '%s\n%s %s\n' "$others" "$name" "$key" | sed '/^$/d') ;;
  remove)
    awk -v n="$name" '$1 == n {f = 1} END {exit !f}' <<<"$now" || { echo "ERROR: there's no computer called $name"; exit 1; }
    now=$(awk -v n="$name" '$1 != n' <<<"$now" | sed '/^$/d') ;;
  refresh)
    [ -e "$conf" ] || [ -n "$now" ] || { echo "OK: no computer keeps copies, so there's nothing to write"; exit 0; } ;;
  *) echo "ERROR: add, remove or refresh. See the top of this file."; exit 1 ;;
esac

# Write both, and put the old ones back if the SSH server doesn't take them.
backup=$(mktemp -d)
trap 'rm -rf "$backup"' EXIT
for f in "$keys" "$conf"; do [ -e "$f" ] && cp -p "$f" "$backup/$(basename "$f")"; done
restore() {
  for f in "$keys" "$conf"; do
    if [ -e "$backup/$(basename "$f")" ]; then cp -p "$backup/$(basename "$f")" "$f"; else rm -f "$f"; fi
  done
}
if [ -z "$now" ]; then
  rm -f "$keys" "$conf"
else
  # The SSH server runs send-backup.sh through this user's own shell, so it needs a real one. The rules below still let nothing else in.
  case "$(getent passwd "$MC_USER" | cut -d: -f7)" in */nologin | */false) usermod -s /bin/bash "$MC_USER" ;; esac
  awk '{print "restrict", $2, $3, $1}' <<<"$now" > "$keys.new"
  chmod 644 "$keys.new"
  mv "$keys.new" "$keys"
  cat > "$conf.new" <<CONF
# The $MC_USER user can only sign in with the backup keys of the computers that keep copies, and only to fetch
# backups. Written by classypanel's copies.sh: change it on the panel's settings page.
Match User $MC_USER
    AuthorizedKeysFile $keys
    ForceCommand /opt/classypanel/send-backup.sh
    ExposeAuthInfo yes
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    DisableForwarding yes
    PermitTTY no
Match all
CONF
  chmod 644 "$conf.new"
  mv "$conf.new" "$conf"
fi
if ! sshd -t; then
  restore
  echo "ERROR: the SSH server didn't accept the new settings, so the old ones are back. Nothing changed."
  exit 1
fi
systemctl reload ssh
case "$do" in
  add) echo "OK: $name can now download backups, and nothing else" ;;
  remove) echo "OK: $name can't download backups any more. Its copies stay on it." ;;
  refresh) echo "OK: the SSH settings for backup copies are up to date ($(sed '/^$/d' <<<"$now" | wc -l) computers)" ;;
esac
