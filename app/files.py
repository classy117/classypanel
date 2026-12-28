#!/usr/bin/env python3
"""The panel's file helper. It runs as the minecraft user, has no network, and only the panel can
reach its socket. It edits config files, and queues changes to the mods, the datapacks, the
Minecraft version and the mode (modded, only datapacks, or plain).

Queued changes are applied by "files.py apply", which systemd runs just before Minecraft starts,
so nothing changes under a running game. It only acts when the panel has asked for it with "arm",
so a restart after a crash never brings in new mods. Old versions and removed files are kept in
/opt/minecraft/panel-files, until someone empties the trash.
"""
import datetime
import contextlib
import fcntl
import gzip
import hashlib
import json
import os
import re
import shutil
import socket
import struct
import sys
import threading
import time
import tomllib
import zipfile
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compat  # noqa: E402
import heap  # noqa: E402
import packs  # noqa: E402
import start  # noqa: E402

BASE = os.environ.get("MC_BASE", "/opt/minecraft")
SERVER = os.path.join(BASE, "server")
STORE = os.path.join(BASE, "panel-files")
KEPT = os.path.join(BASE, "kept-backups")
KINDS = {"mods": ".jar", "datapacks": ".zip", "plugins": ".jar"}  # plugins only on a Paper server
OFF = ".disabled"
TEXT = (".json", ".json5", ".toml", ".properties", ".yml", ".yaml", ".txt", ".cfg", ".conf", ".ini", ".mcmeta")
HIDDEN = {"mods", "libraries", "versions", "logs", "crash-reports", "cache"}
LOCKED = re.compile(r"\s*(rcon\.|enable-rcon|management-server)", re.I)
FILE_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9 ._+()\[\]-]{0,120}")
MAX_TEXT = 1_000_000
MAX_UPLOAD = 100_000_000  # Cloudflare's free plan stops at 100 MB too
MAX_JAR = 400_000_000  # Minecraft itself, which the panel downloads
KEEP_VERSIONS = 20
ARMED_SECONDS = 600
MIN_FREE = int(os.environ.get("MIN_FREE", 5_000_000_000))  # leave room for backups


class Problem(Exception):
    def __init__(self, text, status=409):
        super().__init__(text)
        self.status = status


class Locked:
    """One change at a time, also between this helper and the apply step."""

    def __enter__(self):
        os.makedirs(STORE, mode=0o750, exist_ok=True)
        self.file = open(os.path.join(STORE, ".lock"), "w")
        fcntl.flock(self.file, fcntl.LOCK_EX)

    def __exit__(self, *error):
        self.file.close()


def load(name, default):
    try:
        with open(os.path.join(STORE, name)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def replace_file(path, data, mode=0o640):
    """Write it all next to the old file, then swap, so a crash can't leave half a file."""
    temp = os.path.join(os.path.dirname(path), f".panel-{time.time_ns()}")
    try:
        with open(temp, "xb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(temp, mode)
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.remove(temp)


def save(name, value):
    replace_file(os.path.join(STORE, name), json.dumps(value, indent=1).encode())


# ---------- config files ----------

def world():
    try:
        with open(os.path.join(SERVER, "server.properties"), encoding="utf-8", errors="replace") as f:
            match = re.search(r"^level-name=(.*)$", f.read(), re.M)
    except OSError:
        match = None
    name = match[1].strip() if match else ""
    return name if name and "/" not in name and "\\" not in name and not name.startswith(".") else "world"


def locate(path):
    """Turn a path from the page into a real one, or refuse it."""
    parts = path.split("/") if path else []
    here = SERVER
    for depth, part in enumerate(parts):
        here = os.path.join(here, part)
        if not part or part.startswith(".") or "\0" in part or os.path.islink(here):
            raise Problem("that path isn't allowed", 403)
        if depth == 0 and (part in HIDDEN or part == world() or os.path.exists(os.path.join(here, "level.dat"))):
            raise Problem("that folder is off limits here", 403)
    return here


def text_file(path):
    real = locate(path)
    if not real.lower().endswith(TEXT) or not os.path.isfile(real):
        raise Problem("that isn't a text file i can open", 404)
    if os.path.getsize(real) > MAX_TEXT:
        raise Problem("that file is too big to edit here", 413)
    return real


def is_main_settings(path):
    return path == "server.properties"


def show(path, data):
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        raise Problem("that file isn't plain text", 415)
    if is_main_settings(path):  # the console password stays on the server
        text = "".join(line for line in text.splitlines(True) if not LOCKED.match(line))
    return text


def versions_folder(path):
    return os.path.join(STORE, "versions", hashlib.sha256(path.encode()).hexdigest()[:32])


def read(path, version=None):
    real = text_file(path)
    with open(real, "rb") as f:
        data = f.read()
    mark = hashlib.sha256(data).hexdigest()
    folder = versions_folder(path)
    old = sorted((n for n in os.listdir(folder) if n.isdigit()), key=int, reverse=True) if os.path.isdir(folder) else []
    if version is not None:
        if str(version) not in old:
            raise Problem("that older version is gone", 404)
        with open(os.path.join(folder, str(version)), "rb") as f:
            data = f.read()
    return {"path": path, "text": show(path, data), "mark": mark, "versions": [int(n) for n in old],
            "locked": is_main_settings(path)}


PAPER_OWN = "config/paper-global.yml", "config/paper-world-defaults.yml", "bukkit.yml", "spigot.yml"
SETTINGS_IN = ("config", "mods"), ("plugins", "plugins")
# What a settings file's name may have after the mod's own name, like in "terrablender-common.toml".
COMMON_ENDS = {"common", "client", "server", "config", "configs", "settings", "options", "main", "general", "mixin", "mixins", "properties"}


def plain(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


def owners_of(kind):
    """{a name in small letters: the file it's from}, for every mod or plugin that's here, on or off. Its own names come before what's packed in it."""
    found, packed = {}, []
    for file, item in installed(kind).items():
        for name in (item["info"].get("id"), item["info"].get("name")):
            if name and plain(name):
                found.setdefault(plain(name), file)
        whole = look(os.path.join(home(kind), file + ("" if item["on"] else OFF)))[1] or {}
        names, within = list(whole.get("provides") or []), list(whole.get("inside") or [])
        while within:
            one = within.pop()
            names += [one["id"], one["name"], *one.get("provides", [])]
            within += one["inside"]
        packed += [(plain(name), file) for name in names if plain(name)]
    for name, file in packed:
        found.setdefault(name, file)
    if "fabricapi" in found:
        found.setdefault("fabric", found["fabricapi"])
    return found


def owner_of(entry, owners, sure=False):
    """Which mod or plugin something in config or plugins belongs to: "lithium.properties", "voicechat" and "terrablender-common.toml" are named
    after theirs. "sure" is for throwing it away: then nothing may follow the mod's name that could be the name of another one."""
    words = re.split(r"[-_. ]+", entry.lower())
    for n in range(len(words), 0, -1):
        # Fabric API keeps its settings in config/fabric. What only starts that way, like fabric_loader_dependencies.json, isn't its.
        if (name := plain("".join(words[:n]))) in owners and (name != "fabric" or n == len(words)):
            return owners[name] if not sure or set(words[n:]) <= COMMON_ENDS else None
    return None


def settings_entries():
    """Everything right in config and plugins that could be settings: [(kind, path, its name without the ending)]"""
    found = []
    for top, kind in SETTINGS_IN:
        with contextlib.suppress(OSError):
            for entry in os.scandir(os.path.join(SERVER, top)):
                if entry.name.startswith(".") or entry.is_symlink() or f"{top}/{entry.name}" in PAPER_OWN:
                    continue
                if entry.is_dir():
                    found.append((kind, f"{top}/{entry.name}", entry.name))
                elif entry.name.lower().endswith(TEXT):
                    found.append((kind, f"{top}/{entry.name}", entry.name.rsplit(".", 1)[0]))
    return found


def configs():
    """The settings files of the mods and plugins that are here, and which one each is from, as far as its name tells: [{"path", "of"}]. What no mod
    here goes by the name of isn't in it. Paper's own files are from nobody."""
    owners, found, seen_so_far = {kind: owners_of(kind) for _, kind in SETTINGS_IN}, [], 0
    for top, kind in SETTINGS_IN:
        for folder, inner, names in os.walk(os.path.join(SERVER, top)):
            parts = os.path.relpath(folder, SERVER).split(os.sep)
            inner[:] = sorted(n for n in inner if not n.startswith(".") and not os.path.islink(os.path.join(folder, n))) if len(parts) < 5 else []
            seen_so_far += len(names) + len(inner)
            if seen_so_far > 20_000:
                return found
            for name in sorted(names):
                path, real = "/".join([*parts, name]), os.path.join(folder, name)
                try:
                    if name.startswith(".") or not name.lower().endswith(TEXT) or os.path.islink(real) or not 0 < os.path.getsize(real) <= MAX_TEXT:
                        continue
                except OSError:  # its mod just took it away
                    continue
                of = owner_of(parts[1] if len(parts) > 1 else name.rsplit(".", 1)[0], owners[kind])
                if of and path not in PAPER_OWN:
                    found.append({"path": path, "of": of})
                if len(found) >= 500:
                    return found
    if (setup_now() or {}).get("mode") == "paper":
        found += [{"path": name, "of": None} for name in PAPER_OWN if os.path.isfile(os.path.join(SERVER, name))]
    return found


def check(path, text):
    """Catch a typo before it stops the server from starting."""
    try:
        if path.endswith((".json", ".mcmeta")):
            json.loads(text)
        elif path.endswith(".toml"):
            tomllib.loads(text)
    except ValueError as error:
        raise Problem(f"not saved, there's a mistake in it: {error}", 422)


def write(path, text, mark):
    if not isinstance(text, str) or len(text.encode()) > MAX_TEXT:
        raise Problem("that's too big to save here", 413)
    real = text_file(path)
    with open(real, "rb") as f:
        old = f.read()
    if hashlib.sha256(old).hexdigest() != mark:
        raise Problem("the file changed since you opened it. copy your edit, press discard changes, and put it in again.")
    shown = show(path, old)
    if "\r\n" not in shown:
        text = text.replace("\r\n", "\n")
    try:
        check(path, shown)
    except Problem:  # it had something in it that json doesn't know, such as comments, and its mod can read that
        pass
    else:
        check(path, text)
    if is_main_settings(path):
        for line in text.splitlines():
            key = re.split(r"[=:]", line, maxsplit=1)[0]
            if LOCKED.match(line) or ("\\" in key and not line.lstrip().startswith(("#", "!"))) or \
                    (len(line) - len(line.rstrip("\\"))) % 2:
                raise Problem("the console settings (rcon and management) can't be changed here", 403)
        locked = [line.rstrip("\r\n") for line in old.decode().splitlines() if LOCKED.match(line)]
        text = text.rstrip("\n") + "\n" + "".join(line + "\n" for line in locked)
    data = text.encode()
    if data != old:
        folder = versions_folder(path)
        os.makedirs(folder, mode=0o750, exist_ok=True)
        replace_file(os.path.join(folder, str(time.time_ns() // 1_000_000)), old)
        for name in sorted((n for n in os.listdir(folder) if n.isdigit()), key=int)[:-KEEP_VERSIONS]:
            os.remove(os.path.join(folder, name))
        replace_file(real, data, os.stat(real).st_mode & 0o777)
    return read(path)


# ---------- players ----------

def read_nbt(data):
    """Minecraft's own data format, as Python dicts and lists."""
    at = 0

    def take(size):
        nonlocal at
        if size < 0 or at + size > len(data):
            raise ValueError("the file is cut off")
        at += size
        return data[at - size:at]

    def number(kind):
        return struct.unpack(">" + kind, take(struct.calcsize(kind)))[0]

    def text():
        return take(number("H")).decode("utf-8", "replace")

    def value(kind):
        if 1 <= kind <= 6:
            return number("bhiqfd"[kind - 1])
        if kind in (7, 11, 12):
            return take(number("i") * {7: 1, 11: 4, 12: 8}[kind])
        if kind == 8:
            return text()
        if kind == 9:
            inner, count = number("b"), number("i")
            if count > len(data):
                raise ValueError("the list is too long")
            return [value(inner) for _ in range(count)]
        if kind == 10:
            found = {}
            while inner := number("b"):
                name = text()
                found[name] = value(inner)
            return found
        raise ValueError("unknown kind of data")
    kind = number("b")
    text()
    return value(kind)


COLORS = {"black", "dark_blue", "dark_green", "dark_aqua", "dark_red", "dark_purple", "gold", "gray", "dark_gray", "blue", "green", "aqua", "red",
          "light_purple", "yellow", "white"}
boards = {}  # {path: (when it was saved, {"colors": ..., "team": ..., "objective": ...})}


def words(names):
    """Names that can be typed in a command as they are."""
    return sorted({name for name in names if isinstance(name, str) and re.fullmatch(r"[\w.+-]{1,100}", name, re.A)})[:500]


def scoreboard():
    """The teams and objectives in the world, and the colors names have in the game. Datapacks like "name colors" use teams for that too."""
    nothing = {"colors": {}, "team": [], "objective": []}
    for path in ("data/minecraft/scoreboard.dat", "data/scoreboard.dat"):  # the second is from before minecraft 26
        path = os.path.join(SERVER, world(), path)
        try:
            saved = os.stat(path).st_mtime_ns
            if boards.get(path, (0,))[0] != saved:
                with gzip.open(path) as f:
                    data = read_nbt(f.read(10_000_000))["data"]
                teams = data.get("Teams", [])
                colors = {name: team["TeamColor"] for team in teams if team.get("TeamColor") in COLORS
                          for name in team.get("Players", []) if re.fullmatch(r"\w{1,16}", name)}
                boards[path] = saved, {"colors": dict(list(colors.items())[:1000]), "team": words(team.get("Name") for team in teams),
                                       "objective": words(goal.get("Name") for goal in data.get("Objectives", []))}
            return boards[path][1]
        except FileNotFoundError:
            continue
        except READING as error:
            print(f"scoreboard: {error!r}", file=sys.stderr, flush=True)
            return nothing
    return nothing


READING = OSError, EOFError, ValueError, KeyError, TypeError, AttributeError, RecursionError, struct.error, zlib.error  # what a broken file can cause
listed = {}  # {what: (its file and when that changed, names)}


def own_names():
    """What only this server knows, for the console to suggest: teams, objectives, datapacks, their functions, and banned addresses."""
    level, folder, banned = os.path.join(SERVER, world(), "level.dat"), home("datapacks"), os.path.join(SERVER, "banned-ips.json")

    def once(path, read, otherwise):  # only when the file or folder changed
        try:
            mark = path, os.stat(path).st_mtime_ns
            if listed.get(read.__name__, (0,))[0] != mark:
                listed[read.__name__] = mark, read()
            return listed[read.__name__][1]
        except FileNotFoundError:
            return otherwise
        except READING as error:
            print(f"{read.__name__}: {error!r}", file=sys.stderr, flush=True)
            return otherwise

    def choice():  # Minecraft only takes a name like "file/graves v1.9.zip" with the quotes
        with gzip.open(level) as f:
            packs_in = read_nbt(f.read(10_000_000))["Data"]["DataPacks"]
        return [[name if re.fullmatch(r"[\w.+-]+", name, re.A) else json.dumps(name, ensure_ascii=False) for name in packs_in.get(which, []) if isinstance(name, str)][:200]
                for which in ("Enabled", "Disabled")]

    def functions():
        return sorted(packs.functions(folder))[:2000]

    def addresses():
        with open(banned, encoding="utf-8") as f:
            return [entry["ip"] for entry in json.loads(f.read(1_000_000)) if re.fullmatch(r"[\da-fA-F.:]{3,45}", entry["ip"])][:200]
    board, (on, off) = scoreboard(), once(level, choice, ([], []))
    return {"team": board["team"], "objective": board["objective"], "function": once(folder, functions, []), "pack on": on, "pack off": off, "ip": once(banned, addresses, [])}


def players():
    """Everyone Minecraft has written down: who has played, who's whitelisted, an operator, or banned."""
    people = {}
    for name, what in (("usercache.json", None), ("whitelist.json", "listed"), ("ops.json", "op"), ("banned-players.json", "banned")):
        try:
            with open(os.path.join(SERVER, name), encoding="utf-8") as f:
                entries = json.loads(f.read(5_000_000))
        except (OSError, ValueError):
            continue
        for entry in entries if isinstance(entries, list) else []:
            ident = str(entry.get("uuid", "")).lower() if isinstance(entry, dict) else ""
            if not re.fullmatch(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", ident):
                continue
            person = people.setdefault(ident, {"id": ident.replace("-", ""), "name": str(entry.get("name", ""))[:40], "listed": False, "op": False,
                                               "banned": False, "reason": "", "seen": None})
            if what:
                person[what] = True
            if what == "banned":
                person["reason"] = str(entry.get("reason") or "")[:200]
    for ident, person in people.items():
        for folder in ("players/data", "playerdata"):  # the second is from before minecraft 26
            try:
                person["seen"] = int(os.stat(os.path.join(SERVER, world(), folder, ident + ".dat")).st_mtime * 1000)
                break
            except OSError:
                pass
    try:
        with open(os.path.join(SERVER, "server.properties"), encoding="utf-8", errors="replace") as f:
            on = bool(re.search(r"^white-list\s*=\s*true\s*$", f.read(), re.M))
    except OSError:
        on = False
    return {"whitelist": on, "players": list(people.values())[:500], "colors": scoreboard()["colors"], "own": own_names()}


def person(ident):
    """What Minecraft wrote down about one player: how long they've played, and when they first came."""
    if not isinstance(ident, str) or not re.fullmatch(r"[0-9a-f]{32}", ident):
        raise Problem("bad request", 400)
    name = "-".join((ident[:8], ident[8:12], ident[12:16], ident[16:20], ident[20:])) + ".json"

    def find(*folders):  # the second is from before minecraft 26
        for folder in folders:
            try:
                with open(os.path.join(SERVER, world(), folder, name), encoding="utf-8") as f:
                    found = json.loads(f.read(20_000_000))
                    return found if isinstance(found, dict) else {}
            except (OSError, ValueError, RecursionError):
                continue
        return {}
    stats = find("players/stats", "stats").get("stats")
    counts = stats.get("minecraft:custom") if isinstance(stats, dict) else None
    counts = {k: v for k, v in counts.items() if isinstance(v, int) and v >= 0} if isinstance(counts, dict) else {}
    ticks = counts.get("minecraft:play_time", counts.get("minecraft:play_one_minute"))  # the second is from before 1.17, and is in ticks too
    # The first thing anyone gets is in their first minute, like the biome they started in. It has the time with it.
    first = None
    for one in find("players/advancements", "advancements").values():
        for when in (one.get("criteria") or {}).values() if isinstance(one, dict) and isinstance(one.get("criteria"), dict) else ():
            try:
                when = int(datetime.datetime.strptime(when, "%Y-%m-%d %H:%M:%S %z").timestamp() * 1000)
            except (ValueError, TypeError):
                continue
            first = min(first or when, when)
    return {"played": None if ticks is None else ticks // 20, "first": first, "deaths": counts.get("minecraft:deaths", 0) if counts else None,
            "travelled": sum(v for k, v in counts.items() if k.endswith("_one_cm")) // 100 if counts else None}


# ---------- mods and datapacks ----------

def home(kind):
    return os.path.join(SERVER, world(), "datapacks") if kind == "datapacks" else os.path.join(SERVER, kind)


def waiting(kind, name):
    return os.path.join(STORE, "pending", kind, name)


def need_name(kind, name):
    if kind not in KINDS or not isinstance(name, str) or not FILE_NAME.fullmatch(name) \
            or not name.endswith(KINDS[kind]):
        raise Problem("that file name isn't allowed. use letters, numbers, dots and dashes.", 400)


seen = {}


def look(path):
    """What's inside a mod or datapack, and what the page shows of it."""
    info = os.stat(path)
    key = (path, info.st_mtime_ns, info.st_size)
    if key not in seen:
        if len(seen) > 1000:
            seen.clear()
        with open(path, "rb") as f:
            shown = {"sha512": hashlib.file_digest(f, "sha512").hexdigest()}
        mod = compat.scan(path)
        shown.update({k: mod[k] for k in ("id", "name", "version", "adds") if k in mod})
        if mod:
            shown["game"] = compat.made_for(mod, os.path.basename(path))
        elif plugin := compat.plugin(path):
            shown.update({k: plugin[k] for k in ("id", "name", "version")})
            if plugin.get("api"):
                shown["game"] = plugin["api"] + "+"  # Paper's plugins name the oldest Minecraft they work on
        if not mod and compat.changes_terrain(path):
            shown["adds"] = ["terrain"]
        seen[key] = (shown, mod)
    return seen[key]


def describe(path):
    return look(path)[0]


def installed(kind):
    items = {}
    try:
        entries = list(os.scandir(home(kind)))
    except OSError:
        return items
    for entry in entries:
        name = entry.name.removesuffix(OFF)
        if name.endswith(KINDS[kind]) and entry.is_file(follow_symlinks=False):
            on = entry.name == name
            if on or name not in items:
                items[name] = {"file": name, "on": on, "size": entry.stat().st_size,
                               "info": {**describe(entry.path), **(packs.label(name) if kind == "datapacks" else {})}}
    return items


def extras():
    changes = load("pending.json", [])
    result = {"pending": changes, "undo": bool(load("last.json", [])), "mark": mark(), "test": load("test.json", None),
              "setup": setup_now(), "next": load("setup.json", None), "problems": problems(), "worlds": worlds(), "configs": configs()}
    for kind in KINDS:
        result[kind] = sorted(installed(kind).values(), key=lambda i: (i["info"].get("name") or i["file"]).lower())
    result["pending"] = [{**c, "info": {**(describe(waiting(c["kind"], c["file"])) if c["do"] == "add" and os.path.isfile(waiting(c["kind"], c["file"])) else {}),
                                       **(packs.label(c["file"]) if c["kind"] == "datapacks" else {})}} for c in changes]
    going = load("world.json", None)
    if going:
        result["pending"].append({"do": going["do"], "kind": "worlds", "file": going["name"]})
    trash = []
    for kind in KINDS:
        folder = os.path.join(STORE, "trash", kind)
        for name in os.listdir(folder) if os.path.isdir(folder) else []:
            when, _, file = name.partition("-")
            if when.isdigit():
                trash.append({"kind": kind, "id": name, "file": file, "time": int(when), "size": os.path.getsize(os.path.join(folder, name)) + (folder_size(theirs) if os.path.isdir(theirs := os.path.join(STORE, "trash", "settings", name)) else 0)})
    folder = os.path.join(STORE, "trash", "worlds")
    for name in os.listdir(folder) if os.path.isdir(folder) else []:
        when, _, file = name.partition("-")
        if when.isdigit():
            trash.append({"kind": "worlds", "id": name, "file": file, "time": int(when), "size": folder_size(os.path.join(folder, name))})
    result["trash"] = sorted(trash, key=lambda t: t["time"], reverse=True)[:200]
    result["trash_all"] = {"count": len(trash), "size": sum(t["size"] for t in trash)}
    return result


def to_trash(kind, path, name):
    folder = os.path.join(STORE, "trash", kind)
    os.makedirs(folder, mode=0o750, exist_ok=True)
    ident = f"{time.time_ns() // 1_000_000}-{name}"
    os.rename(path, os.path.join(folder, ident))
    return ident


def settings_of(changes):
    """{(kind, file): [paths]}: the settings of each mod and plugin that's really going. One that only makes place for another version keeps them."""
    owners, going = {kind: owners_of(kind) for _, kind in SETTINGS_IN}, {}
    leaving = {(c["kind"], c["file"]) for c in changes if c["do"] == "remove" and not c.get("replaced")}
    for kind, path, name in settings_entries() if leaving else []:
        of = owner_of(name, owners[kind], sure=True)
        if (kind, of) in leaving:
            going.setdefault((kind, of), []).append(path)
    return going


def settings_to_trash(paths, kind, ident):
    """They wait next to the mod in the trash, and come back with it. What another mod here also goes by the name of stays."""
    owners = owners_of(kind)
    for path in paths:
        if owner_of(path.split("/")[1].rsplit(".", 1)[0], owners) or owner_of(path.split("/")[1], owners):
            continue
        there = os.path.join(STORE, "trash", "settings", ident, path)
        os.makedirs(os.path.dirname(there), mode=0o750, exist_ok=True)
        os.rename(os.path.join(SERVER, path), there)
        print(f"panel: {path} goes with it", flush=True)


def settings_back(ident, keep=False):
    """The settings that went with a mod, for when it's back. A file that's there already wins."""
    folder = os.path.join(STORE, "trash", "settings", str(ident))
    if os.path.isdir(folder):
        merge(folder, SERVER)
        if not keep:
            shutil.rmtree(folder, ignore_errors=True)


def drop_change(changes, kind, name):
    """Forget a queued change. A file that was waiting goes to the trash."""
    for change in [c for c in changes if c["kind"] == kind and c["file"] == name]:
        changes.remove(change)
        if change["do"] == "add" and os.path.exists(waiting(kind, name)):
            ident, theirs = to_trash(kind, waiting(kind, name), name), os.path.join(STORE, "trash", "settings", str(change.get("settings")))
            if change.get("settings") and os.path.isdir(theirs):
                os.rename(theirs, os.path.join(STORE, "trash", "settings", ident))
    # The old version it would have replaced stays.
    changes[:] = [c for c in changes if c["kind"] != kind or c.get("replaced") != name]


def same_world(kind):
    """Datapacks belong to a world, so those changes and another world don't go in together."""
    if kind == "datapacks" and load("world.json", None):
        raise Problem("another world is waiting for the restart, and datapacks belong to a world. restart first, or cancel that.")


def queue(do, kind, name):
    if kind == "worlds" and do == "cancel":
        return save("world.json", None)
    need_name(kind, name)
    same_world(kind)
    changes = load("pending.json", [])
    drop_change(changes, kind, name)
    current = installed(kind).get(name)
    if do != "cancel":
        if not current or do not in ("on", "off", "remove"):
            raise Problem("that file isn't installed", 404)
        if do == "remove" or current["on"] != (do == "on"):
            changes.append({"do": do, "kind": kind, "file": name})
    save("pending.json", changes)


def same_thing(kind, name, path):
    """What stays the same between versions of one mod, plugin or datapack."""
    return packs.ident(name) if kind == "datapacks" else describe(path).get("id")


def queue_file(kind, name, path, replaces=None):
    """Queue a new file. The installed file it replaces, or another version of the same mod or
    datapack, is queued for removal."""
    same_world(kind)
    changes = load("pending.json", [])
    drop_change(changes, kind, name)
    ident = same_thing(kind, name, path)
    for other, item in installed(kind).items():
        same = other == replaces or (ident and ident == (packs.ident(other) if kind == "datapacks" else item["info"].get("id")))
        if same and other != name and item["on"]:
            drop_change(changes, kind, other)
            changes.append({"do": "remove", "kind": kind, "file": other, "replaced": name})
    for change in [c for c in changes if c["do"] == "add" and c["kind"] == kind]:
        if ident and same_thing(kind, change["file"], waiting(kind, change["file"])) == ident:
            drop_change(changes, kind, change["file"])
    os.makedirs(os.path.dirname(waiting(kind, name)), mode=0o750, exist_ok=True)
    os.rename(path, waiting(kind, name))
    changes.append({"do": "add", "kind": kind, "file": name})
    save("pending.json", changes)


def check_jar(name, path):
    """A server file has to be a whole zip, and Fabric's launcher or Paper has to be for the version it says."""
    try:
        with zipfile.ZipFile(path) as z:
            if z.testzip():
                raise ValueError
            launcher, paper = start.LAUNCHER.fullmatch(name), start.PAPER.fullmatch(name)
            if paper:
                if paper[1] not in z.read("META-INF/versions.list").decode().split() or \
                        "io.papermc.paperclip" not in z.read("META-INF/MANIFEST.MF").decode():
                    raise ValueError
            elif launcher:
                inside = z.read("install.properties").decode().split()
                if f"game-version={launcher[1]}" not in inside or f"fabric-loader-version={launcher[2]}" not in inside:
                    raise ValueError
            else:
                z.getinfo("version.json")
    except Exception:  # damaged data raises all kinds
        raise Problem("the download for the server is damaged or isn't the right one", 422)


def packs_after():
    """The datapacks that will be on once the queue has gone in."""
    files = {name: os.path.join(home("datapacks"), name) for name, item in installed("datapacks").items() if item["on"]}
    for change in load("pending.json", []):
        if change["kind"] == "datapacks":
            files.pop(change["file"], None)
            if change["do"] == "add":
                files[change["file"]] = waiting("datapacks", change["file"])
            elif change["do"] == "on":
                files[change["file"]] = os.path.join(home("datapacks"), change["file"] + OFF)
    return files


def upload_bundle(path, inside):
    """Vanilla Tweaks gives one zip with all the chosen packs in it. Queue the ones that are new or
    newer, and leave everything else alone. If one of them is damaged, nothing is queued."""
    if len(inside) > packs.MAX_PACKS or sum(i.file_size for i in inside) > MAX_JAR:
        raise Problem("there's too much in that zip", 413)
    if shutil.disk_usage(BASE).free < sum(i.file_size for i in inside) + MIN_FREE:
        raise Problem("the disk is almost full", 507)
    folder = path + ".packs"
    os.makedirs(folder, mode=0o750)
    result = {"added": [], "same": [], "older": []}
    try:
        with zipfile.ZipFile(path) as z:
            for item in inside:
                name = re.sub(r"[^A-Za-z0-9 ._+()\[\]-]", "-", os.path.basename(item.filename))
                need_name("datapacks", name)
                with z.open(item) as source, open(os.path.join(folder, name), "wb") as target:
                    shutil.copyfileobj(source, target)
                os.chmod(os.path.join(folder, name), 0o640)
                try:
                    check_upload("datapacks", os.path.join(folder, name))
                except Problem as problem:
                    raise Problem(f"nothing was added. {name}: {problem}", 422)
        with Locked():
            for name in sorted(os.listdir(folder)):
                new, ident = os.path.join(folder, name), packs.ident(name)
                current = {n: p for n, p in packs_after().items() if n == name or (ident and packs.ident(n) == ident)}
                if any(packs.same(new, p) and not packs.older(n, name) for n, p in current.items()):
                    result["same"].append(name)
                elif any(packs.older(name, n) for n in current):
                    result["older"].append(name)
                else:
                    queue_file("datapacks", name, new)
                    result["added"].append(name)
            return {**extras(), "bundle": result}
    except (OSError, ValueError, zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError, zlib.error) as error:
        print(f"bundle: {error!r}", file=sys.stderr, flush=True)
        raise Problem("that zip is damaged", 422)
    finally:
        shutil.rmtree(folder, ignore_errors=True)


def allow():
    """Minecraft started in the test, but some datapacks or plugins had problems. Someone looked, and wants them anyway."""
    test = load("test.json", None) or {}
    if not (test.get("packs") or test.get("plugins")) or not test.get("up") or test.get("mark") != mark():
        raise Problem("the changes are different from what was tested, so test them again", 409)
    save("test.json", {**test, "ok": True})


def fits_server(kind):
    """Fabric's mods and Paper's plugins don't run on each other."""
    mode = (setup_now() or {}).get("mode")
    if kind == "mods" and mode == "paper":
        raise Problem("this server runs paper, which uses plugins, not fabric mods. add plugins instead.", 422)
    if kind == "plugins" and mode not in (None, "paper"):
        raise Problem("plugins only run on a paper server. this one runs " + ("fabric, which uses mods" if mode == "modded" else "mojang's own server") + ".", 422)


def check_upload(kind, path):
    if kind == "plugins":
        if compat.plugin(path):
            return
        if compat.scan(path):
            raise Problem("that's a fabric mod. this server runs paper, which uses plugins.", 422)
        raise Problem("that isn't a paper plugin. it needs a plugin.yml inside.", 422)
    needed = "fabric.mod.json" if kind == "mods" else "pack.mcmeta"
    try:
        with zipfile.ZipFile(path) as z:
            z.getinfo(needed)
            if z.testzip():
                raise zipfile.BadZipFile
            names = z.namelist()
            if kind == "datapacks" and any(n.startswith("assets/") for n in names) and not any("data/" in n for n in names):
                raise Problem("that's a resource pack. those go in your own game, not on the server.", 422)
    except Problem:
        raise
    except KeyError:
        if kind == "mods" and compat.plugin(path):
            raise Problem("that's a paper plugin. this server runs fabric, which uses mods.", 422)
        raise Problem("that isn't a fabric mod" if kind == "mods" else
                      "that isn't a datapack. pack.mcmeta has to be at the top of the zip.", 422)
    except (OSError, ValueError, zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError):
        raise Problem("that file is damaged or isn't a zip", 422)
    except Exception:  # zlib and lzma raise their own errors for damaged data
        raise Problem("that file is damaged", 422)


def upload(kind, name, size, stream, sha512=None, replaces=None, sha1=None, sha256=None):
    if kind == "server":
        server_file(name)
    else:
        need_name(kind, name)
        fits_server(kind)
    if not isinstance(size, int) or not 0 < size <= (MAX_JAR if kind == "server" else MAX_UPLOAD):
        raise Problem("that file is too big. the limit is 100 mb.", 413)
    if shutil.disk_usage(BASE).free < size + MIN_FREE:
        raise Problem("the disk is almost full", 507)
    os.makedirs(os.path.join(STORE, "incoming"), mode=0o750, exist_ok=True)
    path = os.path.join(STORE, "incoming", str(time.time_ns()))
    try:
        with open(path, "xb") as f:
            while size:
                chunk = stream.read(min(size, 262144))
                if not chunk:
                    raise Problem("the upload was cut off", 400)
                f.write(chunk)
                size -= len(chunk)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(path, 0o640)
        for kind_of, wanted in (("sha512", sha512), ("sha1", sha1), ("sha256", sha256)):
            if wanted is not None:
                with open(path, "rb") as f:
                    if hashlib.file_digest(f, kind_of).hexdigest() != wanted:
                        raise Problem("the download didn't match its official fingerprint, so it was thrown away", 422)
        if kind == "server":
            check_jar(name, path)
            with Locked():
                os.makedirs(os.path.dirname(waiting(kind, name)), mode=0o750, exist_ok=True)
                os.replace(path, waiting(kind, name))
            return {"ok": True}
        inside = packs.bundle(path) if kind == "datapacks" else []
        if inside:
            return upload_bundle(path, inside)
        check_upload(kind, path)
        with Locked():
            queue_file(kind, name, path, replaces)
            return extras()
    finally:
        if os.path.exists(path):
            os.remove(path)


# ---------- worlds ----------
#
# A world is a folder in the server folder, and level-name in server.properties says which one is played. Another one waits in world.json until
# the next restart from the page, like the other changes. A Paper server has the nether and the end of a world in folders next to it.

WORLD = re.compile(r"[A-Za-z0-9][A-Za-z0-9 ._-]{0,38}[A-Za-z0-9]|[A-Za-z0-9]")
BESIDE = ("", "_nether", "_the_end")
WORLD_TYPES = ("minecraft:normal", "minecraft:flat", "minecraft:large_biomes", "minecraft:amplified")
sizes = {}


def folder_size(path):
    """How big a folder is, counted again after a minute."""
    known = sizes.get(path)
    if not known or time.monotonic() - known[0] > 60:
        total = 0
        for folder, _, names in os.walk(path):
            for name in names:
                with contextlib.suppress(OSError):
                    total += os.lstat(os.path.join(folder, name)).st_size
        if len(sizes) > 200:
            sizes.clear()
        known = sizes[path] = (time.monotonic(), total)
    return known[1]


def level(name):
    """What the world itself says about it."""
    try:
        with gzip.open(os.path.join(SERVER, name, "level.dat")) as f:
            data = read_nbt(f.read(20_000_000))["Data"]
        return data if isinstance(data, dict) else {}
    except (OSError, EOFError, zlib.error, ValueError, KeyError, TypeError, struct.error):
        return {}


def world_folders():
    names = {entry.name for entry in os.scandir(SERVER) if entry.is_dir(follow_symlinks=False) and not entry.name.startswith(".")
             and os.path.isfile(os.path.join(entry.path, "level.dat"))}
    return sorted(name for name in names if not any(end and name.endswith(end) and name.removesuffix(end) in names for end in BESIDE))


def worlds():
    """Every world that's here, the one that's played first."""
    now, found = world(), []
    for name in [now, *(name for name in world_folders() if name != now)]:
        said, path = level(name), os.path.join(SERVER, name)
        version, played = said.get("Version"), said.get("LastPlayed")
        found.append({"name": name, "now": name == now, "size": sum(folder_size(path + end) for end in BESIDE), "played": played if isinstance(played, int) and played > 0 else None,
                      "version": str(version.get("Name"))[:40] if isinstance(version, dict) and version.get("Name") else None, "hardcore": bool((said.get("difficulty_settings") or said).get("hardcore"))})
    return found


def queue_world(wanted):
    """Another world, or a new one, from the next restart on. Or one goes to the trash."""
    do, name, going = wanted.get("do"), wanted.get("name"), load("world.json", None)
    if not isinstance(name, str) or not WORLD.fullmatch(name):
        raise Problem("use letters, numbers, spaces and dashes for the name, at most 40 of them.", 400)
    if do in ("new", "use") and any(change["kind"] == "datapacks" for change in load("pending.json", [])):
        raise Problem("datapack changes are waiting for the restart, and datapacks belong to a world. restart first, or cancel those.")
    if do == "new":
        seed = wanted.get("seed") or ""
        if not isinstance(seed, str) or len(seed) > 100 or not seed.isprintable():
            raise Problem("that seed is too long.", 400)
        taken = {entry.lower() for entry in os.listdir(SERVER)} | HIDDEN | {"datapacks", "plugins", "config"}
        if any(name.lower() + end in taken for end in BESIDE):
            raise Problem("there's something with that name already. pick another one.")
        kind = wanted.get("type")
        if kind is not None and kind not in WORLD_TYPES:
            raise Problem("that kind of world isn't one i know", 400)
        more = {key: wanted[key] for key in ("hardcore", "structures") if isinstance(wanted.get(key), bool)}
        return save("world.json", {"do": "new", "name": name, "seed": seed.strip(), "packs": wanted.get("packs") is not False, **({"type": kind} if kind else {}), **more})
    if name not in world_folders():
        raise Problem("that world isn't here any more", 404)
    if do == "use":
        made, now = (level(name).get("Version") or {}).get("Name"), (load("setup.json", None) or setup_now() or {}).get("version")
        if made and now and compat.newer(str(made), now) is True:
            raise Problem(f"that world was played on minecraft {made}, and it can't go back to {now}.", 422)
        return save("world.json", None if name == world() else {"do": "use", "name": name})
    if do != "remove":
        raise Problem("unknown action", 404)
    if name == world():
        raise Problem("that's the world you're playing on. go to another one first.")
    if going and going["name"] == name:
        raise Problem("that world is waiting for the restart. cancel that first.")
    folder = os.path.join(STORE, "trash", "worlds", f"{time.time_ns() // 1_000_000}-{name}")
    os.makedirs(folder, mode=0o750)
    for end in BESIDE:
        if os.path.isdir(os.path.join(SERVER, name + end)):
            os.rename(os.path.join(SERVER, name + end), os.path.join(folder, name + end))


def restore_world(when, name):
    folder = os.path.join(STORE, "trash", "worlds", f"{when}-{name}")
    if not when.isdigit() or not WORLD.fullmatch(name) or not os.path.isdir(folder):
        raise Problem("that isn't in the trash any more", 404)
    if any(os.path.lexists(os.path.join(SERVER, name + end)) for end in BESIDE):
        raise Problem("there's another world with that name now.")
    for part in os.listdir(folder):
        os.rename(os.path.join(folder, part), os.path.join(SERVER, part))
    os.rmdir(folder)


def set_properties(values):
    """Change a few lines of server.properties, and leave the rest as it is."""
    path = os.path.join(SERVER, "server.properties")
    with open(path, encoding="utf-8", errors="surrogateescape") as f:
        lines = f.read().splitlines()
    for key, value in values.items():
        line = key + "=" + re.sub(r"^ |[\\=:#!]", lambda m: "\\" + m[0], value)
        places = [n for n, old in enumerate(lines) if re.match(rf"\s*{re.escape(key)}\s*[=:]", old)]
        if places:
            lines[places[-1]] = line
        else:
            lines.append(line)
    replace_file(path, ("\n".join(lines) + "\n").encode("utf-8", "surrogateescape"), os.stat(path).st_mode & 0o777)


def enter_world(going):
    """Minecraft is off. The next start is in this world, and makes it if it's new."""
    name, values = going["name"], {"level-name": going["name"]}
    folder, old = os.path.join(SERVER, name), home("datapacks")
    if going["do"] == "new":
        if os.path.lexists(folder):
            raise Problem("there's something with that name already")
        values["level-seed"] = going["seed"]
        # What wasn't asked stays the way server.properties says it.
        values.update({line: going[key] if isinstance(going[key], str) else json.dumps(going[key])
                       for key, line in (("type", "level-type"), ("hardcore", "hardcore"), ("structures", "generate-structures")) if key in going})
        os.makedirs(folder, mode=0o750)
        if going.get("packs") and os.path.isdir(old):
            shutil.copytree(old, os.path.join(folder, "datapacks"))
    elif not os.path.isdir(folder):  # the test start works in a copy from the backup, which may be from before this one was put back
        for end in BESIDE:
            if os.path.isdir(os.path.join(BASE, "server", name + end)):
                shutil.copytree(os.path.join(BASE, "server", name + end), folder + end)
        if not os.path.isdir(folder):
            raise Problem("that world isn't here any more")
    if going["do"] == "use":  # the server goes by its own settings for this, also in a world that was made the other way
        said = level(name)
        hard = (said.get("difficulty_settings") or said).get("hardcore")
        if hard is not None:
            values["hardcore"] = json.dumps(bool(hard))
    set_properties(values)


# ---------- the Minecraft version and mode ----------

def setup_now():
    try:
        return start.current(SERVER)
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"which version is this? {error}", file=sys.stderr, flush=True)
        return None


def java_version():
    """The Java that minecraft.service uses."""
    try:
        path = os.path.realpath(start.original()[0][0])
        if named := re.search(r"/java-(\d+)-openjdk", path):  # Ubuntu's Java 8 has no file that says it
            return int(named[1])
        with open(os.path.join(os.path.dirname(os.path.dirname(path)), "release")) as f:
            return int(re.search(r'JAVA_VERSION="(?:1\.)?(\d+)', f.read())[1])
    except (OSError, ValueError, TypeError):
        return None


def mods_after():
    """The mods that will be on once the queue has gone in."""
    files = {name: os.path.join(home("mods"), name) for name, item in installed("mods").items() if item["on"]}
    for change in load("pending.json", []):
        if change["kind"] == "mods":
            name = change["file"]
            files.pop(name, None)
            if change["do"] == "add":
                files[name] = waiting("mods", name)
            elif change["do"] == "on":
                files[name] = os.path.join(home("mods"), name + OFF)
    return files


def check_set(files, setup):
    mods = [(name, look(path)[1]) for name, path in sorted(files.items()) if os.path.isfile(path)]
    return compat.problems(mods, setup["version"], setup.get("loader") or "0", java_version())


def problems():
    """What in the queue would stop Minecraft from starting with mods."""
    now = setup_now()
    if not now:
        return []
    after = load("setup.json", None) or now
    if after["mode"] != "modded":
        return []
    found = check_set(mods_after(), after)
    if now["mode"] == "modded" and found:
        # It runs like this today, so what's already true can't be a real problem.
        today = {name: os.path.join(home("mods"), name) for name, item in installed("mods").items() if item["on"]}
        old = check_set(today, now)
        found = [p for p in found if p not in old]
    return found


def mark():
    """A fingerprint of the queue and what it changes, so a passed test only counts for exactly that."""
    parts = [setup_now(), load("setup.json", None), load("pending.json", []), load("world.json", None)]
    for kind in KINDS:
        parts.append(sorted((name, item["on"], item["info"]["sha512"]) for name, item in installed(kind).items()))
        folder = os.path.join(STORE, "pending", kind)
        parts.append(sorted((n, describe(os.path.join(folder, n))["sha512"]) for n in (os.listdir(folder) if os.path.isdir(folder) else [])))
    return hashlib.sha256(json.dumps(parts).encode()).hexdigest()


def server_file(name):
    """Where a downloaded server file belongs: Fabric's launcher, Paper, or Mojang's own server."""
    if isinstance(name, str) and (start.LAUNCHER.fullmatch(name) or start.PAPER.fullmatch(name)):
        return name
    if isinstance(name, str) and name.endswith("-server.jar") and start.VERSION.fullmatch(name.removesuffix("-server.jar")):
        return os.path.join(".fabric", "server", name)
    raise Problem("that file name isn't allowed", 400)


def have(name, sha1=None):
    """Is this server file already here, or waiting?"""
    for path in (waiting("server", name), os.path.join(SERVER, server_file(name))):
        if os.path.isfile(path):
            if sha1 is None:
                return True
            with open(path, "rb") as f:
                if hashlib.file_digest(f, "sha1").hexdigest() == sha1:
                    return True
    return False


def set_setup(wanted):
    """Queue another version or mode. The files it needs have to be here already."""
    now = setup_now()
    if not now:
        raise Problem("i can't tell which minecraft version this is, so i won't change it")
    new = {k: wanted.get(k) for k in ("version", "loader", "launcher", "mode", "unlisted")}
    launcher = start.LAUNCHER.fullmatch(new["launcher"] or "")
    if new["mode"] not in start.MODES or not start.VERSION.fullmatch(str(new["version"])):
        raise Problem("bad request", 400)
    if (new["mode"] == "paper") != (now["mode"] == "paper"):
        raise Problem("a paper server stays a paper server, and a fabric or plain one can't become one: "
                      "paper keeps the nether and the end in folders of their own.", 422)
    if new["version"] != now["version"] and compat.newer(new["version"], now["version"]) is not True:
        raise Problem("a world can't go back to an older minecraft version", 422)
    if new["mode"] == "plain" and not start.safe_mode(new["version"]) and compat.newer("1.13", new["version"]) is False:
        raise Problem("minecraft can only leave out datapacks since 1.16. turn them off one by one instead.", 422)
    if (wanted.get("java") or 0) > (java_version() or 0):
        raise Problem(f"minecraft {new['version']} needs java {wanted['java']}, and this server has java {java_version()}. "
                      "java has to be updated first.", 422)
    if new["mode"] == "paper":
        paper = start.PAPER.fullmatch(new["launcher"] or "")
        if not paper or paper[1] != new["version"] or not have(new["launcher"]):
            raise Problem("paper's file for that version isn't here", 422)
        new["loader"] = None
    elif new["mode"] == "modded":
        if not launcher or launcher[1] != new["version"] or launcher[2] != new["loader"] or not have(new["launcher"]):
            raise Problem("fabric's files for that version aren't here", 422)
    elif not have(f"{new['version']}-server.jar"):
        raise Problem("minecraft's files for that version aren't here", 422)
    new["unlisted"] = [str(n)[:100] for n in new["unlisted"] or []][:50]
    same = all(new[k] == now.get(k) for k in ("version", "mode")) and (new["mode"] not in start.JARS or new["launcher"] == now["launcher"])
    save("setup.json", None if same else new)


def clear():
    """Forget the whole queue. Waiting files go to the trash."""
    changes = load("pending.json", [])
    for change in list(changes):
        drop_change(changes, change["kind"], change["file"])
    save("pending.json", [])
    save("setup.json", None)
    save("world.json", None)
    shutil.rmtree(os.path.join(STORE, "pending", "server"), ignore_errors=True)


def restore_trash(kind, ident):
    when, _, name = str(ident).partition("-")
    if kind == "worlds":
        return restore_world(when, name)
    need_name(kind, name)
    path = os.path.join(STORE, "trash", kind, str(ident))
    if not when.isdigit() or not os.path.isfile(path):
        raise Problem("that isn't in the trash any more", 404)
    queue_file(kind, name, path)
    if os.path.isdir(os.path.join(STORE, "trash", "settings", str(ident))):
        changes = load("pending.json", [])
        for change in changes:
            if change["do"] == "add" and change["kind"] == kind and change["file"] == name:
                change["settings"] = str(ident)
        save("pending.json", changes)


def empty_trash():
    """Delete what's in the trash, for good. "Undo the last changes" may need those files, so that goes too."""
    if any(step["do"] == "restore" for step in load("last.json", [])):
        save("last.json", [])
    for kind in KINDS:
        folder = os.path.join(STORE, "trash", kind)
        for name in os.listdir(folder) if os.path.isdir(folder) else []:
            if name.partition("-")[0].isdigit():
                os.remove(os.path.join(folder, name))
    shutil.rmtree(os.path.join(STORE, "trash", "worlds"), ignore_errors=True)
    coming = {change.get("settings") for change in load("pending.json", [])}  # their mod isn't in the trash any more
    folder = os.path.join(STORE, "trash", "settings")
    for name in os.listdir(folder) if os.path.isdir(folder) else []:
        if name not in coming:
            shutil.rmtree(os.path.join(folder, name), ignore_errors=True)


def undo_last():
    """Queue the opposite of the changes made at the last start."""
    steps = load("last.json", [])
    if not steps:
        raise Problem("there's nothing to undo", 404)
    for step in steps:
        try:
            if step["do"] == "world":
                queue_world({"do": "use", "name": step["name"]})
            elif step["do"] == "restore":
                restore_trash(step["kind"], step["trash"])
            else:
                queue(step["do"], step["kind"], step["file"])
        except Problem as problem:  # already changed by hand: skip it
            print(f"undo: {step} skipped: {problem}", flush=True)
    save("last.json", [])


def arm():
    if not any(load(name, None) for name in ("pending.json", "setup.json", "world.json")):
        raise Problem("there are no changes waiting")
    save("armed.json", time.time())


def merge(source, target):
    """Copy files that aren't there yet. Nothing is overwritten."""
    for folder, _, names in os.walk(source):
        there = os.path.normpath(os.path.join(target, os.path.relpath(folder, source)))
        os.makedirs(there, exist_ok=True)
        for name in names:
            if not os.path.lexists(os.path.join(there, name)):
                shutil.copyfile(os.path.join(folder, name), os.path.join(there, name))


def put_in_server_files(setup):
    """The files for another version. They sit next to the old ones, so this alone changes nothing."""
    folder = os.path.join(STORE, "pending", "server")
    for name in os.listdir(folder) if os.path.isdir(folder) else []:
        target = os.path.join(SERVER, server_file(name))
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copyfile(os.path.join(folder, name), target + ".new")
        os.replace(target + ".new", target)
    needed = start.jar(setup)
    if not os.path.isfile(os.path.join(SERVER, needed)):
        raise Problem(f"{needed} is missing")


def rehearse():
    """Make the queued changes in a copy of the server. trial.py points SERVER at it. The queue stays as it is."""
    setup = load("setup.json", None)
    if setup:
        put_in_server_files(setup)
    if load("world.json", None):
        enter_world(load("world.json", None))
    for change in sorted(load("pending.json", []), key=lambda c: c["do"] == "add"):
        do, kind, name = change["do"], change["kind"], change["file"]
        need_name(kind, name)
        live = os.path.join(home(kind), name)
        now = next((p for p in (live, live + OFF) if os.path.isfile(p)), None)
        if do in ("remove", "add") and now:
            os.remove(now)
        if do == "add":
            os.makedirs(home(kind), exist_ok=True)
            shutil.copyfile(waiting(kind, name), live)
            settings_back(change.get("settings"), keep=True)
        elif do in ("on", "off") and now:
            os.rename(now, live if do == "on" else live + OFF)
    if setup:
        replace_file(os.path.join(SERVER, start.CHOICE), json.dumps(setup).encode())


def apply():
    """Make the queued changes. One that fails is skipped, and the server still starts."""
    setup, going = load("setup.json", None), load("world.json", None)
    if not load("pending.json", []) and not setup and not going:
        return
    with Locked():
        armed = load("armed.json", 0)
        save("armed.json", 0)
        if not 0 <= time.time() - armed < ARMED_SECONDS:
            print("panel: mod changes are still waiting. they go in with \"back up, test and restart\".", flush=True)
            return
        if setup:
            try:
                put_in_server_files(setup)
                if os.path.isdir(os.path.join(STORE, "ready")):  # what the test start had to download
                    merge(os.path.join(STORE, "ready"), SERVER)
            except (OSError, Problem) as error:
                print(f"ERROR: the panel could not switch versions, so nothing was changed: {error}", flush=True)
                return
        undo = []
        if going:
            before = world()
            try:
                enter_world(going)
                undo.append({"do": "world", "name": before})
                print(f"panel: now the world {going['name']}", flush=True)
                save("world.json", None)
            except (OSError, shutil.Error, Problem) as error:
                print(f"ERROR: the panel could not go to the world {going['name']}: {error}", flush=True)
        changes, left = load("pending.json", []), []
        try:
            theirs = settings_of(changes)
        except (OSError, ValueError) as error:
            theirs = {}
            print(f"ERROR: the panel could not find the settings of what is removed, so they stay: {error}", flush=True)
        for change in sorted(changes, key=lambda c: c["do"] == "add"):  # removals first
            do, kind, name = change["do"], change["kind"], change["file"]
            try:
                need_name(kind, name)
                live = os.path.join(home(kind), name)
                now = next((p for p in (live, live + OFF) if os.path.isfile(p)), None)
                if do in ("remove", "add") and now:
                    undo.append({"do": "restore", "kind": kind, "file": name, "trash": to_trash(kind, now, name)})
                    if do == "remove" and (kind, name) in theirs:
                        left.append((theirs[kind, name], kind, undo[-1]["trash"]))
                if do == "add":
                    os.makedirs(home(kind), exist_ok=True)
                    os.rename(waiting(kind, name), live)
                    settings_back(change.get("settings"))
                    if not now:
                        undo.insert(0, {"do": "remove", "kind": kind, "file": name})
                elif do in ("on", "off") and now:
                    os.rename(now, live if do == "on" else live + OFF)
                    undo.append({"do": "off" if do == "on" else "on", "kind": kind, "file": name})
                print(f"panel: {do} {kind}/{name}", flush=True)
            except (OSError, Problem) as error:
                print(f"ERROR: panel could not {do} {kind}/{name}: {error}", flush=True)
        for paths, kind, ident in left:  # now that it's known what else is here
            try:
                settings_to_trash(paths, kind, ident)
            except (OSError, ValueError) as error:
                print(f"ERROR: the panel could not remove the settings that go with {ident}: {error}", flush=True)
        if setup:
            replace_file(os.path.join(SERVER, start.CHOICE), json.dumps(setup).encode())
            print(f"panel: now minecraft {setup['version']}, {setup['mode']}", flush=True)
            undo = []  # going back means restoring the backup
            save("setup.json", None)
            for name in ("pending/server", "ready"):
                shutil.rmtree(os.path.join(STORE, name), ignore_errors=True)
        save("last.json", undo)
        save("pending.json", [])


# ---------- the socket ----------

def handle(request, stream):
    op = request.get("op")
    path = request.get("path", "")
    if not isinstance(path, str):
        raise Problem("bad request", 400)
    if op == "read":
        return read(path, request.get("version"))
    if op == "extras":
        with Locked():  # or a file could move away while it's being looked at, for example when Minecraft starts
            return extras()
    if op == "memory":  # how much of its memory the game uses
        return heap.look(request.get("pid"))
    if op == "room":  # how much of the disk the worlds take
        return {"worlds": sum(one["size"] for one in worlds())}
    if op == "players":
        return players()
    if op == "person":
        return person(request.get("id"))
    if op == "upload":
        return upload(request.get("kind"), request.get("file"), request.get("size"), stream,
                      request.get("sha512"), request.get("replaces"), request.get("sha1"), request.get("sha256"))
    if op == "progress":
        return load("progress.json", {})
    if op == "have":
        return {"have": have(request.get("file"), request.get("sha1"))}
    with Locked():
        if op == "write":
            return write(path, request.get("text"), request.get("mark"))
        if op in ("on", "off", "remove", "cancel"):
            queue(op, request.get("kind"), request.get("file"))
        elif op == "restore":
            restore_trash(request.get("kind"), request.get("id"))
        elif op == "empty":
            empty_trash()
        elif op == "undo":
            undo_last()
        elif op == "setup":
            set_setup(request)
        elif op == "world":
            queue_world(request)
        elif op == "clear":
            clear()
        elif op == "allow":
            allow()
        elif op == "arm":
            arm()
        else:
            raise Problem("unknown action", 404)
        return extras()


def serve_one(conn):
    with conn:
        conn.settimeout(60)
        stream = conn.makefile("rb")
        try:
            request = json.loads(stream.readline(8_000_000))
            reply = handle(request, stream)
            if request["op"] not in ("read", "extras", "players", "person", "have", "progress", "memory"):
                print(request["op"], request.get("kind", ""), request.get("file") or request.get("id") or
                      request.get("path", ""), flush=True)
        except Problem as problem:
            reply = {"error": str(problem), "status": problem.status}
        except Exception as error:
            print(f"error: {error!r}", file=sys.stderr, flush=True)
            reply = {"error": "something went wrong. details are in: journalctl -u classypanel-files", "status": 500}
        try:
            conn.sendall(json.dumps(reply).encode())
        except OSError:
            pass


def main():
    if sys.argv[1:] == ["apply"]:
        return apply()
    # Half an upload, from when this was stopped in the middle of one. Nothing can be uploading yet.
    shutil.rmtree(os.path.join(STORE, "incoming"), ignore_errors=True)
    if os.environ.get("LISTEN_FDS"):
        listener = socket.socket(fileno=3)
    else:
        listener = socket.socket(socket.AF_UNIX)
        listener.bind(os.environ["FILES_SOCKET"])
        listener.listen()
    print("ready", flush=True)
    while True:
        conn, _ = listener.accept()
        threading.Thread(target=serve_one, args=(conn,), daemon=True).start()


if __name__ == "__main__":
    main()
