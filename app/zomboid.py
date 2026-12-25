#!/usr/bin/env python3
"""The panel's helper for Zomboid: its settings, its mods, its players and its chat. It runs as the zomboid user, has no network, and only the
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
import functools
import hashlib
import json
import os
import re
import secrets
import shutil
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
import workshop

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
        first = {item["key"]: item["value"] for item in read_world(load(os.path.join(PRESETS, "Apocalypse.lua")) or "")} if which == "world" else {}
        for item in shown.values():
            if not item.get("usual") and (usual := normal(which, item, first)) is not None:
                item["usual"] = usual
        answer[which] = list(shown.values())
    answer["presets"] = presets()
    return answer


# How the game comes, where its files don't say so themselves. Every other switch in NAME.ini starts out off, and every other text empty.
NORMALLY_ON = set("""AllowCoop AllowDestructionBySledgehammer BackupsOnStart BackupsOnVersionChange BanKickGlobalSound DenyLoginOnOverloadedServer
DisableRadioAdmin DisableRadioGM DisableRadioInvisible DisplayUserName DoLuaChecksum Faction GlobalChat HidePlayersBehindYou
MouseOverToSeeDisplayName Open PVP PVPLogToolChat PVPLogToolFile PauseEmpty PerkLogs SafehouseAllowFire SafehouseAllowLoot SafehouseAllowTrepass
SafehouseDisableDisguises SafehousePreventsLootRespawn SafetySystem ShowSafety SneakModeHideFromOtherPlayers SteamVAC Voice3D VoiceEnable""".split())
NORMALLY = {"ChatStreams": "s,r,a,w,y,sh,f,all", "SpawnPoint": "0,0,0", "BadWordReplacement": "[HIDDEN]", "BadWordPolicy": "3", "AntiCheatNoClip": "4",
            "AntiCheatPacketException": "4", "AntiCheatPacketRate": "3"}
OWN_TEXT = {"PublicName": "", "ServerWelcomeMessage": "Welcome to Project Zomboid Multiplayer!", "ClientCommandFilter": "-vehicle.*;", "ClientActionLogs": "ISEnterVehicle;"}  # how the game's own long ones start


def normal(which, item, first):
    """How the game comes, for a setting where the file doesn't say it. None if that's not known."""
    key = item["key"]
    if which == "world":
        return first.get(key, "" if item["kind"] == "text" else None)
    if key in OWN_TEXT:
        return item["value"] if item["value"].startswith(OWN_TEXT[key]) else None
    if key in NORMALLY:
        return NORMALLY[key]
    if item["kind"] == "switch":
        return "true" if key in NORMALLY_ON else "false"
    return "2" if key.startswith("AntiCheat") else "" if item["kind"] in ("text", "secret") else None


def text_of(which):
    """A whole file, to edit as text. What the page may not show is left out, along with what the game says about it."""
    if which not in READ:
        raise Problem("bad request", 400)
    text = load(files()[which])
    if text is None:
        raise Problem("zomboid hasn't made its settings yet. start it once first.")
    lines, notes = [], []
    for line in text.replace("\r\n", "\n").split("\n"):
        found = re.match(r"\s*(\w+)\s*=", line) if which == "game" else None
        if which == "game" and line.startswith("#"):
            notes.append(line)
            continue
        if not found or found[1] not in HIDDEN | SECRET:
            lines += notes + [line]
        elif lines and not lines[-1]:
            lines.pop()  # so its empty line goes too
        notes = []
    return {"text": "\n".join(lines + notes).encode("utf-8", "replace").decode()}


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
                skip(4 * (count - 1))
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
    path = os.path.join(FACES, hashlib.sha256(json.dumps([4, player[:4], look, turned, whole, have], sort_keys=True).encode()).hexdigest()[:40] + ".png")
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


@functools.lru_cache(maxsize=8)
def parsed(path, changed, size):
    """[when, text] for every line at the end of a log. The page asks every two seconds, so a log that didn't change isn't read again."""
    found = []
    with open(path, "rb") as f:
        f.seek(max(0, size - TAIL))
        text = f.read().decode("utf-8", "replace")
    for line in text.splitlines():
        match = LINE.fullmatch(line)
        if match:
            day, month, year, hour, minute, second, part = (int(n) for n in match.groups()[:7])
            found.append([int(time.mktime((2000 + year, month, day, hour, minute, second, 0, 0, -1))) * 1000 + part, match[8]])
        elif found and len(found[-1][1]) < 4000:
            found[-1][1] += " " + line
    return tuple(map(tuple, found))


def lines(kind, since=0, most=30):
    """The same for every log of this kind, after that moment. A message can have more lines than one."""
    for path in logs(kind, since, most):
        with contextlib.suppress(OSError):
            now = os.stat(path)
            yield from (one for one in parsed(path, now.st_mtime_ns, now.st_size) if one[0] > since)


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


# ---------- mods ----------
#
# The game has three lines for them in NAME.ini: which items of the Workshop to get, which mods in those to use, and which maps, the
# first on top. It reads them when it starts. So what somebody changes on the page waits in mods.json, until the panel has stopped the
# server and says "arm". Then everything that a bad mod could break is set aside first, and "back" puts all of that back.

SERVER = os.path.join(BASE, "server")
CONTENT = os.path.join(SERVER, workshop.INSTALLED)
MODS = os.path.join(BASE, "panel-files", "mods.json")
BEFORE = os.path.join(BASE, "panel-files", "before")  # from just before the last changes went in
OLD_GAME = os.path.join(BASE, "steam", "old")
LINES = {"items": "WorkshopItems", "mods": "Mods", "maps": "Map"}
HOME_MAP = "Muldraugh, KY"
changing = threading.RLock()


def in_use():
    """The three lines, as lists."""
    said = {item["key"]: item["value"] for item in read_game(load(files()["game"]) or "")}
    now = {what: list(dict.fromkeys(one.strip() for one in said.get(key, "").replace("\\", "").split(";") if one.strip())) for what, key in LINES.items()}
    now["maps"] = now["maps"] or [HOME_MAP]
    return now


def read_state():
    try:
        with open(MODS) as f:
            state = json.load(f)
    except (OSError, ValueError):
        state = {}
    # "parked": while everything is off (vanilla), or everything but the maps, what was on, and in "mode" which of the two. "trash": what was removed, until somebody empties it.
    return {"next": state.get("next"), "kept": state.get("kept") or [], "undo": state.get("undo"), "parked": state.get("parked"), "trash": state.get("trash") or [],
            "world": state.get("world"), "was": state.get("was")}  # the save that's coming, and the one from before, for "undo"


def write_state(state):
    os.makedirs(os.path.dirname(MODS), exist_ok=True)
    write_whole(MODS, json.dumps(state).encode())


def running(state):
    """What the server has now: the three lines, and what's parked."""
    now, parked = in_use(), state["parked"]
    if now["items"] and not (parked and parked.get("mode") == "maps" and set(now["items"]) <= set(parked["items"])):
        parked = None
    return {**now, "parked": parked}


def mode_of(lines, kept):
    if lines["items"]:
        return "maps" if lines.get("parked") else "modded"
    return "plain" if lines.get("parked") or not kept else "modded"


def only_maps(lines, game):
    """What's left of these lines with just the maps: the mods that bring one, and the ones those need, like the pieces they're built with."""
    gives = {}
    for item in lines["items"]:
        for mod in inside(item, game) or []:
            if mod["id"] in lines["mods"]:
                gives.setdefault(mod["id"], (item, mod))
    wanted = [ident for ident, (_, mod) in gives.items() if any(one["id"] in lines["maps"] for one in mod["maps"])]
    for ident in wanted:  # it grows while it goes
        wanted += [need for need in gives[ident][1]["needs"] if need in gives and need not in wanted]
    items = {gives[ident][0] for ident in wanted}
    return {"items": [i for i in lines["items"] if i in items], "mods": [m for m in lines["mods"] if m in wanted], "maps": list(lines["maps"])}


def forget(folder, item):
    """Take an item out of Steam's list for that folder. Otherwise it thinks the item is still there, and doesn't download it again."""
    tree = read_acf(acf_file(folder))
    parts = [part for part in (tree.get("AppWorkshop") or {}).values() if isinstance(part, dict) and part.pop(item, None)]
    if parts:
        write_whole(acf_file(folder), acf(tree).encode())


def fresh_folder(item):
    return os.path.join(workshop.FRESH, workshop.INSTALLED, item)


def drop_fresh(item):
    """A download that isn't wanted after all."""
    if os.path.isdir(fresh_folder(item)):
        shutil.rmtree(fresh_folder(item), ignore_errors=True)
        forget(workshop.FRESH, item)


def game_version():
    """What the game says it is, at the top of its own log."""
    text = workshop.read_text(os.path.join(BASE, "data", "server-console.txt"), 20_000) or ""
    found = re.search(r"\bversion=(\d+(?:\.\d+){1,3})", text)
    return found and found[1]


def read_acf(path):
    """Steam's own list of what it put in a folder: names with a value, or with more of those inside."""
    root, stack, name = {}, [], None
    stack.append(root)
    for word, mark in re.findall(r'"((?:[^"\\]|\\.)*)"|([{}])', workshop.read_text(path, 5_000_000) or ""):
        if mark == "{":
            stack[-1][name] = {}
            stack.append(stack[-1][name])
            name = None
        elif mark == "}":
            if len(stack) > 1:
                stack.pop()
        elif name is None:
            name = word
        else:
            stack[-1][name], name = word, None
    return root


def acf(tree, deep=0):
    pad = "\t" * deep
    return "".join(f'{pad}"{key}"\n{pad}{{\n{acf(value, deep + 1)}{pad}}}\n' if isinstance(value, dict) else f'{pad}"{key}"\t\t"{value}"\n' for key, value in tree.items())


def acf_file(folder):
    return os.path.join(folder, "steamapps", "workshop", f"appworkshop_{workshop.GAME}.acf")


def installed():
    """When the version of each item that the server has was made."""
    there = (read_acf(acf_file(SERVER)).get("AppWorkshop") or {}).get("WorkshopItemsInstalled") or {}
    return {i: int(one.get("timeupdated") or 0) for i, one in there.items() if isinstance(one, dict) and os.path.isdir(os.path.join(CONTENT, i))}


read_before = {}


def inside(item, game):
    """The mods in an item: out of a download that's waiting, or else out of what the server has. None if it's in neither."""
    for folder in (fresh_folder(item), os.path.join(CONTENT, item)):
        with contextlib.suppress(OSError):
            key = (folder, os.stat(os.path.join(folder, "mods")).st_mtime_ns, game)
            if key not in read_before:
                if len(read_before) > 500:
                    read_before.clear()
                read_before[key] = workshop.read_item(folder, game)
            return read_before[key]
    return None


def own_maps():
    return set(workshop.listing(os.path.join(MEDIA, "maps"))) | {HOME_MAP}


def with_maps(goal, maps, on):
    """Put a mod's maps on top of the game's own, or take them out."""
    if on:
        at = next((n for n, name in enumerate(goal["maps"]) if name in own_maps()), len(goal["maps"]))
        goal["maps"][at:at] = [name for name in maps if name not in goal["maps"]]
    else:
        goal["maps"] = [name for name in goal["maps"] if name not in maps] or [HOME_MAP]


def turn(goal, item, on, game, only=None):
    """An item goes in or out, with the mods in it. "only" is one of those mods."""
    mods = inside(item, game) or []
    if on and not only:
        goal["items"] += [item] if item not in goal["items"] else []
        picked = []
        for mod in mods:  # some have several versions of the same mod in them, that don't go together
            if not mod["old"] and not any(mod["id"] in other["clashes"] or other["id"] in mod["clashes"] or other["id"] == mod["id"] for other in picked):
                picked.append(mod)
        mods = picked
    elif not on and not only:
        goal["items"] = [one for one in goal["items"] if one != item]
        others = {mod["id"] for other in goal["items"] for mod in inside(other, game) or []}
        mods = [mod for mod in mods if mod["id"] not in others]
    else:
        mods = [mod for mod in mods if mod["id"] == only]
        if not mods or item not in goal["items"]:
            raise Problem("that mod isn't in there any more", 404)
    names = [mod["id"] for mod in mods]
    if on:
        goal["mods"] += [name for name in names if name not in goal["mods"]]
    else:
        goal["mods"] = [name for name in goal["mods"] if name not in names]
    with_maps(goal, [one["id"] for mod in mods for one in mod["maps"]], on)


def change_mods(request):
    """Something is changed on the page. It waits, until the server is restarted for it."""
    do, item = request.get("do"), str(request.get("id") or "")
    with changing:
        state, game = read_state(), game_version()
        now = running(state)
        goal = json.loads(json.dumps(state["next"] or now))
        parked = goal.get("parked")
        full = parked if parked and parked.get("mode") == "maps" else None  # with only the maps on, what's done here is done to the rest too
        ours = set(now["items"]) | set(goal["items"]) | set(state["kept"])
        if do in ("on", "off", "remove", "cancel", "mod") and item not in ours and item != "world":
            raise Problem("that mod isn't here any more", 404)
        if do == "add":
            for one in [str(i) for i in request.get("ids") or []]:
                if not inside(one, game):
                    raise Problem(((workshop.recall(one) or {}).get("name") or one) + " has no mod in it that zomboid can use, so it wasn't added.", 422)
                for lines in (goal, full):
                    if lines:
                        turn(lines, one, True, game)
                state["kept"] = [i for i in state["kept"] if i != one] + [one]
                state["trash"] = [t for t in state["trash"] if t["id"] != one]
        elif do == "drop":  # downloaded, but it can't be used
            for one in [str(i) for i in request.get("ids") or []]:
                if one not in ours and workshop.ITEM.fullmatch(one):
                    drop_fresh(one)
        elif do in ("world-new", "world-use", "world-remove") or item.startswith("world") and do in ("restore", "cancel"):
            change_world(do, item, request, state)
            write_state(state)
            return mods()
        elif do == "restore":
            if not any(t["id"] == item for t in state["trash"]) or not inside(item, game):
                raise Problem("that isn't in the trash any more", 404)
            for lines in (goal, full):
                if lines:
                    turn(lines, item, True, game)
            state["kept"].append(item)
            state["trash"] = [t for t in state["trash"] if t["id"] != item]
        elif do == "empty":
            empty_trash(state, now)
        elif do == "mode":
            to, own = request.get("to"), own_maps()
            if to in ("plain", "maps") and to != mode_of(goal, state["kept"]):
                parked = {**{what: list((parked or goal)[what]) for what in LINES}, "mode": to}
                left = only_maps(parked, game) if to == "maps" else {"items": [], "mods": [], "maps": [name for name in parked["maps"] if name in own] or [HOME_MAP]}
                if to == "maps" and not left["items"]:
                    raise Problem("none of the mods that are on brings a map. add one first, or turn it on.")
                state["kept"] += [i for i in parked["items"] if i not in state["kept"]]
                goal = {**left, "parked": parked}
            elif to not in ("plain", "maps") and parked:
                goal = {**{what: parked[what] for what in LINES}, "parked": None}
        elif do in ("on", "off"):
            for lines in (goal, full):
                if lines:
                    turn(lines, item, do == "on", game)
            if item not in state["kept"]:
                state["kept"].append(item)
        elif do == "remove":
            turn(goal, item, False, game)
            if parked:
                turn(parked, item, False, game)
            state["kept"] = [i for i in state["kept"] if i != item]
            if item not in now["items"]:  # nothing has to wait for this one
                to_trash(state, item)
        elif do == "mod":
            turn(goal, item, bool(request.get("on")), game, str(request.get("mod")))
            if full and item in full["items"]:
                turn(full, item, bool(request.get("on")), game, str(request.get("mod")))
        elif do == "cancel":
            if os.path.isdir(os.path.join(CONTENT, item)):  # an update for it
                drop_fresh(item)
            mine = {mod["id"] for mod in inside(item, game) or []}
            back = [mod["id"] for mod in inside(item, game) or [] if mod["id"] in now["mods"]]
            maps = [one["id"] for mod in inside(item, game) or [] for one in mod["maps"]]
            goal["mods"] = [name for name in goal["mods"] if name not in mine]
            goal["items"] = [one for one in goal["items"] if one != item]
            with_maps(goal, maps, False)
            if item in now["items"]:
                goal["items"].append(item)
                goal["mods"] += back
                with_maps(goal, [name for name in maps if name in now["maps"]], True)
                state["kept"] = [i for i in state["kept"] if i != item] + [item]
            elif not os.path.isdir(os.path.join(CONTENT, item)):  # it was new
                state["kept"] = [i for i in state["kept"] if i != item]
                drop_fresh(item)
            if full:
                there = item in ((now["parked"] or {}).get("items") or [])
                if there != (item in full["items"]):
                    turn(full, item, there, game)
        elif do == "leave":  # a mod that nothing here has
            for lines in (goal, full):
                if lines:
                    lines["mods"] = [name for name in lines["mods"] if name != str(request.get("mod"))]
        elif do == "maps":
            order, own = request.get("order"), own_maps()
            if not isinstance(order, list) or sorted(map(str, order)) != sorted(name for name in goal["maps"] if name not in own):
                raise Problem("the maps changed meanwhile. try again.")
            goal["maps"] = order + [name for name in goal["maps"] if name in own]
            if full:
                full["maps"] = list(goal["maps"])
        elif do == "clear":
            new = {i for i in goal["items"] if not os.path.isdir(os.path.join(CONTENT, i))}
            state["kept"] = [i for i in state["kept"] if i not in new]
            for one in workshop.listing(os.path.join(workshop.FRESH, workshop.INSTALLED)):
                if one in new or one in now["items"]:
                    drop_fresh(one)
            goal, state["world"] = now, None
            drop_game()
        elif do == "undo":
            if not state["undo"] and not state["was"]:
                raise Problem("there's nothing to undo", 404)
            if state["was"] in parked_worlds():
                state["world"] = {"do": "use", "id": state["was"]}
            goal = state["undo"] or now
            state["kept"] += [i for i in goal["items"] if i not in state["kept"]]
            state["trash"] = [t for t in state["trash"] if t["id"] not in state["kept"]]
        else:
            raise Problem("unknown action", 404)
        if goal["items"] and goal.get("parked"):
            left = goal["parked"].get("mode") == "maps" and only_maps(goal, game)
            if left and do in ("add", "restore", "on") and left["items"] == goal["items"]:
                goal["mods"] = left["mods"]  # a new map, without what else is in there
            if not left or any(sorted(left[what]) != sorted(goal[what]) for what in ("items", "mods")):
                goal["parked"] = None  # others are on again, so it isn't vanilla, or only the maps
        # The order of the first two lines means nothing by itself, so putting something back isn't a change.
        same = all(sorted(goal[what]) == sorted(now[what]) for what in ("items", "mods")) and goal["maps"] == now["maps"]
        state["next"] = None if same else goal
        if same:
            state["parked"] = goal.get("parked")
        write_state(state)
        return mods()


def to_trash(state, item):
    known = workshop.recall(item) or {}
    if any(os.path.isdir(folder) for folder in (os.path.join(CONTENT, item), fresh_folder(item))):
        state["trash"] = [{"id": item, "name": known.get("name") or "workshop item " + item, "size": known.get("size") or 0, "time": int(time.time() * 1000)},
                          *[t for t in state["trash"] if t["id"] != item]]


def empty_trash(state, now):
    """Its files go for good. What the server still uses until it restarts isn't in there."""
    shutil.rmtree(WORLDS_TRASH, ignore_errors=True)
    for one in state["trash"]:
        if one["id"] not in now["items"]:
            shutil.rmtree(os.path.join(CONTENT, one["id"]), ignore_errors=True)
            forget(SERVER, one["id"])
            drop_fresh(one["id"])
    if state["undo"] and {t["id"] for t in state["trash"]} & set(state["undo"]["items"]):
        state["undo"] = None
    state["trash"] = []


# ---------- saves to play on ----------
#
# A server has one save with everything players did on it: data/Saves/Multiplayer/NAME. To play on another one, that folder makes place for it.
# The ones that aren't played wait in data/worlds, so they're in the backups too, each with the world settings and the two numbers that belong to it.
# Accounts, the whitelist and the server settings stay the same in every save.

WORLDS = os.path.join(BASE, "data", "worlds")
WORLDS_TRASH = os.path.join(BASE, "panel-files", "worlds-trash")
LABEL = "classypanel.json"  # in the save itself, so its name goes wherever it goes
sizes = {}


def save_folder():
    return os.path.join(BASE, "data", "Saves", "Multiplayer", server_name())


class Bytes:
    """Reads a file of the game from front to back."""
    def __init__(self, data):
        self.data, self.at = data, 0

    def take(self, shape):
        found = struct.unpack_from(">" + shape, self.data, self.at)
        self.at += struct.calcsize(">" + shape)
        return found[0] if len(found) == 1 else found

    def flag(self):
        value = self.take("B")
        if value > 1:
            raise ValueError("not yes or no")
        return bool(value)

    def words(self):
        self.take(f"{self.take('I')}H")

    def table(self, deep=0):
        if deep > 20:
            raise ValueError("too deep")
        for _ in range(self.take("I")):
            for _ in "kv":
                kind = self.take("B")
                if kind > 3:
                    raise ValueError("unknown kind")
                (self.words, lambda: self.take("d"), lambda: self.table(deep + 1), self.flag)[kind]()

    def front(self):
        self.take("3fi2f")
        self.take(f"{self.take('I')}f")


# What falls from the sky in each stage of the game's weather. It starts calm and ends clearing up.
STAGES = {0: "clear", 1: "rain", 2: "rain", 3: "storm", 4: "clear", 5: "rain", 6: "rain", 7: "snow", 8: "storm", 9: "clear", 10: "rain", 11: "storm"}
ENDLESS = {"3": "rain", "4": "storm", "5": "snow", "6": "snow"}  # with "the weather" set to one of these, that's how it always is


def sky_in(data):
    """The time and the weather in the bytes of map_t.bin. The game saves them there every ten minutes, and when it's asked to save."""
    here = Bytes(data)
    if here.take("4s") != b"GMTM":
        raise ValueError("not the game's clock")
    now = here.take("ifiiff")[5]
    here.take("i")
    month = here.take("i")
    if not (0 <= now < 24.1 and 0 <= month < 12):
        raise ValueError("no such time")
    found = {"hour": round(now % 24, 3), "month": month, "weather": None}
    with contextlib.suppress(struct.error, ValueError, IndexError, KeyError):  # another version of the game may keep its weather in another way
        here.take("iffi")
        if here.flag():
            here.table()
        here.words(), here.words()
        here.take("3i")
        if here.take("B") != 1:
            raise ValueError("no weather")
        here.take("4d")
        here.front()
        white = here.take("f")
        here.take("f"), here.flag(), here.flag(), here.take("f")
        now, weather = here.take("B"), "clear"
        if here.flag():
            at = here.take("i")
            here.take("2f"), here.flag(), here.flag(), here.flag()
            here.front()
            stages = []
            for _ in range(here.take("I")):
                stages.append(here.take("i"))
                here.take("d"), here.take("d3f2i"), here.flag()
                if here.flag():
                    here.words()
                here.take("f")
            here.take("8f")
            # It's at the start of one: what comes next is already on its way
            stage = stages[at + 1] if stages[at] == 0 and at + 1 < len(stages) else stages[at]
            weather = STAGES[stage]
        for _ in range(here.take("B")):
            if here.flag():
                here.take("4i4f3df")
        falls = [(here.flag(), here.take("f")) for _ in range(4)][3]  # what an admin said, about how much falls
        if falls[0] and weather != "storm":
            weather = "rain" if falls[1] > 0 else "clear"
        found["weather"] = "snow" if weather == "rain" and white > 0 else weather
    return found


def outside():
    """What it's like in the world, and how many seconds ago that was."""
    path = os.path.join(save_folder(), "map_t.bin")
    try:
        with open(path, "rb") as f:
            found, saved = sky_in(f.read(4_000_000)), os.fstat(f.fileno()).st_mtime
    except (OSError, struct.error, ValueError):
        return {"hour": None, "month": None, "weather": None, "saved": 0, "day": None}
    world = {item["key"]: item["value"] for item in read_world(load(files()["world"]) or "")}
    length = int(world["DayLength"]) if str(world.get("DayLength", "")).isdigit() else 0
    minutes = {1: 15, 2: 30, 3: 60, 4: 90, 28: 1, 29: 2, 30: 5}.get(length) or (length - 3) * 60 * (5 <= length <= 27)
    return {**found, "weather": ENDLESS.get(world.get("ClimateCycle")) or found["weather"], "saved": saved, "day": minutes * 60 or None}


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


def label(folder):
    try:
        with open(os.path.join(folder, LABEL)) as f:
            said = json.load(f)
        return said if isinstance(said, dict) else {}
    except (OSError, ValueError):
        return {}


def played(folder):
    for name in ("players.db", "map_t.bin", ""):
        with contextlib.suppress(OSError):
            return int(os.stat(os.path.join(folder, name)).st_mtime * 1000)
    return None


def parked_worlds(home=WORLDS):
    return {ident: label(os.path.join(home, ident, "save")) for ident in workshop.listing(home) if ident.isdigit() and os.path.isdir(os.path.join(home, ident, "save"))}


def worlds(state):
    """The save that's played, and the ones that wait. For those also which mods they had that are off now."""
    now, on = save_folder(), set((state["next"] or in_use())["mods"])
    found = [{"id": "", "name": label(now).get("name") or server_name(), "now": True, "size": folder_size(now), "played": played(now) if os.path.isdir(now) else None, "without": []}]
    for ident, said in sorted(parked_worlds().items(), reverse=True):
        folder = os.path.join(WORLDS, ident, "save")
        found.append({"id": ident, "name": said.get("name") or "another save", "now": False, "size": folder_size(folder), "played": played(folder), "without": [m for m in said.get("mods") or [] if m not in on]})
    return found


def thrown_worlds():
    return [{"id": "world-" + ident, "kind": "worlds", "name": said.get("name") or "another save", "size": folder_size(os.path.join(WORLDS_TRASH, ident)),
             "time": int(os.stat(os.path.join(WORLDS_TRASH, ident)).st_ctime * 1000)} for ident, said in parked_worlds(WORLDS_TRASH).items()]


def change_world(do, item, request, state):
    if do == "cancel":
        state["world"] = None
    elif do == "world-new":
        name, seed = str(request.get("name") or "").strip(), str(request.get("seed") or "").strip()
        if not 0 < len(name) <= 40 or not name.isprintable():
            raise Problem("give it a name of at most 40 letters.", 400)
        if not re.fullmatch(r"[A-Za-z0-9 _-]{0,40}", seed):
            raise Problem("use letters and numbers for the seed, at most 40 of them.", 400)
        if name.lower() in {one["name"].lower() for one in worlds(state)}:
            raise Problem("there's a save with that name already. pick another one.")
        if not os.path.isdir(save_folder()):
            raise Problem("this server hasn't made its first save yet. start it once first.")
        state["world"] = {"do": "new", "name": name, "seed": seed}
    else:
        ident = item.removeprefix("world-")
        if ident not in parked_worlds(WORLDS_TRASH if do == "restore" else WORLDS):
            raise Problem("that save isn't here any more", 404)
        if do == "world-use":
            state["world"] = {"do": "use", "id": ident}
        elif do == "restore":
            os.makedirs(WORLDS, mode=0o750, exist_ok=True)
            os.rename(os.path.join(WORLDS_TRASH, ident), os.path.join(WORLDS, ident))
        else:
            if state["world"] and state["world"].get("id") == ident:
                raise Problem("that save is waiting for the restart. cancel that first.")
            os.makedirs(WORLDS_TRASH, mode=0o750, exist_ok=True)
            os.rename(os.path.join(WORLDS, ident), os.path.join(WORLDS_TRASH, ident))


def enter_world(going, aside, lines):
    """The server is off. Its save makes place for another one, with the world settings that one had, or for a new one with the settings as they are.
    ResetID tells players' own games that this is another save, so they start with a new character and don't remember the old one."""
    now, path = save_folder(), files()["game"]
    text, sandbox = load(path), files()["world"]
    ids = {item["key"]: item["value"] for item in read_game(text) if item["key"] in ("ResetID", "Seed")}
    if aside:
        there = os.path.join(WORLDS, aside)
        os.makedirs(there, mode=0o750)
        write_whole(os.path.join(now, LABEL), json.dumps({"name": server_name(), **label(now), "ids": ids, "mods": lines["mods"]}).encode())
        os.rename(now, os.path.join(there, "save"))
        if os.path.exists(sandbox):
            shutil.copy2(sandbox, os.path.join(there, "SandboxVars.lua"))
    if going["do"] == "use":
        there = os.path.join(WORLDS, going["id"])
        shutil.copytree(os.path.join(there, "save"), now)
        ids = {**ids, **{key: str(value) for key, value in (label(now).get("ids") or {}).items() if key in ("ResetID", "Seed") and str(value).isprintable()}}
        theirs, ours = load(os.path.join(there, "SandboxVars.lua")), load(sandbox)
        if theirs is not None and theirs != ours:
            if ours is not None:
                keep("world", ours)
            replace_file(sandbox, theirs.encode("utf-8", "surrogateescape"))
    else:
        os.makedirs(now, mode=0o750)
        write_whole(os.path.join(now, LABEL), json.dumps({"name": going["name"], "made": int(time.time() * 1000)}).encode())
        ids = {"ResetID": str(secrets.randbelow(2_000_000_000) + 1), "Seed": going["seed"] or secrets.token_urlsafe(24).replace("-", "").replace("_", "")[:16]}
    rows = text.split("\n")
    for key, value in ids.items():
        places = [n for n, row in enumerate(rows) if row.startswith(key + "=")]
        if places:
            rows[places[-1]] = key + "=" + value + ("\r" if rows[places[-1]].endswith("\r") else "")
        else:
            rows.insert(len(rows) - (rows[-1] == ""), key + "=" + value)
    keep("game", text)
    replace_file(path, "\n".join(rows).encode("utf-8", "surrogateescape"))


def new_game():
    """A new version of the game that's downloaded and waits, if it isn't the one that's here already."""
    try:
        with open(workshop.READY) as f:
            ready = json.load(f)
    except (OSError, ValueError):
        return None
    return ready if ready.get("build") and ready["build"] != workshop.build_of(SERVER) else None


def drop_game():
    with contextlib.suppress(FileNotFoundError):
        os.unlink(workshop.READY)
    gone = os.path.join(BASE, "steam", f"gone-{time.time_ns()}")
    with contextlib.suppress(OSError):
        os.rename(workshop.NEXT, gone)
        threading.Thread(target=shutil.rmtree, args=(gone, True), daemon=True).start()


def mods():
    """Everything the game page shows."""
    with changing:
        state, game = read_state(), game_version()
        now = running(state)
        goal, there = state["next"] or now, installed()
        order = list(dict.fromkeys([*now["items"], *goal["items"], *state["kept"]]))
        items, pending, gives = [], [], {}
        for ident in order:
            known, found = workshop.recall(ident) or {}, inside(ident, game)
            on = ident in goal["items"]
            one = {"id": ident, "name": known.get("name") or (found[0]["name"] if found else "workshop item " + ident), "size": known.get("size") or 0,
                   "picture": bool(known.get("picture")), "on": on, "made": there.get(ident), "unread": found is None, "maps": sorted({m["id"] for mod in found or [] for m in mod["maps"]}),
                   "mods": [{key: mod[key] for key in ("id", "name", "old", "java", "least", "version")} | {"on": on and mod["id"] in goal["mods"]} for mod in found or []]}
            for mod in found or []:
                gives.setdefault(mod["id"], (ident, mod))
            was = ident in now["items"]
            wait = None
            if on and not was:
                wait = "on" if ident in there else "add"
            elif was and not on:
                wait = "off" if ident in state["kept"] else "remove"
            elif on and ident in there and os.path.isdir(fresh_folder(ident)):
                wait = "update"
            elif on and any((mod["id"] in goal["mods"]) != (mod["id"] in now["mods"]) for mod in found or []):
                wait = "change"
            if wait:
                pending.append({"do": wait, "id": ident, "name": one["name"]})
            one["wait"] = wait
            items.append(one)
        own = own_maps()
        added, order_before = [m for m in goal["maps"] if m not in own], [m for m in now["maps"] if m not in own]
        if [m for m in added if m in order_before] != [m for m in order_before if m in added]:
            pending.append({"do": "order", "id": "", "name": "the order of the maps"})
        elif state["next"] and not pending:
            pending.append({"do": "order", "id": "", "name": "the mod list"})
        if state["world"]:
            pending.append({"do": "world", "id": "world", "name": state["world"].get("name") or (parked_worlds().get(state["world"].get("id")) or {}).get("name") or "another save"})
        return {"game": {"version": game, "build": workshop.build_of(SERVER)}, "mode": mode_of(now, state["kept"]), "next_mode": mode_of(goal, state["kept"]),
                "modes": ["modded", *(["maps"] if any(one["maps"] for one in items) else []), "plain"],
                "trash": sorted([*state["trash"], *thrown_worlds()], key=lambda t: t["time"], reverse=True), "worlds": worlds(state), "items": items, "pending": pending, "next": new_game(), "undo": bool(state["undo"] or state["was"] in parked_worlds()) and not state["next"] and not state["world"],
                "problems": mod_problems(goal, gives, game, [i for i in goal["items"] if inside(i, game) is None]), "maps": map_list(added, gives)}


def mod_problems(goal, gives, game, unread):
    """What would go wrong. Some mods need another one, and the game quietly leaves out what it can't find."""
    found, names = [], {ident: mod["name"] for ident, (_, mod) in gives.items()}
    for ident in goal["mods"]:
        if ident not in gives:
            if not unread:
                found.append({"kind": "unknown", "mod": ident, "text": f"{ident} is turned on, but none of these has it"})
            continue
        item, mod = gives[ident]
        for need in mod["needs"]:
            if need not in goal["mods"]:
                has = gives.get(need)
                found.append({"kind": "missing", "item": item, "mod": ident, "need": need, "from": has and has[0], "text": f"{mod['name']} needs {names.get(need, need)}" + (", which is off" if has else "")})
        for other in mod["clashes"]:
            if other in goal["mods"] and not any(p["kind"] == "clash" and {p["mod"], p["need"]} == {ident, other} for p in found):
                found.append({"kind": "clash", "item": item, "mod": ident, "need": other, "text": f"{mod['name']} doesn't work together with {names.get(other, other)}"})
        ours, least = workshop.number(game), workshop.number(mod["least"])
        if mod["old"]:
            found.append({"kind": "old", "item": item, "mod": ident, "text": f"{mod['name']} was made for build 41, an older version of the game"})
        elif ours and least and least > ours:
            found.append({"kind": "new", "item": item, "mod": ident, "text": f"{mod['name']} needs zomboid {mod['least']}, and this server has {game}"})
    return found


def map_list(added, gives):
    """The maps that mods bring, the first on top, and which others they share places with."""
    known = {one["id"]: (one, item, mod["name"]) for item, mod in gives.values() for one in mod["maps"]}
    found = []
    for at, name in enumerate(added):
        one, item, mod = known.get(name, ({"id": name, "name": name, "cells": []}, None, ""))
        over = [known[other][2] for other in added[at + 1:] if other in known and set(known[other][0]["cells"]) & set(one["cells"])]
        found.append({"id": name, "name": one["name"], "mod": mod, "item": item, "over": list(dict.fromkeys(over)), "cells": len(one["cells"])})
    return found


def put_in(state, goal):
    """Move what was downloaded to where the game looks, and write it in Steam's list, so the game doesn't download it again."""
    fresh, ours = read_acf(acf_file(workshop.FRESH)).get("AppWorkshop") or {}, read_acf(acf_file(SERVER)).get("AppWorkshop")
    ours = ours or {"appid": workshop.GAME, "SizeOnDisk": "0", "NeedsUpdate": "0", "NeedsDownload": "0", "TimeLastUpdated": "0", "TimeLastFullCheck": "0", "TimeLastAppRan": "0", "LastBuildID": "0"}
    moved = False
    for item in goal["items"]:
        folder, there = fresh_folder(item), os.path.join(CONTENT, item)
        about = [(part, (fresh.get(part) or {}).get(item)) for part in ("WorkshopItemsInstalled", "WorkshopItemDetails")]
        if not os.path.isdir(folder) or not all(one for _, one in about):
            continue
        os.makedirs(CONTENT, exist_ok=True)
        os.makedirs(os.path.join(BEFORE, "content"), exist_ok=True)
        if os.path.isdir(there):
            os.rename(there, os.path.join(BEFORE, "content", item))
        else:
            open(os.path.join(BEFORE, "content", item + ".new"), "w").close()
        os.rename(folder, there)
        for part, one in about:
            ours.setdefault(part, {})[item] = one
        forget(workshop.FRESH, item)
        moved = True
    if moved:
        ours["SizeOnDisk"] = str(sum(int(one.get("size") or 0) for one in ours["WorkshopItemsInstalled"].values()))
        write_whole(acf_file(SERVER), acf({"AppWorkshop": ours}).encode())


def closed():
    """The game has to be off for this. Its world would be half copied otherwise."""
    for one in os.listdir("/proc"):
        if one.isdigit():
            with contextlib.suppress(OSError):
                with open(f"/proc/{one}/comm") as f:
                    if f.read().startswith("ProjectZomboid") and os.readlink(f"/proc/{one}/cwd") == os.path.realpath(SERVER):
                        raise Problem("the server is still running, so nothing was changed.")


def arm():
    """The server is off, and starts again right after this. Set everything aside, and put the changes in."""
    with changing, lock:
        closed()
        state, ready = read_state(), new_game()
        now = running(state)
        goal = state["next"] or now
        data = os.path.join(BASE, "data")
        shutil.rmtree(BEFORE, ignore_errors=True)
        os.makedirs(BEFORE, mode=0o750)
        try:
            shutil.copytree(data, os.path.join(BEFORE, "data"), symlinks=True, ignore=lambda at, names: {"Logs", "backups", "worlds"} if at == data else set())
        except (OSError, shutil.Error) as error:
            print(f"set aside: {error}", file=sys.stderr, flush=True)
            shutil.rmtree(BEFORE, ignore_errors=True)
            raise Problem("the world couldn't be set aside, so nothing was changed. is the disk full?")
        with contextlib.suppress(FileNotFoundError):
            shutil.copy2(acf_file(SERVER), os.path.join(BEFORE, "list.acf"))
        going, aside = state["world"], str(time.time_ns() // 1_000_000) if state["world"] and os.path.isdir(save_folder()) else None
        write_whole(os.path.join(BEFORE, "state.json"), json.dumps({"lines": now, "goal": goal, "game": bool(ready), "world": going, "aside": aside}).encode())  # from here on, "back" works
        put_in(state, goal)
        path = files()["game"]
        text = load(path)
        lines = text.split("\n")
        for what, key in LINES.items():
            places = [n for n, line in enumerate(lines) if line.startswith(key + "=")]
            line = key + "=" + ";".join(goal[what])
            if places:
                lines[places[-1]] = line + ("\r" if lines[places[-1]].endswith("\r") else "")
            else:
                lines.insert(len(lines) - (lines[-1] == ""), line)
        if "\n".join(lines) != text:
            keep("game", text)
            replace_file(path, "\n".join(lines).encode("utf-8", "surrogateescape"))
        if going:
            enter_world(going, aside, now)
        if ready:
            shutil.rmtree(OLD_GAME, ignore_errors=True)
            mine, theirs = (os.path.join(folder, "steamapps", "workshop") for folder in (SERVER, workshop.NEXT))
            shutil.rmtree(theirs, ignore_errors=True)
            if os.path.isdir(mine):
                os.rename(mine, theirs)
            os.rename(SERVER, OLD_GAME)
            os.rename(workshop.NEXT, SERVER)
        return {"ok": True}


def back():
    """It didn't start with the changes. Everything goes back to how it was, the world too."""
    with changing, lock:
        closed()
        try:
            with open(os.path.join(BEFORE, "state.json")) as f:
                before = json.load(f)
        except (OSError, ValueError):
            raise Problem("there's nothing to put back", 404)
        data, wrong = os.path.join(BASE, "data"), os.path.join(BEFORE, "wrong")
        if before["game"] and os.path.isdir(OLD_GAME):
            mine, theirs = (os.path.join(folder, "steamapps", "workshop") for folder in (OLD_GAME, SERVER))
            if os.path.isdir(theirs) and not os.path.exists(mine):
                os.rename(theirs, mine)
            os.rename(SERVER, workshop.NEXT)
            os.rename(OLD_GAME, SERVER)
            drop_game()
        content, waiting = os.path.join(BEFORE, "content"), {}
        tried = read_acf(acf_file(SERVER)).get("AppWorkshop") or {}
        for name in os.listdir(content) if os.path.isdir(content) else []:
            # A new mod goes back with the downloads, so it can be tried again on its own. A new version of one makes place for the old one.
            item = name.removesuffix(".new")
            there, fresh = os.path.join(CONTENT, item), fresh_folder(item)
            if name == item:
                shutil.rmtree(there, ignore_errors=True)
                os.rename(os.path.join(content, name), there)
            elif os.path.isdir(there) and not os.path.exists(fresh):
                os.rename(there, fresh)
                waiting[item] = [(part, (tried.get(part) or {}).get(item)) for part in ("WorkshopItemsInstalled", "WorkshopItemDetails")]
        if waiting:
            tree = read_acf(acf_file(workshop.FRESH))
            for item, parts in waiting.items():
                for part, one in parts:
                    if one:
                        tree.setdefault("AppWorkshop", {}).setdefault(part, {})[item] = one
            write_whole(acf_file(workshop.FRESH), acf(tree).encode())
        listed = os.path.join(BEFORE, "list.acf")
        if os.path.exists(listed):
            os.replace(listed, acf_file(SERVER))
        elif os.path.exists(acf_file(SERVER)):
            os.unlink(acf_file(SERVER))
        if os.path.isdir(os.path.join(BEFORE, "data")):
            os.rename(data, wrong)
            os.rename(os.path.join(BEFORE, "data"), data)
            for name in ("Logs", "backups", "worlds"):
                if os.path.isdir(os.path.join(wrong, name)) and not os.path.exists(os.path.join(data, name)):
                    os.rename(os.path.join(wrong, name), os.path.join(data, name))
        state = read_state()
        state["kept"] = list(dict.fromkeys([*state["kept"], *before["goal"]["items"]]))
        state["next"] = state["world"] = None
        if before.get("aside"):  # this one is back where it was
            shutil.rmtree(os.path.join(WORLDS, before["aside"]), ignore_errors=True)
        write_state(state)
        shutil.rmtree(BEFORE, ignore_errors=True)
        return {"ok": True}


def settled():
    """The server is up with the changes. What isn't needed any more goes."""
    with changing:
        try:
            with open(os.path.join(BEFORE, "state.json")) as f:
                before = json.load(f)
        except (OSError, ValueError):
            return {"ok": True}
        state, now = read_state(), in_use()
        state["next"], state["parked"] = None, before["goal"].get("parked")
        if any(before["lines"][what] != before["goal"][what] for what in LINES):
            state["undo"] = before["lines"]
        else:
            state["undo"] = state["undo"] if not before.get("world") else None
        state["was"] = before.get("aside") if before.get("world") else None if any(before["lines"][what] != before["goal"][what] for what in LINES) else state["was"]
        state["world"] = None
        if (before.get("world") or {}).get("do") == "use":  # it was copied, in case the start went wrong
            shutil.rmtree(os.path.join(WORLDS, before["world"]["id"]), ignore_errors=True)
        state["kept"] = list(dict.fromkeys([*state["kept"], *now["items"]]))
        for item in workshop.listing(CONTENT):  # what was removed stays in the trash, until somebody empties it
            if item not in state["kept"] and not any(t["id"] == item for t in state["trash"]):
                to_trash(state, item)
        write_state(state)
        shutil.rmtree(BEFORE, ignore_errors=True)
        shutil.rmtree(OLD_GAME, ignore_errors=True)
        with contextlib.suppress(FileNotFoundError):
            os.unlink(workshop.READY)
        return {"ok": True}


# ---------- what there is to give ----------

# Kinds of items that aren't things: wounds, bandages on a body, the holes in clothes, hair.
NO_THINGS = {"ZedDmg", "Wound", "Bandage", "Appearance", "Hidden", "MaleBody", "Corpse"}
found_things = {}  # the last list, and what it was made from


def script_folders():
    """Where the game's scripts and words are, and those of every mod that's in use."""
    folders = [MEDIA]
    for item in running(read_state())["items"]:
        for path, inner, _ in os.walk(os.path.join(CONTENT, item, "mods")):
            if "media" in inner:
                folders.append(os.path.join(path, "media"))
            inner[:] = [name for name in inner if name != "media"]
    return folders


def names_in(folder, kind):
    """What the game calls things, in English: in a file of build 42, or the kind that mods had before."""
    words, there = {}, os.path.join(folder, "lua", "shared", "Translate", "EN")
    with contextlib.suppress(OSError, ValueError):
        with open(os.path.join(there, kind + ".json"), encoding="utf-8-sig") as f:
            words.update({key: value for key, value in json.load(f).items() if isinstance(value, str)})
    with contextlib.suppress(OSError):
        with open(os.path.join(there, kind + "_EN.txt"), encoding="utf-8", errors="replace") as f:
            words.update((key.removeprefix("ItemName_"), value) for key, value in re.findall(r'^\s*([\w.-]+)\s*=\s*"(.*)"', f.read(MAX_FILE), re.M))
    return words


def things():
    """Every item and vehicle the server knows, with its name. Things with the same name and kind are in it once."""
    folders = script_folders()
    made_from = [(folder, os.stat(folder).st_mtime_ns) for folder in folders]
    if found_things.get("from") == made_from:
        return found_things["list"]
    items, vehicles, names, cars = {}, {}, {}, {}
    for folder in folders:
        names.update(names_in(folder, "ItemName"))
        cars.update(names_in(folder, "IG_UI"))
        for path, _, files_there in os.walk(os.path.join(folder, "scripts")):
            for name in files_there:
                if not name.endswith(".txt"):
                    continue
                with open(os.path.join(path, name), encoding="utf-8", errors="replace") as f:
                    text = re.sub(r"/\*.*?\*/", "", f.read(MAX_FILE), flags=re.S)
                module = "Base"
                for start in re.finditer(r"^\s*(module|item|vehicle)\s+([\w-]+)\s*(?=\{|$)", text, re.M):
                    word, called = start.groups()
                    if word == "module":
                        module = called
                        continue
                    has = dict(re.findall(r"^\s*(\w+)\s*=\s*([^,\n]*)", re.compile(r"\s*\{?([^{}]*)").match(text, start.end())[1], re.M))
                    if word == "item":
                        items[f"{module}.{called}"] = (has.get("DisplayName", "").strip(), has.get("DisplayCategory", "").strip(), has.get("Hidden", "").strip().lower() == "true")
                    elif not re.search("Smashed|Burnt", called):
                        vehicles[f"{module}.{called}"] = has.get("carModelName", "").strip() or called
    kinds, rides = {}, {}
    for ident, (own, kind, hidden) in items.items():
        name = names.get(ident) or own
        if name and not hidden and kind not in NO_THINGS:
            kinds.setdefault((name, kind), []).append(ident)
    for ident, model in vehicles.items():
        if cars.get("IGUI_VehicleName" + model):
            rides.setdefault(cars["IGUI_VehicleName" + model], []).append(ident)
    short = lambda ids: min(ids, key=lambda i: (len(i), i))  # noqa: E731, the plain one of a row with extras
    found = {"items": sorted(([short(ids), name, re.sub(r"(?<=[a-z])(?=[A-Z])", " ", kind)] for (name, kind), ids in kinds.items()), key=lambda one: one[1].lower()),
             "vehicles": sorted(([short(ids), name, ""] for name, ids in rides.items()), key=lambda one: one[1].lower())}
    found_things.update({"from": made_from, "list": found})
    return found


MOD_OPS = {"mods": lambda request: mods(), "change": change_mods, "arm": lambda request: arm(), "back": lambda request: back(), "settled": lambda request: settled()}


def handle(request):
    op = request.get("op")
    if op in MOD_OPS:
        return MOD_OPS[op](request)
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
    if op == "text":
        return text_of(request.get("which"))
    if op == "things":
        return things()
    if op == "outside":
        return outside()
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
            if request["op"] in ("change", "arm", "back", "settled"):
                print(request["op"], *[str(request[key])[:100] for key in ("do", "id", "mod") if request.get(key)], flush=True)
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
