#!/bin/bash
# Sets how much memory a game server may use, in whole GB, as chosen on the panel. classypanel-memory.service runs this
# as root; the panel itself can only start that unit, so the answer it wrote is checked again here. The game gets it the
# next time it starts: this restarts nothing.
#   By hand: sudo /opt/classypanel/memory.sh minecraft.service 6
# Minecraft: -Xmx in its unit, where it always was, and in classypanel's copy of that command (minecraft-command, or minecraft2-command for that one).
# Zomboid: /opt/zomboid/heap, and 2 GB more for the whole server in zomboid.service.d/classypanel-memory.conf. Another one has its own, like /opt/zomboid2/heap.
# What it did: journalctl -t classypanel-memory
set -euo pipefail
config=${CLASSYPANEL_CONFIG:-/etc/classypanel/servers.json}  # the tests point these elsewhere
units=${CLASSYPANEL_UNIT_DIR:-/etc/systemd/system}
if [ $# -eq 2 ]; then
  unit=$1 gb=$2
else
  answers=${MEMORY_ANSWERS:-/var/lib/classypanel-sessions/memory.json}
  [ -r "$answers" ] || { echo "ERROR: nothing was asked for"; exit 1; }
  read -r unit gb < <(python3 -I -c '
import json, sys
a = json.load(open(sys.argv[1]))
unit, gb = a.get("unit"), a.get("gb")
if isinstance(unit, str) and unit and unit.isprintable() and not any(c.isspace() for c in unit) and type(gb) is int:
    print(unit, gb)' "$answers") || true
  rm -f "$answers"
fi
python3 -I - "$config" "$units" "${unit:-}" "${gb:-}" "${MC_COMMAND:-/opt/classypanel/minecraft-command}" "${PZ_BASE:-/opt/zomboid}" <<'PY' || exit 1
import json, os, re, subprocess, sys
config, units, unit, gb, command, zomboid = sys.argv[1:]
with open(config) as f:
    server = next((s for s in json.load(f).get("servers", []) if s.get("unit") == unit), None)
if not server or not re.fullmatch(r"[A-Za-z0-9:_.-]+\.service", unit):
    sys.exit(f"ERROR: {unit!r} isn't one of the servers in servers.json")
is_zomboid = server.get("players") == "zomboid"
if re.fullmatch(r"minecraft([2-9]|[1-9][0-9])", str(server.get("id"))):
    command = os.path.join(os.path.dirname(command), server["id"] + "-command")
if is_zomboid and re.fullmatch(r"zomboid([2-9]|[1-9][0-9])", str(server.get("id"))):
    zomboid = os.path.join(os.path.dirname(zomboid), server["id"])
if not re.fullmatch(r"[1-9][0-9]{0,2}", gb) or int(gb) < (2 if is_zomboid else 1):
    sys.exit(f"ERROR: {gb!r} isn't an amount of memory")
gb = int(gb)
with open(os.environ.get("MEMINFO", "/proc/meminfo")) as f:
    total = round(int(re.search(r"MemTotal:\s+(\d+) kB", f.read())[1]) / 1024 ** 2)
if gb + (2 if is_zomboid else 1) > total:
    sys.exit(f"ERROR: this computer has {total} GB, and needs some for itself")


def write(path, text):
    """In one go, with the owner and rights it had."""
    try:
        old = os.stat(path)
    except FileNotFoundError:
        old = None
    with open(path + ".new", "w") as f:
        f.write(text)
    os.chmod(path + ".new", old.st_mode & 0o777 if old else 0o644)
    if old:
        os.chown(path + ".new", old.st_uid, old.st_gid)
    os.replace(path + ".new", path)


def heap(line):
    """The start command with its new limit. What it takes right away (-Xms) can't be more than that, or Java refuses to start."""
    def smaller(match):
        return match[0] if int(match[1]) * (1024 if match[2] in "Gg" else 1) <= gb * 1024 else f"-Xms{gb}G"
    return re.sub(r"-Xms(\d+)([GgMm])(?=\s|$)", smaller, re.sub(r"-Xmx\d+[GgMm](?=\s|$)", f"-Xmx{gb}G", line))


if is_zomboid:
    drop_in = os.path.join(units, unit + ".d", "classypanel-memory.conf")
    now = 6
    if os.path.exists(drop_in):
        with open(drop_in) as f:
            now = int((re.findall(r"^MemoryMax=(\d+)G$", f.read(), re.M) or [6])[-1])
    on = subprocess.run(["systemctl", "is-active", unit], capture_output=True, text=True).stdout.strip() not in ("inactive", "failed", "unknown", "")
    if on and gb + 2 < now:  # systemd holds a running server to a lower limit right away, which could end it with people on it
        sys.exit("ERROR: it's on. Turn it off first to give it less memory")
    # That folder is the zomboid user's, who could put a link there that leads anywhere. So this is written as that user, not as root.
    owner = os.stat(zomboid)
    who = {"user": owner.st_uid, "group": owner.st_gid, "extra_groups": []} if os.geteuid() == 0 else {}
    subprocess.run(["sh", "-c", 'umask 027; rm -f heap.new; echo "$1" > heap.new && mv -fT heap.new heap', "sh", f"{gb}g"], cwd=zomboid, check=True, **who)
    os.makedirs(os.path.dirname(drop_in), exist_ok=True)
    write(drop_in, f"# How much memory Zomboid may use, chosen on the panel: {zomboid}/heap and 2 GB.\n[Service]\nMemoryMax={gb + 2}G\n")
else:
    path = os.path.join(units, unit)
    with open(path) as f:
        lines = f.read().split("\n")
    at = [n for n, line in enumerate(lines) if line.startswith("ExecStart=") and re.search(r"\s-Xmx\d+[GgMm]\s", line)]
    if len(at) != 1:
        sys.exit(f"ERROR: the start command in {unit} isn't one I know, so I left it alone")
    lines[at[0]] = heap(lines[at[0]])
    write(path, "\n".join(lines))
    if os.path.exists(command):
        with open(command) as f:
            text = f.read()
        write(command, "\n".join(heap(line) for line in text.split("\n")))
PY
systemctl daemon-reload
echo "OK: $unit may use $gb GB from its next start on"
