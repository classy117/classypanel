#!/bin/bash
# Lets your own phones and computers reach the panel from anywhere, through Tailscale. Nothing is opened to the
# internet: only devices signed in to your Tailscale account can get to it. Then the panel can pair a phone by QR code.
#   sudo bash deploy/tailscale.sh          set it up, or check it again. it asks before it installs anything
#   sudo bash deploy/tailscale.sh --yes    the same, without asking first (install.sh asks for it)
#   sudo bash deploy/tailscale.sh --off    stop sharing the panel on Tailscale. Tailscale itself stays
# What it changes: puts Tailscale on this computer if you say yes (from tailscale.com), signs this computer in to your
# Tailscale account, shares the panel at https://<this computer>.<your tailnet>.ts.net with "tailscale serve",
# adds that name to /etc/classypanel/servers.json ("tailnet_hosts") and restarts the panel. Minecraft keeps running.
set -euo pipefail
config=${CLASSYPANEL_CONFIG:-/etc/classypanel/servers.json}  # the tests point these elsewhere
tailscale=${TAILSCALE:-tailscale}
systemctl=${SYSTEMCTL:-systemctl}
[ "${TAILSCALE_TEST:-}" = 1 ] || [ "$(id -u)" -eq 0 ] || { echo "Run it with sudo: sudo bash $0 $*"; exit 1; }
[ -r "$config" ] || { echo "There's no $config. Run install.sh first."; exit 1; }
off=no yes=ask
case "${1:-}" in
  "") ;;
  --off) off=yes ;;
  --yes) yes=y ;;
  *) echo "Usage: sudo bash $0 [--yes | --off]"; exit 1 ;;
esac

# Writes the Tailscale names into servers.json, and leaves everything else in it as it is.
hosts() {
  python3 -I - "$config" "$@" <<'PY'
import json, os, sys
path, names = sys.argv[1], sys.argv[2:]
mine = json.load(open(path))
if mine.get("tailnet_hosts", []) == names:
    sys.exit(0)
if names:
    mine["tailnet_hosts"] = names
else:
    mine.pop("tailnet_hosts", None)
st = os.stat(path)
with open(path + ".part", "w") as f:
    f.write(json.dumps(mine, indent=2) + "\n")
if os.geteuid() == 0:
    os.chown(path + ".part", st.st_uid, st.st_gid)
os.chmod(path + ".part", st.st_mode & 0o777)
os.replace(path + ".part", path)
PY
}
port=$(python3 -I -c 'import json, sys; print(int(json.load(open(sys.argv[1])).get("port", 8090)))' "$config")

if [ $off = yes ]; then
  if command -v "$tailscale" >/dev/null; then
    "$tailscale" serve --https=443 "http://127.0.0.1:$port" off 2>/dev/null || true
  fi
  hosts
  "$systemctl" restart classypanel
  echo "Done. The panel isn't on Tailscale any more. Tailscale itself is still on this computer: sudo tailscale down turns it off."
  exit 0
fi

if ! command -v "$tailscale" >/dev/null; then
  echo "Tailscale isn't on this computer yet. It's free for personal use, and it's what lets your own devices in."
  [ "$yes" = y ] || read -r -p "Put it on now, with the installer from tailscale.com? [y/N] " yes
  case "$yes" in
    y|Y|yes) curl -fsSL https://tailscale.com/install.sh | sh ;;
    *) echo "Nothing changed. To do it yourself: https://tailscale.com/download/linux, then run this again."; exit 1 ;;
  esac
fi

state() { "$tailscale" status --json 2>/dev/null | python3 -I -c 'import json, sys; print(json.load(sys.stdin).get("BackendState", ""))' 2>/dev/null || true; }
if [ "$(state)" != Running ]; then
  echo "Signing this computer in to Tailscale. Open the link it shows on any device, and sign in with your account."
  "$tailscale" up
fi
[ "$(state)" = Running ] || { echo "ERROR: Tailscale isn't signed in, so nothing changed. Run this again to try once more."; exit 1; }

name=$("$tailscale" status --json | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')
[[ "$name" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$ ]] || {
  echo "ERROR: Tailscale didn't give this computer a .ts.net name ($name)."
  echo "Turn on MagicDNS and HTTPS certificates at https://login.tailscale.com/admin/dns, then run this again."; exit 1; }

# Only devices on your tailnet can open this. It isn't Funnel, which would put it on the internet.
echo "Sharing the panel at https://$name. The first time, Tailscale may ask you to turn on HTTPS for your tailnet."
"$tailscale" serve --bg --https=443 "http://127.0.0.1:$port"
hosts "$name"
"$systemctl" restart classypanel
echo
echo "Done. On any phone or computer signed in to your Tailscale account, the panel is at:"
echo "  https://$name"
echo "To add a phone: install Tailscale on it and sign in, then in the panel's settings, open \"your phone and computers\" and scan the code."
echo "To undo: sudo bash $0 --off"
