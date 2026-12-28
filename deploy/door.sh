#!/bin/bash
# Opens or closes the friends' door: an address on the internet where the helpers you invited can sign in to the panel,
# and nobody else. classypanel-door-switch.service runs this as root when the owner says yes to that with an invite, and
# when nobody has access any more; the panel itself can only start that unit. By hand:
#   sudo /opt/classypanel/door.sh on      open it. Tailscale has to be set up already: deploy/tailscale.sh. The panel
#                                         closes it again if nobody is invited
#   sudo /opt/classypanel/door.sh off     close it. Your helpers keep their accounts
# What it changes: starts or stops classypanel-door.socket, turns Tailscale's Funnel on or off for port 8443 of this
# computer, and writes what's what to /var/lib/classypanel/door.json, which the panel reads. The first time, Tailscale
# asks you to allow Funnel on its own page: this waits ten minutes for that. The panel and Minecraft keep running.
# What it did: journalctl -t classypanel-door-switch
set -euo pipefail
config=${CLASSYPANEL_CONFIG:-/etc/classypanel/servers.json}  # the tests point these elsewhere
answers=${DOOR_ANSWERS:-/var/lib/classypanel-sessions/door-answer.json}
state=${CLASSYPANEL_DOOR:-/var/lib/classypanel/door.json}
tailscale=${TAILSCALE:-tailscale}
systemctl=${SYSTEMCTL:-systemctl}
patience=${DOOR_PATIENCE:-600}
[ "${TAILSCALE_TEST:-}" = 1 ] || [ "$(id -u)" -eq 0 ] || { echo "Run it with sudo: sudo bash $0 $*"; exit 1; }
port=8443  # one of the three Funnel can use. 443 is the panel's own, for your devices only
target=http://127.0.0.1:8091  # where classypanel-door.socket listens

do=${1:-}
if [ $# -eq 0 ]; then  # the panel's answer
  [ -f "$answers" ] || { echo "ERROR: nothing was asked for"; exit 1; }
  do=$(python3 -I -c 'import json, sys
do = json.load(open(sys.argv[1])).get("do")
print(do if do in ("on", "off") else "")' "$answers" 2>/dev/null || true)
  rm -f "$answers"  # used once
fi
case "$do" in on|off) ;; *) echo "ERROR: on or off. See the top of this file."; exit 1 ;; esac

# Says how it's going, for the panel: a state, then a name and what it is.
say() {
  python3 -I -c 'import json, os, sys
path, state, *more = sys.argv[1:]
with open(path + ".part", "w") as f:
    json.dump({"state": state, **dict(zip(more[::2], more[1::2]))}, f)
os.chmod(path + ".part", 0o644)
os.replace(path + ".part", path)' "$state" "$@"
}
close() {
  local bad=0
  rm -f "$state"  # first, so the panel refuses everyone from here on
  if command -v "$tailscale" >/dev/null && shared mine; then "$tailscale" funnel --yes "--https=$port" off || bad=1; fi
  "$systemctl" disable -q --now classypanel-door.socket || bad=1
  "$systemctl" stop classypanel-door.service || bad=1
  return $bad
}
# Is something shared on this port? With "mine", only what this script shares counts, and with "open" only while the
# internet can reach it.
shared() {
  "$tailscale" serve status --json 2>/dev/null | python3 -I -c 'import json, sys
port, target, which = sys.argv[1], sys.argv[2], (sys.argv[3:] or ["any"])[0]
try: found = json.load(sys.stdin) or {}
except ValueError: found = {}
web = {k: v for k, v in (found.get("Web") or {}).items() if k.endswith(":" + port)}
mine = [k for k, v in web.items() if [h.get("Proxy") for h in (v.get("Handlers") or {}).values()] == [target]]
allowed = found.get("AllowFunnel") or {}
yes = {"mine": bool(mine), "open": any(allowed.get(k) is True for k in mine), "any": bool(web) or port in (found.get("TCP") or {})}
sys.exit(0 if yes[which] else 1)' "$port" "$target" "$@"
}
failed() { close || true; say failed error "$1"; echo "ERROR: $1"; exit 1; }

if [ "$do" = off ]; then
  if close; then echo "OK: the friends' door is closed"; exit 0; fi
  say failed error "the panel lets nobody in there any more, but tailscale may still share the address. on the server: sudo tailscale funnel --https=$port off"
  echo "ERROR: the panel lets nobody in there any more, but something didn't switch off. Try: sudo tailscale funnel --https=$port off"; exit 1
fi

command -v "$tailscale" >/dev/null || { say failed error "set up tailscale first"; echo "ERROR: set up Tailscale first: deploy/tailscale.sh"; exit 1; }
name=$("$tailscale" status --json 2>/dev/null | python3 -I -c 'import json, sys
s = json.load(sys.stdin)
print(s["Self"]["DNSName"].rstrip(".") if s.get("BackendState") == "Running" else "")' 2>/dev/null || true)
[[ "$name" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$ ]] || { say failed error "tailscale isn't signed in on the server"; echo "ERROR: Tailscale isn't signed in, or has no .ts.net name"; exit 1; }
if shared && ! shared mine; then
  say failed error "something else on the server uses tailscale's port $port already"
  echo "ERROR: something else uses Tailscale's port $port: tailscale serve status"; exit 1
fi
rm -f "$state"
"$systemctl" enable -q --now classypanel-door.socket || failed "the door's own program didn't start"

# Tailscale prints a link if the owner has to allow Funnel first, and waits until they have.
echo "Asking Tailscale to share $target at https://$name:$port"
while IFS= read -r line; do
  [ -z "$line" ] || echo "$line"
  if [[ "$line" =~ (https://login\.tailscale\.com/[A-Za-z0-9/?=\&._%-]+) ]]; then say waiting link "${BASH_REMATCH[1]}"; fi
done < <(timeout "$patience" "$tailscale" funnel --bg --yes "--https=$port" "$target" 2>&1 || true)
# What it said doesn't count, only what it does.
shared open || failed "tailscale didn't open the address. if it asked you to allow funnel, do that and try again."
say open host "$name:$port"
echo "OK: the friends' door is open at https://$name:$port"
