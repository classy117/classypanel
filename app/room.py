#!/usr/bin/env python3
"""Is there enough memory to turn on another game server?

Any number of them can be on together, as long as each can get what it may use. The panel asks before it starts one, and says so
on the page. The services ask too, with ExecStartPre, for a start from SSH or at boot:

  room.py zomboid.service     ends with 75 and says why if it doesn't fit, and with 0 if it does or if that can't be told
  room.py --all minecraft2.service    the same, as if every other server is on
"""
import json
import os
import re
import subprocess
import sys

CONFIG = os.environ.get("CLASSYPANEL_CONFIG", "/etc/classypanel/servers.json")
COMMAND = os.environ.get("MC_COMMAND", "/opt/classypanel/minecraft-command")  # another server's is next to it: minecraft2-command
CGROUPS = "/sys/fs/cgroup"
GB = 2 ** 30
FULL = 75


def text(path):
    try:
        with open(path) as f:
            return f.read()
    except OSError:
        return ""


def ask(units):
    out = subprocess.run(["systemctl", "show", *units, "-p", "Id,ActiveState,MemoryMax,ControlGroup,ExecStart"], capture_output=True, text=True, timeout=20).stdout
    found = [dict(line.split("=", 1) for line in block.splitlines() if "=" in line) for block in out.split("\n\n")]
    return {one["Id"]: one for one in found if "Id" in one}


def command(info):
    """The start command that start.py goes by, for this server."""
    ident = info.get("Id", "").removesuffix(".service")
    return text(os.path.join(os.path.dirname(COMMAND), ident + "-command") if re.fullmatch(r"minecraft([2-9]|[1-9][0-9])", ident) else COMMAND)


def most(info):
    """The most this server may use, in bytes, or 0 if nothing says so. Java needs some on top of what the game gets."""
    if info.get("MemoryMax", "").isdigit():
        return int(info["MemoryMax"])
    start = info.get("ExecStart", "")
    heap = re.search(r"-Xmx(\d+)([GgMm])", command(info) if "/start.py" in start else start)
    return int(int(heap[1]) * (GB if heap[2] in "Gg" else 2 ** 20) * 1.1) + 300 * 2 ** 20 if heap else 0


def used(info):
    """What it has now. Not the files Linux keeps in memory for it: those make room when something needs it."""
    group = info.get("ControlGroup", "")
    # Zomboid's Java keeps the game's memory in one it could share, so that's counted as "shmem".
    return sum(int(size) for size in re.findall(r"^(?:anon|shmem) (\d+)", text(f"{CGROUPS}{group}/memory.stat"), re.M)) if group else 0


def look(units, spare=0):
    """All of this computer's memory: how much there is, what the computer itself takes with everything that isn't a game, and what each
    server may use at most, in bytes. The page draws this, and short() decides with it, so the two always agree. "spare" stays free."""
    found, memory = ask(units), text("/proc/meminfo")
    total, free = (int(re.search(name + r":\s+(\d+) kB", memory)[1]) * 1024 for name in ("MemTotal", "MemAvailable"))
    each = {}
    for unit in units:
        info = found.get(unit, {})
        has, may = used(info), most(info)
        each[unit] = {"on": info.get("ActiveState") in ("active", "activating", "reloading"), "used": has, "most": max(has, may) if may else 0}
    return {"total": total, "free": free, "system": max(0, total - free - sum(one["used"] for one in each.values())) + spare, "each": each}


def beside(units, spare=0):
    """What's left for one more server, in bytes, when all of these are on and take what they may."""
    now = look(units, spare)
    return max(0, now["total"] - now["system"] - sum(one["most"] for one in now["each"].values()))


def short(unit, others, spare=0):
    """None if the server fits next to the others that are on. Otherwise what it may use, what's left for it, and which are on.
    With nothing else on, it always may start: then it's up to whoever chose its memory."""
    now = look([unit, *others], spare)
    on, wants = [one for one in others if now["each"][one]["on"]], now["each"][unit]["most"]
    if not on or not wants:
        return None
    left = now["total"] - now["system"] - sum(max(now["each"][one]["most"], now["each"][one]["used"]) for one in on)  # the others can still grow
    return None if wants <= left else (wants, max(0, left), on)


def main(unit, every=False):
    servers = {one["unit"]: one["name"] for one in json.loads(text(CONFIG))["servers"] if one.get("unit")}
    others = [one for one in servers if one != unit]
    if every:
        return FULL if most(ask([unit]).get(unit, {})) > beside(others) else 0
    lack = short(unit, others)
    if not lack:
        return 0
    print(f"Not enough memory: this server may use {lack[0] / GB:.1f} GB, and {lack[1] / GB:.1f} GB is left next to {' and '.join(servers[one] for one in lack[2])}. "
          "Turn something off first, or give a game less memory.")
    return FULL


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[-1], sys.argv[1] == "--all"))
    except (OSError, ValueError, KeyError, IndexError, TypeError, subprocess.SubprocessError) as problem:
        print(f"Couldn't tell how much memory is left, so it starts: {problem}")
