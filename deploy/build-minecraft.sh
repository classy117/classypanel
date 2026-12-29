#!/bin/bash
# Builds the Minecraft server that someone asked for on the panel's first page. classypanel-build.service runs this
# as root; the panel itself can only start that unit. The answers come from a file the panel wrote, so every one of
# them is checked again here before new-minecraft.sh gets it. backup-times.sh then sets the backup times chosen with it.
# It does nothing on a computer that has a server. For another one next to it, classypanel-build@.service runs this with its id, like minecraft2.
# Progress: journalctl -t mc-build
set -euo pipefail
answers=${BUILD_ANSWERS:-/var/lib/classypanel-sessions/build.json}  # the tests point these elsewhere
[ -r "$answers" ] || { echo "ERROR: nothing was asked for"; exit 1; }
id=${1:-minecraft}
[[ $id =~ ^minecraft([2-9]|[1-9][0-9])?$ ]] || { echo "ERROR: $id isn't a server I can build"; exit 1; }
args=$(python3 -I - "$answers" "$id" <<'PY'
import json, re, shlex, sys
wish = json.load(open(sys.argv[1]))
version, mode, memory, name, ident = wish.get("version"), wish.get("mode"), wish.get("memory"), wish.get("name"), sys.argv[2]
if wish.get("id", "minecraft") != ident or ident != "minecraft" and not (isinstance(name, str) and re.fullmatch(r"\w[\w .&!()'-]{0,23}", name)):
    sys.exit("ERROR: the answers from the panel are for another server")
if not (version == "latest" or isinstance(version, str) and re.fullmatch(r"[0-9][0-9A-Za-z.-]{0,39}", version)) or \
        mode not in ("modded", "neoforge", "datapacks", "paper") or not (isinstance(memory, str) and re.fullmatch(r"[1-9][0-9]?G", memory)) or \
        wish.get("eula") is not True or not re.fullmatch(r"([0-9]|1[0-9]|2[0-3])(,([0-9]|1[0-9]|2[0-3])){0,23}", wish.get("hours", "0,12")):
    sys.exit("ERROR: the answers from the panel don't look right")
print(shlex.join([wish.get("hours", "0,12"), "--version", version, "--memory", memory, "--agree-eula", "--yes"] + {"datapacks": ["--plain"], "paper": ["--paper"], "neoforge": ["--neoforge"]}.get(mode, []) +
                 (["--id", ident, "--name", name] if ident != "minecraft" else [])))
PY
)
rm -f "$answers"
source=$(cat "${BUILD_SOURCE:-/opt/classypanel/source}")
eval "set -- $args"
hours=$1
shift
echo "Building a Minecraft server ($*)"
if bash "$source/deploy/minecraft/new-minecraft.sh" "$@"; then
  # Its backups at the times chosen with it. The timer is there now, from new-minecraft.sh's install.sh.
  bash "$(dirname "$0")/backup-times.sh" "$id-backup.timer" "$hours" ||
    echo "The backups stay at noon and midnight. Their times can be changed on the panel's settings page."
  echo "OK: the Minecraft server is built"
else
  echo "ERROR: building the Minecraft server stopped. What it said is above."
  exit 1
fi
