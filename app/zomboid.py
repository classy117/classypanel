#!/usr/bin/env python3
"""The panel's helper for Zomboid's settings. It runs as the zomboid user, has no network, and only the panel can reach its socket.

Zomboid keeps its settings in two files, in data/Server: NAME.ini for the server, and NAME_SandboxVars.lua for the world. It
writes what each one means above it, with the lowest, highest and usual value, and the choices of a menu. So nothing of that
comes with classypanel: the page shows what this server's own files say, also about settings a mod adds.

A change only touches its own line, so the rest of a file stays exactly as it was. The versions from before are kept in
/opt/zomboid/panel-files/versions, only for repairs by hand.

Python standard library only, like the panel.
"""
import json
import os
import re
import socket
import sys
import threading
import time

BASE = os.environ.get("PZ_BASE", "/opt/zomboid")
STORE = os.path.join(BASE, "panel-files", "versions")
PRESETS = os.path.join(BASE, "server", "media", "lua", "shared", "Sandbox")
MAX_FILE = 2_000_000
MAX_TEXT = 2000
KEEP_VERSIONS = 20
# These never leave this computer, and can't be changed from the page. The ports and the console are how the panel and the
# firewall know the server, and with other IDs or another seed, everyone would have to start over. Mods have their own place.
HIDDEN = {"RCONPort", "RCONPassword", "DefaultPort", "UDPPort", "UPnP", "server_browser_announced_ip", "ResetID", "ServerPlayerID", "Seed",
          "Mods", "Map", "WorkshopItems"}
SECRET = {"DiscordToken", "WebhookAddress"}  # the page only hears if there is one
# What NAME.ini takes for these, which it doesn't write down as choices.
CAUGHT = (("1", "Ban"), ("2", "Kick"), ("3", "Only write it down"), ("4", "Off"))
MENUS = {"BadWordPolicy": (("1", "Ban"), ("2", "Kick"), ("3", "Only write it down"), ("4", "Mute")),
         "MapRemotePlayerVisibility": (("1", "Nobody"), ("2", "Friends"), ("3", "Friends and who's nearby"), ("4", "Everyone"))}
LIMITS = {"StartYear": (1, 100, "1"), "StartDay": (1, 31, "9")}  # and the world's, that have no limits in there
NUMBER = re.compile(r"-?\d{1,10}(\.\d{1,6})?")
RANGE = re.compile(r"\s*Min: (\S+) Max: (\S+) Default: (\S+)\s*$")
lock = threading.Lock()


class Problem(Exception):
    def __init__(self, text, status=409):
        super().__init__(text)
        self.status = status


def files():
    """The two files, and what the page calls them."""
    try:
        with open(os.path.join(BASE, "name")) as f:
            name = re.sub(r"[^a-z0-9_-]", "", f.read())
    except OSError:
        name = ""
    if not name:
        raise Problem("this zomboid server has no name yet. run install-zomboid.sh again.", 500)
    folder = os.path.join(BASE, "data", "Server")
    return {"game": os.path.join(folder, name + ".ini"), "world": os.path.join(folder, name + "_SandboxVars.lua")}


def load(path):
    try:
        with open(path, "rb") as f:
            data = f.read(MAX_FILE + 1)
    except FileNotFoundError:
        return None
    if len(data) > MAX_FILE:
        raise Problem("that settings file is too big to read here", 413)
    return data.decode("utf-8", "surrogateescape")  # whatever is in there comes out the same


def plain(text):
    """The game's own help, without the marks for its colours."""
    return re.sub(r"\s+", " ", re.sub(r"<[A-Z]+(:[^>]*)?>", " ", text)).strip().encode("utf-8", "replace").decode()


def describe(key, value, notes, line, quoted=False):
    """One setting: its value, what kind it is, and what the game says about it."""
    item = {"key": key, "value": value, "line": line}
    choices = [(m[1], m[2]) for m in (re.fullmatch(r"(\d+) = (.+)", note) for note in notes) if m]
    short = MENUS.get(key) or (CAUGHT if re.fullmatch(r"AntiCheat\w+", key) else None)
    about = " ".join(note for note in notes if not re.fullmatch(r"\d+ = .+", note))
    limits = RANGE.search(" " + about)
    if limits:
        about = about[:limits.start()] if limits.start() else ""
        low, high, usual = limits.groups()
        if all(NUMBER.fullmatch(n) for n in (low, high, usual)):
            item.update(kind="number", low=float(low), high=float(high), usual=usual, whole="." not in usual)
    if key in LIMITS and NUMBER.fullmatch(value):
        low, high, usual = LIMITS[key]
        item.update(kind="number", low=low, high=high, usual=usual, whole=True)
    elif short and value in ("1", "2", "3", "4"):
        item.update(kind="menu", choices=[list(choice) for choice in short])
        item.pop("whole", None)
        about = re.split(r"[:.] 1\b", about)[0]
    if "kind" not in item:
        if quoted:
            item["kind"] = "text"
        elif value in ("true", "false"):
            item["kind"] = "switch"
        elif choices:
            item.update(kind="menu", choices=[[n, plain(name)] for n, name in choices])
            said = re.search(r"\s*Default = (.*)$", about)
            if said:
                about, item["usual"] = about[:said.start()], next((n for n, name in choices if name == said[1]), "")
        else:
            item["kind"] = "text"
    item["about"] = plain(about)
    return item


def read_game(text):
    """NAME.ini: KEY=VALUE, with what it means in the # lines right above."""
    items, notes = [], []
    for number, line in enumerate(text.split("\n")):
        line = line.rstrip("\r")
        found = re.fullmatch(r"(\w+)=(.*)", line)
        if line.startswith("#"):
            notes.append(line[1:].strip())
        elif found:
            items.append(describe(found[1], found[2], notes, number))
            notes = []
        elif not line.strip():
            notes = []
    return items


def read_world(text):
    """NAME_SandboxVars.lua, or a preset: tables in tables, one setting on each line. A setting inside a table is "Table.Key"."""
    items, notes, tables = [], [], []
    for number, line in enumerate(text.split("\n")):
        line = line.strip()
        if line.startswith("--"):
            notes.append(line[2:].strip())
            continue
        if re.fullmatch(r"(return|\w+ =) \{", line):
            tables.append(line.split(" ")[0])
        elif re.fullmatch(r"\},?", line):
            if tables:
                tables.pop()
        elif tables and (found := re.fullmatch(r'(\w+) = (?:"((?:[^"\\]|\\.)*)"|(true|false|-?[\d.]+(?:E-?\d+)?)),?', line)):
            quoted = found[3] is None
            value = re.sub(r"\\(.)", r"\1", found[2]) if quoted else found[3]
            key = ".".join(tables[1:] + [found[1]])
            if key.lower() != "version":
                item = describe(key, value, notes, number, quoted)
                # Not everything with a point has its limits written down.
                if item["kind"] == "text" and not quoted:
                    item["kind"] = "odd"
                items.append(item)
        notes = []
    return items


READ = {"game": read_game, "world": read_world}


def settings():
    """Everything the page may show."""
    answer = {}
    for which, path in files().items():
        text = load(path)
        items = READ[which](text) if text is not None else []
        shown = {}
        for item in items:  # if one is in there twice, the last one counts
            if which == "game" and item["key"] in HIDDEN:
                continue
            item.pop("line")
            if which == "game" and item["key"] in SECRET:
                item.update(kind="secret", set=bool(item["value"]), value="")
            if item["kind"] == "number" and re.fullmatch(r"-?\d+\.\d+", item["value"]):
                item["value"] = f"{float(item['value']):g}" if abs(float(item["value"])) < 100000 else item["value"]
            item["value"] = item["value"].encode("utf-8", "replace").decode()
            shown[item["key"]] = item
        answer[which] = list(shown.values())
    answer["presets"] = presets()
    return answer


def presets():
    try:
        names = sorted(n[:-4] for n in os.listdir(PRESETS) if re.fullmatch(r"\w{1,40}\.lua", n) and n != "SandboxVars.lua")
    except OSError:
        return []
    return names


def preset(name):
    if name not in presets():
        raise Problem("that preset doesn't exist", 404)
    values = {}
    for each in ("Apocalypse", name):  # what a preset leaves out is as in the first one, which is how a new world starts
        values.update((item["key"], item["value"]) for item in read_world(load(os.path.join(PRESETS, each + ".lua")) or ""))
    return {"preset": name, "values": values}


def checked(item, value):
    """The value as it goes in the file, or a Problem. Zomboid quietly uses its own value for one it can't read, so nothing odd gets in."""
    kind, key = item["kind"], item["key"]
    if not isinstance(value, str):
        raise Problem("bad request", 400)
    if kind == "switch" and value in ("true", "false"):
        return value
    if kind == "menu" and value in [choice[0] for choice in item["choices"]]:
        return value
    if kind == "number":
        if not NUMBER.fullmatch(value) or (item["whole"] and "." in value) or not item["low"] <= float(value) <= item["high"]:
            raise Problem(f"{key} has to be a number from {item['low']:g} to {item['high']:g}.", 400)
        return value if item["whole"] or "." in value else value + ".0"
    if kind in ("text", "secret"):
        if len(value) > MAX_TEXT or not value.isprintable():
            raise Problem(f"{key} has to be one line of at most {MAX_TEXT} letters.", 400)
        return value.strip()
    raise Problem(f"{key} can't be changed here.", 400)


def replace_file(path, data):
    """Write it all next to the old file, then swap, so a crash can't leave half a file."""
    temp = os.path.join(os.path.dirname(path), f".panel-{time.time_ns()}")
    try:
        with open(temp, "xb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(temp, 0o640)
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.remove(temp)


def keep(which, text):
    folder = os.path.join(STORE, which)
    os.makedirs(folder, mode=0o750, exist_ok=True)
    replace_file(os.path.join(folder, str(time.time_ns() // 1_000_000)), text.encode("utf-8", "surrogateescape"))
    for old in sorted((n for n in os.listdir(folder) if n.isdigit()), key=int)[:-KEEP_VERSIONS]:
        os.remove(os.path.join(folder, old))


def save(which, changes):
    """Put the changes in the file. Says which settings are different now, and what they were."""
    if which not in READ or not isinstance(changes, dict) or not changes:
        raise Problem("bad request", 400)
    path = files()[which]
    with lock:
        text = load(path)
        if text is None:
            raise Problem("zomboid hasn't made its settings yet. start it once first.")
        items = {item["key"]: item for item in READ[which](text)}
        lines, before = text.split("\n"), {}
        for key, value in changes.items():
            item = items.get(key)
            if not item or (which == "game" and key in HIDDEN):
                raise Problem("that setting isn't in this server's files", 404)
            if which == "game" and key in SECRET:
                item["kind"] = "secret"
            new = checked(item, value)
            if new == item["value"] or item["kind"] == "number" and NUMBER.fullmatch(item["value"]) and float(new) == float(item["value"]):
                continue
            line = lines[item["line"]]
            if which == "game":
                line = key + "=" + new + ("\r" if line.endswith("\r") else "")
            else:
                shown = '"' + re.sub(r'(["\\])', r"\\\1", new) + '"' if item["kind"] == "text" else new
                line = re.match(r"\s*\w+ = ", line)[0] + shown + "," + ("\r" if line.endswith("\r") else "")
            lines[item["line"]] = line
            before[key] = None if item["kind"] == "secret" else item["value"]
        if before:
            keep(which, text)
            replace_file(path, "\n".join(lines).encode("utf-8", "surrogateescape"))
    return {"before": before}


def handle(request):
    op = request.get("op")
    if op == "read":
        return settings()
    if op == "preset":
        return preset(request.get("name"))
    if op == "save":
        return save(request.get("which"), request.get("set"))
    raise Problem("unknown action", 404)


def serve_one(conn):
    with conn:
        conn.settimeout(60)
        try:
            request = json.loads(conn.makefile("rb").readline(4_000_000))
            reply = handle(request)
            if request["op"] == "save":
                print("save", request["which"], *sorted(reply["before"]), flush=True)
        except Problem as problem:
            reply = {"error": str(problem), "status": problem.status}
        except Exception as error:
            print(f"error: {error!r}", file=sys.stderr, flush=True)
            reply = {"error": "something went wrong. details are in: journalctl -u classypanel-zomboid", "status": 500}
        try:
            conn.sendall(json.dumps(reply).encode())
        except OSError:
            pass


def main():
    if os.environ.get("LISTEN_FDS"):
        listener = socket.socket(fileno=3)
    else:
        listener = socket.socket(socket.AF_UNIX)
        listener.bind(os.environ["ZOMBOID_SOCKET"])
        listener.listen()
    print("ready", flush=True)
    while True:
        conn, _ = listener.accept()
        threading.Thread(target=serve_one, args=(conn,), daemon=True).start()


if __name__ == "__main__":
    main()
