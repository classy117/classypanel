#!/usr/bin/env python3
"""The panel's helper for Zomboid: its settings, its players and its chat. It runs as the zomboid user, has no network, and only the
panel can reach its socket.

Zomboid keeps its settings in two files, in data/Server: NAME.ini for the server, and NAME_SandboxVars.lua for the world. It
writes what each one means above it, with the lowest, highest and usual value, and the choices of a menu. So nothing of that
comes with classypanel: the page shows what this server's own files say, also about settings a mod adds.

A change only touches its own line, so the rest of a file stays exactly as it was. The versions from before are kept in
/opt/zomboid/panel-files/versions, only for repairs by hand.

Who may join, who is banned and everyone's role are in the game's own database, and it writes the chat and who came and went in its
Logs folder. All of that is only read here. Changing it goes through the game's console.

Python standard library only, like the panel.
"""
import base64
import contextlib
import hashlib
import json
import os
import re
import socket
import sqlite3
import struct
import sys
import threading
import time
from urllib.parse import quote

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import faces
import games

BASE = os.environ.get("PZ_BASE", "/opt/zomboid")
STORE = os.path.join(BASE, "panel-files", "versions")
PICTURES = os.path.join(BASE, "panel-files", "pictures")  # the game's own, which the owner added
CLOTHES = os.path.join(PICTURES, "clothes-too")  # is there once the clothes were added as well
FACES = os.path.join(BASE, "panel-files", "faces")  # what was drawn with them
MEDIA = os.path.join(BASE, "server", "media")
ident = games.Zomboid.ident
drawing = threading.Lock()  # one face at a time, so the game keeps its processor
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


def server_name():
    try:
        with open(os.path.join(BASE, "name")) as f:
            name = re.sub(r"[^a-z0-9_-]", "", f.read())
    except OSError:
        name = ""
    if not name:
        raise Problem("this zomboid server has no name yet. run install-zomboid.sh again.", 500)
    return name


def files():
    """The two files, and what the page calls them."""
    name = server_name()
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


# ---------- players ----------

ROLES = {"moderator", "admin", "gm", "observer"}  # the game's own roles that can do more than play


def rows(path, question, *values):
    """An answer from one of the game's databases, which it may be writing to. None if it isn't there yet."""
    if not os.path.exists(path):
        return None
    try:
        with contextlib.closing(sqlite3.connect(f"file:{quote(path)}?mode=ro", uri=True, timeout=3)) as base:
            base.row_factory = sqlite3.Row
            return [dict(row) for row in base.execute(question, values)]
    except sqlite3.Error as error:
        print(f"{os.path.basename(path)}: {error}", file=sys.stderr, flush=True)
        raise Problem("the game's list of players can't be read right now. try again in a moment.", 503)


def databases():
    name = server_name()
    return os.path.join(BASE, "data", "db", name + ".db"), os.path.join(BASE, "data", "Saves", "Multiplayer", name, "players.db")


def players():
    """Everyone with an account, and everyone with a character. An account is what the whitelist looks at."""
    accounts, world = databases()
    roles = {row["id"]: row["name"] for row in rows(accounts, "SELECT id, name FROM role") or []}
    people = {}
    for row in rows(accounts, "SELECT username, role FROM whitelist") or []:
        role = roles.get(row["role"], "user")
        people[row["username"].lower()] = {"name": row["username"], "listed": True, "op": role in ROLES, "role": role, "banned": role == "banned"}
    for row in rows(world, "SELECT username, isDead FROM networkPlayers") or []:
        one = people.setdefault(row["username"].lower(), {"name": row["username"], "listed": False, "op": False, "role": "user", "banned": False})
        one["played"] = True
    # Why, as the game wrote it down the last time.
    for row in rows(accounts, "SELECT username, text FROM userlog WHERE type = 'Banned' ORDER BY id") or []:
        one = people.get(str(row["username"]).lower())
        if one and one["banned"]:
            one["reason"] = str(row["text"] or "")[:200]
    # The game's own account, for its console, isn't somebody.
    own = people.get("admin")
    if own and not own.get("played"):
        own["own"] = True
    game = {item["key"]: item["value"] for item in read_game(load(files()["game"]) or "")}
    return {"port": game.get("DefaultPort", "16261"), "password": bool(game.get("Password")),  # what somebody needs to join
            "players": [{"id": ident(one["name"]), "seen": None, "reason": "", "played": False, **one} for one in people.values()], "whitelist": game.get("Open") != "true",
            "pictures": {"faces": all(os.path.exists(os.path.join(PICTURES, name + ".png")) for name in faces.NEEDED), "clothes": os.path.exists(CLOTHES)}}


def look_of(data):
    """How a character looks, out of its place in the save. IsoPlayer.save writes it near the start: where they are, who they are, and
    then their looks. After that comes what they have with them, and much later what of that they wear, with how long they live and how
    many zombies they killed. None if it isn't as expected, for example after an update of the game. If only the last part isn't, the
    look is there without it."""
    at = 0

    def take(shape):
        nonlocal at
        found = struct.unpack_from(">" + shape, data, at)
        at += struct.calcsize(">" + shape)
        return found[0] if len(found) == 1 else found

    def text():
        nonlocal at
        size = take("h")
        if not 0 <= size <= 500 or at + size > len(data):
            raise ValueError("no text here")
        at += size
        return data[at - size:at].decode()

    def table(deep=0):
        for _ in range(take("i")):
            for part in range(2):  # the key and the value
                kind = take("b")
                if kind == 0:
                    text()
                elif kind == 1:
                    take("d")
                elif kind == 2 and part and deep < 20:
                    table(deep + 1)
                elif kind == 3:
                    take("b")
                else:
                    raise ValueError("no table here")

    def colors(flags):
        return list(take("BBB")) if flags else None

    def visual():
        """One item's looks: which of the game's clothes it is, its color, and which of the pictures it has."""
        flags = take("B")
        text(), text()
        one = {"item": text(), "tint": colors(flags & 1)}
        for flag, what in ((2, "base"), (4, "choice")):
            if flags & flag:
                one[what] = max(0, take("b"))
        if flags & 8:
            take("f")
        if flags & 16:
            text()
        for _ in range(6):  # blood, dirt, holes and three kinds of patches
            skip(take("B"))
        return {key: value for key, value in one.items() if value is not None}

    def skip(count):
        nonlocal at
        if count < 0 or at + count > len(data):
            raise ValueError("cut off")
        at += count

    def carried():
        """Everything they have with them, in the order the save counts it: the looks of each, or None."""
        nonlocal at
        text()
        take("b")
        items = []
        for _ in range(take("h")):
            count, size = take("i"), take("i")
            end = at + size
            if not (0 < count < 100_000 and 0 < size and end <= len(data)):
                raise ValueError("no items here")
            take("hbi")
            flags = take("B")
            if flags & 1:
                take("i")
            if flags & 4:
                take("b")
            looks = visual() if flags & 8 else None
            at = end
            if count > 1:
                skip(4 * count)
            items += [looks] * count
        return items

    def wearing(items):
        """Where the save says what's worn: a number, and then that many times a place on the body and which item. Nothing else looks
        like that, so it's found without reading what's in between."""
        nonlocal at
        for match in re.finditer(rb"[\x01-\x7f](?=\0[\x03-\x50][a-z0-9_]+:[a-z0-9_]+)", data[at:]):
            start = at + match.start()
            if start - 12 < at:
                continue
            before, at, found = at, start + 1, []
            with contextlib.suppress(struct.error, ValueError, IndexError):
                for _ in range(data[start]):
                    if not re.fullmatch(r"\w+:\w+", text()):
                        raise ValueError("not a place")
                    number = take("h")
                    if not 0 <= number < len(items):
                        raise ValueError("not an item")
                    if items[number]:
                        found.append(items[number])
                hours, killed = struct.unpack_from(">di", data, start - 12)
                if 0 <= hours < 1e7 and 0 <= killed < 10_000_000:
                    return {"worn": found, "hours": int(hours), "killed": killed}
            at = before
        return {}
    try:
        take("bb5fi")  # what it is, where, and which way they look
        if take("b"):
            table()
        if not take("b"):
            return None
        take("i")
        text(), text(), text()
        woman = take("i") == 1
        text()
        if take("i"):
            for _ in range(take("i")):
                text()
        for _ in range(take("i")):  # the skills they started with
            text(), take("i")
        text(), take("f"), take("i")  # their voice
        flags = take("B")
        look = {"woman": woman}
        for flag, what in ((4, "hair"), (2, "beard"), (8, "skin")):
            if flags & flag:
                look[what + "_color"] = list(take("BBB"))
        take("b")
        look["tone"] = take("b")
        take("b")
        for flag, what in ((64, "skin"), (16, "beard"), (32, "hair")):
            if flags & flag:
                look[what] = text()
        if not all(re.fullmatch(r"\w{0,60}", look.get(what, "")) for what in ("skin", "beard", "hair")):
            return None
        with contextlib.suppress(struct.error, ValueError):
            for _ in range(3):  # blood, dirt and holes
                skip(take("B"))
            stubble = [one["item"] for one in [visual() for _ in range(take("B"))] if one["item"].endswith("_Stubble")]  # the rest are wounds and bandages
            if stubble:
                look["stubble"] = stubble
            text()
            flags = take("B")
            colors(flags & 4), colors(flags & 2)  # their hair's and beard's own
            look.update(wearing(carried()))
        return look
    except (struct.error, ValueError):
        return None


def person(player):
    """What the save knows about one player."""
    accounts, world = databases()
    for row in rows(world, "SELECT username, isDead, data FROM networkPlayers ORDER BY id DESC") or []:
        if ident(row["username"]) == player:
            look = look_of(row["data"] or b"") or {}
            return {"character": True, "dead": bool(row["isDead"]), "look": look or None, "killed": look.pop("killed", None),
                    "survived": look.pop("hours", None) or survived(row["username"])}
    return {"character": False, "dead": False, "look": None, "survived": None, "killed": None}


def portrait(player, turned, whole):
    """Their face as a png, or all of them, drawn once for each way they looked. Who died is a zombie now, as it goes, until they start again."""
    found = person(player)
    look, turned = found["look"], turned or found["dead"]
    if not look:
        raise Problem("there's no character of them", 404)
    try:
        have = sorted((one.name, one.stat().st_mtime_ns) for one in os.scandir(PICTURES))  # a folder changes when something is added to it
    except FileNotFoundError:
        raise Problem("the game's pictures aren't here yet", 404)
    path = os.path.join(FACES, hashlib.sha256(json.dumps([3, player[:4], look, turned, whole, have], sort_keys=True).encode()).hexdigest()[:40] + ".png")
    with drawing:
        if not os.path.exists(path):
            try:
                drawn = faces.portrait(MEDIA, PICTURES, look, player, turned, whole)
            except (OSError, ValueError, KeyError, IndexError, StopIteration, RuntimeError) as error:
                print(f"face: {error!r}", file=sys.stderr, flush=True)
                raise Problem("this face can't be drawn", 404)
            os.makedirs(FACES, exist_ok=True)
            for old in sorted(os.scandir(FACES), key=lambda one: one.stat().st_mtime)[:-200]:
                os.unlink(old.path)
            write_whole(path, drawn)
        with open(path, "rb") as f:
            return {"png": base64.b64encode(f.read()).decode()}


def write_whole(path, data):
    with open(path + ".new", "wb") as f:
        f.write(data)
    os.replace(path + ".new", path)


def add_pictures(pictures, last):
    """Some of the game's pictures, from the owner's own copy of the game. last says that these were all of them."""
    wanted = faces.WANTED | faces.wardrobe(MEDIA)
    if not isinstance(pictures, dict) or not wanted.issuperset(pictures):
        raise Problem("that picture isn't needed", 400)
    for name, data in pictures.items():
        try:
            data = base64.b64decode(data, validate=True)
        except (TypeError, ValueError):
            data = b""
        if not faces.looks_right(data):
            raise Problem(f"{name}.png isn't a picture from the game", 400)
        path = os.path.join(PICTURES, name + ".png")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        write_whole(path, data)
    if last:
        write_whole(CLOTHES, b"")
    return {"ok": True}


# ---------- what it writes in Logs ----------

LINE = re.compile(r"\[(\d\d)-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\.(\d{3})\](?:\[\w+\])? (.*)", re.S)
SAID = re.compile(r"Got message:ChatMessage\{chat=([^,]*), author='(.*?)', text='(.*)'\}\.?", re.S)
CAME = re.compile(r'\S+ "(.+)" (fully connected|disconnected player) .*')
DIED = re.compile(r"user (.+) died at .*")
OPEN = {"General", "Local"}  # what anyone nearby can hear. What's said in private, or in a faction or a safehouse, stays there
TAIL = 512_000  # bytes at the end of a log that are looked at


def logs(kind, since=0, most=30):
    """The newest of the game's logs of this kind, oldest first. At each start it puts the earlier ones in a folder of their own."""
    base, found = os.path.join(BASE, "data", "Logs"), []
    with contextlib.suppress(OSError):
        for one in os.scandir(base):
            inside = os.scandir(one.path) if one.is_dir(follow_symlinks=False) and one.name.startswith("logs_") else [one]
            if inside != [one] and since and one.stat().st_mtime * 1000 < since - 86_400_000:
                continue
            for file in inside:
                if file.name.endswith(f"_{kind}.txt") and file.is_file(follow_symlinks=False):
                    changed = file.stat().st_mtime * 1000
                    if changed >= since - 2000:
                        found.append((changed, file.path))
    return [path for _, path in sorted(found)[-most:]]


def lines(kind, since=0, most=30):
    """[when, text] for every line after that moment. A message can have more lines than one."""
    for path in logs(kind, since, most):
        with contextlib.suppress(OSError):
            with open(path, "rb") as f:
                size = f.seek(0, os.SEEK_END)
                f.seek(max(0, size - TAIL))
                text = f.read().decode("utf-8", "replace")
            item = None
            for line in text.splitlines():
                match = LINE.fullmatch(line)
                if match:
                    if item and item[0] > since:
                        yield item
                    day, month, year, hour, minute, second, part = (int(n) for n in match.groups()[:7])
                    item = [int(time.mktime((2000 + year, month, day, hour, minute, second, 0, 0, -1))) * 1000 + part, match[8]]
                elif item and len(item[1]) < 4000:
                    item[1] += " " + line
            if item and item[0] > since:
                yield item


def happened(since, files=30):
    """Who came, left and died: [when, who, what], oldest first."""
    found = []
    for when, text in lines("user", since, files):
        came, died = CAME.fullmatch(text), DIED.fullmatch(text)
        if came:
            found.append([when, came[1], "joined" if came[2] == "fully connected" else "left"])
        elif died:
            found.append([when, died[1], "died"])
    return sorted(found, key=lambda e: e[0])


def talk(since, most=300, find=""):
    """The chat, and what happened to players, as the page shows it. With find it's only what has those words in it."""
    found, files = [], 300 if find else 30
    for when, text in lines("chat", since, files):
        match = SAID.fullmatch(text)
        if match and match[1] in OPEN and match[2]:
            found.append({"time": when, "who": match[2][:64], "text": plain(match[3])[:1000], "kind": "says"})
    words = {"joined": "joined the game", "left": "left the game", "died": "died"}
    found += [{"time": when, "who": "", "about": who[:64], "text": f"{who[:64]} {words[what]}"} for when, who, what in happened(since, files)]
    return sorted((one for one in found if one["text"] and find.lower() in f"{one['who']}: {one['text']}".lower()), key=lambda one: one["time"])[-most:]


def survived(name):
    """How long their character lives already, in hours of the game's own time. It writes that down when they come and when they die."""
    best = None
    for when, text in lines("PerkLog"):
        match = re.match(r"\[[^\]]*\]\[(.+?)\]\[[^\]]*\]\[.*\]\[Hours Survived: (\d+)\]", text)
        if match and match[1].lower() == name.lower():
            best = int(match[2])
    return best


def handle(request):
    op = request.get("op")
    if op == "players":
        return players()
    if op == "person":
        return person(str(request.get("id")))
    if op == "face":
        return portrait(str(request.get("id")), bool(request.get("turned")), bool(request.get("whole")))
    if op == "pictures":
        return add_pictures(request.get("pictures"), bool(request.get("last")))
    if op == "wanted":
        return {"pictures": sorted(faces.WANTED | faces.wardrobe(MEDIA)), "needed": sorted(faces.NEEDED)}
    if op in ("talk", "happened"):
        since = request.get("since")
        if not isinstance(since, int) or since < 0:
            raise Problem("bad request", 400)
        return {"events": happened(since)} if op == "happened" else {"lines": talk(since, find=str(request.get("find") or ""))}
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
